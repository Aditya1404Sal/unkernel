// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Guard: every element id the android page's scripts and tests take is rendered by a component, and the
// ids the restore check needs are rendered exactly once; #cpus stays a native select and #fb the one canvas; no
// element android.ts gives a property handler has a React onClick or onChange. Reads the sources as text (Node cannot
// load .tsx).
//
//   node --test web/test/android-ids.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { parseSync } from "vite";
import type { SharedFile } from "../src/android-files.ts";
import { androidUi, filesApi, setFilesApi, uiFiles, type FilesApi, type FoldersUi } from "../src/android-ui.ts";
import {
	ABOUT_SECTIONS, DCIM_LABEL, FILES_DROP, FILES_EMPTY, FILES_READING, GET_LABEL, GET_ZIP_LABEL, GETTING_LABEL, getFolderLabel, LOAD_FILE_LABEL, NEW_PHONE_LABEL, PHONES_LABEL, RECENT_LABEL, SIDE_LABEL, THIS_FACTS,
	OTHER_PHONES_LABEL, RESTART_LABEL, restartNote, restartShort, thisAndroid, thisSetup, type FilesTab,
} from "../src/wasmdroid-text.ts";
import { fakeAt, fakeEl, type FakeEl } from "./fake-element.ts";
import { loadTsx } from "./load-tsx.ts";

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

test("the prefixed ids are res-, look- and relay-os-", () => {
	assert.deepEqual([...new Set(prefixes)].sort(), ["look-", "relay-os-", "res-"]);
});

test("the wired ids are each rendered exactly once", () => {
	const once = ["android", "start", "delete", "copy-link", "copy-link-text", "retry", "ts", "left", "fb", "row-back", "row-home", "row-apps",
		"row-apk", "row-full", "row-off", "apkfile", "settings", "save", "sync", "stop", "restart", "cpus", "log", "android-settings",
		"details", "cpu-ask", "how", "fresh", "saved", "delete-download", "delete-download-yes", "delete-download-no", "row-save", "saved-card", "save-room",
		"welcome", "continue-saved", "start-new", "delete-saved", "delete-save-ask", "row-download", "saved-download", "room-download", "download-first", "load-file", "loadfile",
		"update-card", "continue-old", "start-latest", "gone-card", "delete-gone", "load-release", "unreadable-card", "delete-unreadable", "open-latest", "copy-file",
		"relay", "relay-url", "relay-use", "relay-note", "relay-refusal", "relay-restart", "relay-down", "relay-ours", "about-relay", "relay-run", "relay-link", "relay-use-mine",
		"kind-lite", "relay-label", "relay-tile-ours", "relay-tile-own", "relay-tile-server", "relay-later", "relay-guide", "net-back", "net-route", "net-lan"];
	for (const id of once) assert.equal(literalIds.filter((x) => x === id).length, 1, `${id} rendered ${literalIds.filter((x) => x === id).length} times`);
});

test("ids: #relay-down, #android-error, #fresh, #saved, #phones-warn, #low-memory and #last-stopped are rendered once", () => {
	const src = component("Notices.tsx");
	for (const id of ["relay-down", "android-error", "fresh", "saved", "phones-warn", "low-memory", "last-stopped"]) {
		assert.equal(literalIds.filter((x) => x === id).length, 1, `${id} rendered ${literalIds.filter((x) => x === id).length} times`);
		assert.match(src, new RegExp(`\n\t\t\t<Notice id="${id}" `), `${id}'s card is under no condition`);
	}
});

