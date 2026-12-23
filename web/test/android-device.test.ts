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
import * as device from "../src/android-device.ts";
import {
	CITIES, DEFAULT_CITY, LANGUAGES, placeCommit, LOC_PROP, READ_DEVICE_SH, SCREENS, TZ_PROP, ZONES, deviceControl, deviceScript, parseDevice, phoneRes,
} from "../src/android-device.ts";
import { DEVICE_NOT_KNOWN, SCREEN_NAMES, SCREEN_SIZE } from "../src/wasmdroid-text.ts";
import { RES } from "../src/wasmdroid-visit.ts";
import { TZ_PLACES } from "../src/tz-catalog.ts";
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

/** The newer exports (looked up, so an older module fails the tests that use them, not the file). */
const TZ_AUTO_PROP = (device as Record<string, unknown>).TZ_AUTO_PROP as string;
const typedPlace = (device as Record<string, unknown>).typedPlace as (lat: string, lon: string) => { lat: number; lon: number };

/**
 * A machine that records the sh -c scripts: `start` answers a start's zone read, `read` the panel's read; `fails` picks
 * the scripts that fail (all while `exitCode` is set), with `stderr`; `hold` keeps every command running until it settles.
 */
function fakeVm() {
	const events: string[] = [];
	const h = {
		events, exitCode: 0, tzProp: "", start: "", read: "", stderr: "boom",
		fails: (_script: string) => false,
		hold: null as Promise<void> | null,
		vm: {
			netShape: (s: unknown) => void events.push(`shape ${s === null ? "none" : "set"}`),
			exec: async (_f: string, args: string[]) => {
				const script = args[1]!;
				events.push(script);
				if (h.hold) await h.hold;
				const stdout = script === READ_DEVICE_SH ? h.read : script.startsWith("getprop") ? h.tzProp : script.includes("persist.sys.timezone") ? h.start : "";
				const exitCode = h.exitCode || (h.fails(script) ? 1 : 0);
				return { exitCode, stdout, stderr: exitCode ? h.stderr : "" };
			},
		},
	};
	return h;
}
/** A hold a test lets go of. */
const holdOn = (h: ReturnType<typeof fakeVm>) => {
	let go!: () => void;
	h.hold = new Promise<void>((r) => (go = r));
	return () => {
		h.hold = null;
		go();
	};
};
const PHONE_READ = (more = "") => `Physical size: 1080x1920\nPhysical density: 480\n${more}locale=\ntz=\nzone=GMT\ntzauto=\nloc=\n`;
const session = (h: ReturnType<typeof fakeVm>, zone = "Asia/Tokyo") =>
	deviceControl({ phone: () => 0, vm: () => h.vm as unknown as KernelHandle, version: "17", res: () => "1080", pageZone: () => zone });
const script = (want: Parameters<typeof deviceScript>[1], zone = "Europe/Paris") => deviceScript("17", want, "1080", zone);

test("deviceScript: each preset's wm size and density, and This phone resets them", () => {
	for (const k of ["small", "large", "tablet"] as const) {
		const s = SCREENS[k];
		assert.equal(script({ screen: { preset: k } }), `{ wm size ${s.w}x${s.h} && wm density ${s.dpi}; }`);
	}
	assert.deepEqual(SCREENS, { small: { w: 720, h: 1280, dpi: 320 }, large: { w: 1440, h: 3120, dpi: 560 }, tablet: { w: 1600, h: 2560, dpi: 320 } });
	assert.equal(script({ screen: { preset: "this" } }), "{ wm size reset && wm density reset; }");
	assert.equal(script({ screen: { preset: "custom", w: 1000, h: 2000, dpi: 400 } }), "{ wm size 1000x2000 && wm density 400; }");
	assert.equal(script({ screen: { preset: "custom", w: 320, h: 3840, dpi: 800 } }), "{ wm size 320x3840 && wm density 800; }");
});

