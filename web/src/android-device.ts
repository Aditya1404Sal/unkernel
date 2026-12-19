// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The Debug panel's device values: the screen's size and density, the language, the time zone and the location, set on the
// running phone as root through vm.exec and read back each time the Device tab shows. Network speed is android-net.ts's.
import type { KernelHandle } from "../../js/core/instance.ts";
import { ADB_LISTEN_SH } from "./android-adb.ts";
import { execWithin, firstLine } from "./android-manifest.ts";
import { LOCALE_DEX_B64 } from "./android-locale-dex.ts";
import type { AndroidVersion } from "./android-versions.ts";
import { PHONE_DEBUG_NONE, androidUi, netApi, phoneDebugOf, uiPhoneDebug, type DeviceUi, type DeviceWant } from "./android-ui.ts";
import { CITY_LABELS, DEVICE_CHANGING, DEVICE_NOT_KNOWN, DEVICE_REFUSED_LOCATION, DEVICE_REFUSED_SIZE, LANGUAGE_LABELS, ZONE_LABELS, deviceFailed } from "./wasmdroid-text.ts";
import { RES, type Res } from "./wasmdroid-visit.ts";

export type { DeviceWant } from "./android-ui.ts";

/** The screen presets (device pixels and dpi); "This phone" is the image's own (RES). */
export const SCREENS = { small: { w: 720, h: 1280, dpi: 320 }, large: { w: 1440, h: 3120, dpi: 560 }, tablet: { w: 1600, h: 2560, dpi: 320 } } as const;
export const LANGUAGES: readonly { tag: string; label: string }[] = Object.entries(LANGUAGE_LABELS).map(([tag, label]) => ({ tag, label }));
/** "auto": the page's own zone, applied at each start. */
export const ZONES: readonly { id: string; label: string }[] = Object.entries(ZONE_LABELS).map(([id, label]) => ({ id, label }));
const CITY_AT: Record<string, [number, number]> = {
	"Helsinki, Finland": [60.1699, 24.9384], "London, United Kingdom": [51.5074, -0.1278], "New York, United States": [40.7128, -74.006],
	"São Paulo, Brazil": [-23.5505, -46.6333], "Mumbai, India": [19.076, 72.8777], "Tokyo, Japan": [35.6762, 139.6503],
};
export const CITIES: readonly { name: string; lat: number; lon: number }[] = CITY_LABELS.map((name) => ({ name, lat: CITY_AT[name]![0], lon: CITY_AT[name]![1] }));
/** The phone's own record of what was picked, and of the zone "auto" applied last (persist props survive a saved phone). */
export const TZ_PROP = "persist.wasmdroid.tz", TZ_AUTO_PROP = "persist.wasmdroid.tzauto", LOC_PROP = "persist.wasmdroid.location";

const DEX_PATH = "/data/local/tmp/wd-locale.dex";
/** vm.exec's shell has no Android environment: app_process programs need this. */
export const ANDROID_ENV_SH = "while read -r e k v; do [ \"$e\" = export ] && export \"$k=$v\"; done < /data/system/environ/classpath; export ANDROID_DATA=/data ANDROID_ROOT=/system ANDROID_ART_ROOT=/apex/com.android.art ANDROID_I18N_ROOT=/apex/com.android.i18n ANDROID_TZDATA_ROOT=/apex/com.android.tzdata ANDROID_STORAGE=/storage";
const ZONE_OK = /^[A-Za-z0-9_+\-/]+$/;
const EXEC_MS = 30_000;

const whole = (n: unknown, lo: number, hi: number): n is number => typeof n === "number" && Number.isInteger(n) && n >= lo && n <= hi;
const degrees = (n: unknown, lim: number): n is number => typeof n === "number" && Number.isFinite(n) && Math.abs(n) <= lim && Number(n.toFixed(6)) === n;

/** Typed coordinates as numbers (NaN where not one): a comma decimal, a pair pasted in the first field, 6 decimals at most. */
export function typedPlace(lat: string, lon: string): { lat: number; lon: number } {
	const num = (s: string) => (/^-?\d+(?:[.,]\d+)?$/.test(s) ? Number(Number(s.replace(",", ".")).toFixed(6)) : Number.NaN);
	const t = lat.trim(), pair = /[.\s;]/.test(t) ? t.split(/\s*[,;\s]\s*/) : [t];
	return pair.length === 2 ? { lat: num(pair[0]!), lon: num(pair[1]!) } : { lat: num(t), lon: num(lon.trim()) };
}

