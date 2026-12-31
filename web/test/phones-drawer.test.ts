// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The saved-phones drawer (src/phones-drawer.ts): its rows by Android version, newest first, with where each runs; the
// totals line; when a phone was saved (relative, and exact on hover); the setup written at each save (setupOf) and its
// line; the apps line; what Open does; the drawer opened again after Open's reload; and a rename: this tab's own at
// once, a free phone under its lock, one another tab runs asked of that tab over the phones channel (which answers at
// once, and says renamed once written); a pre-v11 phone an older page runs says so; Open here's question; and the
// landing's pick: Choose another phone on the Continue card, Start this one in the drawer.
//
//   node --test web/test/phones-drawer.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lockOf } from "../src/android-versions.ts";
import { PHONE_DEBUG_NONE, type AppRef, type DeviceUi } from "../src/android-ui.ts";
import { savedLock, type PhonesMessage } from "../src/phone-locks.ts";
import {
	DRAWER_KEY, askRename, appsLine, choosesAnother, drawerAtNext, drawerGroups, drawerSum, exactTime, foldOpen, openTarget, openTip, renamePhone, rowSaved, runsOf, setupLine, setupOf, tabSavedAt, takeDrawerFlag,
	type DrawerRow,
} from "../src/phones-drawer.ts";
import { LEGACY, readInfo, writeInfo, type PhoneEntry, type PhoneKey, type PhoneSetup } from "../src/saved-phones.ts";
import { AGENT_PHONE_LINE, OPEN_LEGACY_TIP, OTHER_PHONES_LABEL, PHONES_LABEL, RENAME_NO_ANSWER, RUNS_OLDER_PAGE, fileAge, openAskNote, openAskTitle, openedHere, savedAgo } from "../src/wasmdroid-text.ts";
import { fakeLocks, hold, settle } from "./fake-locks.ts";
import { fakeOpfs } from "./fake-opfs.ts";
import { saveManifest } from "./save-manifest.ts";

const A = "00000000000000a0", B = "00000000000000b0", C = "00000000000000c0", D = "00000000000000d0";

const SETUP_A: PhoneSetup = { android: "17", screen: "1440p", cpus: 4, memoryMiB: 2048, variant: "full", language: "English (United States)", zone: "Same as this computer (Europe/Helsinki)", location: null, apps: { count: 3, names: ["Etar", "debug-check", "Fossify Gallery"] } };
const SETUP_B: PhoneSetup = { android: "17", screen: "Small phone 720 × 1280", cpus: 4, memoryMiB: 2048, variant: "full", language: "Deutsch (Deutschland)", zone: "Helsinki", location: "London", apps: { count: 1, names: ["debug-check"] } };

/** A listed phone by hand: saved at `made` with `bytes`, or (`made` null) one this page cannot read. */
const entry = (k: PhoneKey, name: string, made: string | null, bytes = 1.4e9, setup: PhoneSetup | null = null): PhoneEntry => ({
	key: k, info: { name, setup },
	saved: made === null ? { unreadable: "damaged", release: "v12" } : { manifest: saveManifest({ made, bytes }), slot: "a" },
});

test("drawerGroups: 17, 16, 15, rows newest first, chips from runs", () => {
	const legacy = entry({ v: "15", id: LEGACY }, "amber-meadow-58", "2026-12-09T17:30:00Z", 0.9e9);
	const a = entry({ v: "17", id: A }, "hallowing-woods-23", "2026-12-17T16:52:00Z", 1.4e9, SETUP_A);
	const b = entry({ v: "17", id: B }, "quiet-river-07", "2026-12-16T18:42:00Z", 1.1e9, SETUP_B);
	const c = entry({ v: "17", id: C }, "game host", "2026-12-15T21:10:00Z", 2.0e9);
	const d = entry({ v: "16", id: D }, "mossy-fern-41", "2026-12-12T09:05:00Z", 1.2e9);
	const runs = (k: PhoneKey) => (k.id === A ? "this" : k.id === B ? "other" : "") as DrawerRow["run"];
	const groups = drawerGroups([legacy, c, d, a, b], runs);
	assert.deepEqual(groups.map((g) => g.v), ["17", "16", "15"]);
	assert.deepEqual(groups[0]!.rows.map((r) => r.name), ["hallowing-woods-23", "quiet-river-07", "game host"], "newest first");
	assert.deepEqual(groups[0]!.rows.map((r) => r.run), ["this", "other", ""]);
	const [ra] = groups[0]!.rows;
	assert.deepEqual([ra!.key, ra!.made, ra!.bytes, ra!.unreadable], [{ v: "17", id: A }, "2026-12-17T16:52:00Z", 1.4e9, null]);
	assert.equal(ra!.setup, "Android 17 · 1440p · 4 CPUs · 2 GB · English (United States) · Same as this computer (Europe/Helsinki)");
	assert.equal(ra!.apps, "Your apps: 3 · Etar, debug-check, Fossify Gallery");
	assert.equal(groups[2]!.rows[0]!.setup, "Android 15 · Setup not known (saved before v11)", "the pre-v11 phone");
	assert.equal(groups[2]!.rows[0]!.apps, null);
	assert.equal(groups[0]!.rows[2]!.setup, "Android 17 · 0.1 GB · Setup not known", "a phone with no setup (a loaded file): the memory of its manifest (64 MiB here)");
	// A version without phones is left out; one this page cannot read says so, and has no Open of its own.
	const two = drawerGroups([a, legacy], () => "");
	assert.deepEqual(two.map((g) => g.v), ["17", "15"]);
	const odd = drawerGroups([entry({ v: "16", id: D }, "x", null)], () => "")[0]!.rows[0]!;
	assert.deepEqual([odd.made, odd.bytes, odd.release], [null, null, "gone"]);
	assert.match(odd.unreadable ?? "", /v12/);
	// Which page runs each: this one by default, else what `release` says (another release's page by its address).
	assert.equal(ra!.release, "this");
	const old = drawerGroups([legacy], () => "", () => ({ release: "other", href: "/v10/?android=15" }))[0]!.rows[0]!;
	assert.deepEqual([old.release, old.href], ["other", "/v10/?android=15"]);
	assert.deepEqual(drawerGroups([], () => ""), []);
});

