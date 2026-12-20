// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Guard: every element id the android page's scripts and tests take is rendered by a component, and the
// ids the restore check needs are rendered exactly once; #cpus stays a native select and #fb the one canvas. Reads the
// sources as text (Node cannot load .tsx).
//
//   node --test web/test/android-ids.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { PHONE_N_KEY } from "../src/phone-locks.ts";
import { TAB_PHONE_KEY, openPhoneTab } from "../src/tab-phone.ts";
import { NEXT_KEY } from "../src/wasmdroid-delete.ts";
import { fileURLToPath } from "node:url";

const web = fileURLToPath(new URL("..", import.meta.url));
const read = (dir: string, ok: (name: string) => boolean): string[] =>
	readdirSync(web + dir).filter(ok).map((name) => readFileSync(`${web}${dir}/${name}`, "utf8"));

const components = read("src/components/android", (n) => n.endsWith(".tsx"));
const scripts = [
	...read("src", (n) => n === "android.ts" || /^android-.*\.ts$/.test(n) || /^wasmdroid.*\.ts$/.test(n)),
	...read("test", (n) => n.endsWith(".ts")),
];

const all = (sources: string[], re: RegExp): string[] => sources.flatMap((s) => [...s.matchAll(re)].map((m) => m[1] as string));

