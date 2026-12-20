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
import type { AdbUi, AppRef, CrashRow, DeviceUi, PhoneDebug } from "./android-ui.ts";
import { nameForFile } from "./phone-names.ts";
import { reportText, type ReportFacts } from "./wasmdroid-report.ts";
import { NET_NAMES, NET_NOTES, SCREEN_NAMES, SCREEN_SIZE } from "./wasmdroid-text.ts";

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
}

/** A phone's own store (kwdisk:<name>-<version>-<id>) and a bare phone id (16 hex digits) never go into the file. */
const STORE = /kwdisk:[^\s"'`),;]*/g, PHONE_ID = /(?<![0-9a-fA-F])[0-9a-f]{16}(?![0-9a-fA-F])/g;
const OWN_STORE = "the phone's own store";
const scrub = (s: string) => s.replace(STORE, OWN_STORE).replace(PHONE_ID, OWN_STORE);

const section = (name: string, lines: string[]) => [`[${name}]`, ...lines, ""];
const screenText = (s: DeviceUi["screen"]): string => {
	if (s.preset === "custom") return `Custom, ${SCREEN_SIZE(s.w, s.h, s.dpi)}`;
	if (s.preset === "this") return SCREEN_NAMES.this;
	const p = SCREENS[s.preset];
	return `${SCREEN_NAMES[s.preset]}, ${SCREEN_SIZE(p.w, p.h, p.dpi)}`;
};
const RELAY: Record<AdbUi["relay"], string> = { unknown: "not looked for", checking: "looking", running: "running", old: "an older version", none: "not found" };

/** The file's text: its header, then [page], [phone], [device], [adb] and [app], then the full log. */
export function statusText(s: StatusInput): string {
	const zoneLabel = ZONES.find((z) => z.id === s.device.tz)?.label ?? s.device.tz;
	const zone = s.device.tz === "auto" ? `${zoneLabel} (${s.zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone})` : zoneLabel;
	const loc = s.device.loc;
	const out = [`wasmdroid status, made ${s.made.toISOString()}`, "No IDs, keys or internet addresses are in this file.", ""];
	out.push(...section("page", [reportText({ ...s.page, what: "status" })]));
	out.push(...section("phone", Array.isArray(s.phone) ? s.phone.map(([k, v]) => `${k}: ${v}`) : [`error: ${s.phone.error}`]));
	out.push(...section("device", [
		`screen: ${screenText(s.device.screen)}`,
		`language: ${LANGUAGES.find((l) => l.tag === s.device.lang)?.label ?? s.device.lang}`,
		`time zone: ${zone}`,
		`location: ${loc.kind === "off" ? "Off" : loc.kind === "city" ? loc.city : `Custom ${loc.lat}, ${loc.lon}`}`,
		`network: ${NET_NAMES[s.device.net]}, ${NET_NOTES[s.device.net]}`,
		`lan: ${s.lan ?? "none"}`,
	]));
	out.push(...section("adb", [`allow: ${s.adb.allow ? "on" : "off"}`, `relay: ${RELAY[s.adb.relay]}`, `link: ${s.adb.link}`, `port: ${s.adb.port ?? adbPortOf(s.n)}`]));
	out.push(...section("app", s.app ? [`package: ${s.app.pkg}`, ...(s.app.label ? [`label: ${s.app.label}`] : [])] : ["none"]));
	return scrub(out.join("\n") + "\n" + fullLogText({ rows: s.rows, app: s.app, appLog: s.appLog, made: s.made }));
}

const two = (n: number) => String(n).padStart(2, "0");
/** wasmdroid-status-[<the phone's name>-]<package, or phone>-YYYYMMDD-HHMMSS.txt (this computer's clock). */
export const statusName = (app: AppRef | null, made: Date, name?: string | null): string =>
	`wasmdroid-status-${name ? `${nameForFile(name)}-` : ""}${app ? app.pkg.replace(/[^\w.-]/g, "_") : "phone"}-${made.getFullYear()}${two(made.getMonth() + 1)}${two(made.getDate())}-${two(made.getHours())}${two(made.getMinutes())}${two(made.getSeconds())}.txt`;

export interface StatusApi { download(): Promise<void> }

/** Download status: the click reads the phone once and its app's log once, saves one .txt, and starts nothing while one is made. */
export function statusDownload(o: {
	phone: () => number;
	vm: () => KernelHandle | null;
	facts: () => Promise<ReportFacts>;
	state: () => PhoneDebug;
	recentLog: () => Promise<string | null>;
	save: (blob: Blob, name: string) => void;
	lan: () => string | null;
	name?: () => string | null;
	now?: () => Date;
	ms?: number;
}): StatusApi {
	let busy = false;
	return {
		async download() {
			if (busy) return;
			busy = true;
			try {
				const appLog = await o.recentLog().catch(() => null);
				const d = o.state();
				const vm = o.vm();
				const [page, phone] = await Promise.all([
					o.facts(),
					vm ? readPhoneStatus(vm, { pkg: d.app?.pkg ?? null, ...(o.ms !== undefined ? { ms: o.ms } : {}) }) : { error: "the phone is not running" },
				]);
				const made = (o.now ?? (() => new Date()))();
				const text = statusText({ made, page, phone, n: o.phone(), device: d.device, adb: d.adb, app: d.app, rows: d.crashes, appLog, lan: o.lan() });
				o.save(new Blob([text], { type: "text/plain" }), statusName(d.app, made, o.name?.() ?? null));
			} finally {
				busy = false;
			}
		},
	};
}