test('drawerSum: "1 phone, 0.9 GB on this computer. Newest first." and "5 phones, 6.6 GB on this computer. Newest first."', () => {
	assert.equal(drawerSum(1, 0.9e9), "1 phone, 0.9 GB on this computer. Newest first.");
	assert.equal(drawerSum(5, 6.6e9), "5 phones, 6.6 GB on this computer. Newest first.");
});

test("rowSaved: just now, 2 minutes, today, yesterday, a date, and a date of another year with its year", () => {
	const now = new Date("2026-12-17T16:54:00Z"), at = (iso: string) => rowSaved(new Date(iso), now, "UTC");
	assert.equal(at("2026-12-17T16:53:30Z"), "Saved just now");
	assert.equal(at("2026-12-17T16:53:00Z"), "Saved 1 minute ago");
	assert.equal(at("2026-12-17T16:52:00Z"), "Saved 2 minutes ago");
	assert.equal(at("2026-12-17T15:55:00Z"), "Saved 59 minutes ago");
	assert.equal(at("2026-12-17T09:05:00Z"), "Saved today 09:05");
	assert.equal(at("2026-12-16T18:42:00Z"), "Saved yesterday 18:42");
	assert.equal(at("2026-12-15T21:10:00Z"), "Saved 15 Dec 21:10");
	assert.equal(at("2025-12-15T21:10:00Z"), "Saved 15 Dec 2025 21:10");
	// One helper for the time words: a file's age keeps its own.
	assert.equal(fileAge(new Date("2026-12-17T16:52:00Z"), now, "UTC"), "2 min ago");
	assert.equal(fileAge(new Date("2026-12-15T21:10:00Z"), now, "UTC"), "on 15 Dec 21:10");
	const src = readFileSync(new URL("../src/phones-drawer.ts", import.meta.url), "utf8");
	assert.match(src, /timeAgo\(/);
	assert.ok(!/3600|864e5|getTime\(\)/.test(src), "no second copy of the time logic");
});

test("exactTime: Thursday 17 December 2026, 16:52", () => {
	assert.equal(exactTime(new Date("2026-12-17T16:52:00Z"), "UTC"), "Thursday 17 December 2026, 16:52");
	assert.equal(exactTime(new Date("2026-12-09T05:30:00Z"), "UTC"), "Wednesday 9 December 2026, 05:30");
});

const READ: DeviceUi = { ...PHONE_DEBUG_NONE.device, read: true };
const PAIRS: [string, string][] = [["android", "17"], ["language", "de-DE"], ["zone", "Europe/Helsinki"], ["user_apps", "org.fossify.gallery:7 at.bitfire.etar:4 com.example.debugcheck:1 org.x.y:2"]];
const APPS: AppRef[] = [{ pkg: "at.bitfire.etar", uid: 10100, label: "Etar" }, { pkg: "org.fossify.gallery", uid: 10101, label: "Fossify Gallery" }, { pkg: "org.x.y", uid: 10102, label: null }];
const setup = (device: Partial<DeviceUi>, o: { res?: "480" | "1080" | "1440"; pairs?: [string, string][] | { error: string }; memoryMiB?: number; variant?: "full" | "lite" } = {}) =>
	setupOf({ v: "17", res: o.res ?? "1080", cpus: 4, memoryMiB: o.memoryMiB ?? 2048, variant: o.variant ?? "full", device: { ...READ, ...device }, pairs: o.pairs ?? PAIRS, apps: APPS, pageZone: "Europe/Helsinki" });

test("setupOf: each screen pick's words, a language and a zone by their labels, auto with the page's zone, a city, a custom location, apps by label then package, no apps on an error", () => {
	assert.equal(setup({ screen: { preset: "small" } }).screen, "Small phone 720 × 1280");
	assert.equal(setup({ screen: { preset: "large" } }).screen, "Large phone 1440 × 3120");
	assert.equal(setup({ screen: { preset: "tablet" } }).screen, "Tablet 1600 × 2560");
	assert.equal(setup({ screen: { preset: "custom", w: 900, h: 1600, dpi: 300 } }).screen, "Custom 900 × 1600");
	assert.equal(setup({ screen: { preset: "this" } }).screen, "1080p");
	assert.equal(setup({ screen: { preset: "this" } }, { res: "1440" }).screen, "1440p");
	// The language is the phone's own (the status's), by its label, else its tag.
	assert.equal(setup({ lang: "en-US" }).language, "Deutsch (Deutschland)");
	assert.equal(setup({}, { pairs: [["language", "pt-BR"]] }).language, "pt-BR");
	assert.equal(setup({ tz: "Europe/Helsinki" }).zone, "Helsinki, Finland");
	assert.equal(setup({ tz: "Asia/Kolkata" }).zone, "Kolkata, India");
	assert.equal(setup({ tz: "UTC" }).zone, "UTC");
	assert.equal(setup({ tz: "auto" }).zone, "Same as this computer (Europe/Helsinki)");
	assert.equal(setup({ tz: "Etc/GMT+5" }).zone, "Etc/GMT+5", "a zone the panel has no label for");
	assert.equal(setup({ loc: { kind: "off" } }).location, null);
	assert.equal(setup({ loc: { kind: "city", city: "London, United Kingdom" } }).location, "London");
	assert.equal(setup({ loc: { kind: "custom", lat: 60.1, lon: 24.9 } }).location, "60.1, 24.9");
	const s = setup({});
	assert.deepEqual([s.android, s.cpus, s.memoryMiB, s.variant], ["17", 4, 2048, "full"]);
	const lite = setup({}, { res: "480", memoryMiB: 1536, variant: "lite" });
	assert.deepEqual([lite.memoryMiB, lite.variant], [1536, "lite"], "the save's memory and kind");
	assert.deepEqual(s.apps, { count: 4, names: ["Fossify Gallery", "Etar", "com.example.debugcheck"] }, "a label where the panel knows the app, else its package; three at most");
	assert.deepEqual(setup({}, { pairs: [["language", "en-US"]] }).apps, { count: 0, names: [] }, "no user_apps line: none");
	assert.equal(setup({}, { pairs: { error: "no answer within 10 s" } }).apps, null, "not known");
	// Without the status the language is the panel's read; unread device values are left out, never the default picks.
	assert.equal(setup({ lang: "fr-FR" }, { pairs: { error: "x" } }).language, "Français (France)");
	const unread = setup({ read: false, screen: { preset: "this" }, tz: "auto", loc: { kind: "off" } });
	assert.deepEqual([unread.screen, unread.zone, unread.location, unread.language], ["", "", null, "Deutsch (Deutschland)"]);
	assert.equal(setupLine(unread, "17"), "Android 17 · 4 CPUs · 2 GB · Deutsch (Deutschland)");
});

test("drawer: \"Android 17 Lite · 480p · 4 CPUs · 1.5 GB · …\", full phones \"2 GB\", an older save no memory", () => {
	const lite: PhoneSetup = { ...SETUP_A, screen: "480p", memoryMiB: 1536, variant: "lite" };
	assert.equal(setupLine(lite, "17"), "Android 17 Lite · 480p · 4 CPUs · 1.5 GB · English (United States) · Same as this computer (Europe/Helsinki)");
	assert.equal(setupLine({ ...SETUP_A, memoryMiB: null }, "17"), "Android 17 · 1440p · 4 CPUs · English (United States) · Same as this computer (Europe/Helsinki)");
	assert.equal(setupLine({ ...SETUP_A, memoryMiB: null, variant: "lite" }, "17"), "Android 17 Lite · 1440p · 4 CPUs · English (United States) · Same as this computer (Europe/Helsinki)");
});

test("drawer: a loaded file's phone shows its kind and memory from its manifest until its first save; Lite is a tag on the row", () => {
	const mk = (key: PhoneKey, setup: PhoneSetup | null, manifest: Record<string, unknown>): PhoneEntry => ({
		key, info: { name: "n", setup }, saved: { manifest: { ...saveManifest(), ...manifest } },
	} as unknown as PhoneEntry);
	const g = drawerGroups([
		mk({ v: "17", id: A }, null, { variant: "lite", memoryMiB: 1536 }),
		mk({ v: "17", id: B }, null, { memoryMiB: 2048 }),
		mk({ v: "17", id: C }, null, { variant: undefined, memoryMiB: undefined }),
		mk({ v: "17", id: D }, { ...SETUP_A, screen: "480p", memoryMiB: 1536, variant: "lite" }, { variant: "lite", memoryMiB: 1536 }),
	], () => "")[0]!.rows;
	const by = (id: string) => g.find((r) => r.key.id === id)!;
	assert.equal(by(A).setup, "Android 17 Lite · 1.5 GB · Setup not known");
	assert.equal(by(B).setup, "Android 17 · 2 GB · Setup not known");
	assert.equal(by(C).setup, "Android 17 · Setup not known");
	assert.deepEqual([by(A).lite, by(B).lite, by(C).lite, by(D).lite].map(Boolean), [true, false, false, true]);
	const ui = readFileSync(new URL("../src/components/android/PhonesDrawer.tsx", import.meta.url), "utf8");
	assert.ok(ui.includes('row.lite && <span className="ph-tag">{KIND_LITE}</span>'), "the tag beside the name");
});

test("setupLine: the mockup's three lines", () => {
	assert.equal(setupLine(SETUP_A, "17"), "Android 17 · 1440p · 4 CPUs · 2 GB · English (United States) · Same as this computer (Europe/Helsinki)");
	assert.equal(setupLine(SETUP_B, "17"), "Android 17 · Small phone 720 × 1280 · 4 CPUs · 2 GB · Deutsch (Deutschland) · Helsinki · location London");
	assert.equal(setupLine(null, "15"), "Android 15 · Setup not known (saved before v11)");
	assert.equal(setupLine(null, "17", false), "Android 17 · Setup not known");
	assert.equal(setupLine({ ...SETUP_A, cpus: 1 }, "17"), "Android 17 · 1440p · 1 CPU · 2 GB · English (United States) · Same as this computer (Europe/Helsinki)");
});

test("drawer: an agent phone has the line \"Opened by the AI\", and Open, Rename, Download and Delete as every phone", () => {
	const mine = entry({ v: "17", id: A }, "amber-fern-11", "2026-12-17T16:52:00Z", 1.4e9, SETUP_A);
	const ai: PhoneEntry = { ...entry({ v: "17", id: B }, "quiet-river-07", "2026-12-16T18:42:00Z", 1.1e9, SETUP_B), info: { name: "quiet-river-07", setup: SETUP_B, by: "agent" } };
	const [first, second] = drawerGroups([mine, ai], () => "")[0]!.rows;
	assert.equal(first!.by, undefined, "a phone the person made has no mark");
	assert.equal(second!.by, "agent");
	assert.equal(AGENT_PHONE_LINE, "Opened by the AI");
	const row = (r: DrawerRow["run"]) => ({ ...second!, run: r, release: "this" as const });
	assert.equal(openTarget(row(""), { v: "17", saved: true }, "this"), "here", "Open as every phone");
	const src = readFileSync(new URL("../src/components/android/PhonesDrawer.tsx", import.meta.url), "utf8");
	assert.match(src, /row\.by === "agent" && <p className="ph-by"><BotIcon size=\{14\} \/>\{AGENT_PHONE_LINE\}<\/p>/);
	const css = readFileSync(new URL("../src/android.css", import.meta.url), "utf8");
	assert.match(css, /\n\.ph-by \{ display: flex; align-items: center; gap: 6px; font-size: 12\.5px; font-weight: 500; color: var\(--color-accent\); \}/);
	for (const l of ["RENAME_LABEL", "DOWNLOAD_LABEL", "DELETE_LABEL", "OPEN_LABEL"]) assert.ok(src.includes(`{${l}}`) || src.includes(l), l);
	assert.ok(!/row\.by\b[^\n]*(RENAME_LABEL|DOWNLOAD_LABEL|DELETE_LABEL|OPEN_LABEL|ph-open)/.test(src), "no action depends on the mark");
});

test("appsLine: 3 apps, none, not known", () => {
	assert.equal(appsLine(SETUP_A), "Your apps: 3 · Etar, debug-check, Fossify Gallery");
	assert.equal(appsLine({ ...SETUP_A, apps: { count: 0, names: [] } }), "Your apps: none");
	assert.equal(appsLine({ ...SETUP_A, apps: null }), null);
	assert.equal(appsLine(null), null);
	assert.equal(appsLine({ ...SETUP_A, apps: { count: 5, names: ["a", "b", "c"] } }), "Your apps: 5 · a, b, c");
});

test("openTarget: none on this tab's row; the toast on another tab's; here for a saved tab of the same version; else a new tab; another release's page", () => {
	const row = (run: DrawerRow["run"], v: "17" | "16" = "17", unreadable: string | null = null): DrawerRow =>
		({ key: { v, id: A }, name: "x", made: null, bytes: null, setup: "", apps: null, run, unreadable, release: "this", href: null, known: true });
	const saved17 = { v: "17" as const, saved: true }, unsaved17 = { v: "17" as const, saved: false };
	assert.equal(openTarget(row("this"), saved17, "this"), "none");
	assert.equal(openTarget(row("other"), saved17, "this"), "toast");
	assert.equal(openTarget(row(""), saved17, "this"), "here");
	assert.equal(openTarget(row(""), unsaved17, "this"), "new-tab", "an unsaved phone is never reloaded away");
	assert.equal(openTarget(row("", "16"), saved17, "this"), "new-tab", "another version");
	assert.equal(openTarget(row(""), saved17, "other"), "release");
	assert.equal(openTarget(row("other"), saved17, "other"), "toast", "it runs elsewhere first");
	assert.equal(openTarget(row(""), saved17, "gone"), "none");
	assert.equal(openTarget(row("", "17", "This page cannot read it."), saved17, "gone"), "none");
	// A pre-v11 phone whose build this page serves (a dev page) is never run here: no Open, with why.
	const legacy: DrawerRow = { ...row(""), key: { v: "17", id: LEGACY } };
	assert.equal(openTarget(legacy, saved17, "this"), "none");
	assert.equal(openTarget(legacy, unsaved17, "this"), "none");
	assert.equal(openTip(legacy), OPEN_LEGACY_TIP);
	assert.equal(openTarget(legacy, saved17, "other"), "release", "its own release's page");
});

test("openTarget on the landing: Start this one for a free phone of the page's version and for the card's own; another tab's stays the toast; other versions, releases and pre-v11 rows as on a running page", () => {
	const row = (run: DrawerRow["run"], v: "17" | "16" = "17", unreadable: string | null = null): DrawerRow =>
		({ key: { v, id: A }, name: "x", made: null, bytes: null, setup: "", apps: null, run, unreadable, release: "this", href: null, known: true });
	const card = { v: "17" as const, saved: true };
	assert.equal(openTarget(row(""), card, "this", true), "start");
	assert.equal(openTarget(row("this"), card, "this", true), "start", "the card's own phone, as Continue my phone");
	assert.equal(openTarget(row(""), { v: "17", saved: false }, "this", true), "start", "nothing runs yet: nothing is lost");
	assert.equal(openTarget(row("other"), card, "this", true), "toast", "another tab runs it: it cannot start here");
	assert.equal(openTarget(row("", "16"), card, "this", true), "new-tab", "another version's page");
	assert.equal(openTarget(row(""), card, "other", true), "release");
	assert.equal(openTarget(row(""), card, "gone", true), "none");
	assert.equal(openTarget(row("", "17", "This page cannot read it."), card, "gone", true), "none");
	assert.equal(openTarget({ ...row(""), key: { v: "17", id: LEGACY } }, card, "this", true), "none");
});

test("releaseOf on the landing: the releases list is read once the human check has passed, and the drawer lists again then (a v11 phone's row opens on v11)", () => {
	const page = readFileSync(new URL("../src/android.ts", import.meta.url), "utf8");
	assert.match(page, /phase !== "phone" && !humanChecked\) return \{ release: "gone"/);
	assert.match(page, /humanChecked = true;\n\t\tuiAgentHuman\(\);\n\t\tvoid refreshPhones\(\);/);
});

test("choosesAnother: the Continue card's Choose another phone shows only while its version has two or more saved phones", () => {
	const r = (v: "17" | "16", id: string): DrawerRow => ({ key: { v, id }, name: "x", made: null, bytes: null, setup: "", apps: null, run: "", unreadable: null, release: "this", href: null, known: true });
	assert.equal(choosesAnother([{ v: "17", rows: [r("17", A), r("17", B)] }], "17"), true);
	assert.equal(choosesAnother([{ v: "17", rows: [r("17", A)] }, { v: "16", rows: [r("16", B), r("16", C)] }], "17"), false, "one phone of its version: no link");
	assert.equal(choosesAnother([], "17"), false);
	assert.equal(choosesAnother([{ v: "17", rows: [r("17", A), r("17", B)] }], null), false, "no card");
});

test('runsOf: this tab\'s lock is "this", another held one "other", a free one ""', () => {
	const held = [savedLock("17", A), savedLock("17", B), lockOf("16"), "wasmdroid.phone:0", "wasmdroid.store:17"];
	const runs = runsOf(held, { v: "17", id: A });
	assert.equal(runs({ v: "17", id: A }), "this");
	assert.equal(runs({ v: "17", id: B }), "other");
	assert.equal(runs({ v: "17", id: C }), "");
	assert.equal(runs({ v: "16", id: A }), "", "the same id of another version");
	assert.equal(runs({ v: "16", id: LEGACY }), "other", "a /v10/ tab runs the pre-v11 phone (lockOf)");
	assert.equal(runs({ v: "15", id: LEGACY }), "");
	assert.equal(runsOf(held, null)({ v: "17", id: A }), "other", "a tab whose lock went");
});

test("drawer flag: Open here's reload opens the drawer once at the next load, with the toast it carries", () => {
	const store = new Map<string, string>();
	const s = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
	assert.equal(takeDrawerFlag(s), null);
	drawerAtNext(s);
	assert.deepEqual(takeDrawerFlag(s), { toast: null });
	assert.equal(takeDrawerFlag(s), null, "once");
	drawerAtNext(s, openedHere("hallowing-woods-23"));
	assert.ok(store.has(DRAWER_KEY));
	assert.deepEqual(takeDrawerFlag(s), { toast: "Opened in this tab. hallowing-woods-23 stays saved." });
	assert.equal(store.has(DRAWER_KEY), false);
	// Something else under the key opens the drawer with no toast.
	store.set(DRAWER_KEY, "{nope");
	assert.deepEqual(takeDrawerFlag(s), { toast: null });
	const refused = { getItem: () => { throw new Error("refused"); }, setItem: () => { throw new Error("refused"); }, removeItem: () => { throw new Error("refused"); } };
	assert.equal(takeDrawerFlag(refused), null);
	drawerAtNext(refused, "x");
});

test("Open here's question: the running phone ends in this tab, and what changed since its save is gone", () => {
	const tz = "Europe/Helsinki", now = new Date("2026-12-17T15:00:00Z");
	assert.equal(openAskTitle("game host"), "Open game host here?");
	assert.equal(openAskNote("hallowing-woods-23", new Date("2026-12-17T14:52:00Z"), now, tz), "hallowing-woods-23 ends in this tab. What changed since its save at 16:52 is gone.");
	assert.equal(openAskNote("x", new Date("2026-12-16T16:42:00Z"), now, tz), "x ends in this tab. What changed since its save yesterday at 18:42 is gone.");
	assert.equal(openAskNote("x", new Date("2026-12-15T19:10:00Z"), now, tz), "x ends in this tab. What changed since its save on 15 Dec at 21:10 is gone.");
	assert.equal(openAskNote("x", null, now, tz), "x ends in this tab. What changed since its last save is gone.");
	assert.equal(openAskNote("x", "never", now, tz), "x ends in this tab. It was never saved, so all of it is gone.");
});

/** BroadcastChannel ends of one name: what one posts the others hear on a microtask, never the poster. */
function channels(n: number) {
	type L = (e: { data: unknown }) => void;
	const ends = Array.from({ length: n }, () => {
		const ls = new Set<L>();
		const end = {
			posted: [] as unknown[],
			addEventListener: (_: "message", f: L) => void ls.add(f),
			removeEventListener: (_: "message", f: L) => void ls.delete(f),
			postMessage(data: unknown) {
				end.posted.push(data);
				for (const o of ends) if (o !== end) queueMicrotask(() => { for (const f of [...o.ls]) f({ data: structuredClone(data) }); });
			},
			ls,
		};
		return end;
	});
	return ends;
}

test("renamePhone: this tab's own at once, a free phone under its lock with its setup kept, one another tab runs asked of that tab", async () => {
	const { root } = fakeOpfs();
	const locks = fakeLocks();
	const k = { v: "17" as const, id: A };
	await writeInfo(k, { name: "old", setup: SETUP_A }, root);
	let own: string | null = null;
	const asked: Array<[PhoneKey, string]> = [];
	const o = (answer: boolean) => ({ mine: { v: "17" as const, id: B }, own: async (n: string) => void (own = n), ask: async (x: PhoneKey, n: string) => (asked.push([x, n]), answer), locks, root });
	// A free phone: written under its own lock, the setup as it was.
	assert.equal(await renamePhone(k, "new name", o(true)), null);
	assert.deepEqual(await readInfo(k, root), { name: "new name", setup: SETUP_A });
	assert.ok(locks.asked.includes(`${savedLock("17", A)} exclusive ifAvailable`));
	assert.deepEqual([own, asked], [null, []]);
	// This tab's own: its own write, no lock asked.
	const n = locks.asked.length;
	assert.equal(await renamePhone({ v: "17", id: B }, "mine now", o(true)), null);
	assert.deepEqual([own, locks.asked.length], ["mine now", n]);
	// Another tab runs it: that tab is asked; no answer is a sentence, and nothing is written here.
	const release = await hold(locks, savedLock("17", A));
	assert.equal(await renamePhone(k, "asked", o(true)), null);
	assert.deepEqual(asked, [[k, "asked"]]);
	assert.equal(await renamePhone(k, "asked again", o(false)), RENAME_NO_ANSWER);
	assert.equal((await readInfo(k, root))?.name, "new name");
	release();
	// The pre-v11 phone's name is legacy.json, under lockOf(v).
	await writeInfo({ v: "16", id: LEGACY }, { name: "pre", setup: null }, root);
	assert.equal(await renamePhone({ v: "16", id: LEGACY }, "pre renamed", o(true)), null);
	assert.equal((await readInfo({ v: "16", id: LEGACY }, root))?.name, "pre renamed");
	assert.ok(locks.asked.includes(`${lockOf("16")} exclusive ifAvailable`));
	// Held, the pre-v11 phone runs in an older page, which renames nothing: no tab is asked.
	const older = await hold(locks, lockOf("16"));
	const before = asked.length;
	assert.equal(await renamePhone({ v: "16", id: LEGACY }, "never", o(true)), RUNS_OLDER_PAGE);
	assert.equal(asked.length, before);
	older();
});

test("askRename: the running tab's answer at once (renaming) is enough; a busy tab's later renamed lands as well", async () => {
	const [here, there] = channels(2);
	const k = { v: "17" as const, id: A };
	there!.addEventListener("message", (e) => {
		const m = e.data as PhonesMessage;
		if (m.kind === "rename") there!.postMessage({ kind: "renaming", v: m.v, id: m.id, name: m.name } satisfies PhonesMessage);
	});
	assert.equal(await askRename(here!, k, "busy phone", 1000), true);
	assert.equal(here!.ls.size, 0);
});

test("askRename: asks on the phones channel and waits for that tab's renamed answer; none in time is false", async (t) => {
	const [here, there, third] = channels(3);
	const k = { v: "17" as const, id: A };
	// The tab that runs it answers once it has written the name.
	there!.addEventListener("message", (e) => {
		const m = e.data as PhonesMessage;
		if (m.kind === "rename" && m.id === A) there!.postMessage({ kind: "renamed", v: m.v, id: m.id, name: m.name } satisfies PhonesMessage);
	});
	assert.equal(await askRename(here!, k, "work phone", 1000), true);
	assert.deepEqual(here!.posted, [{ kind: "rename", v: "17", id: A, name: "work phone" }]);
	assert.equal(here!.ls.size, 0, "it stops listening");
	// Another phone's answer, or another name's, is not this one's.
	third!.addEventListener("message", (e) => {
		const m = e.data as PhonesMessage;
		if (m.kind === "rename") third!.postMessage({ kind: "renamed", v: m.v, id: B, name: m.name } satisfies PhonesMessage);
	});
	t.mock.timers.enable({ apis: ["setTimeout"] });
	const late = askRename(here!, { v: "17", id: C }, "nobody", 3000);
	await settle();
	t.mock.timers.tick(3000);
	assert.equal(await late, false);
	assert.equal(here!.ls.size, 0);
});

test("drawer: every row action of v12 (Open, Open in a new tab, Rename, Download, Delete) is in Saved phones and Other phones", () => {
	const src = readFileSync(new URL("../src/components/android/PhonesDrawer.tsx", import.meta.url), "utf8");
	// One list in the Phones panel: Saved phones before Start, Other phones once Android runs; one Row for both.
	assert.deepEqual([PHONES_LABEL, OTHER_PHONES_LABEL], ["Saved phones", "Other phones"]);
	assert.match(src, /\{landing \? PHONES_LABEL : OTHER_PHONES_LABEL\}/);
	assert.equal(src.split("<Row ").length - 1, 1, "the same row in both");
	const row = src.slice(src.indexOf("function Row("), src.indexOf("export function PhonesToast("));
	// Open: here, Start this one before Start, another tab's (its lock read again) and another release's page; Open in a
	// new tab: a link to a tab of its own.
	for (const t of ["here", "start", "new-tab", "release", "toast", "none"]) assert.ok(row.includes(`target === "${t}"`), t);
	assert.match(row, /\{target === "new-tab" && <a className="btn btn-sm ph-open" href=\{openHref\(location\.pathname, row\.key\.v, row\.key\.id\)\} target="_blank" rel="noopener">\{OPEN_LABEL\}<\/a>\}/);
	// Rename (the name a field in place), Download and Delete (its question in the row) on every row.
	for (const [cls, label] of [["ph-rename", "RENAME_LABEL"], ["ph-dl", "DOWNLOAD_LABEL"], ["ph-del", "DELETE_LABEL"]] as const)
		assert.match(row, new RegExp(`className="cc-link ${cls}"[\\s\\S]*?\\b${label}\\}`), cls);
	assert.match(row, /className="ph-ask" role="group" aria-label=\{DELETE_LABEL\}/);
	assert.match(row, /className="field ph-input"/);
	// What Open does per row, for a running page (Other phones) and the landing (Saved phones).
	const r = (run: DrawerRow["run"], v: "17" | "16" = "17"): DrawerRow =>
		({ key: { v, id: A }, name: "x", made: null, bytes: null, setup: "", apps: null, run, unreadable: null, release: "this", href: null, known: true });
	const saved = { v: "17" as const, saved: true };
	assert.deepEqual(
		[openTarget(r(""), saved, "this"), openTarget(r("", "16"), saved, "this"), openTarget(r(""), saved, "other"), openTarget(r("other"), saved, "this")],
		["here", "new-tab", "release", "toast"]);
	assert.deepEqual([openTarget(r(""), saved, "this", true), openTarget(r("", "16"), saved, "this", true)], ["start", "new-tab"]);
});

test("status: the save state is this phone's last save: its row's time, its saved phone's or a newer save card's; never another phone's; \"unknown\" only when no time is known", () => {
	const tab = { n: 1, v: "17" as const, id: A, name: "x", saved: true };
	const rowOf = (id: string, made: string | null): DrawerRow =>
		({ key: { v: "17", id }, name: id, made, bytes: null, setup: "", apps: null, run: "", unreadable: null, release: "this", href: null, known: true });
	const groups = [{ v: "17" as const, rows: [rowOf(B, "2026-12-29T11:00:00Z"), rowOf(A, "2026-12-29T09:30:00Z")] }];
	const savedOf = (id: string, made: string) => ({ id, made, bytes: 1, cpus: 4, memoryMiB: 2048, width: 1080, height: 1920, android: "17" as const, mine: true, slower: null });
	const at = (s: Partial<Parameters<typeof tabSavedAt>[0]>) => tabSavedAt({ tab, phones: { groups, toast: null }, savedCard: null, savedPhone: null, ...s });
	assert.equal(at({}), Date.parse("2026-12-29T09:30:00Z"), "a continued phone: the age of its save");
	assert.equal(at({ savedCard: { bytes: 1, made: "2026-12-29T10:15:00Z" } }), Date.parse("2026-12-29T10:15:00Z"), "a save of this tab before the rows are listed again");
	// The list not read yet (or not readable): the saved phone the tab continued, when it is this one.
	const none = { groups: [], toast: null };
	assert.equal(at({ phones: none, savedPhone: savedOf(A, "2026-12-29T09:30:00Z") }), Date.parse("2026-12-29T09:30:00Z"));
	assert.equal(at({ phones: none, savedPhone: savedOf(B, "2026-12-29T11:00:00Z") }), "unknown", "another phone's save is not this one's");
	assert.equal(at({ phones: none }), "unknown", "saved, its time not known: never \"not saved\"");
	assert.equal(at({ tab: { ...tab, saved: false } }), null, "not saved");
	assert.equal(at({ tab: null }), null);
	assert.equal(at({ tab: { ...tab, v: "16" } }), "unknown", "the same id of another version is another phone");
	assert.deepEqual([savedAgo(0, null), savedAgo(0, "unknown"), savedAgo(60_000, 0)], ["not saved", "saved", "saved 1 min ago"]);
});

test("drawer: Saved phones is folded while there are none, open with phones unless folded by hand", () => {
	assert.deepEqual([foldOpen(null, 0), foldOpen(null, 2), foldOpen(false, 2), foldOpen(true, 0)], [false, true, false, true]);
	const src = readFileSync(new URL("../src/components/android/PhonesDrawer.tsx", import.meta.url), "utf8");
	assert.match(src, /const open = foldOpen\(hand, rows\.length\);/);
	assert.match(src, /<button type="button" className=\{landing \? "b-fold" : "b-item"\} aria-expanded=\{open\} aria-controls="phones-drawer-body" onClick=\{\(\) => setHand\(!open\)\}>/);
	assert.match(src, /<div id="phones-drawer-body" className="b-drawer-body" hidden=\{!open\}>/);
});
