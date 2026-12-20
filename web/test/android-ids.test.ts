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
		"details", "cpu-ask", "how", "fresh", "saved", "delete-download", "delete-download-yes", "delete-download-no", "row-save", "replace-ask", "saved-card", "save-room",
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
	assert.ok(at > page.indexOf("const found = await phone.withLock(() => phone.read(), holds);"), "after the visit's own saved phone is read under the lock");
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
	const at = branch.indexOf("phone.read()"), ui = branch.indexOf("uiSavedPhone("), circle = branch.indexOf('setCircle({ kind: "deleted"');
	assert.ok(at > 0 && at < ui && ui < circle, "uiSavedPhone( sits between phone.read() and the deleted circle");
	assert.match(branch.slice(at, ui), /isSaved\(kept\)/);
	assert.match(readFileSync(`${web}src/wasmdroid-delete.ts`, "utf8"), /for \(const k of clearedKeys\(saved, START_MARK\)\)/);
	assert.match(branch, /if \(!all && out\.kind === "deleted" && kept === null && !othersSaved\) forgetChoices\(/);
	// The full Delete only: the other served versions, each under its own lock, before this version's lock goes.
	const others = branch.indexOf("left = await deleteOthers(version, pageVersions, lockIfFree(navigator.locks));");
	assert.ok(others > 0 && others < branch.indexOf("releaseLock();") && others < circle, "deleteOthers before the lock goes and the circle");
	assert.match(branch, /if \(all && out\.kind === "deleted"\) \{\n\t\t\ttry \{\n\t\t\t\tleft = await deleteOthers\(/);
	assert.match(branch, /setCircle\(\{ kind: "deleted", \.\.\.\(stays \? \{ saved: true \} : \{\}\), \.\.\.\(leftWords\.length \? \{ others: left \} : \{\}\), \.\.\.\(onlyThis \? \{ download: version \} : \{\}\) \}\)/);
	// Delete download names the version only on a page of more than one, with no saved phone of it left.
	assert.match(branch, /const onlyThis = !all && !stays && pageVersions\.length > 1 && \(await othersKeep\(version\)\.catch\(\(\) => false\)\);/);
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
