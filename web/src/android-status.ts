// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Download status: one .txt with the phone's setup, this browser, the app under test, the crashes and its recent log. The
// phone part is one root shell script that prints `key: value` lines for STATUS_KEYS only; the file holds no ID, key or
// internet address (the tab's LAN address and adb port are the same in every browser).
import type { KernelHandle } from "../../js/core/instance.ts";
import { adbPortOf } from "./adb-wire.ts";
import { LANGUAGES, SCREENS, ZONES } from "./android-device.ts";
import { LINE_CHARS, fullLogText } from "./android-logcat.ts";
import { SH } from "./android-term.ts";
import { AGENT_NONE, type AdbUi, type AgentUi, type AppRef, type CrashRow, type DeviceUi, type PhoneDebug } from "./android-ui.ts";
import { nameForFile } from "./phone-names.ts";
import { RES, type Res, type Variant } from "./wasmdroid-visit.ts";
import { reportText, type ReportFacts } from "./wasmdroid-report.ts";
import { NET_NAMES, NET_NOTES, SCREEN_NAMES, SCREEN_SIZE, STATUS_AGENT } from "./wasmdroid-text.ts";

export const STATUS_KEYS = ["android", "sdk", "build", "patch", "abi", "screen", "density", "language", "zone", "uptime", "mem_total", "mem_free", "data_free", "front", "app_version", "app_code", "app_target", "user_apps"] as const;
/** The phone part's time limit. */
export const STATUS_MS = 10_000;

/** The commands measured on Android 15 and 17: one `key: value` line each. */
const BEFORE_APP = [
	"printf '%s: %s\\n' android \"$(getprop ro.build.version.release)\"",
	"printf '%s: %s\\n' sdk \"$(getprop ro.build.version.sdk)\"",
	"printf '%s: %s\\n' build \"$(getprop ro.build.display.id)\"",
	"printf '%s: %s\\n' patch \"$(getprop ro.build.version.security_patch)\"",
	"printf '%s: %s\\n' abi \"$(getprop ro.product.cpu.abi)\"",
	"printf '%s: %s\\n' screen \"$(wm size | { o=; p=; while read -r a b c; do case \"$a\" in Override) o=$c;; Physical) p=$c;; esac; done; echo \"${o:-$p}\"; })\"",
	"printf '%s: %s\\n' density \"$(wm density | { o=; p=; while read -r a b c; do case \"$a\" in Override) o=$c;; Physical) p=$c;; esac; done; echo \"${o:-$p}\"; })\"",
	"printf '%s: %s\\n' language \"$(l=$(getprop persist.sys.locale); echo \"${l:-$(getprop ro.product.locale)}\")\"",
	"printf '%s: %s\\n' zone \"$(getprop persist.sys.timezone)\"",
	"printf '%s: %s\\n' uptime \"$(read -r u x < /proc/uptime; echo \"${u%.*} s\")\"",
	"printf '%s: %s\\n' mem_total \"$(while read -r k v u; do [ \"$k\" = MemTotal: ] && { echo \"$v kB\"; break; }; done < /proc/meminfo)\"",
	"printf '%s: %s\\n' mem_free \"$(while read -r k v u; do [ \"$k\" = MemAvailable: ] && { echo \"$v kB\"; break; }; done < /proc/meminfo)\"",
	"printf '%s: %s\\n' data_free \"$(df -k /data | { read -r h; read -r f s u a r; echo \"$a kB\"; })\"",
	"printf '%s: %s\\n' front \"$(dumpsys activity activities 2>/dev/null | while read -r k v r; do case \"$k\" in topResumedActivity=*|mResumedActivity:) set -- $v $r; [ \"$k\" = mResumedActivity: ] || set -- ${k#*=} $v $r; for x; do case \"$x\" in */*) echo \"${x%%/*}\"; break 2;; esac; done;; esac; done)\"",
];
/** The app under test's keys, read from `$APP`. */
const APP_KEYS = [
	"printf '%s: %s\\n' app_version \"$(dumpsys package \"$APP\" 2>/dev/null | while read -r l; do case \"$l\" in versionName=*) echo \"${l#versionName=}\"; break;; esac; done)\"",
	"printf '%s: %s\\n' app_code \"$(dumpsys package \"$APP\" 2>/dev/null | while read -r l; do case \"$l\" in versionCode=*) set -- $l; echo \"${1#versionCode=}\"; break;; esac; done)\"",
	"printf '%s: %s\\n' app_target \"$(dumpsys package \"$APP\" 2>/dev/null | while read -r l; do case \"$l\" in versionCode=*) for x in $l; do case \"$x\" in targetSdk=*) echo \"${x#targetSdk=}\";; esac; done; break;; esac; done)\"",
];
const AFTER_APP = [
	"printf '%s: %s\\n' user_apps \"$(pm list packages -3 --show-versioncode | while read -r l; do l=${l#package:}; printf '%s ' \"${l% versionCode:*}:${l##*versionCode:}\"; done; echo)\"",
];