const literalIds = all(components, /\bid="([^"$`{}]+)"/g);
const prefixes = all(components, /\bid=\{`([^`$]*)\$\{/g);
const rendered = new Set(literalIds);

const taken = new Set([
	// The $ lookup, typed (a type argument) or not.
	...all(scripts, /\$(?:<[^>]+>)?\("([\w-]+)"\)/g),
	...all(scripts, /getElementById\("([\w-]+)"\)/g),
	...all(scripts, /querySelector(?:All)?\("#([\w-]+)"\)/g),
	// closest() with an id, the first of a list too (as the settings popover's test of a press).
	...all(scripts, /closest\("#([\w-]+)/g),
	"fb", "fresh", "row-home", // gpu/android/scripts/check.mjs
]);

const isRendered = (id: string): boolean => rendered.has(id) || prefixes.some((p) => id.startsWith(p));

test("every id the scripts and tests take is rendered", () => {
	const missing = [...taken].filter((id) => !isRendered(id)).sort();
	assert.deepEqual(missing, [], `taken: ${[...taken].sort().join(" ")}\nrendered: ${[...rendered].sort().join(" ")} ${prefixes.join("* ")}*`);
});

test("the prefixed ids are files-tab-, res-, look- and relay-os-", () => {
	assert.deepEqual([...new Set(prefixes)].sort(), ["files-tab-", "look-", "relay-os-", "res-"]);
});

test("the wired ids are each rendered exactly once", () => {
	const once = ["android", "start", "delete", "copy-link", "copy-link-text", "retry", "ts", "left", "fb", "row-back", "row-home", "row-apps",
		"row-apk", "row-full", "row-look", "row-off", "apkfile", "settings", "save", "sync", "stop", "restart", "cpus", "log", "android-settings",
		"details", "cpu-ask", "how", "fresh", "saved", "delete-download", "delete-download-yes", "delete-download-no", "row-save", "saved-card", "save-room",
		"welcome", "continue-saved", "start-new", "delete-saved", "delete-save-ask", "row-download", "saved-download", "room-download", "download-first", "load-file", "loadfile",
		"update-card", "continue-old", "start-latest", "gone-card", "delete-gone", "load-release", "unreadable-card", "delete-unreadable", "open-latest", "copy-file",
		"relay", "relay-url", "relay-use", "relay-note", "relay-refusal", "relay-restart", "relay-down", "relay-ours", "about-relay", "relay-run", "relay-link", "relay-use-mine",
		"relay-label", "relay-tile-ours", "relay-tile-own", "relay-cautious", "relay-later"];
	for (const id of once) assert.equal(literalIds.filter((x) => x === id).length, 1, `${id} rendered ${literalIds.filter((x) => x === id).length} times`);
});

test("the Android switch's items and its question's buttons are each rendered once, their ids written out", () => {
	// Written out, not android-${v}: a template would make "android-" a prefix and every android-* id pass the check above.
	for (const id of ["android-15", "android-16", "android-17", "android-ask-save", "android-ask-switch", "android-ask-cancel"])
		assert.equal(literalIds.filter((x) => x === id).length, 1, `${id} rendered ${literalIds.filter((x) => x === id).length} times`);
	assert.equal(components.join("\n").match(/<Dialog id="android-ask"/g)?.length, 1);
	assert.ok(taken.has("android-ask-save"), "android.ts wires Save and switch");
	assert.ok(!prefixes.some((p) => "android-15".startsWith(p)), "no prefix covers the switch's ids");
});

test("the typed lookups and closest() are collected", () => {
	for (const id of ["cpus", "save", "row-save", "row-apk", "apkfile", "start", "android-report-open", "continue-saved", "start-new", "delete-saved", "row-download", "saved-download",
		"room-download", "download-first", "load-file", "loadfile", "continue-old", "start-latest", "delete-gone"]) assert.ok(taken.has(id), id);
});

test("#cpus is a native select, and the android components draw one canvas (#fb, the page's first)", () => {
	assert.equal(components.join("\n").match(/<select id="cpus"/g)?.length, 1);
	assert.equal(components.join("\n").match(/<canvas\b/g)?.length, 1);
	assert.match(components.join("\n"), /<canvas id="fb"/);
});

const component = (name: string): string => readFileSync(`${web}src/components/android/${name}`, "utf8");

test("Load from file is a button with a hint when nothing is saved, a quiet link when something is", () => {
	const src = component("Landing.tsx");
	assert.match(src, /LOAD_FILE_HINT/);
	assert.match(src, /UploadIcon/);
	const cond = /const (\w+) = useAndroidUi\(\(s\) => s\.savedPhone === null && s\.unreadableSave === null && \(s\.canLoad \|\| s\.loading\)\)/.exec(src);
	assert.ok(cond, "the button form needs nothing saved and a file that can load");
	const v = cond[1];
	assert.match(src, new RegExp(`className=\\{${v} \\? "btn btn-sm" : "cc-link"\\}`));
	assert.match(src, new RegExp(`\\{${v} && <p id="load-file-hint" className="android-load-hint">`));
	assert.match(src, new RegExp(`aria-describedby=\\{${v} \\? "load-file-hint" : undefined\\}`));
});

test("the landing: Android above Screen when the page serves more than one version, Screen first for 17 alone; the other versions' saved phones under the switch", () => {
	const src = component("Landing.tsx");
	assert.match(src, /const versions = useAndroidUi\(\(s\) => s\.versions\);/);
	assert.match(src, /\{versions\.length > 1 \? <>\{androidRow\}\{screenRow\}<\/> : <>\{screenRow\}\{androidRow\}<\/>\}/);
	assert.match(src, /const screenRow = phase === "landing" && has1440 && \(\n\t\t<div className="cc-set"><span className="cc-label">Screen<\/span><ResSwitch \/>\{freshNote && <p className="android-pop-note">\{freshNote\}<\/p>\}<\/div>\n\t\);/);
	assert.match(src, /<span className="cc-label">Android<\/span><AndroidSwitch \/>\{otherSaves\.length > 0 && <p className="android-pop-note">\{otherSavesText\(otherSaves\)\}<\/p>\}/);
	assert.equal(src.split("<AndroidSwitch").length - 1, 1, "one switch on the landing");
	// android.ts names the served versions only, readable saves only, once it has read the visit's own.
	const page = readFileSync(`${web}src/android.ts`, "utf8");
	const at = page.indexOf("void savesOf(version, pageVersions, { readable: true }).then(uiOtherSaves, () => {});");
	assert.ok(at > page.indexOf("const claim = await claimPhone("), "after the tab's phone is claimed");
});

test("the screen question names the size and says whether a saved phone stays; Restart Android's own question is unchanged", () => {
	const src = component("RestartQuestion.tsx");
	for (const word of ["savedPhone", "unreadableSave"]) assert.match(src, new RegExp(word), word);
	assert.match(src, /title=\{size \? screenAsk\(size\) : RESTART_ASK\}/);
	assert.match(src, /msg=\{size \? screenNote\(size, hasSave\) : restartNote\(hasSave\)\}/);
	assert.match(src, /const size = ask\?\.res \?/);
});

test("the tiles carry their hover help as data-help, not a title, and the page mounts the hover box once", () => {
	const pop = component("SettingsPopover.tsx");
	assert.match(pop, /id="row-save"[^>]*data-help=\{SAVE_PHONE_TIP\}/);
	assert.match(pop, /id="row-download"[^>]*data-help=\{DOWNLOAD_TIP\}/);
	assert.ok(!/title=\{(SAVE_PHONE|DOWNLOAD|INSTALL_APK)_TIP\}/.test(pop));
	const row = component("PhoneRow.tsx");
	assert.match(row, /id="row-apk"[^>]*data-help=\{INSTALL_APK_TIP\}/);
	assert.ok(!/title=\{INSTALL_APK_TIP\}/.test(row));
	assert.ok(!row.includes("pick an APK, or drop one"));
	assert.equal(component("Page.tsx").match(/<HelpTip \/>/g)?.length, 1);
	assert.match(component("HelpTip.tsx"), /createPortal\(/);
});

test("Share's tile has the Beta badge beside its label, out of its name, and the hint first in its hover help and as its description", () => {
	const tile = /<button id="row-share"[^>]*>[\s\S]*?<\/button>/.exec(component("SettingsPopover.tsx"))?.[0] ?? "";
	assert.match(tile, /data-help=\{`\$\{SHARE_BETA_HINT\} \$\{SHARE_TIP\}`\}/);
	assert.match(tile, /aria-description=\{SHARE_BETA_HINT\}/);
	assert.ok(!/\btitle=/.test(tile), "the hover help is data-help, not a title");
	assert.match(tile, /<span className="cc-tile-name">\{SHARE_LABEL\}<span className="cc-beta" aria-hidden="true">\{SHARE_BETA_LABEL\}<\/span><\/span>/);
	const css = readFileSync(`${web}src/android.css`, "utf8");
	assert.match(css, /\n\.cc-tile-name \{[^}]*white-space: nowrap/);
	assert.match(css, /\n\.cc-beta \{[^}]*var\(--color-accent\)/);
	// The stacked row has no width to spare (390 px fits all three tiles by 2 px): there the badge takes none.
	assert.match(css, /\n#android\[data-layout="stack"\] #row-share \{ position: relative; \}/);
	assert.match(css, /\n#android\[data-layout="stack"\] \.cc-beta \{[^}]*position: absolute/);
});

test("the theme switch is Theme with a sun or a moon, and no visible text says Look", () => {
	const row = component("PhoneRow.tsx");
	assert.match(row, /theme === "dark" \? <MoonIcon size=\{16\} \/> : <SunIcon size=\{16\} \/>/);
	assert.match(row, /THEME_LABEL/);
	assert.ok(!row.includes("WallpaperIcon") && !/>Look</.test(row));
	assert.match(row, /s\.theme\)/);
	assert.match(component("SettingsPopover.tsx"), /id="look-label"[^>]*>\{THEME_LABEL\}/);
	for (const src of components) {
		const text = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
		assert.ok(!/>[^<{]*\bLook\b/.test(text), "a component still says Look");
	}
});

test("the mascot is the favicon and sits left of the wordmark, its URL from Vite", () => {
	const html = readFileSync(`${web}android.html`, "utf8");
	const icons = html.match(/<link rel="icon"[^>]*>/g) ?? [];
	assert.equal(icons.length, 1);
	assert.match(icons[0] as string, /type="image\/svg\+xml"[^>]*wasmdroid-mascot\.svg/);
	const row = component("BrandRow.tsx");
	assert.match(row, /import \w+ from "[^"]*wasmdroid-mascot\.svg\?url"/);
	const img = row.indexOf('<img src={MASCOT_URL} width={56} height={56} alt=""');
	assert.ok(img >= 0 && img < row.indexOf('className="android-brand"'));
	const sha = (p: string): string => createHash("sha256").update(readFileSync(p)).digest("hex");
	assert.equal(sha(`${web}src/assets/wasmdroid-mascot.svg`), "687b118b7ed76790dd94867a2ea6101f89ffa087a93b5ad714ba0202867eb2fd");
});

test("the page's description names no Android version: the page serves more than one", () => {
	const html = readFileSync(`${web}android.html`, "utf8");
	const meta = html.match(/<meta name="description" content="([^"]*)" \/>/);
	assert.equal(meta?.[1], "Android, running entirely in your browser: a real Android phone (LineageOS) in this tab, on a Linux kernel compiled to WebAssembly. Built on unkernel.");
	assert.ok(!/Android 1\d|LineageOS \d/.test(meta[1]));
	// Nor does its head comment.
	assert.ok(!/Android 1\d|LineageOS \d/.test(html), "no version anywhere in android.html");
});

test("the wordmark is Jersey 10, served by the page", () => {
	const css = readFileSync(`${web}src/android.css`, "utf8");
	const faces = css.match(/@font-face\s*\{[^}]*\}/g) ?? [];
	const face = faces.filter((f) => f.includes('font-family: "kw-wordmark"'));
	assert.equal(face.length, 1);
	assert.match(face[0] as string, /url\("\.\/assets\/fonts\/jersey10-latin\.woff2"\)/);
	assert.match(face[0] as string, /font-display: block/);
	const brand = css.match(/\.android-brand \{[^}]*\}/)?.[0] ?? "";
	assert.match(brand, /font-family: "kw-wordmark",/);
	assert.match(brand, /font-size: 32px/);
	assert.match(css, /\.android-brand-row img \{[^}]*width: 55\.5px; height: 55\.5px/);
	const sha = (p: string): string => createHash("sha256").update(readFileSync(p)).digest("hex");
	assert.equal(sha(`${web}src/assets/fonts/jersey10-latin.woff2`), "c7ea08dca3e711a1e30c3d8faec7e2a50c08f32cfbc0f01f38e456cfdd11983b");
	assert.ok(readFileSync(`${web}src/assets/fonts/OFL.txt`, "utf8").startsWith("Copyright 2023 The Soft Type Project Authors"));
	assert.match(readFileSync(`${web}vite.config.ts`, "utf8"), /src\/assets\/fonts\/OFL\.txt/);
	assert.match(readFileSync(`${web}../THIRD-PARTY.md`, "utf8"), /Jersey 10/);
});

test("the Debug panel's bug is Lucide's icon: THIRD-PARTY.md's part on the page names it with Lucide's ISC notice", () => {
	const notice = readFileSync(`${web}../THIRD-PARTY.md`, "utf8");
	const page = notice.slice(notice.indexOf("\n## The page\n"));
	assert.ok(page.length > 20, "the page's part");
	assert.match(page, /"bug" icon of \[Lucide\]\(https:\/\/lucide\.dev\)/);
	assert.match(page, /BugIcon/);
	for (const line of ["ISC License", "Copyright (c) 2026 Lucide Icons and Contributors", "copyright notice and this permission notice appear in all copies.", "OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE."])
		assert.ok(page.includes(line), line);
	assert.match(readFileSync(`${web}src/components/icons.tsx`, "utf8"), /export const BugIcon/);
});

test("delete branch: a saved phone that stays is told to the page; deleteStored loops over clearedKeys", () => {
	const src = readFileSync(`${web}src/android.ts`, "utf8");
	const branch = src.slice(src.indexOf('if (next === "delete" || next === "delete-download")'));
	const at = branch.indexOf("listPhones(version"), ui = branch.indexOf("uiSavedPhone("), circle = branch.indexOf('setCircle({ kind: "deleted"');
	assert.ok(at > 0 && at < ui && ui < circle, "uiSavedPhone( sits between the version's phones read and the deleted circle");
	assert.match(branch.slice(at, ui), /isSaved\(newest\.saved\)/);
	assert.match(readFileSync(`${web}src/wasmdroid-delete.ts`, "utf8"), /for \(const k of o\.mark === null \? \(choices \? CHOICE_KEYS : \[\]\) : clearedKeys\(choices, o\.mark\)\)/);
	assert.match(branch, /if \(!all && out\.kind === "deleted" && !stays && !othersSaved\) forgetChoices\(/);
	// The full Delete only: the other served versions, each while no tab runs it, before the circle.
	const others = branch.indexOf("others = await deleteOthers(version, pageVersions, lockIfFree(locks));");
	assert.ok(others > 0 && others < circle, "deleteOthers before the circle");
	assert.match(branch, /if \(all && out\.kind === "deleted"\) \{\n\t\t\ttry \{\n\t\t\t\tothers = await deleteOthers\(/);
	assert.match(branch, /setCircle\(\{ kind: "deleted", \.\.\.\(stays \? \{ saved: true \} : \{\}\), \.\.\.\(leftWords\.length \? \{ others: left \} : \{\}\), \.\.\.\(onlyThis \? \{ download: version \} : \{\}\) \}\)/);
	// Names go to the circle only: the status line counts them (savedStay).
	assert.match(branch, /const left = \{ \.\.\.others, skipped, phones: stored\.phones \};/);
	assert.match(branch, /savedStay\(stored\.phones\.length\)/);
	assert.ok(!/status\([^;]*stored\.phones\.(?!length)/.test(branch), "no phone name on a status line");
	// Delete download names the version only on a page of more than one, with no saved phone of it left.
	assert.match(branch, /const onlyThis = !all && !stays && !stored\.files && pageVersions\.length > 1 && \(await othersKeep\(version\)\.catch\(\(\) => false\)\);/);
	const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(`${d}/${e.name}`) : /\.tsx?$/.test(e.name) ? [readFileSync(`${d}/${e.name}`, "utf8")] : []);
	const every = [...walk(`${web}src`), ...walk(`${web}test`)];
	assert.ok(!every.some((s) => s.includes("KEPT" + "_KEYS")), "the old key list is gone");
});

test("Files' controls follow filesOff: the tiles, the tabs, Save and Save all; a pick goes through filesPicked; Esc on the open portal gives the focus to Add files", () => {
	const row = component("PhoneRow.tsx"), panel = component("FilesPanel.tsx"), portal = component("FilesPortal.tsx");
	assert.match(row, /const off = useAndroidUi\(filesOff\);/);
	assert.match(row, /onChange=\{picked\}/);
	assert.match(row, /filesPicked\(files\)/);
	assert.ok(!row.includes("uiFiles({ filesOpen: false });\n\tif (files.length)"), "the pick does not close the wide panel itself");
	assert.match(panel, /const off = useAndroidUi\(filesOff\);/);
	assert.match(panel, /id=\{`files-tab-\$\{t\}`\}[^>]*disabled=\{off\}/);
	assert.match(panel, /className="btn btn-sm files-save" disabled=\{busy \|\| off\}/);
	assert.match(panel, /id="files-save-all"[^>]*disabled=\{!ok \|\| ok\.files\.length === 0 \|\| busy \|\| off\}/);
	assert.match(portal, /closePortal\(\);\n\s*if \(focused\) document\.getElementById\("row-addfiles"\)\?\.focus\(\);/);
});

test("Esc in the terminal's panel is the shell's: the portal's Esc leaves it alone there, as in the Get files panel", () => {
	const portal = component("FilesPortal.tsx");
	const at = portal.indexOf("function escElsewhere(");
	const esc = portal.slice(at, portal.indexOf("\n}\n", at));
	assert.match(esc, /el\.closest\("#files-panel, #term-panel"\)/);
	assert.match(component("TermPanel.tsx"), /<section id="term-panel"/);
	// A click on the panel's head or note (no control there) focuses the panel, not the page's body, so closest() finds it.
	assert.match(component("TermPanel.tsx"), /<section id="term-panel"[^>]*\btabIndex=\{-1\}/);
	assert.match(readFileSync(`${web}src/android.css`, "utf8"), /#term-panel:focus \{ outline: none; \}/);
});

test("the files tiles, input, panel and sheet are rendered once, the tiles with their hover help", () => {
	for (const id of ["row-addfiles", "row-getfiles", "row-files", "filesinput", "files-panel", "files-sheet", "files-add", "files-save-all"])
		assert.equal(literalIds.filter((x) => x === id).length, 1, `${id} rendered ${literalIds.filter((x) => x === id).length} times`);
	const row = component("PhoneRow.tsx");
	assert.match(row, /id="row-addfiles"[^>]*data-help=\{ADD_FILES_TIP\}/);
	assert.match(row, /id="row-getfiles"[^>]*data-help=\{GET_FILES_TIP\}/);
	assert.match(row, /id="filesinput"[^>]*type="file"[^>]*multiple/);
	assert.ok(!/id="filesinput"[^>]*accept=/.test(row));
});

test("the Debug tile, the side column and the Debug panel are each rendered once; the column sits between the phone and the controls", () => {
	for (const id of ["row-debug", "side", "debug-panel"])
		assert.equal(literalIds.filter((x) => x === id).length, 1, `${id} rendered ${literalIds.filter((x) => x === id).length} times`);
	const page = component("Page.tsx");
	const phone = page.indexOf("<Phone />"), side = page.indexOf("<Side />"), column = page.indexOf("<Column />");
	assert.ok(phone > 0 && phone < side && side < column, "Phone, then the side column, then Column");
	assert.match(page, /<div id="side" ref=\{ref\}><DebugPanel \/><\/div>/);
	assert.match(component("PhoneRow.tsx"), /id="row-debug"[^>]*aria-controls="debug-panel"/);
});

test("renew: newPhone's set restore passes renew true; continueTo passes false", () => {
	const src = readFileSync(`${web}src/android.ts`, "utf8");
	const body = (from: string) => {
		const at = src.indexOf(from);
		assert.ok(at >= 0, from);
		return src.slice(at, src.indexOf("\n}\n", at));
	};
	assert.match(src, /\ninterface Restored \{ m: \{ gpu: GpuManifestPart \}; night: Night\["mode"\] \| null; tries: number; renew: boolean \}\n/);
	assert.ok(body("async function newPhone(").includes('phoneRuns(vm, s, plan ? { m: plan.m, night: visit.saved, tries, renew: renewFor("set") } : undefined, crypto.randomUUID(), releaseLock);'));
	// A Continue, a loaded file and a received share all continue the saved phone here.
	assert.ok(body("async function continueTo(").includes('phoneRuns(r.vm, s, { m, night: schemeNight(m.scheme), tries: r.tries, renew: renewFor("saved") }, m.phoneId, releaseLock);'));
	assert.equal(src.split("renewFor(").length - 1, 2, "no other restore picks its renewal");
	assert.equal(src.split("phoneRuns(").length - 1, 3, "the function and its two uses");
	assert.match(body("async function wakeRestored("), /await restoreWake\(vm, \{\n\t\trenew: from\.renew, network: !!net,\n/);
});

/** android.ts's function `name`'s body (to its closing brace at the line start). */
const fnBody = (src: string, from: string): string => {
	const at = src.indexOf(from);
	assert.ok(at >= 0, from);
	return src.slice(at, src.indexOf("\n}\n", at));
};
const page = () => readFileSync(`${web}src/android.ts`, "utf8");

test("tabs: main takes the phone number before any request to the Worker and shows PHONES_FULL when none is free", () => {
	const main = fnBody(page(), "async function main(");
	const normal = main.slice(main.indexOf("const support = await checkSupport();"));
	const n = normal.indexOf("const n = await tabNumber(locks);");
	assert.ok(n > 0, "the number in main's own path");
	for (const req of ["siteGpu()", "startSession(", "openStore(", "claimPhone(", "startPhone(", "sweepDisks("]) assert.ok(normal.indexOf(req) > n, `${req} after the number`);
	assert.ok(normal.indexOf("webCpuBlocker(") < n, "after the support checks");
	assert.match(normal.slice(n), /^const n = await tabNumber\(locks\);\n\tif \(n === null\) \{\n\t\tstatus\("stage", `not started: \$\{PHONES_FULL\}`\);\n\t\treturn setCircle\(\{ kind: "failed", text: PHONES_FULL \}\);\n\t\}/);
	// The number goes into sessionStorage for the reload, and the store has it before the phone is known.
	const take = fnBody(page(), "async function tabNumber(");
	assert.match(take, /takePhoneNumber\(\{ locks, last \}\)/);
	assert.match(take, /sessionStorage\.setItem\(PHONE_N_KEY, String\(got\.n\)\)/);
	assert.match(take, /uiPhoneNumber\(got\.n\);/);
	// No one-tab lock any more: the phone's, the store's and the number's.
	assert.ok(!/\b(takeLock|oneTab)\(/.test(page()));
	const sweep = normal.indexOf("sweepDisks({ locks })");
	assert.ok(sweep > n && sweep < normal.indexOf("const claim = await claimPhone("), "the sweep before the claim");
});

test("tabs: boot() resets only the tab's phone disk; seedData and the continue's seed use it; create() passes every restore through onStore", () => {
	const src = page();
	assert.equal(src.split("resetDataDisk(").length - 1, 1, "one reset");
	assert.match(fnBody(src, "async function boot("), /await resetDataDisk\(disk\);/);
	assert.equal(src.split("importDataDisk(").length - 1, 2, "two seeds");
	assert.match(fnBody(src, "async function seedData("), /importDataDisk\(bytes, \{ \.\.\.disk, size: m\.data\.diskSize/);
	assert.match(fnBody(src, "async function continueSaved("), /importDataDisk\(bytes, \{ \.\.\.disk, size: d\.diskSize/);
	// The tab's disk is its phone's; plans and saves name the version's.
	assert.match(fnBody(src, "function takeKey("), /\n\tdisk = phoneDisk\(key\);/);
	assert.match(src, /const p = planOf\(r\.m, r\.url, PAGE, s, !!net, versionDisk, RES\[res\]\);/);
	assert.match(src, /gl: s\.gl, disk: versionDisk, store: disk,/);
	const create = fnBody(src, "async function create(");
	assert.match(create, /onStore\(restore\.disks, 0, "kwdisk:" \+ disk\.name \+ "-" \+ disk\.version\)/);
	assert.match(create, /disks: \[\{ kind: "data", template: "bundled", \.\.\.disk \}\]/);
	assert.match(create, /restore: onDisk, transferRestore: true/);
});

test("tabs: Start a new phone claims a new id and removes no saved phone", () => {
	const src = page();
	const fresh = fnBody(src, "async function newPhone(");
	assert.match(fresh, /if \(androidUi\.get\(\)\.tab\?\.saved\) await newTabPhone\(\);/);
	assert.ok(fresh.indexOf("await newTabPhone();") < fresh.indexOf("enterPhone("), "before the phone starts");
	const tab = fnBody(src, "async function newTabPhone(");
	assert.match(tab, /const \{ key, held \} = await newKey\(version, navigator\.locks\);/);
	assert.match(tab, /takeKey\(key, held, madeUpName\(knownNames\), false\);/);
	for (const body of [fresh, tab]) assert.ok(!/\.remove\(|removePhone\(/.test(body), "nothing removed");
	// takeKey lets the old phone's lock go only once the new one is held.
	const take = fnBody(src, "function takeKey(");
	assert.ok(take.indexOf("tabHeld.release()") > 0);
	assert.match(src, /start: next === "start"/);
});

test("tabs: the store prunes only through holdStore", () => {
	const src = page();
	assert.equal(src.split("vstore.prune(").length - 1, 1, "one prune");
	assert.equal(src.split("holdStore({").length - 1, 1);
	const visit = fnBody(src, "async function visitFor(");
	assert.match(visit, /await holdTheStore\(plan \? \(\) => prune\(keepOf\(\)\) : async \(\) => \{\}\);/);
	assert.ok(!/await prune\(/.test(visit), "no second prune");
	assert.ok(!/\b(holdPrune|visitKeep)\b/.test(src), "the old-save hold's prune is gone");
	const hold = fnBody(src, "function holdTheStore(");
	assert.match(hold, /holdStore\(\{ locks: navigator\.locks, v: version, prune \}\)/);
	// A failed prune is noted (no name) and the store held all the same.
	assert.match(hold, /return holdLock\(navigator\.locks, storeLock\(version\), "shared"\);/);
	// Held until the machine ends, with the phone's lock (releaseTab).
	assert.match(fnBody(src, "function releaseTab("), /storeHeld = null;/);
});

test("tabs: no askToReplace, replaceNeeded or ReplaceQuestion is left", () => {
	const walk = (d: string): Array<[string, string]> => readdirSync(d, { withFileTypes: true }).flatMap((e) =>
		e.isDirectory() ? walk(`${d}/${e.name}`) : /\.tsx?$/.test(e.name) && e.name !== "android-ids.test.ts" ? [[e.name, readFileSync(`${d}/${e.name}`, "utf8")] as [string, string]] : []);
	const gone = ["askToReplace", "replaceNeeded", "ReplaceQuestion", "askReplace", "answerReplace", "replaceAsk", "replaceNote", "REPLACE_ASK", "REPLACE_LABEL", "replace-ask"];
	for (const [name, text] of [...walk(`${web}src`), ...walk(`${web}test`)])
		for (const word of gone) assert.ok(!text.includes(word), `${word} in ${name}`);
	// A received phone is added beside the others: its share asks nothing.
	assert.match(page(), /replace: async \(\) => true,/);
});

test("tabs: the start mark is startMarkOf(n)", () => {
	const src = page();
	assert.ok(!/\bSTART_MARK\b/.test(src), "android.ts never names /v10/'s mark");
	const mark = fnBody(src, "function startMark(");
	assert.match(mark, /localStorage\.setItem\(startMarkOf\(tabN\), JSON\.stringify\(\{ time: Date\.now\(\), stage: "restore", phone: tabKey\.id \}\)\)/);
	assert.match(mark, /localStorage\.removeItem\(startMarkOf\(tabN\)\)/);
	assert.match(src, /staleStart\(localStorage\.getItem\(startMarkOf\(n\)\), Date\.now\(\)\)/);
	assert.ok(!/reloadFor\([^)]*START_MARK/.test(src));
	assert.match(readFileSync(`${web}src/android-ui.ts`, "utf8"), /reloadFor\(next, sessionStorage, localStorage, startMarkOf\(androidUi\.get\(\)\.debug\.phone\), \(\) => location\.reload\(\)\)/);
	assert.ok(!/\bSTART_MARK\b/.test(readFileSync(`${web}src/wasmdroid-delete.ts`, "utf8")), "deleteStored clears the mark it is given");
});

test("tabs: every Debug session gets the tab's number, none 0", () => {
	const src = page();
	for (const f of ["netControl", "deviceControl", "adbBridge"]) assert.match(src, new RegExp(`${f}\\(\\{ phone: \\(\\) => androidUi\\.get\\(\\)\\.debug\\.phone`), f);
	assert.ok(!/debug\.ready\(vm, 0\)/.test(src), "no debug.ready with phone 0");
	assert.equal([...src.matchAll(/debug\.ready\(vm, androidUi\.get\(\)\.debug\.phone\)/g)].length, 3);
	assert.ok(!/\bphone: 0\b/.test(src));
});

test("#new-tab-phone and #phones-warn rendered once", () => {
	assert.equal(all(components, /\bid="(new-tab-phone)"/g).length, 1);
	assert.equal(all(components, /\bid="(phones-warn)"/g).length, 1);
});

test("tabs: New phone in a new tab sets Next \"start\" for the new tab only", () => {
	assert.match(page(), /\$<HTMLButtonElement>\("new-tab-phone"\)\.onclick = \(\) => openPhoneTab\(sessionStorage, /);
	assert.match(page(), /window\.open\(`\$\{location\.pathname\}\?android=\$\{version\}`\)/);
	// The copy window.open makes: Next "start" and no number or phone of this tab; this tab keeps its own.
	const store = new Map<string, string>([["other", "x"], [PHONE_N_KEY, "1"], [TAB_PHONE_KEY, "abc"]]);
	const session = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
	let copy: Map<string, string> | null = null;
	openPhoneTab(session, () => { copy = new Map(store); });
	assert.deepEqual([...copy!].sort(), [["other", "x"], [NEXT_KEY, "start"]]);
	assert.deepEqual([...store].sort(), [["other", "x"], [PHONE_N_KEY, "1"], [TAB_PHONE_KEY, "abc"]]);
	assert.throws(() => openPhoneTab(session, () => { throw new Error("blocked"); }), /blocked/);
	assert.equal(store.has(NEXT_KEY), false);
	assert.equal(store.get(PHONE_N_KEY), "1");
});
