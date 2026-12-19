// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the Debug panel's device values (src/android-device.ts) without a DOM or a kernel, against a fake machine
// that records the commands it runs: the scripts per Android version, what is refused, reading the phone back, a new
// machine's start, Reset, and the language helper's dex. Also, from the sources as text: how the pane and android.ts use it.
//
//   node --test web/test/android-device.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import type { KernelHandle } from "../../js/core/instance.ts";
import type { WorkerKernel } from "../../js/core/worker-host.ts";
import {
	CITIES, LANGUAGES, LOC_PROP, READ_DEVICE_SH, SCREENS, TZ_PROP, ZONES, deviceControl, deviceScript, parseDevice,
} from "../src/android-device.ts";
import { LOCALE_DEX_B64, LOCALE_DEX_SHA256 } from "../src/android-locale-dex.ts";
import { netControl } from "../src/android-net.ts";
import { PHONE_DEBUG_NONE, androidUi, phoneDebugOf, setNetApi, type DebugUi } from "../src/android-ui.ts";
import { ANDROID_VERSIONS } from "../src/android-versions.ts";

const DEBUG_START: DebugUi = { open: false, tab: "crashes", phone: 0, phones: { 0: PHONE_DEBUG_NONE } };
const dev = () => phoneDebugOf(androidUi.get()).device;
test.beforeEach(() => {
	androidUi.set({ debug: DEBUG_START });
	setNetApi(null);
});

/** A machine that records the sh -c scripts; `props` answers getprop TZ_PROP, `read` the panel's read. */
function fakeVm() {
	const events: string[] = [];
	const h = {
		events, exitCode: 0, tzProp: "", read: "",
		vm: {
			netShape: (s: unknown) => void events.push(`shape ${s === null ? "none" : "set"}`),
			exec: async (_f: string, args: string[]) => {
				const script = args[1]!;
				events.push(script);
				const stdout = script === READ_DEVICE_SH ? h.read : script.startsWith("getprop") ? h.tzProp : "";
				return { exitCode: h.exitCode, stdout, stderr: h.exitCode ? "boom" : "" };
			},
		},
	};
	return h;
}
const session = (h: ReturnType<typeof fakeVm>, zone = "Asia/Tokyo") =>
	deviceControl({ phone: () => 0, vm: () => h.vm as unknown as KernelHandle, version: "17", res: () => "1080", pageZone: () => zone });
const script = (want: Parameters<typeof deviceScript>[1], zone = "Europe/Paris") => deviceScript("17", want, "1080", zone);

test("deviceScript: each preset's wm size and density, and This phone resets them", () => {
	for (const k of ["small", "large", "tablet"] as const) {
		const s = SCREENS[k];
		assert.equal(script({ screen: { preset: k } }), `{ wm size ${s.w}x${s.h}; wm density ${s.dpi}; }`);
	}
	assert.deepEqual(SCREENS, { small: { w: 720, h: 1280, dpi: 320 }, large: { w: 1440, h: 3120, dpi: 560 }, tablet: { w: 1600, h: 2560, dpi: 320 } });
	assert.equal(script({ screen: { preset: "this" } }), "{ wm size reset; wm density reset; }");
	assert.equal(script({ screen: { preset: "custom", w: 1000, h: 2000, dpi: 400 } }), "{ wm size 1000x2000; wm density 400; }");
	assert.equal(script({ screen: { preset: "custom", w: 320, h: 3840, dpi: 800 } }), "{ wm size 320x3840; wm density 800; }");
});