test("deviceScript: the locale, zone and test location commands per version (rows C1-C4)", () => {
	const dex = `echo '${LOCALE_DEX_B64}' | base64 -d > /data/local/tmp/wd-locale.dex; while read -r e k v; do [ "$e" = export ] && export "$k=$v"; done < /data/system/environ/classpath; export ANDROID_DATA=/data ANDROID_ROOT=/system ANDROID_ART_ROOT=/apex/com.android.art ANDROID_I18N_ROOT=/apex/com.android.i18n ANDROID_TZDATA_ROOT=/apex/com.android.tzdata ANDROID_STORAGE=/storage; CLASSPATH=/data/local/tmp/wd-locale.dex app_process /system/bin LocaleSet de-DE; r=$?; rm -f /data/local/tmp/wd-locale.dex; [ $r = 0 ]`;
	for (const v of ANDROID_VERSIONS) {
		const s = (want: Parameters<typeof deviceScript>[1], zone = "Europe/Paris") => deviceScript(v, want, "1080", zone);
		assert.equal(s({ lang: "de-DE" }), `{ ${dex}; }`, `language on ${v}`);
		assert.equal(s({ tz: "Europe/Helsinki" }), `{ cmd time_zone_detector suggest_manual_time_zone --zone_id Europe/Helsinki && setprop ${TZ_PROP} 'Europe/Helsinki'; }`);
		assert.equal(
			s({ tz: "auto" }),
			`{ cmd time_zone_detector suggest_manual_time_zone --zone_id Europe/Paris && setprop ${TZ_PROP} '' && setprop ${TZ_AUTO_PROP} 'Europe/Paris'; }`,
			"auto applies the page's zone, clears the pick and records the zone it applied",
		);
		assert.equal(
			s({ loc: { kind: "city", city: "Helsinki, Finland" } }),
			`{ cmd location providers add-test-provider gps; cmd location providers set-test-provider-enabled gps true && cmd location providers set-test-provider-location gps --location 60.1699,24.9384 && setprop ${LOC_PROP} 60.1699,24.9384; }`,
			"only add-test-provider may fail (a city change finds gps there)",
		);
		assert.match(s({ loc: { kind: "custom", lat: -33.5, lon: 151.123456 } }) as string, /--location -33\.5,151\.123456 && setprop persist\.wasmdroid\.location -33\.5,151\.123456;/);
		assert.equal(s({ loc: { kind: "off" } }), `{ cmd location providers remove-test-provider gps; setprop ${LOC_PROP} ''; }`);
	}
	assert.equal(TZ_PROP, "persist.wasmdroid.tz");
	assert.equal(LOC_PROP, "persist.wasmdroid.location");
	assert.equal(TZ_AUTO_PROP, "persist.wasmdroid.tzauto");
	assert.match(script({ screen: { preset: "small" }, lang: "en-US" }) as string, /^\{ wm size 720x1280 && wm density 320; \} && \{ echo /, "parts run in order and stop at a failure");
	assert.equal(
		script({ tz: "auto" }, "no spaces; rm"),
		`{ cmd time_zone_detector suggest_manual_time_zone --zone_id UTC && setprop ${TZ_PROP} '' && setprop ${TZ_AUTO_PROP} 'UTC'; }`,
		"an odd page zone falls back to UTC",
	);
	assert.deepEqual(LANGUAGES.map((l) => l.tag), ["en-US", "en-GB", "de-DE", "es-ES", "fr-FR", "hi-IN", "ja-JP", "ar-EG"]);
});

test("ZONES: auto and UTC, then every zone.tab zone but the skipped one, each labelled city, country and offset", () => {
	assert.deepEqual(ZONES.slice(0, 2).map((z) => z.id), ["auto", "UTC"]);
	assert.equal(new Set(TZ_PLACES.map((p) => p[0])).size, TZ_PLACES.length, "no zone twice");
	for (const [zone, cc, lat, lon] of TZ_PLACES) assert.ok(/^[A-Z]{2}$/.test(cc) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && zone.length > 0, zone);
	assert.deepEqual(TZ_PLACES.find((p) => p[0] === "Asia/Kolkata"), ["Asia/Kolkata", "IN", 22.5333, 88.3667]);
	assert.equal(ZONES.length, TZ_PLACES.length + 2);
	assert.equal(ZONES.find((z) => z.id === "Asia/Kolkata")?.label, "Kolkata, India (UTC+5:30)");
	assert.match(ZONES.find((z) => z.id === "America/Argentina/Buenos_Aires")!.label, /^Buenos Aires, Argentina \(UTC\u22123\)$/);
	assert.equal(ZONES.find((z) => z.id === "Africa/Abidjan")?.label, "Abidjan, Côte d’Ivoire (UTC+0)");
	assert.ok(!ZONES.some((z) => z.id === "America/Coyhaique"));
	const ok = /^[A-Za-z0-9_+\-/]+$/;
	for (const z of ZONES) assert.ok(ok.test(z.id), z.id);
	assert.equal(new Set(ZONES.map((z) => z.label)).size, ZONES.length, "labels are unique");
	assert.equal(new Set(ZONES.map((z) => z.id)).size, ZONES.length);
});

test("CITIES: the six first with their coordinates, then one place per zone", () => {
	const six: [string, number, number][] = [["Helsinki, Finland", 60.1699, 24.9384], ["London, United Kingdom", 51.5074, -0.1278], ["New York, United States", 40.7128, -74.006], ["São Paulo, Brazil", -23.5505, -46.6333], ["Mumbai, India", 19.076, 72.8777], ["Tokyo, Japan", 35.6762, 139.6503]];
	assert.deepEqual(CITIES.slice(0, 6).map((c) => [c.name, c.lat, c.lon]), six);
	assert.equal(DEFAULT_CITY, "Helsinki, Finland");
	assert.ok(CITIES.some((c) => c.name === "Buenos Aires, Argentina"));
	assert.equal(new Set(CITIES.map((c) => c.name)).size, CITIES.length, "names are unique");
	assert.ok(!CITIES.some((c) => c.name === "Sao Paulo, Brazil"));
	for (const c of CITIES) assert.ok(Math.abs(c.lat) <= 90 && Math.abs(c.lon) <= 180, c.name);
	assert.ok(CITIES.length > 400);
});

test("deviceScript: any listed zone and city are accepted, others refused", () => {
	assert.equal(script({ tz: "America/Argentina/Buenos_Aires" }, "UTC"), `{ cmd time_zone_detector suggest_manual_time_zone --zone_id America/Argentina/Buenos_Aires && setprop ${TZ_PROP} 'America/Argentina/Buenos_Aires'; }`);
	assert.match(script({ loc: { kind: "city", city: "Buenos Aires, Argentina" } }) as string, /set-test-provider-location gps --location -34\.6/);
	assert.deepEqual(script({ tz: "Mars/Base" }), { refused: DEVICE_NOT_KNOWN });
	assert.deepEqual(script({ loc: { kind: "city", city: "Nowhere, Mars" } }), { refused: DEVICE_NOT_KNOWN });
});

test("tz-catalog generator: converts coordinates, sorts, skips and renders", async () => {
	// @ts-expect-error a plain .mjs script, no declarations
	const { places, render } = (await import("../scripts/tz-catalog.mjs")) as { places: (t: string) => unknown[]; render: (r: unknown[], v: string) => string };
	const tab = "# comment\nZZ\t+4045-07400\tZ/Beta\twith comment\nAA\t-123456+0301530\tA/Alpha_One\nCL\t-4534-07204\tAmerica/Coyhaique\tAysen\n";
	const rows = places(tab);
	assert.deepEqual(rows, [["A/Alpha_One", "AA", -12.5822, 30.2583], ["Z/Beta", "ZZ", 40.75, -74]]);
	assert.throws(() => places("XX\tnot-coords\tA/B\n"));
	const out = render(rows, "2026f");
	assert.match(out, /^\/\/ SPDX-License-Identifier: MIT\n\/\/ Copyright \(C\) 2026 Aditya Salunkhe\n\/\/ Generated by web\/scripts\/tz-catalog\.mjs from tzdata 2026f zone\.tab \(public domain\); do not edit\.\n/);
	assert.ok(out.includes('\t["A/Alpha_One", "AA", -12.5822, 30.2583],\n\t["Z/Beta", "ZZ", 40.75, -74],\n];'));
});

test("placeCommit: an exact label other than the current pick is sent, anything else is not", () => {
	const labels = ["Same as this computer", "Kolkata, India (UTC+5:30)", "Tokyo, Japan (UTC+9)"];
	assert.equal(placeCommit(labels, labels[0]!, "Tokyo, Japan (UTC+9)"), "Tokyo, Japan (UTC+9)");
	assert.equal(placeCommit(labels, labels[0]!, "Tokyo"), null);
	assert.equal(placeCommit(labels, labels[0]!, "tokyo, japan (utc+9)"), null);
	assert.equal(placeCommit(labels, labels[0]!, ""), null);
	assert.equal(placeCommit(labels, labels[2]!, "Tokyo, Japan (UTC+9)"), null, "the current pick again");
});

test("DevicePane: the zone and the city fields use placeCommit", () => {
	const pane = readFileSync(new URL("../src/components/android/DevicePane.tsx", import.meta.url), "utf8");
	assert.equal(pane.match(/<PlaceSearch /g)?.length, 2);
	assert.match(pane, /placeCommit\(labels, current, input\.value\)/);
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
	// The zone: the panel's pick while Android has it, "auto" while Android has the page's last zone, else Android's own.
	const zone = (tz: string, zone: string, tzauto: string) => parseDevice(`${out("", "", "", tz)}zone=${zone}\ntzauto=${tzauto}\n`, "1080").tz;
	assert.equal(zone("Asia/Tokyo", "Asia/Tokyo", "Europe/Helsinki"), "Asia/Tokyo");
	assert.equal(zone("", "Europe/Helsinki", "Europe/Helsinki"), "auto");
	assert.equal(zone("", "Asia/Tokyo", "Europe/Helsinki"), "Asia/Tokyo", "set in Android's Settings");
	assert.equal(zone("Asia/Tokyo", "Europe/London", ""), "Europe/London", "Settings changed it after the panel's pick");
});

test("Device: This phone names the phone's real size", () => {
	// The running phone's own size (a continued or opened phone's may differ from the landing's choice).
	assert.equal(phoneRes({ ran: "480", res: "1080" }), "480");
	assert.equal(phoneRes({ ran: "1440", res: "720" }), "1440");
	assert.equal(phoneRes({ ran: null, res: "720" }), "720", "before Start: the chosen size");
	const own = RES[phoneRes({ ran: "480", res: "1080" })];
	assert.equal(`${SCREEN_NAMES.this}, ${SCREEN_SIZE(own.width, own.height, own.dpi)}`, "This phone (default), 480 × 854 px · 213 dpi");
	// A 720p phone is the Small preset's size: with nothing else changed it reads This phone.
	const out = (phys: string, dens: number, size = "", d = "") =>
		`Physical size: ${phys}\n${size ? `Override size: ${size}\n` : ""}Physical density: ${dens}\n${d ? `Override density: ${d}\n` : ""}locale=\ntz=\nloc=\n`;
	assert.deepEqual(parseDevice(out("720x1280", 320), "720").screen, { preset: "this" });
	assert.deepEqual(parseDevice(out("720x1280", 320, "720x1280", "320"), "720").screen, { preset: "this" });
	assert.deepEqual(parseDevice(out("480x854", 213), "480").screen, { preset: "this" });
	assert.deepEqual(parseDevice(out("480x854", 213, "720x1280", "320"), "480").screen, { preset: "small" });
	assert.deepEqual(parseDevice(out("480x854", 213, "", "240"), "480").screen, { preset: "custom", w: 480, h: 854, dpi: 240 });
	// The panel, the status file and the Device reads take the running phone's size.
	const src = (f: string) => readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");
	assert.match(src("components/android/DevicePane.tsx"), /const res = useAndroidUi\(phoneRes\);/);
	const page = src("android.ts");
	assert.match(page, /deviceControl\(\{[^\n]*res: \(\) => phoneRes\(androidUi\.get\(\)\)/);
	assert.match(page, /device: \(\) => deviceSession\.read\(\), res: \(\) => phoneRes\(androidUi\.get\(\)\)/);
});

test("device: the panel reads the phone's values when it opens", async () => {
	const h = fakeVm(), d = session(h);
	h.read = "Physical size: 1080x1920\nOverride size: 720x1280\nPhysical density: 480\nOverride density: 320\nlocale=ja-JP\ntz=Asia/Kolkata\nloc=60.1699,24.9384\n";
	assert.equal(dev().read, false);
	await d.read();
	assert.deepEqual(h.events, [READ_DEVICE_SH]);
	assert.deepEqual([dev().screen, dev().lang, dev().tz, dev().loc, dev().read], [{ preset: "small" }, "ja-JP", "Asia/Kolkata", { kind: "city", city: "Helsinki, Finland" }, true]);
	// Each time the Device tab shows (not while the panel is closed), and again for a new machine while it shows.
	const pane = readFileSync(new URL("../src/components/android/DevicePane.tsx", import.meta.url), "utf8");
	assert.match(pane, /const shown = useAndroidUi\(\(s\) => debugShown\(s\) && s\.debug\.tab === "device"\);/);
	assert.match(pane, /const read = shown && \(!wasShown\.current \|\| !dev\.read\);/);
	assert.ok(!pane.includes("if (!dev.read) void deviceApi()?.read();"));
});

test("device: a read without wm's answer is not taken", async () => {
	const h = fakeVm(), d = session(h);
	h.read = "locale=de-DE\ntz=\nloc=\n";
	await d.read();
	assert.deepEqual([dev().lang, dev().read], ["en-US", false]);
});

test("DevicePane: a custom value the store already holds is not applied again", () => {
	const pane = readFileSync(new URL("../src/components/android/DevicePane.tsx", import.meta.url), "utf8");
	assert.match(pane, /if \(screen\.preset === "custom" && screen\.w === w && screen\.h === h && screen\.dpi === dpi\) return;/);
	assert.match(pane, /if \(loc\.kind === "custom" && loc\.lat === p\.lat && loc\.lon === p\.lon\) return;/);
	assert.match(pane, /const p = typedPlace\(d\[0\]!, d\[1\]!\);/);
	assert.match(pane, /commitOn\(\(\) => commitSize\(sizeDraft\)\)/);
	assert.match(pane, /commitOn\(\(\) => commitAt\(atDraft\)\)/);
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
	assert.match(run, /^\{ wm size reset && wm density reset; \} && \{ echo .*LocaleSet en-US/);
	assert.match(run, new RegExp(`--zone_id Asia/Tokyo && setprop ${TZ_PROP} '' && setprop ${TZ_AUTO_PROP} 'Asia/Tokyo'; \\} && \\{ cmd location providers remove-test-provider gps; setprop ${LOC_PROP} ''; \\}$`));
	assert.equal(h.events.at(-1), "shape none");
});

test("device: a phone without a picked zone gets this computer's zone at start; a picked zone stays", async () => {
	const h = fakeVm(), d = session(h, "America/New_York");
	h.start = "tz=\nzone=GMT\ntzauto=\n";
	d.ready(h.vm as unknown as KernelHandle);
	await d.read();
	assert.match(h.events[0]!, /getprop persist\.wasmdroid\.tz\b.*getprop persist\.sys\.timezone.*getprop persist\.wasmdroid\.tzauto/);
	assert.equal(h.events[1], `{ cmd time_zone_detector suggest_manual_time_zone --zone_id America/New_York && setprop ${TZ_PROP} '' && setprop ${TZ_AUTO_PROP} 'America/New_York'; }`);
	const kept = fakeVm();
	kept.tzProp = "Asia/Kolkata\n";
	kept.start = "tz=Asia/Kolkata\nzone=Asia/Kolkata\ntzauto=\n";
	const d2 = session(kept);
	d2.ready(kept.vm as unknown as KernelHandle);
	await d2.read();
	assert.ok(!kept.events.some((e) => e.includes("suggest_manual_time_zone")), "no zone command");
});

test("device: at a start a zone set in Android's Settings is kept; GMT, none or the page's last zone becomes this computer's", async () => {
	const start = async (zone: string, tzauto: string) => {
		const h = fakeVm(), d = session(h, "America/New_York");
		h.start = `tz=\nzone=${zone}\ntzauto=${tzauto}\n`;
		d.ready(h.vm as unknown as KernelHandle);
		await d.read();
		return h.events.filter((e) => e.includes("suggest_manual_time_zone"));
	};
	assert.deepEqual(await start("Asia/Tokyo", "Europe/Helsinki"), [], "a zone set in Android's Settings");
	assert.deepEqual(await start("Asia/Kolkata", ""), [], "a v10.1 phone's own zone");
	for (const [zone, tzauto] of [["GMT", ""], ["", ""], ["Europe/Helsinki", "Europe/Helsinki"], ["GMT", "Europe/Helsinki"]] as const) {
		const run = await start(zone, tzauto);
		assert.equal(run.length, 1, `${zone || "none"} after ${tzauto || "none"}`);
		assert.match(run[0]!, /--zone_id America\/New_York && /);
		assert.ok(run[0]!.includes(`setprop ${TZ_AUTO_PROP} 'America/New_York'`), "the zone applied is recorded");
	}
});

test("device: a pick shows at once with a note while its command runs, and a failure puts the old value back", async () => {
	const h = fakeVm(), d = session(h);
	let go = holdOn(h);
	const first = d.set({ lang: "fr-FR" });
	assert.deepEqual([dev().lang, dev().note], ["fr-FR", "Changing…"]);
	go();
	await first;
	assert.deepEqual([dev().lang, dev().note], ["fr-FR", null]);
	go = holdOn(h);
	h.fails = (s) => s.includes("LocaleSet");
	const second = d.set({ lang: "de-DE" });
	assert.equal(dev().lang, "de-DE");
	go();
	await second;
	assert.equal(dev().lang, "fr-FR", "the phone kept French");
	assert.match(dev().note ?? "", /^The phone did not change: boom$/);
});

test("device: after a failed command the panel reads the phone again, and the note has the first line of why", async () => {
	const h = fakeVm(), d = session(h);
	await d.set({ screen: { preset: "large" } });
	h.fails = (s) => s.includes("LocaleSet");
	h.stderr = 'Exception in thread "main" java.lang.SecurityException: no\n\tat LocaleSet.main(LocaleSet.java:9)';
	h.read = PHONE_READ("Override size: 720x1280\nOverride density: 320\n");
	await d.reset();
	assert.equal(h.events.at(-1), READ_DEVICE_SH);
	assert.deepEqual(dev().screen, { preset: "small" }, "the panel shows what the phone has");
	assert.equal(dev().note, 'The phone did not change: Exception in thread "main" java.lang.SecurityException: no');
});

test("device: a snapshot's hook can wait for the picks still running", async () => {
	const h = fakeVm(), d = session(h);
	const go = holdOn(h);
	void d.set({ screen: { preset: "small" } });
	let settled = false;
	const done = (d as unknown as { settled(): Promise<void> }).settled().then(() => void (settled = true));
	await new Promise((r) => setImmediate(r));
	assert.equal(settled, false);
	go();
	await done;
	assert.deepEqual([settled, dev().screen], [true, { preset: "small" }]);
});

test("typedPlace: a comma decimal, a pair pasted in one field and more than 6 decimals are taken", () => {
	assert.deepEqual(typedPlace("60,1699", "24,9384"), { lat: 60.1699, lon: 24.9384 });
	assert.deepEqual(typedPlace("60.1699, 24.9384", ""), { lat: 60.1699, lon: 24.9384 });
	assert.deepEqual(typedPlace(" -33.8688 151.2093 ", "9"), { lat: -33.8688, lon: 151.2093 });
	assert.deepEqual(typedPlace("60.16985612", "24.93837943"), { lat: 60.169856, lon: 24.938379 });
	assert.equal(typeof script({ loc: { kind: "custom", ...typedPlace("60.16985612", "24.93837943") } }), "string");
	for (const [lat, lon] of [["", "24"], ["abc", "1"], ["1;reboot", "2"], ["60,1699,24", "1"]] as const) {
		const p = typedPlace(lat, lon);
		assert.deepEqual(script({ loc: { kind: "custom", ...p } }), { refused: "Give a latitude from −90 to 90 and a longitude from −180 to 180." }, `${lat} ${lon}`);
	}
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
	assert.match(src, /setDeviceApi\(\{\n\t\.\.\.deviceSession,\n\tset: \(w\) => \{\n\t\tagent\.personInput\("device"\);\n\t\treturn deviceSession\.set\(w\);\n\t\},\n\treset: \(\) => \{\n\t\tagent\.personInput\("device"\);\n\t\treturn deviceSession\.reset\(\);\n\t\},\n\}\);/);
	assert.match(src, /netVm = vm;\n\tnetSession\.ready\(\);/);
	assert.equal(src.split("deviceSession.ready(vm)").length - 1, 2, "a boot's and a restore's start");
});

test("DevicePane: the LAN line sits under the Network note, shown by lanShown (the machine's LAN address, not while Offline), not by the relay's state", () => {
	const pane = readFileSync(new URL("../src/components/android/DevicePane.tsx", import.meta.url), "utf8");
	assert.match(pane, /const lan = useAndroidUi\(lanShown\);/);
	assert.match(pane, /\{lan && <div className="dbg-sub" data-sub="lan">\{lanLine\(lan\)\}<\/div>\}/);
	assert.doesNotMatch(pane, /useAndroidUi\(\(s\) => s\.net\)/);
	assert.ok(pane.indexOf('data-sub="net"') < pane.indexOf('data-sub="lan"'));
});