test("#row-ai, #ai-link, #ai-copy and #ai-panel are rendered once", () => {
	for (const id of ["row-ai", "ai-link", "ai-copy", "ai-panel", "ai-mode", "ai-mode-note"])
		assert.equal(literalIds.filter((x) => x === id).length, 1, `${id} rendered ${literalIds.filter((x) => x === id).length} times`);
	// The rail's AI opens the panel it names; the panel's Close gives the focus back to it.
	const rail = readFileSync(`${web}src/components/android/Rail.tsx`, "utf8"), side = readFileSync(`${web}src/components/android/SidePanel.tsx`, "utf8");
	assert.match(rail, /<Item id="row-ai" p="ai" controls="ai-panel"/);
	assert.match(side, /<Panel id="ai-panel" back="row-ai" p="ai"/);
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

test("About: each of ABOUT_SECTIONS has its Section (the jump buttons' targets), in order", () => {
	const about = component("AboutSheet.tsx");
	assert.deepEqual([...about.matchAll(/<Section k="(\w+)"/g)].map((m) => m[1]), ABOUT_SECTIONS.map(([k]) => k));
	assert.match(about, /ABOUT_SECTIONS\.map\(\(\[k, title\]\) => <button key=\{k\} type="button" onClick=\{\(\) => jump\(k\)\}>/);
});

test("About and What's new give the focus back to their opener on close, else to the rail's Settings", () => {
	for (const name of ["AboutSheet.tsx", "WhatsNewSheet.tsx"]) {
		const src = component(name);
		assert.match(src, /useFocusBack\(open\);/, name);
		assert.ok(!src.includes('getElementById("settings")'), name);
	}
	const hook = readFileSync(`${web}src/components/android/sheet-focus.ts`, "utf8");
	// Kept before the dialog takes the focus; on close the opener while it shows, then the rail's Settings (#settings).
	assert.match(hook, /useLayoutEffect\(\(\) => \{\s*if \(!open \|\| was\.current\) return;/);
	assert.match(hook, /export function useFocusBack\(open: boolean, fallback = "settings"\): void/);
	assert.match(hook, /\[opener\.current, \.\.\.fallbacks\(fallback\)\]\.find\(shows\)\?\.focus\(\)/);
	// In the phone layout the rail's Settings does not show: the tab bar's More, which holds Settings, does.
	assert.match(hook, /const fallbacks = \(id: string\) => \[document\.getElementById\(id\), document\.getElementById\(TABBAR_IDS\.more\)\];/);
	// The opener from the click's button, as Safari and Firefox on macOS leave the focus on the page.
	assert.match(hook, /const a = pressed \?\? document\.activeElement;/);
	assert.equal(component("BrandRow.tsx").match(/openedBy\(e\.currentTarget\);/g)?.length, 2);
});

test("Settings' Help and This phone's Advanced are today's controls; Advanced keeps its ids, Turn off is the power key's", () => {
	const settings = component("SettingsPanel.tsx");
	const at = settings.indexOf('<nav className="b-set-list" aria-label="Help">');
	const nav = settings.slice(at, settings.indexOf("</nav>", at));
	assert.deepEqual([...nav.matchAll(/<button(?: id="([\w-]+)")?/g)].map((m) => m[1] ?? null), [null, null, null, "android-report-open", "settings-details"]);
	for (const label of ["<span>{KEYS_LABEL}</span>", "<span>{NEWS_LABEL}</span>", "<span>{APP_WORKS_LABEL}</span>", "<span>{REPORT_PROBLEM_LABEL}</span>", "<span>{DETAILS_LABEL}</span>", "{LEGAL_LINK}", "{LICENCES_LINK}"]) assert.ok(nav.includes(label), label);
	assert.match(nav, /aria-controls="apk-panel"/);
	assert.ok(!/id="delete-download/.test(settings) && !settings.includes("row-off"), "This phone's, not Settings'");
	const phone = component("ThisPhone.tsx");
	const adv = phone.slice(phone.indexOf('<div id="android-advanced"'), phone.indexOf("function AdvancedRow"));
	assert.deepEqual([...adv.matchAll(/\bid="([\w-]+)"/g)].map((m) => m[1]), ["android-advanced", "save", "sync", "stop", "delete-download-yes", "delete-download-no", "delete-download"]);
	assert.match(adv, /<AdvancedRow id="save"[^\n]*\bhidden\b/);
	// Advanced is folded at first and hidden, never unmounted, while folded.
	assert.match(phone, /<div id="android-advanced" hidden=\{!advanced\} className="cc-advanced">/);
	// Its toggle is a row of This phone's list, as Full screen's and Restart's.
	assert.match(phone, /<button id="advanced" type="button" className="b-item" aria-expanded=\{advanced\} aria-controls="android-advanced"\n\t+onClick=\{\(\) => androidUi\.set\(\(s\) => \(\{ advanced: !s\.advanced \}\)\)\}>/);
	assert.ok(!/cc-link-tile|cc-link-chev/.test(readFileSync(new URL("../src/android.css", import.meta.url), "utf8")), "the old tile's rules are gone");
	// Each row is the button: its name and its note (the button's description) inside it.
	assert.match(phone, /<button id=\{id\} type="button" className="cc-adv-row"[^\n]*aria-label=\{name\} aria-describedby=\{noteId\}/);
});

test("Load from file is a button with a hint when nothing is saved, a quiet link when something is", () => {
	const src = component("PhonesPanel.tsx");
	assert.match(src, /LOAD_FILE_HINT/);
	assert.match(src, /UploadIcon/);
	const cond = /const (\w+) = useAndroidUi\(\(s\) => s\.savedPhone === null && s\.unreadableSave === null && \(s\.canLoad \|\| s\.loading\)\)/.exec(src);
	assert.ok(cond, "the button form needs nothing saved and a file that can load");
	const v = cond[1];
	assert.match(src, new RegExp(`className=\\{${v} \\? "btn btn-sm" : "cc-link"\\}`));
	assert.match(src, new RegExp(`\\{${v} && <p id="load-file-hint" className="android-load-hint">`));
	assert.match(src, new RegExp(`aria-describedby=\\{${v} \\? "load-file-hint" : undefined\\}`));
});

test("New phone: the version list (every served version, 17 L with 17), the other versions' saved phones under it, then Screen and CPUs", () => {
	const src = component("PhonesPanel.tsx");
	ordered(fnBody(src, "function NewPhone("), ["<AndroidSwitch />", '{otherSaves.length > 0 && <p className="b-note">{otherSavesText(otherSaves)}</p>}', "<ResSwitch />", "<CpuSeg />"]);
	// The Screen row's one note is the switch's own (ResSwitch.tsx); before Start only, as the running one is Settings'.
	assert.match(src, /const screen = useAndroidUi\(\(s\) => s\.phase === "landing" && s\.has1440\);/);
	assert.ok(!src.includes("freshNote"));
	assert.equal(src.split("<AndroidSwitch").length - 1, 1, "one switch in New phone");
	// A page that serves 17 alone still lists it (and 17 L); the running switch needs two versions.
	assert.match(component("AndroidSwitch.tsx"), /if \(!here \|\| \(running && versions\.length < 2\)\) return null;/);
	// android.ts names the served versions only, readable saves only (pre-v11 or not), once it has read the visit's own.
	const page = readFileSync(`${web}src/android.ts`, "utf8");
	const at = page.indexOf("void phonesKept(version, undefined, { readable: true, among: pageVersions }).then(uiOtherSaves, () => {});");
	assert.ok(at > page.indexOf("const claim = await claimPhone("), "after the tab's phone is claimed");
});

test("the screen and Kind questions name what changes and say whether a saved phone stays; Restart Android's own question is unchanged", () => {
	const src = component("RestartQuestion.tsx");
	for (const word of ["savedPhone", "unreadableSave"]) assert.match(src, new RegExp(word), word);
	assert.match(src, /title=\{size \? screenAsk\(size\) : kind \? kindAsk\(kind\) : RESTART_ASK\}/);
	assert.match(src, /msg=\{size \? screenNote\(size, hasSave\) : kind \? kindNote\(kind, hasSave\) : restartNote\(hasSave\)\}/);
	assert.match(src, /\} else if \(ask\?\.kind\) restartAsKind\(ask\.kind\);\s*else reloadWith\("restart"\);/);
	assert.match(src, /const size = ask\?\.res \?/);
});

test("the tiles carry their hover help as data-help, not a title, and the page mounts the hover box once", () => {
	const pop = component("ThisPhone.tsx");
	assert.match(pop, /id="row-save"[^>]*data-help=\{SAVE_PHONE_TIP\}/);
	assert.match(pop, /id="row-download"[^>]*data-help=\{DOWNLOAD_TIP\}/);
	assert.ok(!/title=\{(SAVE_PHONE|DOWNLOAD|INSTALL_APK)_TIP\}/.test(pop));
	const row = component("TopBar.tsx");
	assert.match(row, /id="row-apk"[^>]*data-help=\{INSTALL_APK_TIP\}/);
	assert.ok(!/title=\{INSTALL_APK_TIP\}/.test(row));
	assert.ok(!row.includes("pick an APK, or drop one"));
	assert.equal(component("Page.tsx").match(/<HelpTip \/>/g)?.length, 1);
	assert.match(component("HelpTip.tsx"), /createPortal\(/);
});

test("Share's tile has the Beta badge beside its label, out of its name, and the hint first in its hover help and as its description", () => {
	const tile = /<button id="row-share"[^>]*>[\s\S]*?<\/button>/.exec(component("ThisPhone.tsx"))?.[0] ?? "";
	assert.match(tile, /data-help=\{`\$\{SHARE_BETA_HINT\} \$\{SHARE_TIP\}`\}/);
	assert.match(tile, /aria-description=\{SHARE_BETA_HINT\}/);
	assert.ok(!/\btitle=/.test(tile), "the hover help is data-help, not a title");
	assert.match(tile, /<span className="cc-tile-name">\{SHARE_LABEL\}<span className="cc-beta" aria-hidden="true">\{SHARE_BETA_LABEL\}<\/span><\/span>/);
	const css = readFileSync(`${web}src/android.css`, "utf8");
	assert.match(css, /\n\.cc-tile-name \{[^}]*white-space: nowrap/);
	assert.match(css, /\n\.cc-beta \{[^}]*background: var\(--sub-2\); color: var\(--muted\);/);
	// The phone layout's sheet is the window's width: there too the badge stays on the label's line, inside Share.
	assert.ok(!css.includes('#android[data-layout="stack"] .cc-beta'));
});

test("the theme switch is Settings' Theme (Auto, Dark, Light), and no visible text says Look", () => {
	const settings = component("SettingsPanel.tsx");
	assert.match(settings, /id="look-label"[^>]*>\{THEME_LABEL\}/);
	assert.match(settings, /const LOOKS: Array<\[ThemePref, string\]> = \[\["auto", "Auto"\], \["dark", "Dark"\], \["light", "Light"\]\];/);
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
	const mark = component("Wordmark.tsx");
	assert.match(mark, /import \w+ from "[^"]*wasmdroid-mascot\.svg\?url"/);
	const img = mark.indexOf('<img src={MASCOT_URL} width={size} height={size} alt=""');
	assert.ok(img >= 0 && img < mark.indexOf('className="wm-wasm"'));
	assert.match(component("BrandRow.tsx"), /<Wordmark size=\{stack \? 20 : 28\} \/>/, "20 px in the phone layout's top bar");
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
	// Wordmark's class (bench.css) draws it; android.css keeps only the face.
	assert.ok(!css.includes(".android-brand {") && !css.includes(".android-brand span"));
	const bench = readFileSync(`${web}src/bench.css`, "utf8");
	const mark = bench.match(/\n#android \.wm \{[^}]*\}/)?.[0] ?? "";
	assert.match(mark, /font-family: "kw-wordmark",/);
	assert.match(mark, /font-size: 28px/);
	// The mascot beside the word at its size (Wordmark.tsx), in pixels.
	assert.match(bench, /\n#android \.wm > img \{[^}]*image-rendering: pixelated/);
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

// The Files panel's tree (FilesPanel.tsx FilesTree), drawn with React's server renderer from the store's shapes.
const FILES_PANEL = new URL("../src/components/android/FilesPanel.tsx", import.meta.url);
const D = "/storage/emulated/0/Download";
const treeFiles: SharedFile[] = [
	{ path: `${D}/notes.txt`, rel: "notes.txt", size: 2048, mtime: 1796923000 },
	{ path: `${D}/Screenshots/shot.png`, rel: "Screenshots/shot.png", size: 412_000, mtime: 1796922000 },
];
const treeFolders: FoldersUi = {
	state: "ok", room: 2.1e9,
	folders: [["Download", 2, 414_048], ["Camera", 1, 2.4e6], ["Pictures", 4, 2.1e6], ["Documents", 0, 0], ["Music", 0, 0], ["Movies", 1, 48e6]]
		.map(([tab, count, bytes]) => ({ tab: tab as FilesTab, count: count as number, bytes: bytes as number })),
};
async function tree(o: Record<string, unknown> = {}): Promise<string> {
	const { FilesTree } = await loadTsx(FILES_PANEL);
	return renderToStaticMarkup(createElement(FilesTree as (p: Record<string, unknown>) => null, {
		folders: treeFolders, open: "Download", list: { tab: "Download", state: "ok", files: treeFiles, more: 0, guestNow: 1796923100, at: 0 },
		saving: null, zipping: null, dcimOpen: false, busy: false, off: false, ...o,
	}));
}
type Btn = { cls: string; text: string; disabled: boolean; busy: boolean; expanded: string | undefined; label: string | undefined };
/** The tree's rows: each one's kind (folder, file or group), its folder and its buttons. */
const treeRows = (html: string) => [...html.matchAll(/<div class="b-tree-row"([^>]*)>([\s\S]*?)<\/div>/g)].map((m) => ({
	kind: /data-kind="(\w+)"/.exec(m[1]!)?.[1], tab: /data-tab="(\w+)"/.exec(m[1]!)?.[1],
	buttons: [...m[2]!.matchAll(/<button([^>]*)>([\s\S]*?)<\/button>/g)].map((b): Btn => ({
		cls: /class="([^"]*)"/.exec(b[1]!)?.[1] ?? "", text: b[2]!.replace(/<[^>]+>/g, ""), disabled: /\bdisabled=""/.test(b[1]!), busy: /aria-busy="true"/.test(b[1]!),
		expanded: /aria-expanded="(\w+)"/.exec(b[1]!)?.[1], label: /aria-label="([^"]*)"/.exec(b[1]!)?.[1],
	})),
}));
const gets = (r: { buttons: Btn[] }) => r.buttons.filter((b) => b.cls.includes("b-tree-get"));
const folds = (r: { buttons: Btn[] }) => r.buttons.filter((b) => b.cls.includes("b-tree-fold"));

test("files: a hover or focus on a file shows Get, on a folder Get as .zip", async () => {
	const rows = treeRows(await tree());
	// The six folders in the tree's order, Camera under DCIM (closed here); Download open with its files.
	assert.deepEqual(rows.map((r) => r.tab ?? r.kind), ["Download", "file", "file", "group", "Pictures", "Documents", "Music", "Movies"]);
	// Get as .zip on each folder that holds files (DCIM: Camera's); an empty one has none.
	for (const r of treeRows(await tree({ dcimOpen: true })).filter((r) => r.kind !== "file")) {
		const holds: boolean = treeFolders.state === "ok" && treeFolders.folders.find((f) => f.tab === (r.tab ?? "Camera"))!.count > 0;
		assert.deepEqual(gets(r).map((b) => b.text), holds ? [GET_ZIP_LABEL] : [], r.tab ?? r.kind);
	}
	for (const r of rows.filter((r) => r.kind === "file")) assert.deepEqual(gets(r).map((b) => b.text), [GET_LABEL]);
	// Hidden while the row is not hovered and holds no focus, never out of the tab order: Tab reaches a Get and shows it.
	const css = readFileSync(`${web}src/bench.css`, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
	// Only where a pointer hovers (on touch each Get shows beside the line); a running Get stays shown.
	const hover = /@media \(hover: hover\) \{([^@]*)\n\}/.exec(css)?.[1] ?? "";
	assert.match(hover, /#android \.b-tree-row:not\(:hover, :focus-within\) \.b-tree-get:not\(\[aria-busy="true"\]\) \{ opacity: 0; pointer-events: none; \}/);
	assert.ok(!/\.b-tree-get[^{]*\{[^}]*opacity: 0/.test(css.replace(hover, "")), "hidden nowhere else");
	// Shown over the line, a file's name ends before it; the row under the pointer has the line's inset ring.
	assert.match(hover, /#android \.b-tree-row:is\(:hover, :focus-within\) > \.b-tree-file:has\(\+ \.b-tree-get\) \{ padding-right: 56px; \}/);
	assert.match(css, /\n#android \.b-tree-row:is\(:hover, :focus-within\) \{ background: var\(--sub-2\); box-shadow: inset 0 0 0 1px var\(--line\); \}/);
	assert.ok(!/\.b-tree-get(:not\(\[[^\]]*\]\))?\s*\{[^}]*(display: none|visibility: hidden)/.test(css), "never out of the tab order");
	assert.equal(GET_LABEL, "Get");
	assert.equal(GET_ZIP_LABEL, "Get as .zip");
});

test("files: Add files opens the picker at once", async () => {
	const { chooseFiles } = await import("../src/commands.ts");
	const clicked: string[] = [];
	const g = globalThis as { document?: unknown };
	g.document = { getElementById: (id: string) => ({ click: () => clicked.push(id) }) };
	try {
		(chooseFiles as () => void)();
	} finally {
		delete g.document;
	}
	assert.deepEqual(clicked, ["filesinput"]);
	assert.equal(androidUi.get().portal.kind, "closed", "no portal between the press and the picker");
	// Add files is a tool in the panel's head; the drop area's "choose files" is the same press.
	const panel = component("FilesPanel.tsx");
	assert.match(panel, /<button id="files-add" [^>]*onClick=\{chooseFiles\}>/);
	assert.match(panel, /<button type="button" className="b-files-choose"[^>]*onClick=\{chooseFiles\}>\{FILES_DROP\[2\]\}<\/button>/);
	assert.match(component("SidePanel.tsx"), /<Panel id="files-panel" back="row-files" p="files" name=\{RAIL_NAMES\.files\} tools=\{<FilesTools \/>\}><FilesPanel \/><\/Panel>/);
	assert.deepEqual(FILES_DROP, ["Drop files here", "They go to Download · or ", "choose files"]);
	// There is no idle portal: nothing opens one, a press or a drag.
	for (const f of componentFiles) assert.ok(!component(f).includes("openPortal("), f);
	assert.ok(!/openPortal|closePortal/.test(readFileSync(`${web}src/android.ts`, "utf8")));
});

test("files: the panel's controls follow filesOff as today", async () => {
	// Off (no phone runs, the session ended, or a save runs): every control in the tree is off.
	const off = treeRows(await tree({ off: true })).flatMap((r) => r.buttons);
	assert.equal(off.length, 12, "6 folds (DCIM's among them), 4 Get as .zip (the folders that hold files, DCIM's too), 2 Get");
	assert.ok(off.every((b) => b.disabled));
	// On: every folder opens and closes, each file's Get works, and Get as .zip on each folder that holds files.
	const on = treeRows(await tree());
	assert.ok(on.flatMap(folds).every((b) => !b.disabled));
	assert.ok(on.filter((r) => r.kind === "file").flatMap(gets).every((b) => !b.disabled));
	assert.deepEqual(on.filter((r) => r.kind !== "file" && gets(r).length).map((r) => r.tab ?? r.kind), ["Download", "group", "Pictures", "Movies"]);
	assert.ok(on.flatMap(gets).every((b) => !b.disabled));
	// While a transfer runs, the Gets wait; the folders still open.
	const busy = treeRows(await tree({ busy: true }));
	assert.ok(busy.flatMap(gets).every((b) => b.disabled) && busy.flatMap(folds).every((b) => !b.disabled));
	// The panel gives the tree filesOff; the head's tools and "choose files" follow it too; the rail's Files as before.
	const panel = component("FilesPanel.tsx"), rail = component("Rail.tsx"), portal = component("FilesPortal.tsx");
	assert.equal([...panel.matchAll(/const off = useAndroidUi\(filesOff\);/g)].length, 2, "FilesTools and FilesPanel");
	assert.match(panel, /<FilesTree [^>]*\boff=\{off\}/);
	assert.match(panel, /<button id="files-add" [^>]*disabled=\{off\}/);
	assert.match(panel, /aria-label=\{REFRESH_LABEL\}[^>]*disabled=\{off\}/);
	assert.match(panel, /className="b-files-choose" disabled=\{off\}/);
	assert.match(rail, /<Item id="row-files" p="files" controls="files-panel"[^\n]*off=\{filesIsOff\}/);
	assert.match(rail, /filesIsOff = useAndroidUi\(filesOff\)/);
	// Opening Files reads the folders and the open folder, as Refresh does (commands.ts openFiles, the list's too).
	assert.match(rail, /const toggleFiles = \(\) => \(filesShown\(androidUi\.get\(\)\) \? uiFiles\(\{ filesOpen: false \}\) : openFiles\(\)\);/);
	assert.match(readFileSync(`${web}src/commands.ts`, "utf8"), /export function openFiles\(\) \{\n\tuiFiles\(\{ filesOpen: true \}\);\n\tfilesApi\(\)\?\.refresh\(\);\n\}/);
	// A pick goes through filesPicked; the portal opens no picker (it shows only while files move).
	assert.match(panel, /<input id="filesinput" type="file" multiple hidden onChange=\{picked\} \/>/);
	assert.match(panel, /filesPicked\(files\)/);
	assert.ok(!portal.includes("filesinput"));
});

test("files: a folder opens in place, one at a time: opening one reads its files, the open one closes", async () => {
	const { toggleFolder } = await loadTsx(FILES_PANEL);
	const was = filesApi(), listed: string[] = [];
	setFilesApi({ ...(was ?? ({} as FilesApi)), list: (t) => void listed.push(t) });
	try {
		uiFiles({ filesTab: null });
		(toggleFolder as (t: FilesTab) => void)("Pictures");
		assert.deepEqual(listed, ["Pictures"]);
		uiFiles({ filesTab: "Pictures" });
		(toggleFolder as (t: FilesTab) => void)("Pictures");
		assert.equal(androidUi.get().filesTab, null, "the open folder closes; nothing is read");
		assert.deepEqual(listed, ["Pictures"]);
	} finally {
		if (was) setFilesApi(was);
		uiFiles({ filesTab: "Download" });
	}
	// Its files: name, the sub-path, size and age; while reading, the words; an empty folder says so.
	const rows = treeRows(await tree());
	assert.equal(rows.filter((r) => r.kind === "file").length, 2);
	const reading = await tree({ list: { tab: "Download", state: "reading" } });
	assert.ok(reading.includes(FILES_READING.replace("'", "&#x27;")));
	const empty = await tree({ list: { tab: "Download", state: "ok", files: [], more: 0, guestNow: 1, at: 0 } });
	assert.ok(empty.includes(FILES_EMPTY));
	assert.ok((await tree()).includes("Screenshots · 412 KB · "), "the sub-path, the size and the age under the name");
	// The six folders' counts: "N files · size", or "empty".
	assert.ok((await tree()).includes(`<span class="b-tree-size">2 files · 414 KB</span>`));
	assert.ok((await tree()).includes(`<span class="b-tree-size">empty</span>`));
});

test("files: DCIM shows Camera's line, folds open to show Camera, and its Get as .zip zips Camera", async () => {
	const closed = treeRows(await tree());
	const group = closed.find((r) => r.kind === "group")!;
	assert.deepEqual(folds(group).map((b) => [b.text, b.expanded]), [[DCIM_LABEL, "false"]], "a fold, closed at first");
	assert.deepEqual(gets(group).map((b) => [b.text, b.label]), [[GET_ZIP_LABEL, getFolderLabel(DCIM_LABEL)]]);
	assert.ok(!closed.some((r) => r.tab === "Camera"), "Camera is under a closed DCIM");
	const html = await tree();
	assert.match(html, /data-kind="group"[^>]*>[\s\S]*?<span class="b-tree-size">1 file · 2.4 MB<\/span>/, "Camera's count and size on DCIM's row");
	const open = treeRows(await tree({ dcimOpen: true }));
	assert.deepEqual(folds(open.find((r) => r.kind === "group")!).map((b) => b.expanded), ["true"]);
	assert.deepEqual(open.map((r) => r.tab ?? r.kind).slice(3, 5), ["group", "Camera"]);
	// DCIM's Get as .zip is Camera's zip; its chevron turns with its fold, as every folder's does.
	const panel = component("FilesPanel.tsx");
	assert.match(panel, /<FolderRow kind="group" name=\{DCIM_LABEL\} c=\{camera\} zip="Camera"/);
	assert.match(panel, /onClick=\{\(\) => filesApi\(\)\?\.saveAll\(zip\)\}/);
	const css = readFileSync(`${web}src/bench.css`, "utf8");
	assert.ok(!css.includes('[data-kind="group"]'), "no rule for a group row of its own: no dead chevron");
	assert.match(css, /#android \.b-tree-fold\[aria-expanded="true"\] \.b-tree-chev \{ transform: rotate\(90deg\); \}/);
	// The fold: DCIM opens and closes; closing it closes an open Camera too.
	const { toggleDcim } = await loadTsx(FILES_PANEL);
	try {
		uiFiles({ filesDcimOpen: false, filesTab: "Download" });
		(toggleDcim as () => void)();
		assert.deepEqual([androidUi.get().filesDcimOpen, androidUi.get().filesTab], [true, "Download"], "Download's list stays open");
		uiFiles({ filesTab: "Camera" });
		(toggleDcim as () => void)();
		assert.deepEqual([androidUi.get().filesDcimOpen, androidUi.get().filesTab], [false, null]);
	} finally {
		uiFiles({ filesDcimOpen: false, filesTab: "Download" });
	}
	assert.match(panel, /const dcimOpen = useAndroidUi\(\(s\) => s\.filesDcimOpen\);/);
});

test("files: a running Get as .zip keeps its button shown (aria-busy) and says Getting…, DCIM's with Camera's", async () => {
	const zipBtn = (rows: ReturnType<typeof treeRows>, k: string) => gets(rows.find((r) => (r.tab ?? r.kind) === k)!)[0]!;
	const pics = treeRows(await tree({ zipping: "Pictures", busy: true }));
	assert.deepEqual([zipBtn(pics, "Pictures").busy, zipBtn(pics, "Pictures").text], [true, GETTING_LABEL]);
	assert.ok(!zipBtn(pics, "Download").busy && !zipBtn(pics, "Movies").busy && !zipBtn(pics, "group").busy);
	const cam = treeRows(await tree({ zipping: "Camera", busy: true, dcimOpen: true }));
	assert.deepEqual([zipBtn(cam, "group").busy, zipBtn(cam, "Camera").busy, zipBtn(cam, "Pictures").busy], [true, true, false]);
	assert.match(component("FilesPanel.tsx"), /const zipping = useAndroidUi\(\(s\) => s\.filesZip\);/);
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

test("the rail's Files, the picker, the Files panel, Add files and the drop area are rendered once", () => {
	for (const id of ["row-files", "filesinput", "files-panel", "files-add", "files-drop"])
		assert.equal(literalIds.filter((x) => x === id).length, 1, `${id} rendered ${literalIds.filter((x) => x === id).length} times`);
	for (const id of ["filesinput", "files-add", "files-drop"]) assert.equal(idWhy(id), null, id);
	const panel = component("FilesPanel.tsx");
	assert.ok(!/id="filesinput"[^>]*accept=/.test(panel));
	assert.ok(!literalIds.includes("files-sheet"), "one Files panel in both layouts");
	assert.ok(!literalIds.includes("files-save-all"), "Get as .zip is each folder's");
	assert.equal(hostWhy("Panel", "SidePanel.tsx"), null);
	assert.match(component("SidePanel.tsx"), /<div className="b-panel-head" \{\.\.\.drag\}>\n\t+<h2>\{name\}<\/h2>\n\t+\{tabs && <SheetTabs tabs=\{tabs\} \/>\}\n\t+\{tools\}\n\t+<button type="button" className=\{`b-btn small b-panel-close/);
	// A drop on the area goes to Download, as one on Add to Download (an app too: the area says so), and lights no stage target.
	assert.match(readFileSync(`${web}src/android.ts`, "utf8"), /\n\t\tif \(t\.closest\("#files-drop"\)\) return "files";\n/);
});

test("drop targets: DropTargets on the stage names them by data-drop, with no id and no React handler; drops are the document's", () => {
	const targets = component("DropTargets.tsx");
	assert.ok(!/\bid=/.test(targets), "no id: android.ts finds a target with closest()");
	assert.ok(!/\bon[A-Z]\w*=\{/.test(targets), "no React handler: android-apk.ts handles every drag and drop on the document");
	assert.match(targets, /data-drop=\{t\}/);
	assert.match(component("Stage.tsx"), /\n\t\t\t<DropTargets \/>\n/);
	const src = readFileSync(`${web}src/android.ts`, "utf8");
	assert.match(src, /t\.closest\("\[data-drop\]"\)\?\.getAttribute\("data-drop"\)/);
	assert.ok(!src.includes("#files-portal"), "the portal takes no drop");
});

test("the rail's Debug, the side panel and the Debug panel are each rendered once; the side panel sits between the rail and the stage", () => {
	for (const id of ["row-debug", "android-side", "debug-panel"])
		assert.equal(literalIds.filter((x) => x === id).length, 1, `${id} rendered ${literalIds.filter((x) => x === id).length} times`);
	const page = component("Page.tsx");
	const at = ["<TopBar />", "<Rail />", "<SidePanel />", "<Stage />", "<BottomPanel />", "<StatusBar />"].map((p) => page.indexOf(p));
	assert.ok(at.every((n, i) => n > 0 && (i === 0 || n > at[i - 1]!)), "the top bar, the rail, the side panel, the stage, the bottom panel, the status bar");
	assert.match(component("Rail.tsx"), /<Item id="row-debug" p="debug" controls="debug-panel"/);
	assert.match(component("SidePanel.tsx"), /<Panel id="debug-panel" back="row-debug" p="debug" name=\{RAIL_NAMES\.debug\} close="dbg-close"><DebugPanel \/><\/Panel>/);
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
	// An agent tab checks in with its relay (on this computer) and claims first: with no number, it answers browser_full.
	assert.match(normal.slice(n), /^const n = await tabNumber\(locks\);\n(\t\/\/[^\n]*\n)*\tconst agentGot = agentTab \? await agentClaim\(n\) : null;\n\tif \(agentTab && !agentGot\) return;\n\tif \(n === null\) \{\n\t\tstatus\("stage", `not started: \$\{PHONES_FULL\}`\);\n\t\treturn setCircle\(\{ kind: "failed", text: PHONES_FULL \}\);\n\t\}/);
	// The number goes into sessionStorage for the reload, and the store has it before the phone is known.
	const take = fnBody(page(), "async function tabNumber(");
	assert.match(take, /takePhoneNumber\(\{ locks, last \}\)/);
	assert.match(take, /sessionStorage\.setItem\(PHONE_N_KEY, String\(got\.n\)\)/);
	assert.match(take, /uiPhoneNumber\(got\.n\);/);
	// No one-tab lock any more: the phone's, the store's and the number's.
	assert.ok(!/\b(takeLock|oneTab)\(/.test(page()));
	// The sweep runs beside the load, after the claim: the claimed phone's lock keeps its disk.
	const sweep = normal.indexOf("void sweepDisks({ locks }).then(");
	assert.ok(sweep > normal.indexOf("const claim = agentGot ?? await claimPhone(") && normal.includes("const claim = agentGot ?? await claimPhone("), "the sweep after the claim");
	assert.ok(!normal.includes("await sweepDisks("), "not awaited");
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
	// The data disk is the one kept in a kwdisk store, after the image (wda).
	assert.match(create, /onStore\(restore\.disks, dataDiskAt\(restore\.disks\), storeOf\(disk\)\)/);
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
	// Each reload of the page's (reloadWith, restartAsKind) removes the tab's own mark.
	const ui = readFileSync(`${web}src/android-ui.ts`, "utf8");
	assert.equal(ui.match(/reloadFor\(/g)?.length, 1);
	assert.match(ui, /reloadFor\(next, sessionStorage, localStorage, startMarkOf\(androidUi\.get\(\)\.debug\.phone\), reload\)/);
	assert.match(ui, /flagAndReload\(next, \(\) => location\.reload\(\)\)/);
	assert.match(ui, /flagAndReload\("start", \(\) => location\.assign\(href\)\)/);
	assert.ok(!/\bSTART_MARK\b/.test(readFileSync(`${web}src/wasmdroid-delete.ts`, "utf8")), "deleteStored clears the mark it is given");
});

test("tabs: every Debug session gets the tab's number, none 0", () => {
	const src = page();
	for (const f of ["netControl", "deviceControl", "adbBridge", "statusDownload"]) assert.match(src, new RegExp(`${f}\\(\\{ phone: \\(\\) => androidUi\\.get\\(\\)\\.debug\\.phone`), f);
	assert.ok(!/debug\.ready\(vm, 0\)/.test(src), "no debug.ready with phone 0");
	assert.equal([...src.matchAll(/debug\.ready\(vm, androidUi\.get\(\)\.debug\.phone\)/g)].length, 3);
	assert.ok(!/\bphone: 0\b/.test(src));
});

test("#new-tab-phone and #phones-warn rendered once", () => {
	assert.equal(all(components, /\bid="(new-tab-phone)"/g).length, 1);
	assert.equal(all(components, /\bid="(phones-warn)"/g).length, 1);
});

test("tabs: New phone in a new tab is a link of its own browsing context group whose address asks for a new phone, read once", () => {
	const pop = readFileSync(`${web}src/components/android/ThisPhone.tsx`, "utf8");
	assert.match(pop, /<a id="new-tab-phone" className="b-btn small" href=\{newTabHref\(location\.pathname, android, \{ res, variant: kind, memoryMiB: MEMORY_OVERRIDE \}\)\} target="_blank" rel="noopener">\{NEW_TAB_PHONE\}<\/a>/);
	const src = page();
	assert.ok(!src.includes("new-tab-phone") && !src.includes("openPhoneTab") && !src.includes("window.open("), "no wiring: a link works with or without a machine");
	// Taken out of the address bar before the page reads it; Next "start" for that load only.
	assert.ok(src.indexOf("const newTab = takeNewTab(globalThis);") < src.indexOf("const q = new URLSearchParams(location.search);"));
	assert.match(fnBody(src, "async function main("), /const next = \(\(\) => \{ try \{ const n = takeNext\(sessionStorage\); return newTab \? "start" : n; \} catch \{ return newTab \? "start" : null; \} \}\)\(\);/);
});

test("C1: Settings' Delete everything question counts every saved phone it removes, and offers Download a copy first only for one it can read", () => {
	const circle = readFileSync(`${web}src/components/android/SettingsPanel.tsx`, "utf8");
	assert.match(circle, /const deletes = useAndroidUi\(\(s\) => s\.deletes\);/);
	assert.match(circle, /\{noStorage \? NO_STORAGE : deleteAsk\(kept!\.bytes\)\}\{!noStorage && deletes && deletes\.count > 0 && ` \$\{deleteSavesLine\(deletes, android, new Date\(\)\)\}`\}/);
	assert.match(circle, /\{!noStorage && deletes\?\.count === 1 && deletes\.readable && <button id="download-first"/);
	assert.ok(!/deleteSavedLine|deleteUnreadableLine/.test(circle), "one wording, deleteSavesLine's");
	const src = page();
	const count = fnBody(src, "async function countDeletes(");
	assert.match(count, /deletesOf\(version, \{ locks: navigator\.locks, mine: tabHeld \? tabKey : null \}\)/);
	assert.match(count, /deleteKey = d\?\.count === 1 \? d\.one!\.key : null;/);
	// Counted at the claim, and again when Delete asks.
	const main = fnBody(src, "async function main(");
	assert.ok(main.indexOf("void countDeletes();") > main.indexOf("const claim = await claimPhone("));
	assert.match(src, /androidUi\.subscribe\(\(\) => \{\n\tconst ask = androidUi\.get\(\)\.confirmDelete === "everything";\n\tif \(ask && !asking\) void countDeletes\(\);\n\tasking = ask;\n\}\);/);
});

test("C2: Download a copy first downloads the phone the question names, read under that phone's own lock", () => {
	const src = page();
	assert.match(src, /else if \(t\?\.closest\("#download-first"\)\) void downloadSaved\(undefined, deleteKey\);/);
	const dl = fnBody(src, "async function downloadSaved(");
	assert.match(dl, /const k = key \?\? tabKey;/);
	assert.match(dl, /k\.id === tabKey\.id \? phone\.withLock\(\(\) => read\(phone\), holds\) : freePhone\(navigator\.locks, k, read\)/);
	assert.match(dl, /r === "other-tab" \|\| r === "held" \? OTHER_TAB_SAVED : r/);
	assert.match(dl, /uiToast\(\{ msg: why \}\);/);
	assert.match(fnBody(src, "async function downloadOf("), /fileOfSave\(m, \(part\) => slot\.file\(saved\.slot, part\)\)/);
});

test("I2: a landing that stops for good lets the tab's phone and stored files go; one that waits at Start keeps them", () => {
	const src = page();
	assert.match(fnBody(src, "function stopsLanding("), /\n\tletTabGo\(\);/);
	assert.match(fnBody(src, "function refuse("), /\n\tletTabGo\(\);/);
	const tail = src.slice(src.indexOf("main().catch((e: unknown) => {"));
	assert.match(tail.slice(0, tail.indexOf("\n});")), /\n\tletTabGo\(\);/);
	assert.match(fnBody(src, "function letTabGo("), /if \(!machineLive\) releaseTab\(\);/);
	const runs = fnBody(src, "function phoneRuns(");
	assert.match(runs, /machineLive = true;/);
	assert.match(runs, /void releaseAfter\(vm\.exited, savedIdle, \(\) => \{\n\t\tmachineLive = false;\n\t\treleaseLock\(\);/);
});

test("I3: the landing names the other versions that keep a phone it can read, v11 phones too", () => {
	const main = fnBody(page(), "async function main(");
	assert.match(main, /void phonesKept\(version, undefined, \{ readable: true, among: pageVersions \}\)\.then\(uiOtherSaves, \(\) => \{\}\);/);
	assert.ok(!main.includes("savesOf("));
});

test("M2: the phones' warning is counted again whenever the tab is shown, from the locks held then", () => {
	const src = page();
	assert.match(src, /document\.addEventListener\("visibilitychange", \(\) => \{ if \(!document\.hidden\) void phonesCheck\(\); \}\);/);
	assert.match(fnBody(src, "async function phonesCheck("), /checkPhones\(\{ locks: navigator\.locks, cores: navigator\.hardwareConcurrency, memGb: mem, show: uiPhonesWarn \}\)/);
});

test("M3, M4: a reload's own phone is asked again; the store's temporary files and the switch file are the tab's own", () => {
	const main = fnBody(page(), "async function main(");
	assert.match(main, /vstore = await openStore\(version, undefined, \{ tag: n \}\);/);
	assert.match(page(), /planSet\(idx, id, vstore, storageRoom, tabN \?\? undefined\)/);
});

test("M6: a loaded file's name never reaches the facts, a status line or the log", () => {
	const load = fnBody(page(), "async function loadSaveFile(");
	assert.ok(!load.includes("f.name"), "only its size and version");
	assert.match(load, /facts\.load = \{ outcome: "loaded", bytes: f\.size, ms: Math\.round\(performance\.now\(\) - t0\), android: r\.android \};/);
	assert.match(load, /const loaded = `loaded a file of \$\{sizeText\(f\.size\)\} \(Android \$\{r\.android\}\), in \$\{sec\(performance\.now\(\) - t0\)\} s`;/);
	assert.match(load, /facts\.load = \{ outcome: "refused", bytes: f\.size, why \};/);
});

test("M7: a loaded or received phone's new lock is a phoneClaim: taken by the tab, or let go when the flow ends without it", () => {
	const src = page();
	const load = fnBody(src, "async function loadSaveFile(");
	assert.match(load, /const added = phoneClaim\(\);/);
	assert.match(load, /added\.keep\(k\.held\);/);
	assert.match(load, /takeKey\(r\.key, added\.take\(\), r\.name, true\);/);
	assert.match(load, /\} finally \{\n\t\tadded\.drop\(\);/);
	const recv = src.slice(src.indexOf("function startReceive("), src.indexOf("function reloadKeepingShare("));
	assert.match(recv, /const claim = phoneClaim\(\);/);
	assert.match(recv, /takeKey\(into\.k\.key, claim\.take\(\), /);
	assert.match(recv, /\n\t\tclaim\.drop\(\);\n/);
	assert.ok(!/into\.k\?\.held\.release\(\)|added\.held/.test(src));
});

test("#save-name rendered once; the save passes the card's name into the manifest and phone.json", () => {
	assert.equal(components.join("\n").match(/\bid="save-name"/g)?.length, 1);
	const src = page();
	const saves = fnBody(src, "function phoneSaves(");
	// Save my phone opens the card; its Save runs the save with the card's name.
	assert.match(saves, /\$<HTMLButtonElement>\("row-save"\)\.onclick = [^]*?openSaveName\(/);
	assert.match(saves, /answer: \(name\) => \{ if \(name !== null\) void run\("save", undefined, name\); \}/);
	assert.match(saves, /const named = name \?\? androidUi\.get\(\)\.tab!\.name;/);
	assert.match(saves, /name: named,/, "into savePhone's context, so into the manifest");
	assert.match(saves, /await tabSaved\(named\);/);
	const saved = fnBody(src, "async function tabSaved(");
	assert.match(saved, /writeInfo\(tabKey, \{ name, setup: \(await readInfo\(tabKey\)\.catch\(\(\) => null\)\)\?\.setup \?\? null, \.\.\.agentMark\(tabKey, agentRun\) \}\)/, "the name at once, the setup as it was until keepSetup's, an agent tab's mark (its claimed phone only)");
	assert.match(saved, /uiTabName\(name\);/);
	assert.match(saved, /phonesChannel\?\.postMessage\(\{ kind: "saved", v: tabKey\.v, id: tabKey\.id, name \} satisfies PhonesMessage\)/);
	assert.match(readFileSync(`${web}src/android-gpu.ts`, "utf8"), /\.\.\.\(ctx\.name \? \{ name: ctx\.name \} : \{\}\)/, "the manifest's name");
	assert.match(component("SaveCards.tsx"), /savedAs\(/);
});

test("names: Download, Share and Download status carry the tab's name", () => {
	const src = page();
	assert.match(src, /name: \(\) => androidUi\.get\(\)\.tab\?\.name \?\? null,/, "the status file's name");
	assert.ok(!/name: \(\) => null/.test(src));
	assert.match(fnBody(src, "async function downloadOf("), /const m = \{ \.\.\.saved\.manifest, \.\.\.\(name \? \{ name \} : \{\}\) \};[^]*fileName\(m\)/);
	assert.match(fnBody(src, "async function sendSaved("), /manifest: \{ \.\.\.saved\.manifest, name: androidUi\.get\(\)\.tab!\.name \}/);
	assert.match(src, /const title = t \? agentTitle\(t\.name, version, agentOf\(s\)\) : "wasmdroid";\n\tif \(document\.title !== title\) document\.title = title;/);
});

test("names: a phone's name never reaches a status line, the facts, a report or a server", () => {
	const src = page();
	const lines = src.split("\n").filter((l) => /\b(status|record|log|say|setLine)\(/.test(l) || /\bfacts\.\w+ =/.test(l));
	for (const l of lines) assert.ok(!/tab\??\.name|tabTitle|document\.title|\bnamed\b/.test(l), l);
	// Every download's fact is its kind and size, no file name; its status line says the size and the version.
	assert.match(fnBody(src, "function downloadBlob("), /record\("downloads", \{ kind, bytes: blob\.size, at: Math\.round\(performance\.now\(\)\) \}\);/);
	assert.ok(!/record\("downloads", \{[^}]*name/.test(src));
	assert.match(fnBody(src, "function downloadBlob("), /status\("download", `downloading a copy of the phone \(Android \$\{v\}\), \$\{sizeText\(blob\.size\)\} \(\$\{secs\(\)\} s\)`\);/);
	// The failure report and its facts have no name and no title.
	const facts = fnBody(src, "function reportFacts(");
	assert.ok(!/\bname\b|tab|title/.test(facts.replace("hideRelay(what", "")));
	const report = readFileSync(`${web}src/wasmdroid-report.ts`, "utf8");
	assert.ok(!/document\.title|tab\??\.name|tabTitle/.test(report));
	// Nothing sends the title or the name to the Worker.
	assert.ok(!/(fetch|sendBeacon)\([^)]*(document\.title|tab\??\.name)/.test(src));
});

test("#phones-drawer and #phone-name rendered once: the saved phones in the Phones panel, the name at This phone's top", () => {
	for (const id of ["phones-drawer", "phone-name"])
		assert.equal(literalIds.filter((x) => x === id).length, 1, `${id} rendered ${literalIds.filter((x) => x === id).length} times`);
	assert.ok(!literalIds.includes("saved-phones"), "the rail's Phones opens them");
	// The name with its pen (a field in its place while it edits); the list comes after This phone.
	assert.match(component("PhoneName.tsx"), /<p id="phone-name" className="b-phone-name" hidden=\{editing\}>\n\t+<span className="phone-name-text">\{tab\.name\}<\/span>/);
	const panel = component("PhonesPanel.tsx");
	assert.ok(panel.indexOf("<ThisPhone />") < panel.indexOf("<PhonesDrawer />"), "This phone, then the other phones");
	const phone = component("ThisPhone.tsx");
	assert.ok(phone.indexOf("<PhoneName />") < phone.indexOf('id="row-save"') && phone.indexOf('id="row-save"') < phone.indexOf('id="new-tab-phone"'), "the name, Save, then New phone in a new tab");
});

test("phones: a save reads the phone's status once right after its goesOn; the save ends first, then its setup is written under the phone's lock", () => {
	const src = page();
	const saves = fnBody(src, "function phoneSaves(");
	// Once the phone runs again (goesOn), not before the snapshot: the read runs beside the data disk's compression; a
	// save into the browser only (not a copy).
	const goesOn = saves.slice(saves.indexOf("const goesOnSaved = () => {"), saves.indexOf("};", saves.indexOf("const goesOnSaved = () => {")));
	assert.match(goesOn, /goesOn\(\);\n\t+setupRead = setupInputs\(vm\);/);
	assert.equal(saves.split("goesOn: goesOnSaved, beforeSnapshot").length - 1, 1, "the save into the browser's savePhone");
	const before = saves.slice(saves.indexOf("const beforeSnapshot = "), saves.indexOf("\n", saves.indexOf("const beforeSnapshot = ")));
	assert.ok(!/setup|readPhoneStatus/.test(before), "nothing before the snapshot");
	assert.equal(src.split("readPhoneStatus(").length - 1, 1, "one read");
	const inputs = fnBody(src, "async function setupInputs(");
	assert.match(inputs, /readPhoneStatus\(vm, \{ pkg: null \}\)/, "no app-under-test keys");
	assert.match(inputs, /device\.read \? null : deviceSession\.read\(\)\.catch\(\(\) => \{\}\)/, "the device values read first when unread");
	assert.match(fnBody(src, "async function setupOfSave("), /setupOf\(\{ v: version, res: ui\.ran \?\? ui\.res, cpus: m\.cpus, memoryMiB: m\.memoryMiB, variant: variantOf\(m\), \.\.\.got, pageZone: Intl\.DateTimeFormat\(\)\.resolvedOptions\(\)\.timeZone \}\)/);
	// The save does not wait for the read: it ends (uiSaving false), then keepSetup writes the setup.
	assert.ok(!/await setupOfSave\(/.test(saves), "the save never awaits the read");
	const end = saves.indexOf("uiSaving(false);"), keep = saves.indexOf("if (setupRead && keptM) setupKept = keepSetup(setupRead, keptM, n, k0, slot0);");
	assert.ok(end > 0 && keep > end, "after the save's end");
	const keepBody = fnBody(src, "async function keepSetup(");
	assert.match(keepBody, /const setup = await setupOfSave\(read, m\);/);
	assert.match(keepBody, /slot\.withLock\(async \(\) => \{/, "under the phone's lock");
	assert.match(keepBody, /if \(info && n === setupSave\) await writeInfo\(k, \{ name: info\.name, setup \}\);/, "the name as it is then; only the newest save's, and never a deleted phone's");
	// A reload right after a save waits for it: Save and open, Save and switch.
	assert.match(fnBody(src, "async function openAnswer("), /if \(save\) await setupKept;\n\topenHere\(k\);/);
	assert.match(fnBody(src, "async function saveAndSwitch("), /const r = await save\("save", onProgress\);\n\t\t\tawait setupKept;\n\t\t\treturn r;/);
	assert.match(fnBody(src, "async function receiveWhileRunning("), /=== "saved"\) \{\n\t\t\tawait setupKept;\n\t\t\treturn reloadKeepingShare\(\);/);
});

test("phones: Open here reloads the tab into the phone (OPEN_KEY, Next continue) and Phones opens again once it runs", () => {
	const src = page();
	const here = fnBody(src, "function openHere(");
	const hold = here.indexOf('if (writesSaved() || shareRuns()) return reloadWith("continue");');
	assert.ok(hold > 0 && hold < here.indexOf("openNext(k.id);"), "a save or a share holds it (reloadWith's toast), and nothing is left for the next load");
	assert.ok(here.indexOf("openNext(k.id);") < here.lastIndexOf('reloadWith("continue");'), "the phone first, then the reload");
	// The toast is carried across the reload, after the hold's check.
	assert.ok(here.indexOf("drawerAtNext(sessionStorage, openedHere(") > hold);
	assert.match(src, /const d = takeDrawerFlag\(sessionStorage\);\n\tif \(d\) phonesAtPhone\(d\.toast\);/);
	const drawer = component("PhonesDrawer.tsx");
	assert.ok(!/opensHere\(/.test(drawer), "the drawer says nothing before the reload");
	// While this tab runs a phone, Open asks first (Save and open, Open, Cancel); a save or a share holds it before.
	const open = fnBody(src, "async function openSaved(");
	assert.ok(open.indexOf('if (writesSaved() || shareRuns()) return reloadWith("continue");') < open.indexOf("uiOpenAsk("));
	assert.match(open, /if \(machineLive && !androidUi\.get\(\)\.ended && tab\) return uiOpenAsk\(\{ key: k, title: openAskTitle\(to\), note: openAskNote\(tab\.name, made, new Date\(\)\) \}\);/);
	assert.ok(!open.includes("savedPhone"), "the question names the tab's own phone, not the landing card's saved phone");
	assert.match(open, /tab\.saved/);
	assert.match(open, /sameKey\(r\.key, \{ v: tab\.v, id: tab\.id \}\)/);
	const answer = fnBody(src, "async function openAnswer(");
	assert.match(answer, /if \(save && \(await \(phoneSave\?\.\("save"\) \?\? Promise\.resolve\("refused"\)\)\) !== "saved"\) return uiPhonesToast\(OPEN_NOT_SAVED\);/, "Save and open: the save first, and no open when it was not saved");
	assert.match(answer, /openHere\(k\);/);
	assert.match(drawer, /<AlertButton id="open-ask-cancel" title="Cancel \(Esc\)" onClick=\{\(\) => answerOpenAsk\(null\)\}>\{CANCEL_LABEL\}<\/AlertButton>/);
	assert.match(drawer, /<AlertButton id="open-ask-open" onClick=\{\(\) => answerOpenAsk\("open"\)\}>\{OPEN_LABEL\}<\/AlertButton>/);
	assert.match(drawer, /<AlertButton id="open-ask-save" ref=\{save\} kind="primary" onClick=\{\(\) => answerOpenAsk\("save"\)\}>\{SAVE_AND_OPEN\}<\/AlertButton>/);
	// React's autoFocus runs before the Dialog's showModal, which then focuses Cancel: Save and open takes it after, as Alert's OK.
	const ask = fnBody(drawer, "export function OpenQuestion(");
	assert.ok(!/autoFocus/.test(ask));
	assert.match(ask, /useEffect\(\(\) => \{\n\t\tif \(ask\) save\.current\?\.focus\(\);\n\t\}, \[ask\]\);/);
	assert.match(drawer, /<Dialog id="open-ask" open=\{!!ask\} onCancel=\{\(\) => answerOpenAsk\(null\)\}/);
	assert.match(component("Page.tsx"), /<OpenQuestion \/>/);
});

test("phones: Open in a new tab is a link of its own browsing context group whose fragment names the phone, read once at the new tab's load", () => {
	const drawer = component("PhonesDrawer.tsx");
	assert.match(drawer, /<a className="btn btn-sm ph-open" href=\{openHref\(location\.pathname, row\.key\.v, row\.key\.id\)\} target="_blank" rel="noopener">/);
	assert.match(drawer, /<a className="btn btn-sm ph-open" href=\{row\.href!\} target="_blank" rel="noopener"/, "another release's page, as a link too");
	for (const f of [page(), drawer]) assert.ok(!f.includes("window.open("), "no window.open");
	// The fragment is android.html's first script's (tab-phone.test.ts): the page reads OPEN_KEY only.
	assert.ok(!/takeOpen/.test(page()) && !/takeOpen/.test(readFileSync(`${web}src/tab-phone.ts`, "utf8")));
});

test("phones: a rename is this tab's own write under its lock, a free phone's under that lock, or asked of the tab that runs it, which answers renamed", () => {
	const src = page();
	const own = fnBody(src, "async function renameOwn(");
	assert.match(own, /phone\.withLock\(\(\) => renameInfo\(tabKey, name\), holds\)/);
	assert.match(own, /uiTabName\(name\);/);
	assert.match(own, /phonesChannel\?\.postMessage\(\{ kind: "renamed", v: tabKey\.v, id: tabKey\.id, name \} satisfies PhonesMessage\);/);
	const hear = src.slice(src.indexOf('phonesChannel?.addEventListener("message", '), src.indexOf("\n});\n", src.indexOf('phonesChannel?.addEventListener("message", ')));
	// The running tab answers at once, then writes when its lock's queue gets there, and says renamed.
	assert.match(hear, /if \(m\.kind === "rename"\) \{\n\t\tif \(mine && tabHeld && androidUi\.get\(\)\.tab\?\.saved\) \{\n\t\t\tphonesChannel\?\.postMessage\(\{ kind: "renaming", v: m\.v, id: m\.id, name: m\.name \} satisfies PhonesMessage\);\n\t\t\tvoid renameOwn\(m\.name\);\n\t\t\}\n\t\treturn;\n\t\}/);
	assert.match(hear, /if \(m\.kind === "renamed" && mine && m\.name\) uiTabName\(m\.name\);/);
	assert.match(hear, /void refreshPhones\(\);/);
	const rename = fnBody(src, "async function renameSaved(");
	assert.match(rename, /const own = !!tabHeld && sameKey\(tabKey, k\);/);
	assert.match(rename, /renamePhone\(k, name, \{ mine: own \? tabKey : null, own: renameOwn, ask: \(x, n\) => \(phonesChannel \? askRename\(phonesChannel, x, n\) : Promise\.resolve\(false\)\), locks: navigator\.locks \}\)/);
	// Not renameOwn's (which says so itself): the other tabs are told and the rows listed again; this tab's own phone,
	// whose lock went (Off), takes the name too.
	assert.match(rename, /if \(why\) return why;\n\tif \(sameKey\(tabKey, k\)\) uiTabName\(name\);\n\tif \(!own\) \{\n\t\tphonesChannel\?\.postMessage\(\{ kind: "renamed", v: k\.v, id: k\.id, name \} satisfies PhonesMessage\);\n\t\tvoid refreshPhones\(\);\n\t\}/);
});

test("phones: Delete removes a phone under its lock (this tab's own at once) and tells the other tabs; this tab's own runs on unsaved", () => {
	const del = fnBody(page(), "async function removeSaved(");
	assert.match(del, /\(own \? phone\.withLock\(\(\) => removePhone\(k\), holds\) : whileFree\(navigator\.locks, \[phoneLock\(k\)\], \(\) => removePhone\(k\)\)\)/);
	assert.match(del, /r === "other-tab" \|\| r === "held" \? RUNS_OTHER_DELETE/);
	assert.match(del, /phonesChannel\?\.postMessage\(\{ kind: "deleted", v: k\.v, id: k\.id \} satisfies PhonesMessage\);/);
	assert.match(del, /uiTab\(\{ \.\.\.tab, saved: false \}\);/);
	assert.match(del, /keepTabPhone\(null\);/);
	assert.match(del, /if \(sameKey\(tabKey, k\) && tab\) \{/, "this tab's phone, its lock held or gone (Off)");
});

test("phones: the drawer makes the pre-drawer leftovers go; a landing that let its phone go offers no Continue for it", () => {
	const walk = (d: string): Array<[string, string]> => readdirSync(d, { withFileTypes: true }).flatMap((e) =>
		e.isDirectory() ? walk(`${d}/${e.name}`) : /\.tsx?$/.test(e.name) && e.name !== "android-ids.test.ts" ? [[e.name, readFileSync(`${d}/${e.name}`, "utf8")] as [string, string]] : []);
	for (const [name, text] of [...walk(`${web}src`), ...walk(`${web}test`)]) for (const word of ["DELETE_OTHER_TAB", "savesOf", "otherSaves("]) assert.ok(!text.includes(word), `${word} in ${name}`);
	const go = fnBody(page(), "function letTabGo(");
	assert.match(go, /if \(!machineLive\) releaseTab\(\);/);
	assert.match(go, /if \(!tabHeld\) \{\n\t\toffered = null;\n\t\tuiWelcome\(null\);\n\t\}/);
});

test("I1: Save my phone's card closes the saved card, the room line and the copy link when it opens", () => {
	const saves = fnBody(page(), "function phoneSaves(");
	const click = saves.slice(saves.indexOf('$<HTMLButtonElement>("row-save").onclick = '), saves.indexOf('$<HTMLButtonElement>("row-download")'));
	for (const x of ["keepCopy(null);", "uiSaveRoom(null);", "uiSavedCard(null);"]) assert.ok(click.indexOf(x) > 0 && click.indexOf(x) < click.indexOf("openSaveName("), x);
});

test("M7: the Save card is refused at its opening and at its Save while a save cannot run; another save closes it; the focus goes back to Save my phone", () => {
	const saves = fnBody(page(), "function phoneSaves(");
	assert.match(saves, /const blockedNow = \(\) => saveBlocker\(\{ home: atHome, /);
	assert.match(saves, /const blocked = blockedNow\(\);\n\t\tif \(blocked\) \{/, "run's own check");
	const click = saves.slice(saves.indexOf('$<HTMLButtonElement>("row-save").onclick = '), saves.indexOf('$<HTMLButtonElement>("row-download")'));
	assert.ok(click.indexOf("const why = blockedNow();") < click.indexOf("openSaveName("));
	assert.match(click, /if \(why\) return refused\(why\);/);
	assert.match(click, /blocked: blockedNow,/, "and again at its Save");
	assert.match(saves, /if \(androidUi\.get\(\)\.saveName\) answerSaveName\(false\);/, "a Download, a Share or a copy closes it");
	const cards = component("SaveCards.tsx");
	assert.match(cards, /<button id="save-name-new" type="button" className="btn btn-sm" onClick=\{\(\) => newSaveName\(\)\}><NewNameIcon size=\{14\} \/>\{NEW_NAME\}<\/button>/);
	assert.match(cards, /<p id="save-name-err" className="ph-err" aria-live="polite">\{f\.taken \?\? f\.refused\}<\/p>/);
	assert.match(cards, /document\.getElementById\("row-save"\)\?\.focus\(\{ preventScroll: true \}\)/);
	assert.match(component("ThisPhone.tsx"), /<button id="row-save" [^>]*aria-expanded=\{naming\}/);
	assert.match(readFileSync(`${web}src/components/icons.tsx`, "utf8"), /export const NewNameIcon = \(p: P\) => <Icon \{\.\.\.p\}><path d="M16 3\.5h4\.5V8M4 20 20\.5 3\.5M20\.5 16v4\.5H16M14\.5 14\.5l6 6M4 4l5 5" \/><\/Icon>;/);
});

test("I3: tabs say when a phone starts or stops running; the drawer lists again on its tick and checks the locks before it refuses", () => {
	const src = page();
	assert.match(fnBody(src, "function postRuns("), /phonesChannel\?\.postMessage\(\{ kind: "runs", v: k\.v, id: k\.id \} satisfies PhonesMessage\);/);
	assert.match(fnBody(src, "function takeKey("), /postRuns\(key\);/);
	assert.match(fnBody(src, "function releaseTab("), /postRuns\(tabKey\);/);
	assert.match(src, /addEventListener\("pagehide", \(\) => \{ if \(tabHeld\) postRuns\(tabKey\); \}\);/);
	const hear = src.slice(src.indexOf('phonesChannel?.addEventListener("message", '), src.indexOf("\n});\n", src.indexOf('phonesChannel?.addEventListener("message", ')));
	assert.match(hear, /if \(m\.kind === "runs"\) setTimeout\(\(\) => void refreshPhones\(\), RUNS_SETTLE_MS\);/, "a closing tab still holds its lock at pagehide");
	assert.match(src, /runs: async \(k\) => runsOf\(await heldNames\(navigator\.locks\)\.catch\(\(\) => \[\] as string\[\]\), tabHeld \? tabKey : null\)\(k\),/);
	const drawer = component("PhonesDrawer.tsx");
	assert.match(drawer, /const t = setInterval\(\(\) => \{\n\t\t\tsetNow\(new Date\(\)\);\n\t\t\tvoid phonesApi\(\)\?\.refresh\(\);\n\t\t\}, TICK_MS\);/);
	assert.equal(drawer.split("await runsNow()").length - 1, 3, "Open, Download and Delete check again first");
});

test("I3: a load whose opened phone could not be taken says so, and continues no other phone by itself", () => {
	const main = fnBody(page(), "async function main(");
	assert.match(main, /const open = openOf\(\);/);
	assert.match(main, /const missed = open\.drawer && claim\.key\.id !== open\.id;/);
	assert.match(main, /status\("saved phone", runsElsewhere \? "the phone you opened runs in another tab" : "the phone you opened is not saved in this browser now"\);/);
	assert.match(main, /uiToast\(\{ msg: openMissed\(missedName\), stay: true \}\);/);
	assert.match(main, /const how = missed && how0 === "continue" \? "card" : how0;/);
	assert.match(fnBody(page(), "function openOf("), /return open !== null \? \{ id: open, drawer: true \} : \{ id: sessionStorage\.getItem\(TAB_PHONE_KEY\), drawer: false \};/);
});

test("M2, M3, M5: an Another-tab row's Download is dimmed with why; a pre-v11 phone an older page runs says so", () => {
	const drawer = component("PhonesDrawer.tsx");
	assert.match(drawer, /<button type="button" className="cc-link ph-dl" aria-disabled=\{row\.run === "other" \|\| busy \|\| undefined\}[^>]*data-help=\{row\.run === "other" \? DOWNLOAD_OTHER_TIP : undefined\}/);
	assert.match(drawer, /const elsewhere = \(what: string\) => uiPhonesToast\(row\.key\.id === LEGACY \? RUNS_OLDER_PAGE : what\);/);
	assert.match(drawer, /data-help=\{openTip\(row\)\}/);
});

test("M4: a loaded file and a received share tell the other tabs of the phone they add, and list again", () => {
	const src = page();
	assert.match(fnBody(src, "function phoneSavedHere("), /phonesChannel\?\.postMessage\(\{ kind: "saved", v: k\.v, id: k\.id, \.\.\.\(name \? \{ name \} : \{\}\) \} satisfies PhonesMessage\);\n\tvoid refreshPhones\(\);/);
	const load = fnBody(src, "async function loadSaveFile(");
	assert.ok(load.indexOf("phoneSavedHere(r.key, r.name);") > load.indexOf("const r = await loadFile(f, ctx);"));
	const recv = src.slice(src.indexOf("function startReceive("), src.indexOf("function reloadKeepingShare("));
	assert.match(recv, /if \(out\.kind === "received" && isSaved\(saved\) && into\.k\) phoneSavedHere\(into\.k\.key, into\.w\?\.name \?\? undefined\);/);
});

test("M9: a download's status line names the downloaded phone's version", () => {
	const src = page();
	assert.match(fnBody(src, "function downloadBlob("), /status\("download", `downloading a copy of the phone \(Android \$\{v\}\), /);
	assert.match(src, /function downloadBlob\(blob: Blob, name: string, kind: "phone" \| "status" \| "log" \| "file", keep = false, line = true, v: AndroidVersion = version\): string \{/);
	assert.match(fnBody(src, "async function downloadOf("), /downloadBlob\(await fileOfSave\(m, \(part\) => slot\.file\(saved\.slot, part\)\), fileName\(m\), "phone", false, true, v\);/);
	assert.match(fnBody(src, "async function downloadSaved("), /await downloadOf\(saved, slot, [^\n]*, k\.v\);/);
});

test("landing: the Continue card's Choose another phone takes the focus to the saved phones under it, only while its version has two or more saved phones", () => {
	const cards = component("SaveCards.tsx");
	const welcome = cards.slice(cards.indexOf("export function WelcomeCard("), cards.indexOf("export function UpdateCard("));
	assert.match(welcome, /const choosing = useAndroidUi\(\(s\) => choosesAnother\(s\.phones\.groups, s\.savedPhone\?\.android \?\? null\)\);/);
	assert.match(welcome, /\{choosing && <button id="choose-phone" type="button" className="cc-link android-welcome-choose" aria-controls="phones-drawer"\n\t+onClick=\{\(\) => document\.getElementById\("phones-drawer"\)\?\.focus\(\)\}>\{CHOOSE_PHONE\}<\/button>\}/);
	assert.equal(literalIds.filter((x) => x === "choose-phone").length, 1);
	assert.match(readFileSync(`${web}src/wasmdroid-text.ts`, "utf8"), /export const CHOOSE_PHONE = "Choose another phone", START_THIS_ONE = "Start this one";/);
	// The card and the list are in the same panel: the list's section takes the focus (tabIndex -1).
	const panel = component("PhonesPanel.tsx");
	assert.ok(panel.indexOf("<WelcomeCard />") < panel.indexOf("<PhonesDrawer />"));
	const drawer = component("PhonesDrawer.tsx");
	assert.match(drawer, /<section id="phones-drawer" className="ph b-drawer" ref=\{box\} role="region" aria-labelledby="phones-drawer-label" tabIndex=\{-1\}/);
	// Focused, a folded list opens.
	assert.match(drawer, /onFocus=\{\(e\) => e\.target === e\.currentTarget && setHand\(true\)\}>/);
});

test("landing: Start this one makes the chosen phone the tab's and starts it at once; another tab's phone never starts; a stopped landing reloads into it", () => {
	const src = page();
	const start = fnBody(src, "async function startSaved(");
	assert.match(start, /const got = await claimOpened\(\{ locks: navigator\.locks, phones, fits: pageRuns, open: k\.id, tries: 1 \}\);\n\t\tif \(!got\) return RUNS_OTHER_OPEN;/);
	assert.ok(start.indexOf("takeKey(got.entry.key, got.held, got.entry.info.name, true);") > start.indexOf("const got = "));
	assert.ok(start.indexOf("offerSaved(") > start.indexOf("takeKey(got.entry.key"));
	assert.ok(start.lastIndexOf('choose("continue");') > start.indexOf("offerSaved("), "then Start, as Continue my phone");
	assert.match(start, /if \(!tabHeld\) \{\n\t\topenHere\(k\);\n\t\treturn null;\n\t\}/, "a landing stopped for good: its reload continues it");
	assert.ok(start.indexOf("if (androidUi.get().loading || receiveRuns) return START_WAITS;") < start.indexOf("const got = "), "a phone being added takes the tab first");
	assert.match(src, /\tstart: startSaved,\n/);
	assert.match(fnBody(src, "function offerLoaded("), /offerSaved\(r, gpu\);/);
	const drawer = component("PhonesDrawer.tsx");
	assert.match(drawer, /const target = tab \? openTarget\(row, tab, row\.release, landing\) : "none";/);
	assert.match(drawer, /\{target === "start" && <button type="button" className="btn btn-sm ph-open" onClick=\{\(\) => void start\(\)\}>\{START_THIS_ONE\}<\/button>\}/);
	assert.match(drawer, /\{target === "toast" && <button [^\n]*>\{landing \? START_THIS_ONE : OPEN_LABEL\}<\/button>\}/);
	const other = drawer.slice(drawer.indexOf("const openOther = async () => {"), drawer.indexOf("const made = "));
	assert.ok(other.indexOf('if (run === "other") return elsewhere(RUNS_OTHER_OPEN);') < other.indexOf('if (fresh === "start") return void start();'), "another tab's phone never starts");
	assert.ok(other.includes('if (fresh === "start") return void start();'));
});

test("landing: Delete in the drawer of the phone the Continue card names: the card offers the newest other phone the tab can take, else it goes", () => {
	const src = page();
	assert.match(fnBody(src, "async function removeSaved("), /if \(androidUi\.get\(\)\.phase === "landing"\) void cardAfterDelete\(\);/);
	const after = fnBody(src, "async function cardAfterDelete(");
	assert.match(after, /offered = null;\n\tcardKey = null;\n\tuiWelcome\(null\);/);
	assert.match(after, /claimPhone\(\{ v: version, locks: navigator\.locks, fits: pageRuns, sameBuild: pageBuild, open: null, list: /);
	assert.ok(after.indexOf("offerSaved(") > after.indexOf("takeKey(got.key, got.held, got.pick.entry.info.name, true);"));
	assert.doesNotMatch(after, /choose\(/, "the card waits for the visitor");
});

test("tabs: the net spec names the guest address and LAN_CHANNEL with the tab's number", () => {
	const src = page();
	const make = fnBody(src, "async function create(");
	const n = /holdMachine\(navigator\.locks, (androidUi\.get\(\)\.debug\.phone|[\w.]+), cpus, memoryMiB\)/.exec(make)![1]!;
	assert.ok(make.includes(`...(net ? { net: { ...net, guest: lanAddress(${n}), lan: { channel: LAN_CHANNEL, n: ${n} } } } : {}),`));
	assert.ok(src.includes("lan: () => lanShown(androidUi.get())"), "the status file reads the Device tab's rule");
	assert.ok(!src.includes("lan: () => null"));
});

test("tabs: create() keeps the tab's LAN address in androidUi once its machine is made, and clears it when that machine ends unless a newer one started", () => {
	const make = fnBody(page(), "async function create(");
	assert.ok(make.includes("const run = started;"));
	assert.ok(make.includes("uiLan(net ? lanAddress(androidUi.get().debug.phone) : null);"));
	assert.ok(make.indexOf("uiLan(net ?") > make.indexOf("createKernelOn("), "set once the machine is made");
	assert.match(make, /void vm\.exited\.then\(\(\) => \{\n\t\tmachineHeld\.release\(\);\n\t\tif \(run === started\) uiLan\(null\);/);
});

// The workbench's frame. A component's JSX read as an AST (vite's parser): an element is "outside any condition" when
// nothing between it and its component's return is a `&&`, `||`, `??` or `?:` branch, an `if`, or a callback, and the
// component has no other return (an early `return null`); its component is then rendered so by every host, up to Page.
type Node = { type: string; start: number; end: number; [k: string]: unknown };
const parsed = new Map<string, { src: string; parents: Map<Node, Node>; root: Node }>();
const componentFiles = readdirSync(`${web}src/components/android`).filter((n) => n.endsWith(".tsx"));
function ast(name: string, given?: string) {
	let p = parsed.get(name);
	if (p) return p;
	const src = given ?? component(name);
	const root = parseSync(name, src, { lang: "tsx" }).program as unknown as Node;
	const parents = new Map<Node, Node>();
	const walk = (n: Node) => {
		for (const v of Object.values(n)) {
			for (const c of Array.isArray(v) ? v : [v]) {
				if (c && typeof c === "object" && typeof (c as Node).type === "string") {
					parents.set(c as Node, n);
					walk(c as Node);
				}
			}
		}
	};
	walk(root);
	p = { src, parents, root };
	parsed.set(name, p);
	return p;
}
const FUNCTIONS = new Set(["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"]);
/**
 * Why host component `host` (defined in `file` or another component file; one in ../ is read too) does not render its
 * children unconditionally: every `children` its body uses must be outside any condition (null: it is).
 */
function hostWhy(host: string, file: string): string | null {
	const outside = readdirSync(`${web}src/components`).filter((n) => n.endsWith(".tsx")).map((n) => `../${n}`);
	for (const f of [file, ...componentFiles.filter((x) => x !== file), ...outside]) {
		const { parents } = ast(f);
		const nodes = [...parents.keys()];
		const def = nodes.find((n) => (n.type === "FunctionDeclaration" && (n.id as Node | null)?.name === host)
			|| (n.type === "VariableDeclarator" && (n.id as Node).name === host && FUNCTIONS.has((n.init as Node | null)?.type ?? "")));
		if (!def) continue;
		const body = ((def.type === "FunctionDeclaration" ? def : (def.init as Node)).body) as Node;
		const uses = nodes.filter((n) => n.type === "Identifier" && n.name === "children" && n.start >= body.start && n.end <= body.end
			&& parents.get(n)?.type !== "Property");
		if (uses.length === 0) return `<${host}> renders no children`;
		for (const u of uses) {
			const at = enclosing(f, u);
			if ("why" in at) return `<${host}> renders its children ${at.why}`;
		}
		return null;
	}
	return `<${host}> is defined in no component file`;
}
/** The component a node is in (a named function or arrow), or why it is under a condition. */
function enclosing(name: string, node: Node): { component: string } | { why: string } {
	const { parents } = ast(name);
	let at = node;
	for (let up = parents.get(at); up; at = up, up = parents.get(at)) {
		// Among a component host's children: the host must render them always.
		if (up.type === "JSXElement" && at !== up.openingElement) {
			const tag = (up.openingElement as Node).name as Node;
			if (tag.type === "JSXIdentifier" && /^[A-Z]/.test(tag.name as string)) {
				const why = hostWhy(tag.name as string, name);
				if (why) return { why };
			}
		}
		if (up.type === "ConditionalExpression" && at !== up.test) return { why: "under ?:" };
		if (up.type === "LogicalExpression" && at === up.right) return { why: `under ${up.operator as string}` };
		if (up.type === "IfStatement") return { why: "under if" };
		if (!FUNCTIONS.has(up.type)) continue;
		const decl = up.type === "FunctionDeclaration" ? up : parents.get(up);
		const id = (decl?.id as Node | undefined)?.name as string | undefined;
		if (!id || !/^[A-Z]/.test(id)) return { why: "in a callback" };
		// One return only, the one that holds the element: no early return (of null) in the component.
		const returns: Node[] = [];
		const find = (n: Node) => {
			if (n !== up && FUNCTIONS.has(n.type)) return;
			if (n.type === "ReturnStatement") returns.push(n);
			for (const v of Object.values(n)) for (const c of Array.isArray(v) ? v : [v]) if (c && typeof c === "object" && typeof (c as Node).type === "string") find(c as Node);
		};
		find(up.body as Node);
		if (returns.length > 1) return { why: `${id} returns early` };
		return { component: id };
	}
	return { why: "outside a component" };
}
/** Every `<Name` element in the components, with its file. */
const elementsNamed = (tag: string): Array<[string, Node]> => componentFiles.flatMap((f) => {
	const out: Array<[string, Node]> = [];
	for (const n of ast(f).parents.keys()) if (n.type === "JSXOpeningElement" && (n.name as Node).type === "JSXIdentifier" && (n.name as Node).name === tag) out.push([f, n]);
	return out;
});
/** Why component `c` is not on the page from the first paint, unconditionally (null: it is). */
function mountedWhy(c: string, seen = new Set<string>()): string | null {
	if (c === "Page") return null;
	if (seen.has(c)) return null;
	seen.add(c);
	const uses = elementsNamed(c);
	if (uses.length === 0) return `${c} is rendered nowhere`;
	for (const [f, el] of uses) {
		const at = enclosing(f, el);
		if ("why" in at) return `<${c}> in ${f}: ${at.why}`;
		const up = mountedWhy(at.component, seen);
		if (up) return up;
	}
	return null;
}
/** Where literal id `id` is rendered: each `id="…"` attribute with its file. */
const idAttrs = (id: string): Array<[string, Node]> => componentFiles.flatMap((f) => {
	const out: Array<[string, Node]> = [];
	for (const n of ast(f).parents.keys())
		if (n.type === "JSXAttribute" && (n.name as Node).name === "id" && (n.value as Node | null)?.type === "Literal" && (n.value as Node).value === id) out.push([f, n]);
	return out;
});
/** Why id `id` is not rendered once, outside any condition, from the first paint (null: it is). */
function idWhy(id: string): string | null {
	const at = idAttrs(id);
	if (at.length !== 1) return `#${id} rendered ${at.length} times`;
	const [f, attr] = at[0]!;
	const where = enclosing(f, attr);
	if ("why" in where) return `#${id} in ${f}: ${where.why}`;
	const up = mountedWhy(where.component);
	return up && `#${id}: ${up}`;
}

/** The ids android.ts and the other modules take by id, and the frame's hosts and tabs. */
const TAKEN_BY_ID = [
	"fb", "log", "row-apk", "apkfile", "android", "loadfile", "load-file", "cpus", "start", "ts", "retry", "copy-link", "copy-link-text", "boot-fresh", "download-again",
	"term-host", "row-back", "row-home", "row-apps", "row-power", "power-lock", "row-off", "sync", "stop", "save", "row-save", "row-download", "android-report-open", "filesinput",
	"rail-phones", "row-files", "row-debug", "row-ai", "rail-net", "settings",
	"phones-panel", "files-panel", "debug-panel", "ai-panel", "net-panel", "android-settings",
	"tab-logcat", "tab-crashes", "row-term", "tab-steps", "tab-transfers",
	// The phone layout's tab bar and the top bar's chip: in the page in both layouts, shown by bench.css.
	"tabbar-phones", "tabbar-files", "tabbar-debug", "tabbar-ai", "tabbar-more", "chip-save", "chip-bell",
];

test("ids: every id a script takes is rendered once, outside any condition, from the first paint", () => {
	assert.deepEqual(TAKEN_BY_ID.map(idWhy).filter(Boolean), []);
	// The reading finds a condition where there is one: a `&&`, an early return, a part a card holds.
	assert.match(idWhy("row-share") ?? "", /under &&/);
	assert.match(idWhy("phone-name") ?? "", /PhoneName returns early/);
	assert.match(idWhy("continue-saved") ?? "", /WelcomeCard returns early/);
	assert.match(idWhy("delete") ?? "", /under \?:|DeleteAll returns early/);
	// A host that renders its children only sometimes: an element among them is found under that condition.
	const fake = "Host-check.tsx";
	const { parents } = ast(fake, `function Host({ on, children }) { return <div>{on && children}</div>; }
function Shell({ children }) { return <section>{children}</section>; }
export function Uses() { return <Shell><Host on={false}><p id="fake-in-host" /></Host><p id="fake-in-shell" /></Shell>; }`);
	const attr = (id: string) => [...parents.keys()].find((n) => n.type === "JSXAttribute" && ((n.value as Node | null)?.value === id))!;
	assert.deepEqual(enclosing(fake, attr("fake-in-host")), { why: "<Host> renders its children under &&" });
	assert.deepEqual(enclosing(fake, attr("fake-in-shell")), { component: "Uses" }, "a host that always renders them");
	assert.equal(hostWhy("Panel", "SidePanel.tsx"), null, "the side panel's host renders its body always");
	// Share is not on a local build: its one condition is the build's.
	const share = idAttrs("row-share");
	assert.equal(share.length, 1);
	assert.match(component(share[0]![0]), /\{!LOCAL_RUN && \(\n\t+<button id="row-share"/);
	// The ids android.ts matches at a click (closest) are in their cards, each rendered once, each card on the page from
	// the first paint (the card itself shows only while it applies).
	const cards: Record<string, string[]> = {
		WelcomeCard: ["continue-saved", "start-new", "delete-saved"], UpdateCard: ["continue-old", "start-latest"], SaveCard: ["saved-download", "room-download"],
		ReceiveCard: ["receive-cancel"], ShareCard: ["share-link"], UnreadableCard: ["delete-unreadable"],
	};
	for (const [card, ids] of Object.entries(cards)) {
		assert.equal(mountedWhy(card), null, card);
		for (const id of ids) assert.equal(idAttrs(id).length, 1, id);
	}
});

test("ids: #row-power, #power-menu, #power-lock, #power-restart, #row-off rendered once from the first paint", () => {
	// The menu and its items are on the page while it is closed (hidden): android.ts wires them once, at the machine's start.
	for (const id of ["row-power", "power-menu", "power-lock", "power-restart", "row-off"]) {
		assert.equal(idWhy(id), null, id);
		assert.deepEqual(idAttrs(id).map(([f]) => f), ["PowerKey.tsx"], id);
	}
	assert.equal(mountedWhy("PowerKey"), null);
	assert.deepEqual(elementsNamed("PowerKey").map(([f]) => f), ["Stage.tsx"]);
});

/** The ids android.ts gives a handler by property: `$("…").onclick = …` and the like, or through a const it took them into. */
function propertyHandled(src: string): string[] {
	const out = new Set(all([src], /\$(?:<[^>]+>)?\("([\w-]+)"\)\.on[a-z]+ = /g));
	const taken = new Map<string, string[]>();
	for (const m of src.matchAll(/\bconst (\w+) = \$(?:<[^>]+>)?\("([\w-]+)"\);/g)) taken.set(m[1]!, [...(taken.get(m[1]!) ?? []), m[2]!]);
	for (const v of all([src], /\b(\w+)\.on[a-z]+ = /g)) for (const id of taken.get(v) ?? []) out.add(id);
	return [...out].sort();
}
/** The React props that clash with a property handler: React sets the onclick of an element with an onClick (react-dom 19 setProp). */
const REACT_HANDLERS = ["onClick", "onChange"];
const jsxAttrs = (el: Node) => (el.attributes as Node[]).filter((a) => a.type === "JSXAttribute");
const attrName = (a: Node) => (a.name as Node).name as string;
/** In component `c`, the element it renders with id={id}: the props its React handlers come from, or why it has another. */
function idElementProps(c: string): string[] | string {
	for (const f of componentFiles) {
		const { parents } = ast(f);
		const nodes = [...parents.keys()];
		const def = nodes.find((n) => (n.type === "FunctionDeclaration" && (n.id as Node | null)?.name === c)
			|| (n.type === "VariableDeclarator" && (n.id as Node).name === c && FUNCTIONS.has((n.init as Node | null)?.type ?? "")));
		if (!def) continue;
		const fn = def.type === "FunctionDeclaration" ? def : (def.init as Node);
		const body = fn.body as Node, param = (fn.params as Node[])[0];
		const props = param?.type === "ObjectPattern" ? (param.properties as Node[]).map((p) => (p.key as Node | undefined)?.name as string) : [];
		const ids = nodes.filter((n) => n.type === "JSXAttribute" && attrName(n) === "id" && n.start >= body.start && n.end <= body.end
			&& ((n.value as Node | null)?.expression as Node | undefined)?.name === "id");
		if (ids.length !== 1) return `<${c}> renders id={id} ${ids.length} times`;
		const from: string[] = [];
		for (const a of jsxAttrs(parents.get(ids[0]!)!).filter((a) => REACT_HANDLERS.includes(attrName(a)))) {
			const e = (a.value as Node | null)?.expression as Node | undefined;
			if (e?.type !== "Identifier" || !props.includes(e.name as string)) return `<${c}>'s element with the id has an ${attrName(a)} of its own`;
			from.push(e.name as string);
		}
		return from;
	}
	return `<${c}> is defined in no component file`;
}
/** Why an element that renders id `id` has a React onClick or onChange, or a component is passed the prop of one (null: none). */
function reactHandlerWhy(id: string): string | null {
	const at = idAttrs(id);
	if (at.length === 0) return `#${id} is rendered nowhere`;
	for (const [f, attr] of at) {
		const el = ast(f).parents.get(attr)!, tag = (el.name as Node).name as string, given = jsxAttrs(el).map(attrName);
		const own = given.filter((n) => REACT_HANDLERS.includes(n));
		if (own.length) return `#${id} in ${f}: <${tag}> has ${own.join(", ")}`;
		if (!/^[A-Z]/.test(tag)) continue;
		const props = idElementProps(tag);
		if (typeof props === "string") return `#${id} in ${f}: ${props}`;
		const passed = given.filter((n) => props.includes(n));
		if (passed.length) return `#${id} in ${f}: <${tag}> is passed ${passed.join(", ")}, its element's handler`;
	}
	return null;
}

test("ids: no element android.ts gives a property handler (onclick, onchange and the like) has a React onClick or onChange", () => {
	// React sets the onclick of an element with an onClick, which would undo android.ts's; a component (AdvancedRow,
	// PowerItem) passes the prop it is given on, so none is passed at the call site of such an id.
	const handled = propertyHandled(readFileSync(`${web}src/android.ts`, "utf8"));
	for (const id of ["row-power", "power-lock", "row-off", "row-save", "sync", "save"]) assert.ok(handled.includes(id), `${id} in ${handled.join(" ")}`);
	assert.deepEqual(handled.map(reactHandlerWhy).filter(Boolean), []);
	assert.deepEqual(idElementProps("AdvancedRow"), ["onClick"]);
	assert.deepEqual(idElementProps("PowerItem"), ["onPick"]);
});

test("names: the rail is Panels, the side panel its own name; the top bar's links are About, Source, What's new", () => {
	assert.match(component("Rail.tsx"), /<nav id="android-rail" className="b-rail" aria-label="Panels">/);
	assert.match(component("TabBar.tsx"), /<nav id="android-tabbar" className="b-tabbar" aria-label="Panels">/, "the phone layout's rail");
	assert.match(component("SidePanel.tsx"), /<aside id="android-side" className="b-side b-sheet" aria-label=\{SIDE_LABEL\}>/);
	assert.equal(SIDE_LABEL, "Side panel");
	const brand = component("BrandRow.tsx");
	const at = ["<InfoIcon size={16} />About", "<CodeIcon size={16} />Source", "{NEWS_LABEL}"].map((x) => brand.indexOf(x));
	assert.ok(at[0]! > 0 && at[0]! < at[1]! && at[1]! < at[2]!, JSON.stringify(at));
});

test("ids: the load-time ids (#fb #log #row-apk #apkfile #android #loadfile #load-file #cpus) are in parts that never unmount", () => {
	const page = readFileSync(`${web}src/android.ts`, "utf8");
	for (const id of ["fb", "log", "row-apk", "apkfile", "android", "loadfile", "load-file", "cpus"]) {
		assert.match(page, new RegExp(`\\$(<\\w+>)?\\("${id}"\\)`), `android.ts takes #${id}`);
		assert.equal(idWhy(id), null);
	}
	// Hidden, never unmounted: Install APK before Start, Load from file once Android runs.
	assert.match(component("TopBar.tsx"), /<button id="row-apk"[^\n]*hidden=\{!running\}>/);
	assert.match(component("PhonesPanel.tsx"), /<LoadFile hidden=\{!landing\} \/>/);
});

test("ids: the removed ids (#row-getfiles, #row-addfiles, #row-look) are named nowhere in web/src", () => {
	const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(`${dir}/${e.name}`) : [`${dir}/${e.name}`]));
	for (const f of files(`${web}src`).filter((f) => /\.(tsx?|css|html)$/.test(f)))
		for (const id of ["row-getfiles", "row-addfiles", "row-look"]) assert.ok(!readFileSync(f, "utf8").includes(id), `${f} names #${id}`);
});

test("focus: Esc in a text field of a side panel keeps the panel open; the field's own Esc still runs", async () => {
	const { escCloses } = (await loadTsx(new URL("../src/components/android/SidePanel.tsx", import.meta.url))) as { escCloses: (e: { key: string; defaultPrevented: boolean; target: unknown }) => boolean };
	const panel = fakeAt("div#android", "aside.b-side", "section#phones-panel.b-panel");
	const el = (spec: string) => fakeEl(spec, panel);
	const esc = (target: FakeEl, defaultPrevented = false) => ({ key: "Escape", defaultPrevented, target });
	assert.equal(escCloses(esc(el("button"))), true, "on a button, Esc closes the panel");
	for (const spec of ["input.field.ph-input[type=text]", "input[type=search]", "textarea", "div[contenteditable]"]) assert.equal(escCloses(esc(el(spec))), false, `in a text field (${spec}) it does not`);
	assert.equal(escCloses(esc(el("select.field"))), true, "a closed select has no Esc of its own");
	assert.equal(escCloses({ ...esc(el("button")), key: "Enter" }), false);
	assert.equal(escCloses(esc(el("button"), true)), false, "a part that took Esc keeps it");
	// Device's place search fields are search fields: Esc clears them, as the browser does.
	assert.match(component("DevicePane.tsx"), /<input ref=\{el\} id=\{o\.id\} type="search"/);
	// This phone's name edit: its own Esc cancels the edit, and the panel stays open.
	const { NameInput } = await loadTsx(new URL("../src/components/android/NameEdit.tsx", import.meta.url));
	let cancelled = 0;
	const edit = { input: { current: null }, value: "Pixel", err: null, busy: false, problem: { name: "Pixel" }, begin() {}, type() {}, async save() {}, cancel: () => void cancelled++ };
	const input = (NameInput as (p: unknown) => { props: { onKeyDown(e: unknown): void } })({ edit, className: "b-name-input" });
	const e = { ...esc(el("input")), stopped: false, preventDefault() { e.defaultPrevented = true; }, stopPropagation() { e.stopped = true; } };
	input.props.onKeyDown(e);
	assert.deepEqual([cancelled, e.defaultPrevented, e.stopped, escCloses(e)], [1, true, true, false]);
});

test("focus: each Close and each sheet gives the focus back to the rail icon or tab that opened it", () => {
	// Each panel's Close (and its Esc) focuses its rail button, which opens that panel.
	const side = component("SidePanel.tsx"), rail = component("Rail.tsx");
	const pairs = [...side.matchAll(/<Panel id="([\w-]+)" back="([\w-]+)"/g)].map((m) => [m[1], m[2]]);
	assert.deepEqual(pairs, [["phones-panel", "rail-phones"], ["files-panel", "row-files"], ["debug-panel", "row-debug"], ["ai-panel", "row-ai"], ["net-panel", "rail-net"], ["android-settings", "settings"]]);
	for (const [panel, back] of pairs) assert.match(rail, new RegExp(`<Item id="${back}" p="\\w+" controls="${panel}"`), back);
	// In the phone layout the panel is a sheet that opens from the tab bar: its Close focuses that item (Sheet.tsx focusOpener).
	assert.match(side, /function closePanel\(back: string, item: TabBarItem\) \{\n\tflushSync\(\(\) => uiPanel\(null\)\);\n\tfocusOpener\(back, item\);/);
	assert.match(side, /const close = \(\) => closePanel\(back, TABBAR_OF_PANEL\[p\]\);/);
	assert.match(side, /onClick=\{close\}>\{CLOSE_LABEL\}/);
	assert.match(side, /if \(!escCloses\(e\)\) return;\n\t\te\.preventDefault\(\);\n\t\tclose\(\);/);
	const bar = component("TabBar.tsx");
	for (const [item, controls] of [["phones", "phones-panel"], ["files", "files-panel"], ["debug", "debug-panel"], ["more", "android-settings"]])
		assert.match(bar, new RegExp(`<Item id="tabbar-${item}" t="${item}" controls="${controls}"`), item);
	// AI's is its panel, or the accept card's sheet while the card asks (android-layout.test.ts draws both).
	assert.match(bar, /<Item id="tabbar-ai" t="ai" controls=\{asks \? "ai-accept-sheet" : "ai-panel"\}/);
	// No part of a panel focuses a control of the old frame.
	for (const f of componentFiles) for (const id of ["phone-name", "choose-phone", "saved-phones", "android-column"]) assert.ok(!component(f).includes(`getElementById("${id}")`), `${f}: ${id}`);
	// The terminal's Close gives it to its tab: the panel's to the bottom panel's, the phone layout's sheet to More's.
	assert.match(component("TermPanel.tsx"), /flushSync\(hideTerm\);\n\t+document\.getElementById\("row-term"\)\?\.focus\(\);/);
	assert.match(component("TermSheet.tsx"), /flushSync\(hideTerm\);\n\t+document\.getElementById\(TABBAR_IDS\.more\)\?\.focus\(\);/);
	assert.match(component("BottomPanel.tsx"), /<Tab id="row-term" t="terminal" controls="pane-terminal"/);
	// The sheets: back to the control that opened them, else the rail's Settings.
	const hook = readFileSync(`${web}src/components/android/sheet-focus.ts`, "utf8");
	assert.match(hook, /export function useFocusBack\(open: boolean, fallback = "settings"\): void \{/);
	assert.match(hook, /\[opener\.current, \.\.\.fallbacks\(fallback\)\]\.find\(shows\)\?\.focus\(\)/);
	for (const f of ["AboutSheet.tsx", "WhatsNewSheet.tsx", "DetailsSheet.tsx"]) assert.match(component(f), /useFocusBack\(open\);/, f);
	// The relay guide is Internet's: Debug's adb link and About's open it there, and its back link gives the focus back to them.
	const guide = readFileSync(`${web}src/components/android/guide-focus.ts`, "utf8");
	assert.match(guide, /export function openGuideFrom\(el: HTMLElement\): void \{\n\tguideFrom = el;[\s\S]*?flushSync\(openRelayGuide\);[\s\S]*?getElementById\("net-back"\)/);
	assert.match(guide, /export function backFromGuide\(\): void \{[\s\S]*?flushSync\(relayGuideBack\);[\s\S]*?if \(shows\(el\)\) el\.focus\(\);/);
	for (const f of ["AdbPane.tsx", "AboutSheet.tsx"]) assert.equal(component(f).match(/onClick=\{\(e\) => openGuideFrom\(e\.currentTarget\)\}/g)?.length, 1, f);
	assert.match(component("NetPanel.tsx"), /<button id="net-back" type="button" className="net-back" hidden=\{!back\} onClick=\{backFromGuide\}>/);
	// Both Details openers say they opened it: Debug's (#android-details) and Settings' (#settings-details).
	assert.match(component("DebugPanel.tsx"), /<button id="android-details"[^\n]*openedBy\(e\.currentTarget\); androidUi\.set\(\{ sheet: "details" \}\)/);
	assert.match(component("SettingsPanel.tsx"), /<button id="settings-details"[^\n]*openedBy\(e\.currentTarget\);/);
	for (const f of componentFiles) assert.ok(!component(f).includes('getElementById("settings")'), `${f}: the fallback is the hook's`);
});

const ordered = (src: string, parts: readonly string[]) => {
	const at = parts.map((x) => src.indexOf(x));
	assert.ok(at.every((n, i) => n >= 0 && (i === 0 || n > at[i - 1]!)), parts.map((x, i) => `${x} ${at[i]}`).join(", "));
};

test("phones: before Start the panel shows the receive card first, then Recent, New phone, Saved phones (folded when none) and Load from file", () => {
	const panel = component("PhonesPanel.tsx");
	ordered(panel, ["<ReceiveCard />", "<WelcomeCard />", "<UpdateCard />", "<UnreadableCard />", "<NewPhone />", "<PhonesDrawer />", "<LoadFile hidden={!landing} />"]);
	assert.deepEqual([RECENT_LABEL, NEW_PHONE_LABEL, PHONES_LABEL, LOAD_FILE_LABEL], ["Recent", "New phone", "Saved phones", "Load from file"]);
	// Recent: the card in the saved phone's place (welcome, update, gone or unreadable) under the Recent label.
	const cards = component("SaveCards.tsx");
	for (const f of ["WelcomeCard", "UpdateCard", "UnreadableCard"]) assert.ok(fnBody(cards, `export function ${f}(`).includes("{RECENT_LABEL}</h3>"), f);
	assert.equal(fnBody(cards, "export function UpdateCard(").split("{RECENT_LABEL}</h3>").length - 1, 2, "the gone card and the update card");
	// New phone: its label, the versions as a list, then Screen and CPUs, segmented.
	const np = fnBody(panel, "function NewPhone(");
	ordered(np, ["{NEW_PHONE_LABEL}</h3>", "<AndroidSwitch />", "<ResSwitch />", "<CpuSeg />"]);
	assert.match(component("ResSwitch.tsx"), /<div role="radiogroup" aria-label="Screen size" className="b-seg">/);
	assert.match(component("AndroidSwitch.tsx"), /<div role="radiogroup" aria-label="Android version" className=\{running \? "b-seg" : "b-vlist"\}>/);
	// Saved phones, then Load from file at the foot.
	assert.match(component("PhonesDrawer.tsx"), /<span id="phones-drawer-label" className=\{landing \? "b-label" : "b-item-name"\}>\{landing \? PHONES_LABEL : OTHER_PHONES_LABEL\}<\/span>/);
	assert.match(panel, /<div className="b-panel-foot android-save-slot" hidden=\{hidden\}>/);
	// Every part is on the page from the first paint: a card that does not apply returns nothing, the rest is hidden.
	for (const c of ["ReceiveCard", "WelcomeCard", "UpdateCard", "UnreadableCard", "NewPhone", "PhonesDrawer", "LoadFile"]) assert.equal(mountedWhy(c), null, c);
	assert.match(panel, /<div className="b-group b-landing-only" hidden=\{!landing\}>/);
});

test("this phone: the card shows the name (editable), Android, Setup, Running, the save state, Save, Download, Share; Full screen and Restart; Advanced folded with Save snapshot, Sync disk, Stop and Delete download; Other phones; New phone in a new tab", () => {
	const phone = component("ThisPhone.tsx");
	const card = phone.slice(phone.indexOf('<section className="b-card b-this" aria-label={THIS_PHONE}>'), phone.indexOf("</section>", phone.indexOf('<section className="b-card b-this"')));
	assert.ok(card.length > 0, "This phone's card");
	ordered(card, ["<PhoneName />", "<Facts />", 'id="row-save"', 'id="row-download"', 'id="row-share"']);
	// The facts: Android, Setup and Running, then the save state with its LED.
	assert.deepEqual(THIS_FACTS, { android: "Android", setup: "Setup", running: "Running" });
	const facts = fnBody(phone, "function Facts(");
	ordered(facts, ["{THIS_FACTS.android}", "{thisAndroid(android, kind)}", "{THIS_FACTS.setup}", "{thisSetup(cpus, ran ?? res, theme)}", "{THIS_FACTS.running}", "savedAgo(Date.now(), savedAt)"]);
	assert.deepEqual([thisAndroid("17", "full"), thisAndroid("17", "lite"), thisSetup(4, "1080", "light"), thisSetup(null, "480", "dark")],
		["17 · LineageOS 24", "17 Lite · LineageOS 24", "4 CPUs · 1080p · Light", "480p · Dark"]);
	// The name edits in place: a field in its place, the rule and why not under it (renameTabPhone).
	const name = component("PhoneName.tsx");
	assert.match(name, /<p id="phone-name" className="b-phone-name" hidden=\{editing\}>/);
	assert.match(name, /<NameInput edit=\{edit\} className="field ph-input b-name-input" \/>/);
	assert.match(name, /useNameEdit\(tab\?\.name \?\? "", tab\?\.v \?\? DEFAULT_ANDROID, taken, renameTabPhone,/);
	// Full screen and Restart under the card; then Advanced, folded, its rows in order (Turn off is the power key's).
	ordered(phone, ["</section>", 'id="row-full"', 'id="restart"', "<Advanced />"]);
	const adv = phone.slice(phone.indexOf('<div id="android-advanced"'), phone.indexOf("function AdvancedRow"));
	assert.deepEqual([...adv.matchAll(/\bid="([\w-]+)"/g)].map((m) => m[1]), ["android-advanced", "save", "sync", "stop", "delete-download-yes", "delete-download-no", "delete-download"]);
	for (const n of ['name="Save snapshot"', 'name="Sync disk"', 'name="Stop"', "name={DELETE_DOWNLOAD_LABEL}"]) assert.ok(adv.includes(n), n);
	assert.match(phone, /<div id="android-advanced" hidden=\{!advanced\} className="cc-advanced">/);
	// Then Other phones and, at the foot, New phone in a new tab.
	ordered(component("PhonesPanel.tsx"), ["<ThisPhone />", "<ThisPhoneRows hidden={landing} />", "<PhonesDrawer />", "<NewTabFoot hidden={landing} />"]);
	assert.match(phone, /<a id="new-tab-phone" className="b-btn small" href=\{newTabHref\(location\.pathname, android, \{ res, variant: kind, memoryMiB: MEMORY_OVERRIDE \}\)\} target="_blank" rel="noopener">\{NEW_TAB_PHONE\}<\/a>/);
	// Rendered once from the first paint (hidden while they do not apply).
	for (const id of ["row-save", "row-download", "row-full", "restart", "advanced", "android-advanced", "save", "sync", "stop", "new-tab-phone"]) assert.equal(idWhy(id), null, id);
});

test("this phone: the name card, the card after a save and the share sender's card open inside the panel", () => {
	const phone = component("ThisPhone.tsx");
	// In This phone, under its card's Save, Download and Share, before the links.
	ordered(phone, ['id="row-share"', "<SaveNameCard />", "<ShareCard />", "<SaveCard />", 'id="row-full"']);
	for (const c of ["SaveNameCard", "SaveCard", "ShareCard"]) {
		assert.deepEqual(elementsNamed(c).map(([f]) => f), ["ThisPhone.tsx"], c);
		assert.equal(mountedWhy(c), null, c);
	}
	assert.match(component("SidePanel.tsx"), /<Panel id="phones-panel" [^>]*><PhonesPanel \/><\/Panel>/);
	// Cards of the panel, not sheets or portals of their own.
	const cards = component("SaveCards.tsx"), share = component("ShareCards.tsx");
	for (const body of [fnBody(cards, "export function SaveNameCard("), fnBody(cards, "export function SaveCard("), fnBody(share, "export function ShareCard(")])
		assert.ok(!/createPortal|<Dialog|<Alert\b/.test(body));
	// What opens one opens Phones: Save from the status bar (and ⌘S, the list: commands.ts saveMyPhone) first; a share
	// once someone opened its link (android.ts).
	assert.match(component("StatusBar.tsx"), /const saveFromStatus = \(\) => runCommand\("save"\);/);
	assert.match(readFileSync(`${web}src/commands.ts`, "utf8"), /function saveMyPhone\(\) \{\n\tflushSync\(\(\) => uiPanel\("phones"\)\);/);
	assert.match(page(), /if \(st\.stage === "joined" && androidUi\.get\(\)\.share\?\.stage !== "joined"\) \{\n\t+uiToast\(\{ msg: SHARE_JOINED, stay: true \}\);\n\t+uiPhonesOpen\(true\);/);
});

test("names: This phone's name and a drawer row's Rename are one edit (useNameEdit, NameInput, NameNotes), with no copy of their own", () => {
	const edit = component("NameEdit.tsx");
	assert.match(edit, /export function useNameEdit\(name: string, v: AndroidVersion, taken: readonly string\[\], rename: \(name: string\) => Promise<string \| null>, end: \(\) => void\): NameEdit \{/);
	assert.match(edit, /const \[saver\] = useState\(nameSaver\);/);
	assert.match(edit, /else if \(e\.key === "Escape"\) \{\n\t+e\.preventDefault\(\);\n\t+e\.stopPropagation\(\);\n\t+edit\.cancel\(\);/);
	const drawer = component("PhonesDrawer.tsx"), row = drawer.slice(drawer.indexOf("function Row("), drawer.indexOf("export function PhonesToast("));
	for (const [f, src] of [["PhoneName.tsx", component("PhoneName.tsx")], ["PhonesDrawer.tsx Row", row]] as const) {
		for (const part of ["useNameEdit(", "<NameInput edit={edit} ", "<NameNotes edit={edit} />", "saveOff(edit)"]) assert.ok(src.includes(part), `${f}: ${part}`);
		for (const own of ["nameProblem(", "NAME_RULE_TEXT", "setErr(", 'className="ph-rule"', "<input "]) assert.ok(!src.includes(own), `${f} has its own ${own}`);
	}
	assert.match(row, /const edit = useNameEdit\(row\.name, row\.key\.v, names, \(n\) => phonesApi\(\)\?\.rename\(row\.key, n\) \?\? Promise\.resolve\(null\), \(\) => end\(renameBtn\)\);/);
});

test("this phone: Esc on the name edit's Save or Cancel cancels the edit, not the panel", async () => {
	// The field's Esc stops at the field; the buttons' Esc reaches the edit's box, which cancels it and marks the key
	// taken, so the side panel's Esc (which skips a taken one) leaves Phones open.
	const name = component("PhoneName.tsx");
	assert.match(name, /<div className="b-name-edit" onKeyDown=\{\(e\) => \{\n\t+if \(e\.key !== "Escape"\) return;\n\t+e\.preventDefault\(\);\n\t+edit\.cancel\(\);\n\t+\}\}>/);
	ordered(name, ['<div className="b-name-edit"', "<NameInput ", ">{SAVE_LABEL}</button>", ">{CANCEL_LABEL}</button>"]);
	const { escCloses } = (await loadTsx(new URL("../src/components/android/SidePanel.tsx", import.meta.url))) as { escCloses: (e: unknown) => boolean };
	const save = fakeEl("button.b-btn.small.primary", fakeAt("section#phones-panel.b-panel", "div.b-name-edit", "div.b-name-bar"));
	assert.equal(escCloses({ key: "Escape", defaultPrevented: true, target: save }), false, "the edit took it");
});

test("phones: the panel's foot is Load from file · about 400 MB once, before Start only, its ids rendered once", () => {
	const panel = component("PhonesPanel.tsx"), load = fnBody(panel, "function LoadFile(");
	ordered(load, ['<button id="load-file"', '<span className="b-note b-load-once">· {LOAD_FILE_ONCE}</span>', '<input id="loadfile"']);
	assert.match(panel, /<LoadFile hidden=\{!landing\} \/>/);
	assert.match(load, /<div className="b-panel-foot android-save-slot" hidden=\{hidden\}>/);
	for (const id of ["load-file", "loadfile"]) {
		assert.equal(literalIds.filter((x) => x === id).length, 1, id);
		assert.equal(idWhy(id), null, id);
	}
});

test("phones: Recent's Delete save is in its row, after Continue", () => {
	const welcome = fnBody(component("SaveCards.tsx"), "export function WelcomeCard(");
	const at = welcome.indexOf('<div className="b-rec">'), row = welcome.slice(at, welcome.indexOf("</div>", at));
	ordered(row, ['<span className="b-rec-name">{name}</span>', '<button id="continue-saved"', '<button id="delete-saved"']);
	assert.match(row, /<button id="delete-saved" type="button" className="b-rec-del" aria-label=\{DELETE_SAVE_LABEL\} data-help=\{DELETE_SAVE_LABEL\}><TrashIcon size=\{14\} \/><\/button>/);
	assert.equal(literalIds.filter((x) => x === "delete-saved").length, 1);
});

/** Each element of `html` with its ancestors (outermost first), in document order; an element is its tag, its id and its classes. */
function elements(html: string): { el: string; attrs: string; up: string[] }[] {
	const out: { el: string; attrs: string; up: string[] }[] = [], up: string[] = [];
	for (const [, close, tag, attrs, self] of html.matchAll(/<(\/?)([a-z][\w-]*)([^>]*?)(\/?)>/g)) {
		if (close) { up.pop(); continue; }
		const id = / id="([^"]*)"/.exec(attrs!)?.[1], cls = / class="([^"]*)"/.exec(attrs!)?.[1];
		const el = tag! + (id ? `#${id}` : "") + (cls ? cls.split(" ").map((c) => `.${c}`).join("") : "");
		out.push({ el, attrs: attrs!, up: [...up] });
		if (!self && !["input", "br", "img", "hr"].includes(tag!)) up.push(el);
	}
	return out;
}

test("this phone: Full screen, Restart Android, Advanced and Other phones are rows of one framed list", async (t) => {
	// The page's globals the panel reads while it renders.
	const before = androidUi.get(), stubs = { document: { fullscreenElement: null }, location: new URL("https://example.test/") };
	const had = Object.keys(stubs).map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)] as const);
	for (const [k, value] of Object.entries(stubs)) Object.defineProperty(globalThis, k, { configurable: true, value });
	t.after(() => {
		androidUi.set(before);
		for (const [k, d] of had) {
			if (d) Object.defineProperty(globalThis, k, d);
			else delete (globalThis as Record<string, unknown>)[k];
		}
	});
	const { PhonesPanel } = (await loadTsx(new URL("../src/components/android/PhonesPanel.tsx", import.meta.url))) as { PhonesPanel: () => null };
	const render = () => renderToStaticMarkup(createElement(PhonesPanel));
	const rows = (html: string) => elements(html).filter((e) => e.el.split(".").includes("b-item"));
	for (const hasSave of [false, true]) {
		for (const advanced of [false, true]) {
			androidUi.set({ phase: "phone", advanced, savedPhone: hasSave ? ({} as never) : null, unreadableSave: null });
			const html = render(), all = elements(html), found = rows(html);
			assert.equal(all.filter((e) => e.el.endsWith(".b-list")).length, 1);
			assert.deepEqual(found.map((e) => e.el), ["button#row-full.b-item", "button#restart.b-item", "button#advanced.b-item", "button.b-item"]);
			for (const e of found) assert.ok(e.up.includes("div.b-list"), `${e.el} is in the list`);
			assert.equal(found[3]!.up.at(-1), "section#phones-drawer.ph.b-drawer", "the last row is Other phones' fold");
			assert.match(found[3]!.attrs, /aria-controls="phones-drawer-body"/);
			assert.ok(html.includes(OTHER_PHONES_LABEL));
			// Restart: a short second line; its whole note stays its title and description.
			assert.ok(html.includes(`>${restartShort(hasSave)}</span>`), String(hasSave));
			assert.ok(!html.includes(`>${restartNote(hasSave)}<`), "the long note is not on show");
			for (const attr of ["title", "aria-description"]) assert.ok(found[1]!.attrs.includes(`${attr}="${restartNote(hasSave).replaceAll("'", "&#x27;")}"`), attr);
			assert.match(found[1]!.attrs, new RegExp(`aria-label="${RESTART_LABEL}"`));
			// Advanced opens under its row, inside the list; hidden while closed, never unmounted.
			assert.match(found[2]!.attrs, new RegExp(`aria-expanded="${advanced}"`));
			const body = all.find((e) => e.el.startsWith("div#android-advanced"))!;
			assert.ok(body.up.includes("div.b-list"));
			assert.equal(/ hidden=""/.test(body.attrs), !advanced);
		}
	}
	// Before Start: no rows of This phone, no frame, and the drawer is the Saved phones fold.
	androidUi.set({ phase: "landing" });
	const landing = elements(render());
	assert.ok(!landing.some((e) => e.el.endsWith(".b-list")));
	assert.match(landing.find((e) => e.el === "div.contents")!.el, /contents/);
	const own = landing.find((e) => e.el.startsWith("button#row-full"))!;
	assert.match(landing.find((e) => e.el === own.up.at(-1))!.attrs, / hidden=""/);
	assert.ok(landing.some((e) => e.el === "button.b-fold" && e.up.at(-1) === "section#phones-drawer.ph.b-drawer"));
});

test("this phone: Restart's short line says whether a saved phone is offered again", () => {
	assert.deepEqual([restartShort(true), restartShort(false)], ["Your saved phone is offered again.", "Starts again from the first home screen."]);
});