test("deviceScript: the locale, zone and test location commands per version (rows C1-C4)", () => {
	const dex = `echo '${LOCALE_DEX_B64}' | base64 -d > /data/local/tmp/wd-locale.dex; while read -r e k v; do [ "$e" = export ] && export "$k=$v"; done < /data/system/environ/classpath; export ANDROID_DATA=/data ANDROID_ROOT=/system ANDROID_ART_ROOT=/apex/com.android.art ANDROID_I18N_ROOT=/apex/com.android.i18n ANDROID_TZDATA_ROOT=/apex/com.android.tzdata ANDROID_STORAGE=/storage; CLASSPATH=/data/local/tmp/wd-locale.dex app_process /system/bin LocaleSet de-DE; r=$?; rm -f /data/local/tmp/wd-locale.dex; [ $r = 0 ]`;
	for (const v of ANDROID_VERSIONS) {
		const s = (want: Parameters<typeof deviceScript>[1], zone = "Europe/Paris") => deviceScript(v, want, "1080", zone);
		assert.equal(s({ lang: "de-DE" }), `{ ${dex}; }`, `language on ${v}`);
		assert.equal(s({ tz: "Europe/Helsinki" }), `{ setprop ${TZ_PROP} 'Europe/Helsinki'; cmd time_zone_detector suggest_manual_time_zone --zone_id Europe/Helsinki; }`);
		assert.equal(s({ tz: "auto" }), `{ setprop ${TZ_PROP} ''; cmd time_zone_detector suggest_manual_time_zone --zone_id Europe/Paris; }`, "auto applies the page's zone and clears the pick");
		assert.equal(
			s({ loc: { kind: "city", city: "Helsinki, Finland" } }),
			`{ cmd location providers add-test-provider gps; cmd location providers set-test-provider-enabled gps true; cmd location providers set-test-provider-location gps --location 60.1699,24.9384; setprop ${LOC_PROP} 60.1699,24.9384; }`,
		);
		assert.match(s({ loc: { kind: "custom", lat: -33.5, lon: 151.123456 } }) as string, /--location -33\.5,151\.123456; setprop persist\.wasmdroid\.location -33\.5,151\.123456;/);
		assert.equal(s({ loc: { kind: "off" } }), `{ cmd location providers remove-test-provider gps; setprop ${LOC_PROP} ''; }`);
	}
	assert.equal(TZ_PROP, "persist.wasmdroid.tz");
	assert.equal(LOC_PROP, "persist.wasmdroid.location");
	assert.match(script({ screen: { preset: "small" }, lang: "en-US" }) as string, /^\{ wm size 720x1280; wm density 320; \} && \{ echo /, "parts run in order and stop at a failure");
	assert.equal(script({ tz: "auto" }, "no spaces; rm"), `{ setprop ${TZ_PROP} ''; cmd time_zone_detector suggest_manual_time_zone --zone_id UTC; }`, "an odd page zone falls back to UTC");
	assert.deepEqual(LANGUAGES.map((l) => l.tag), ["en-US", "en-GB", "de-DE", "es-ES", "fr-FR", "hi-IN", "ja-JP", "ar-EG"]);
	assert.deepEqual(ZONES.map((z) => z.id), ["auto", "UTC", "Europe/Helsinki", "America/New_York", "Asia/Kolkata", "Asia/Tokyo"]);
	assert.equal(CITIES.length, 6);
});

test("deviceScript: custom values out of range or not numbers are refused and send nothing", async () => {
	const SIZE = "Give whole numbers: width and height from 320 to 3840 px, density from 120 to 800 dpi.";
	const LOC = "Give a latitude from −90 to 90 and a longitude from −180 to 180.";
	const size = (w: unknown, h: unknown, dpi: unknown) => ({ screen: { preset: "custom", w, h, dpi } }) as unknown as Parameters<typeof deviceScript>[1];
	for (const bad of [size(0, 1920, 420), size(99999, 1920, 420), size("12a", 1920, 420), size("1;reboot", 1920, 420), size(1080, 319, 420), size(1080, 1920, 119), size(1080, 1920, 801), size(1080.5, 1920, 420), size(1080, 1920, Number.NaN)]) {
		assert.deepEqual(script(bad), { refused: SIZE });
	}
	const at = (lat: unknown, lon: unknown) => ({ loc: { kind: "custom", lat, lon } }) as unknown as Parameters<typeof deviceScript>[1];
	for (const bad of [at(91, 0), at(0, -181), at(-90.5, 0), at("1;reboot", 0), at(1.1234567, 0), at(0, Number.NaN)]) {
		assert.deepEqual(script(bad), { refused: LOC });
	}
	assert.equal(typeof script(at(90, -180)), "string");
	// Nothing reaches the machine, and the note says why.
	const h = fakeVm(), d = session(h);
	await d.set(size("1;reboot", 1920, 420));
	assert.deepEqual(h.events, []);
	assert.equal(dev().note, SIZE);
	await d.set(at(91, 0));
	assert.equal(dev().note, LOC);
	assert.deepEqual(dev().screen, { preset: "this" });
	assert.deepEqual(script({ lang: "xx; reboot" } as never), { refused: "The panel does not know that choice." });
});

test("parseDevice: wm and the props read back to the presets; an odd size reads Custom", () => {
	const out = (size: string, dens: string, locale = "", tz = "", loc = "") =>
		`Physical size: 1080x1920\n${size ? `Override size: ${size}\n` : ""}Physical density: 480\n${dens ? `Override density: ${dens}\n` : ""}locale=${locale}\ntz=${tz}\nloc=${loc}\n`;
	assert.deepEqual(parseDevice(out("", ""), "1080"), { screen: { preset: "this" }, lang: "en-US", tz: "auto", loc: { kind: "off" } });
	assert.deepEqual(parseDevice(out("720x1280", "320"), "1080").screen, { preset: "small" });
	assert.deepEqual(parseDevice(out("1440x3120", "560"), "1080").screen, { preset: "large" });
	assert.deepEqual(parseDevice(out("1600x2560", "320"), "1080").screen, { preset: "tablet" });
	assert.deepEqual(parseDevice(out("1000x2000", "400"), "1080").screen, { preset: "custom", w: 1000, h: 2000, dpi: 400 });
	assert.deepEqual(parseDevice(out("", "320"), "1080").screen, { preset: "custom", w: 1080, h: 1920, dpi: 320 }, "only the density moved");
	assert.deepEqual(parseDevice(out("1080x1920", "480"), "1080").screen, { preset: "this" });
	const p = parseDevice(out("", "", "de-DE", "Asia/Tokyo", "60.1699,24.9384"), "1080");
	assert.deepEqual([p.lang, p.tz, p.loc], ["de-DE", "Asia/Tokyo", { kind: "city", city: "Helsinki, Finland" }]);
	assert.deepEqual(parseDevice(out("", "", "", "", "-33.5,151.2"), "1080").loc, { kind: "custom", lat: -33.5, lon: 151.2 });
});

test("device: the panel reads the phone's values when it opens", async () => {
	const h = fakeVm(), d = session(h);
	h.read = "Physical size: 1080x1920\nOverride size: 720x1280\nPhysical density: 480\nOverride density: 320\nlocale=ja-JP\ntz=Asia/Kolkata\nloc=60.1699,24.9384\n";
	assert.equal(dev().read, false);
	await d.read();
	assert.deepEqual(h.events, [READ_DEVICE_SH]);
	assert.deepEqual([dev().screen, dev().lang, dev().tz, dev().loc, dev().read], [{ preset: "small" }, "ja-JP", "Asia/Kolkata", { kind: "city", city: "Helsinki, Finland" }, true]);
	const pane = readFileSync(new URL("../src/components/android/DevicePane.tsx", import.meta.url), "utf8");
	assert.match(pane, /if \(!dev\.read\) void deviceApi\(\)\?\.read\(\);/);
});

test("device: a set applies its script and the store takes the picks", async () => {
	const h = fakeVm(), d = session(h);
	await d.set({ tz: "Asia/Tokyo", screen: { preset: "tablet" } });
	assert.equal(h.events.length, 1);
	assert.deepEqual([dev().tz, dev().screen, dev().note], ["Asia/Tokyo", { preset: "tablet" }, null]);
	h.exitCode = 1;
	await d.set({ lang: "fr-FR" });
	assert.equal(dev().lang, "en-US", "a failed command changes nothing");
	assert.match(dev().note ?? "", /boom/);
});

test("device: Reset puts all five back and the network to Fast", async () => {
	const h = fakeVm(), d = session(h);
	const net = netControl({ phone: () => 0, vm: () => h.vm as unknown as WorkerKernel });
	setNetApi(net);
	await d.set({ screen: { preset: "large" }, lang: "de-DE", tz: "Asia/Tokyo", loc: { kind: "custom", lat: 1, lon: 2 } });
	await net.set("slow");
	h.events.length = 0;
	await d.reset();
	assert.deepEqual([dev().screen, dev().lang, dev().tz, dev().loc, dev().net], [{ preset: "this" }, "en-US", "auto", { kind: "off" }, "fast"]);
	const run = h.events[0]!;
	assert.match(run, /^\{ wm size reset; wm density reset; \} && \{ echo .*LocaleSet en-US/);
	assert.match(run, new RegExp(`setprop ${TZ_PROP} ''; cmd time_zone_detector suggest_manual_time_zone --zone_id Asia/Tokyo; \\} && \\{ cmd location providers remove-test-provider gps; setprop ${LOC_PROP} ''; \\}$`));
	assert.equal(h.events.at(-1), "shape none");
});

test("device: a phone without a picked zone gets this computer's zone at start; a picked zone stays", async () => {
	const h = fakeVm(), d = session(h, "America/New_York");
	d.ready(h.vm as unknown as KernelHandle);
	await d.read();
	assert.equal(h.events[0], `getprop ${TZ_PROP}`);
	assert.equal(h.events[1], `{ setprop ${TZ_PROP} ''; cmd time_zone_detector suggest_manual_time_zone --zone_id America/New_York; }`);
	const kept = fakeVm();
	kept.tzProp = "Asia/Kolkata\n";
	const d2 = session(kept);
	d2.ready(kept.vm as unknown as KernelHandle);
	await d2.read();
	assert.deepEqual(kept.events.slice(0, 1), [`getprop ${TZ_PROP}`]);
	assert.ok(!kept.events.some((e) => e.includes("suggest_manual_time_zone")), "no zone command");
});

test("device: a new machine resets the shown picks and keeps the network's", async () => {
	const h = fakeVm(), d = session(h);
	h.tzProp = "UTC";
	await d.set({ lang: "de-DE" });
	assert.equal(dev().lang, "de-DE");
	d.ready(h.vm as unknown as KernelHandle);
	assert.deepEqual([dev().lang, dev().read], ["en-US", false]);
});

test("device: the language helper's dex is the one its checksum names", () => {
	const dex = Buffer.from(LOCALE_DEX_B64, "base64");
	assert.equal(createHash("sha256").update(dex).digest("hex"), LOCALE_DEX_SHA256);
	assert.equal(dex.subarray(0, 3).toString(), "dex");
});

test("android.ts wires the device session beside the network's, and a new machine starts at Fast", () => {
	const src = readFileSync(new URL("../src/android.ts", import.meta.url), "utf8");
	assert.match(src, /const deviceSession = deviceControl\(\{ phone: \(\) => androidUi\.get\(\)\.debug\.phone, vm: \(\) => netVm,/);
	assert.match(src, /setDeviceApi\(deviceSession\);/);
	assert.match(src, /netVm = vm;\n\tnetSession\.ready\(\);/);
	assert.equal(src.split("deviceSession.ready(vm)").length - 1, 2, "a boot's and a restore's start");
});