/** The commands (one sh script) that bring the phone to `want`'s parts; or why a part is refused, with nothing sent. */
export function deviceScript(_v: AndroidVersion, want: Partial<DeviceWant>, _res: Res, pageZone: string): string | { refused: string } {
	const parts: string[] = [];
	const { screen, lang, tz, loc } = want;
	if (screen) {
		if (screen.preset === "this") parts.push("wm size reset && wm density reset");
		else if (screen.preset === "custom") {
			if (!whole(screen.w, 320, 3840) || !whole(screen.h, 320, 3840) || !whole(screen.dpi, 120, 800)) return { refused: DEVICE_REFUSED_SIZE };
			parts.push(`wm size ${screen.w}x${screen.h} && wm density ${screen.dpi}`);
		} else if (Object.hasOwn(SCREENS, screen.preset)) {
			const s = SCREENS[screen.preset];
			parts.push(`wm size ${s.w}x${s.h} && wm density ${s.dpi}`);
		} else return { refused: DEVICE_NOT_KNOWN };
	}
	if (lang !== undefined) {
		if (!Object.hasOwn(LANGUAGE_LABELS, lang)) return { refused: DEVICE_NOT_KNOWN };
		parts.push(`echo '${LOCALE_DEX_B64}' | base64 -d > ${DEX_PATH}; ${ANDROID_ENV_SH}; CLASSPATH=${DEX_PATH} app_process /system/bin LocaleSet ${lang}; r=$?; rm -f ${DEX_PATH}; [ $r = 0 ]`);
	}
	if (tz !== undefined) {
		if (!Object.hasOwn(ZONE_LABELS, tz)) return { refused: DEVICE_NOT_KNOWN };
		const id = tz === "auto" ? (ZONE_OK.test(pageZone) ? pageZone : "UTC") : tz;
		const keep = tz === "auto" ? `setprop ${TZ_PROP} '' && setprop ${TZ_AUTO_PROP} '${id}'` : `setprop ${TZ_PROP} '${tz}'`;
		parts.push(`cmd time_zone_detector suggest_manual_time_zone --zone_id ${id} && ${keep}`);
	}
	if (loc) {
		if (loc.kind === "off") parts.push(`cmd location providers remove-test-provider gps; setprop ${LOC_PROP} ''`);
		else {
			const at = loc.kind === "city" ? (Object.hasOwn(CITY_AT, loc.city) ? CITY_AT[loc.city] : null) : degrees(loc.lat, 90) && degrees(loc.lon, 180) ? [loc.lat, loc.lon] : null;
			if (!at) return { refused: loc.kind === "city" ? DEVICE_NOT_KNOWN : DEVICE_REFUSED_LOCATION };
			// add-test-provider fails when gps is there already (a city change): only it may.
			parts.push(`cmd location providers add-test-provider gps; cmd location providers set-test-provider-enabled gps true && cmd location providers set-test-provider-location gps --location ${at[0]},${at[1]} && setprop ${LOC_PROP} ${at[0]},${at[1]}`);
		}
	}
	return parts.map((p) => `{ ${p}; }`).join(" && ");
}

/** What the panel reads from the phone: the display's size and density, the language, the zones, the location. */
export const READ_DEVICE_SH = `wm size; wm density; echo "locale=$(getprop persist.sys.locale)"; echo "tz=$(getprop ${TZ_PROP})"; echo "zone=$(getprop persist.sys.timezone)"; echo "tzauto=$(getprop ${TZ_AUTO_PROP})"; echo "loc=$(getprop ${LOC_PROP})"`;
/**
 * What each start and restore runs: adbd's vsock-only address (so USB debugging in Developer options never opens TCP in
 * the phone), then the reads that choose the zone: the panel's pick, Android's zone, and the zone "auto" applied last.
 */
const START_ZONE_SH = `${ADB_LISTEN_SH}; echo "tz=$(getprop ${TZ_PROP})"; echo "zone=$(getprop persist.sys.timezone)"; echo "tzauto=$(getprop ${TZ_AUTO_PROP})"`;
const propOf = (out: string, k: string) => new RegExp(`^${k}=(.*)$`, "m").exec(out)?.[1]?.trim() ?? "";

/** `READ_DEVICE_SH`'s output as the picks it stands for (a size no preset has reads Custom). */
export function parseDevice(out: string, res: Res): DeviceWant {
	const num = (re: RegExp) => re.exec(out);
	const size = num(/Override size: (\d+)x(\d+)/);
	const dens = num(/Override density: (\d+)/);
	const own = RES[res];
	let screen: DeviceWant["screen"] = { preset: "this" };
	if (size || dens) {
		const w = size ? Number(size[1]) : own.width, h = size ? Number(size[2]) : own.height, dpi = dens ? Number(dens[1]) : own.dpi;
		const hit = (Object.keys(SCREENS) as (keyof typeof SCREENS)[]).find((k) => SCREENS[k].w === w && SCREENS[k].h === h && SCREENS[k].dpi === dpi);
		if (hit) screen = { preset: hit };
		else if (!(w === own.width && h === own.height && dpi === own.dpi)) screen = { preset: "custom", w, h, dpi };
	}
	const prop = (k: string) => propOf(out, k);
	const loc = /^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/.exec(prop("loc"));
	let loc_: DeviceWant["loc"] = { kind: "off" };
	if (loc) {
		const lat = Number(loc[1]), lon = Number(loc[2]);
		const city = CITIES.find((c) => c.lat === lat && c.lon === lon);
		loc_ = city ? { kind: "city", city: city.name } : { kind: "custom", lat, lon };
	}
	// The panel's pick while Android has it; "auto" while Android has the zone "auto" applied; else Android's own.
	const picked = prop("tz"), zone = prop("zone");
	const tz = picked && (!zone || zone === picked) ? picked : !zone || zone === prop("tzauto") ? "auto" : zone;
	return { screen, lang: prop("locale") || "en-US", tz, loc: loc_ };
}