/** The phone's script; `pkg` is the app under test (its three keys are left out when there is none). */
export function statusSh(pkg: string | null): string {
	const app = pkg !== null && /^[A-Za-z0-9_.]+$/.test(pkg) ? pkg : null;
	return [...(app ? [`APP='${app}'`] : []), ...BEFORE_APP, ...(app ? APP_KEYS : []), ...AFTER_APP].join("\n") + "\n";
}

const cut = (s: string) => (s.length > LINE_CHARS ? s.slice(0, LINE_CHARS) : s);
const KEY_SET: ReadonlySet<string> = new Set(STATUS_KEYS);

/** The `key: value` lines of STATUS_KEYS only, in that order (a key once, an empty value dropped), each value cut to LINE_CHARS. */
export function parsePhoneStatus(out: string): [string, string][] {
	const got = new Map<string, string>();
	for (const l of out.split("\n")) {
		const at = l.indexOf(": ");
		if (at < 0) continue;
		const k = l.slice(0, at), v = cut(l.slice(at + 2).trim());
		if (KEY_SET.has(k) && v && !got.has(k)) got.set(k, v);
	}
	return STATUS_KEYS.filter((k) => got.has(k)).map((k) => [k, got.get(k)!]);
}

/** The phone part: STATUS_SH once within `ms`, parsed; why not when the phone does not answer. Never rejects. */
export async function readPhoneStatus(vm: KernelHandle, o: { pkg?: string | null; ms?: number } = {}): Promise<[string, string][] | { error: string }> {
	const ms = o.ms ?? STATUS_MS;
	let timer: ReturnType<typeof setTimeout> | undefined;
	const late = new Promise<{ error: string }>((r) => void (timer = setTimeout(() => r({ error: `no answer within ${ms / 1000} s` }), ms)));
	try {
		const run = vm.exec(SH, ["-c", statusSh(o.pkg ?? null)], { user: 0, signal: AbortSignal.timeout(ms) }).then(
			(x) => {
				const pairs = parsePhoneStatus(x.stdout);
				return pairs.length || x.exitCode === 0 ? pairs : { error: x.exitCode === null ? "the phone's shell was stopped" : `the phone's shell ended with ${x.exitCode}` };
			},
			(e) => ({ error: e instanceof Error && e.name !== "TimeoutError" && e.name !== "AbortError" ? e.message : `no answer within ${ms / 1000} s` }),
		);
		return await Promise.race([run, late]);
	} catch (e) {
		return { error: e instanceof Error ? e.message : String(e) };
	} finally {
		clearTimeout(timer);
	}
}

export interface StatusInput {
	made: Date;
	page: ReportFacts;
	phone: [string, string][] | { error: string };
	/** The tab's phone number. */
	n: number;
	device: DeviceUi;
	adb: AdbUi;
	app: AppRef | null;
	rows: readonly CrashRow[];
	/** The app's recent log; null: it could not be read. */
	appLog: string | null;
	/** The tab's LAN address; null: none. */
	lan: string | null;
	/** This computer's IANA zone, for a phone zone that follows it. */
	zone?: string;
	/** The tab's phone id: its value is kept out of the file. */
	phoneId?: string | null;
	/** The phone's AI state; only its link switch, whether an AI is connected or driving, and where its internet goes are written. */
	agent?: AgentUi;
	/** The running phone's own screen, which "This phone" is. */
	own?: { width: number; height: number; dpi: number };
	/** The running phone's kind and its machine's memory; null or absent: no machine yet. */
	kind?: { variant: Variant; memoryMiB: number } | null;
}

/** Every kwdisk: name and the tab's phone id (exact value) go out of the file. */
const STORE = /kwdisk:[^\s"'`),;]*/g;
const OWN_STORE = "the phone's own store";
const scrub = (s: string, id?: string | null) => (id ? s.replace(STORE, OWN_STORE).replaceAll(id, OWN_STORE) : s.replace(STORE, OWN_STORE));

const section = (name: string, lines: string[]) => [`[${name}]`, ...lines, ""];
const screenText = (s: DeviceUi["screen"], own?: StatusInput["own"]): string => {
	if (s.preset === "custom") return `Custom, ${SCREEN_SIZE(s.w, s.h, s.dpi)}`;
	if (s.preset === "this") return own ? `${SCREEN_NAMES.this}, ${SCREEN_SIZE(own.width, own.height, own.dpi)}` : SCREEN_NAMES.this;
	const p = SCREENS[s.preset];
	return `${SCREEN_NAMES[s.preset]}, ${SCREEN_SIZE(p.w, p.h, p.dpi)}`;
};
/**
 * The [agent] section: three fixed words, never the link, the AI's name, an address, a step, a reason or a token. A
 * phone the AI opened keeps its link after Stop, and so its AI.
 */
function agentLines(a: AgentUi): string[] {
	const kept = a.state === "stopped" && a.by === "agent" && !!a.link?.on;
	const ai = a.state === "driving" ? "driving" : (a.state === "off" || a.state === "stopped") && !kept ? "none" : "connected";
	return [`link: ${STATUS_AGENT.link[a.link?.on ? "on" : "off"]}`, `ai: ${STATUS_AGENT.ai[ai]}`, `internet: ${STATUS_AGENT.internet[a.net]}`];
}
const RELAY: Record<AdbUi["relay"], string> = { unknown: "not looked for", checking: "looking", running: "running", old: "an older version", none: "not found" };

/** Line 2 of the file: what the page adds and what it copies as the phone wrote it. */
export const STATUS_NOTE = "The page adds no IDs, keys or internet addresses. The crashes and the app's log below are as the phone wrote them: read them before you share this file.";
/** The [device] section's line when the phone's own values were not read. */
export const DEVICE_UNREAD = "The phone's own values could not be read.";

/** The file's text: its header, then [page], [phone], [device] (the phone's kind and memory first), [adb] and [app], then the full log. */
export function statusText(s: StatusInput): string {
	const zoneLabel = ZONES.find((z) => z.id === s.device.tz)?.label ?? s.device.tz;
	const zone = s.device.tz === "auto" ? `${zoneLabel} (${s.zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone})` : zoneLabel;
	const loc = s.device.loc;
	const out = [`wasmdroid status, made ${s.made.toISOString()}`, STATUS_NOTE, ""];
	out.push(...section("page", [reportText({ ...s.page, what: "status" })]));
	out.push(...section("phone", Array.isArray(s.phone) ? s.phone.map(([k, v]) => `${k}: ${v}`) : [`error: ${s.phone.error}`]));
	out.push(...section("device", [
		...(s.kind ? [`kind: ${s.kind.variant}`, `memory: ${s.kind.memoryMiB} MiB`] : []),
		...(s.device.read ? [
			`screen: ${screenText(s.device.screen, s.own)}`,
			`language: ${LANGUAGES.find((l) => l.tag === s.device.lang)?.label ?? s.device.lang}`,
			`time zone: ${zone}`,
			`location: ${loc.kind === "off" ? "Off" : loc.kind === "city" ? loc.city : `Custom ${loc.lat}, ${loc.lon}`}`,
		] : [DEVICE_UNREAD]),
		`network: ${NET_NAMES[s.device.net]}, ${NET_NOTES[s.device.net]}`,
		`lan: ${s.lan ?? "none"}`,
	]));
	out.push(...section("adb", [`allow: ${s.adb.allow ? "on" : "off"}`, `relay: ${RELAY[s.adb.relay]}`, `link: ${s.adb.link}`, `port: ${s.adb.port ?? adbPortOf(s.n)}`]));
	out.push(...section("agent", agentLines(s.agent ?? AGENT_NONE)));
	out.push(...section("app", s.app ? [`package: ${s.app.pkg}`, ...(s.app.label ? [`label: ${s.app.label}`] : [])] : ["none"]));
	return scrub(out.join("\n") + "\n" + fullLogText({ rows: s.rows, app: s.app, appLog: s.appLog, made: s.made }), s.phoneId);
}

const two = (n: number) => String(n).padStart(2, "0");
/** wasmdroid-status-[<the phone's name>-]<package, or phone>-YYYYMMDD-HHMMSS.txt (this computer's clock). */
export const statusName = (app: AppRef | null, made: Date, name?: string | null): string =>
	`wasmdroid-status-${name ? `${nameForFile(name)}-` : ""}${app ? app.pkg.replace(/[^\w.-]/g, "_") : "phone"}-${made.getFullYear()}${two(made.getMonth() + 1)}${two(made.getDate())}-${two(made.getHours())}${two(made.getMinutes())}${two(made.getSeconds())}.txt`;

export interface StatusApi {
	download(): Promise<void>;
	/** Resolves when no file is being made. */
	settled(): Promise<void>;
}

/** Download status: the click reads the phone once and its app's log once, saves one .txt, and starts nothing while one is made. */
export function statusDownload(o: {
	phone: () => number;
	vm: () => KernelHandle | null;
	facts: () => Promise<ReportFacts>;
	state: () => PhoneDebug;
	/** The tab's phone's AI state. */
	agent?: () => AgentUi;
	/** The running phone's kind and memory (StatusInput.kind). */
	kind?: () => StatusInput["kind"];
	/** Reads the phone's own screen, language, zone and location into the state. */
	device: () => Promise<void>;
	res: () => Res;
	recentLog: () => Promise<string | null>;
	save: (blob: Blob, name: string) => void;
	lan: () => string | null;
	phoneId?: () => string | null;
	name?: () => string | null;
	now?: () => Date;
	ms?: number;
}): StatusApi {
	let making: Promise<void> | null = null;
	const phoneOf = (pkg: string | null) => {
		const vm = o.vm();
		return vm ? readPhoneStatus(vm, { pkg, ...(o.ms !== undefined ? { ms: o.ms } : {}) }) : Promise.resolve({ error: "the phone is not running" });
	};
	async function make() {
		if (!o.state().device.read) await o.device().catch(() => {});
		let d = o.state();
		let appLog: string | null, phone: [string, string][] | { error: string };
		const log = o.recentLog().catch(() => null);
		// With the app under test known, its log and the phone read side by side; else the log's read finds it first.
		if (d.app) [appLog, phone] = await Promise.all([log, phoneOf(d.app.pkg)]);
		else {
			appLog = await log;
			phone = await phoneOf(o.state().app?.pkg ?? null);
		}
		d = o.state();
		const page = await o.facts();
		const made = (o.now ?? (() => new Date()))();
		const text = statusText({ made, page, phone, n: o.phone(), device: d.device, adb: d.adb, app: d.app, rows: d.crashes, appLog, lan: o.lan(), phoneId: o.phoneId?.() ?? null, own: RES[o.res()], ...(o.agent ? { agent: o.agent() } : {}), ...(o.kind ? { kind: o.kind() } : {}) });
		o.save(new Blob([text], { type: "text/plain" }), statusName(d.app, made, o.name?.() ?? null));
	}
	return {
		download() {
			if (making) return Promise.resolve();
			const run = make().finally(() => void (making = null));
			making = run.catch(() => {});
			return run;
		},
		settled: () => making ?? Promise.resolve(),
	};
}