export interface DeviceApi {
	/** A new machine is up: its picks are read again, and a phone with no picked zone gets this computer's. */
	ready(vm: KernelHandle): void;
	/** Reads the phone's values into the store. */
	read(): Promise<void>;
	/** Applies `want`'s parts, shown at once; the note says why not, and a failure reads the phone again. */
	set(want: Partial<DeviceWant>): Promise<void>;
	/** This phone, en-US, this computer's zone, no location, and the network Fast. */
	reset(): Promise<void>;
	/** Resolves once the picks asked for so far have run (a snapshot waits for them). */
	settled(): Promise<void>;
}

const RESET: DeviceWant = { screen: { preset: "this" }, lang: "en-US", tz: "auto", loc: { kind: "off" } };

/** The session of the tab's phone `phone()` on the machine `vm()` (null: none runs). */
export function deviceControl(o: { phone: () => number; vm: () => KernelHandle | null; version: AndroidVersion; res: () => Res; pageZone: () => string }): DeviceApi {
	let chain: Promise<unknown> = Promise.resolve();
	const queue = <T>(f: () => Promise<T>): Promise<T> => (chain = chain.then(f, f)) as Promise<T>;
	const patch = (p: Partial<DeviceUi>) => uiPhoneDebug(o.phone(), (d) => ({ device: { ...d.device, ...p } }));
	const note = (text: string | null) => patch({ note: text });

	async function sh(vm: KernelHandle, script: string) {
		const r = await execWithin(vm, EXEC_MS, "sh", ["-c", script]);
		return r.exitCode === 0 ? "" : r.stderr.trim() || r.stdout.trim() || `exit ${r.exitCode}`;
	}

	/** Reads the phone into the store; the note becomes `keep` (a failure's), else clears. */
	async function readNow(keep: string | null = null) {
		const vm = o.vm();
		if (!vm) return;
		try {
			const r = await execWithin(vm, EXEC_MS, "sh", ["-c", READ_DEVICE_SH]);
			// Without wm's answer the read failed (the script's status is the last echo's).
			if (/^Physical size:/m.test(r.stdout)) patch({ ...parseDevice(r.stdout, o.res()), read: true, note: keep });
		} catch (e) {
			note(keep ?? deviceFailed(firstLine(e)));
		}
	}

	function set(want: Partial<DeviceWant>): Promise<void> {
		const script = deviceScript(o.version, want, o.res(), o.pageZone());
		if (typeof script !== "string") return Promise.resolve(note(script.refused));
		if (!script || !o.vm()) return Promise.resolve();
		const now = phoneDebugOf(androidUi.get(), o.phone()).device;
		const was = Object.fromEntries(Object.keys(want).map((k) => [k, now[k as keyof DeviceWant]])) as Partial<DeviceWant>;
		patch({ ...want, note: DEVICE_CHANGING });
		return queue(async () => {
			const vm = o.vm();
			if (!vm) return patch({ ...was, note: null });
			let why: string;
			try {
				why = await sh(vm, script);
			} catch (e) {
				why = firstLine(e);
			}
			if (!why) return patch({ ...want, note: null });
			// A part may have run before the one that failed: the panel shows what the phone has.
			const failed = deviceFailed(firstLine(why));
			patch({ ...was, note: failed });
			await readNow(failed);
		});
	}

	async function startNow(vm: KernelHandle) {
		try {
			const r = await execWithin(vm, EXEC_MS, "sh", ["-c", START_ZONE_SH]);
			const zone = propOf(r.stdout, "zone");
			// This computer's zone replaces only none, GMT (a new phone's) or the one it put there: a zone set in Settings stays.
			if (r.exitCode === 0 && !propOf(r.stdout, "tz") && (!zone || zone === "GMT" || zone === propOf(r.stdout, "tzauto"))) {
				await sh(vm, deviceScript(o.version, { tz: "auto" }, o.res(), o.pageZone()) as string);
			}
		} catch { /* the picks are read when the panel opens */ }
	}

	return {
		ready(vm) {
			const { net } = phoneDebugOf(androidUi.get(), o.phone()).device;
			uiPhoneDebug(o.phone(), () => ({ device: { ...PHONE_DEBUG_NONE.device, net } }));
			void queue(() => startNow(vm));
		},
		read: () => queue(() => readNow()),
		set,
		async reset() {
			await set(RESET);
			await netApi()?.set("fast");
		},
		settled: () => chain.then(() => {}, () => {}),
	};
}
