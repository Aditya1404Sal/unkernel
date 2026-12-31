// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// wasmdroid.dev's words: what the circle says for each state, and the landing's, the footer's, the APK panel's, the
// relay's, the root terminal's, the Debug panel's, the AI panel's and What's new's copy, without a DOM.

import type { LinkRow, LinkUi } from "./agent-link.ts";
import type { AdbUi, AskKind, CrashKind, CrashRow, NetPreset } from "./android-ui.ts";
import type { CpuCount } from "./android-manifest.ts";
import { FRESH_BOOT_MIN, VERSIONS, type AndroidVersion, type VersionFacts } from "./android-versions.ts";
import type { SharedCircle } from "./shared-circle.ts";
import type { EndWhy, Side } from "./share-signal.ts";
import type { RelayUse } from "./wasmdroid-relay.ts";
import { LITE, RES_ORDER, defaultRestore, type Circle, type Res, type Variant } from "./wasmdroid-visit.ts";
import { FULL_MEMORY_MIB, LOCAL_RUN } from "./wasmdroid.ts";

export const HEADLINE = "Android, running entirely in your browser.";
/** The landing's lead, for the visit's version. */
export const leadText = (v: AndroidVersion) =>
	`A real Android ${v} phone, booted inside this tab. No app to install, no server running it: Linux compiled to WebAssembly runs it on your own device.`;
/** The line of how it works (#how, in About), as its steps, for the visit's version. */
export const howSteps = (v: AndroidVersion) => ["Your browser", "Linux in WebAssembly", `Android ${v}`, "your screen"] as const;
export const REQS = "Chrome or Edge on a computer, or Chrome on an Android phone";
/** The workbench's frame: the rail's names (each its panel's head too), This phone (Phones once Android runs), the bottom panel's tabs. */
export const RAIL_NAMES = { phones: "Phones", files: "Files", debug: "Debug", ai: "AI", net: "Internet", settings: "Settings" } as const;
export const THIS_PHONE = "This phone";
/** The phone layout's tab bar: the rail's first four, then More (Internet, Settings, the terminal, About, What's new, Source). */
export const MORE_LABEL = "More", SOURCE_LABEL = "Source";
export const TABBAR_NAMES = { phones: RAIL_NAMES.phones, files: RAIL_NAMES.files, debug: RAIL_NAMES.debug, ai: RAIL_NAMES.ai, more: MORE_LABEL } as const;
export const BOTTOM_TABS = { logcat: "Logcat", crashes: "Crashes", terminal: "Terminal", steps: "AI steps", transfers: "Transfers" } as const;
export const TRANSFERS_NONE = "No transfers yet. Files you add or get, and apps you install, show here.";
/** The Transfers tab's name with its count of the running ones; the status bar's count; a row's direction; a transfer of
 * several files' name. */
export const transfersTabLabel = (running: number) => (running === 0 ? "Transfers" : `Transfers, ${running} running`);
/** The status bar's fact while transfers run: "1 transfer", "3 transfers". */
export const transfersFact = (running: number) => `${running} transfer${running === 1 ? "" : "s"}`;
export const TRANSFER_DIR = { in: "Into the phone", out: "To your computer" } as const;
export const transferName = (names: readonly string[]) => (names.length === 1 ? names[0]! : `${names.length} files`);
/** The stage's start block: the version line over the outline, and Start's words while it waits and once it is ready. */
export const startLine = (v: AndroidVersion, w: number, h: number) => `Android ${v} · LineageOS ${VERSIONS[v].lineage} · ${w} × ${h}`;
export const startLabel = (v: AndroidVersion, continues: boolean, name: string) => (continues ? `Continue ${name}`.trim() : `Start Android ${v}`);
export const gettingReady = (v: AndroidVersion, got: number, total: number) => `Getting Android ${v} ready ${MB(got)}/${MB(total)} MB`;
/** The status bar: its box before a phone runs, the AI's part, the relay fact, the save state (savedAgo), the bell's name. */
export const NO_PHONE_YET = "no phone yet";
export const statusAndroid = (v: AndroidVersion) => `Android ${v}`;
export const STATUS_AI_DRIVING = "AI driving", STATUS_AI_TURN = "AI paused · your turn";
export function statusRelay(use: RelayUse): string {
	if (use.kind === "ours") return "relay · Finland";
	if (use.kind === "own") return ownRelayCard(use.url) === "relay" ? "your relay · this computer" : "your server";
	if (use.kind === "local") return "relay · this computer";
	return "no internet";
}
export const STATUS_SAVED = "saved", STATUS_UNSAVED = "not saved";
/** The phone layout's top chip (it has no status bar): no phone yet; the running phone's version and its save; AI link on. */
export const CHIP_AI = "AI link on";
export function chipText(c: { running: boolean; android: AndroidVersion; lite: boolean; saved: boolean; ai: boolean }): string {
	if (!c.running) return NO_PHONE_YET;
	if (c.ai) return CHIP_AI;
	return `${c.android}${c.lite ? " L" : ""} · ${c.saved ? STATUS_SAVED : STATUS_UNSAVED}`;
}
/** The chip's name while a press saves: what it does, then what it says. */
export const chipSaveLabel = (text: string) => `${SAVE_PHONE_LABEL}: ${text}`;
/** This phone's save state at `now` (ms): "not saved" without a save (`savedAt` null), "saved" when its time is not known, else how long ago it was made. */
export function savedAgo(now: number, savedAt: number | "unknown" | null): string {
	if (savedAt === null) return STATUS_UNSAVED;
	if (savedAt === "unknown") return STATUS_SAVED;
	const s = (now - savedAt) / 1000;
	if (s < 60) return "saved just now";
	if (s < 3600) return `saved ${Math.floor(s / 60)} min ago`;
	if (s < 86400) return `saved ${Math.floor(s / 3600)} h ago`;
	return `saved ${Math.floor(s / 86400)} d ago`;
}
/** The Phones panel's parts: Recent, New phone (its Screen row is SCREEN_LABEL), the saved phones once Android runs, This phone's facts. */
export const RECENT_LABEL = "Recent", NEW_PHONE_LABEL = "New phone", OTHER_PHONES_LABEL = "Other phones", CPUS_LABEL = "CPUs";
export const THIS_FACTS = { android: "Android", setup: "Setup", running: "Running" } as const;
export const RUNNING_STARTING = "starting", RUNNING_ENDED = "ended";
/** New phone's item for Android `v` of `kind` (`mib`: its memory): its number (Jersey 10), its words and its memory. */
export const phoneItem = (v: AndroidVersion, kind: Variant, mib: number) =>
	kind === "lite" ? { n: `${v} L`, words: `Lite · ${LITE.res}p`, size: memoryText(mib) } : { n: v, words: `LineageOS ${VERSIONS[v].lineage}`, size: memoryText(mib) };
/** This phone's Android fact: "17 · LineageOS 24", "17 Lite · LineageOS 24". */
export const thisAndroid = (v: AndroidVersion, kind: Variant) => `${v}${kind === "lite" ? " Lite" : ""} · LineageOS ${VERSIONS[v].lineage}`;
/** This phone's setup: its CPUs (when known), the screen it runs at and the page's theme ("4 CPUs · 1080p · Light"). */
export const thisSetup = (cpus: number | null, res: Res, theme: "dark" | "light") =>
	[cpus ? cpusText(cpus) : "", `${res}p`, theme === "dark" ? "Dark" : "Light"].filter(Boolean).join(" · ");
export const BELL_LABEL = "Notices";
/** The bell's name, with the count of the notices open. */
export const bellLabel = (n: number): string => (n ? `${BELL_LABEL}: ${n}` : BELL_LABEL);
/** The note under the Android switch (AndroidSwitch.tsx): the version's LineageOS and patch month, and where Google sign-in fails. */
export const versionNote = (f: Pick<VersionFacts, "lineage" | "patch" | "signIn">) =>
	`LineageOS ${f.lineage} · security patches from ${f.patch}${f.signIn ? "" : " · Google sign-in does not work on this version"}`;
/** Each size's words on the landing's Screen switch; 720p's and 480p's saving is the tab's measured memory at idle against 1080p's. */
export const SIZE_NOTES: Readonly<Record<Res, string>> = {
	"480": "(about 7 % less memory than 1080p, a softer picture)",
	"720": "(about 4 % less memory than 1080p, a little softer)",
	"1080": "(the usual size)",
	"1440": "(sharper, a little slower)",
};
const sizesText = (rs: readonly Res[]) => {
	const l = rs.map((r) => `${r}p`);
	return l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} and ${l.at(-1)}`;
};
const aboutMin = (min: number | undefined) => (min === undefined ? "" : ` (about ${min} min)`);
const savedText = (saved: readonly Res[]) => `Saved phone${saved.length > 1 ? "s" : ""} at ${sizesText(saved)}`;
/** The Screen note of a version with saved phones at `saved` (largest first) at the visit's count, and none at `fresh`; `min`: a fresh boot's minutes, where measured. */
export const freshBootNote = (saved: readonly Res[], fresh: readonly Res[], min: number | undefined) =>
	`${savedText(saved)}. ${sizesText(fresh)} boot${fresh.length > 1 ? "" : "s"} fresh${aboutMin(min)}.`;
/** The Screen note of a version with saved phones at `saved` with `savedCpus` CPUs only, at the visit's other count `cpus`. */
export const freshCpusNote = (saved: readonly Res[], savedCpus: CpuCount, cpus: CpuCount, min: number | undefined) =>
	`${savedText(saved)} with ${savedCpus} CPUs. ${cpus} CPUs boot fresh${aboutMin(min)}.`;
/** A size's own note where it has no set at the visit's count. */
export const sizeFreshNote = (res: Res, cpus: CpuCount, min: number | undefined) => `${res}p with ${cpus} CPUs boots fresh${aboutMin(min)}.`;

/**
 * The landing's Screen note for version `v` at `cpus`: where a size has no set at any count (15's and 16's 1080p),
 * what is saved and what boots fresh; else none, and each size says its own (resChoices).
 */
export function setNote(v: AndroidVersion, cpus: CpuCount, table: Record<AndroidVersion, VersionFacts> = VERSIONS): string | null {
	const down = [...RES_ORDER].reverse();
	const counts = [...new Set(table[v].saved.filter((id) => !id.endsWith("-lite")).map((id) => Number(id.split("-")[1]) as CpuCount))];
	const savedAt = (n: CpuCount) => down.filter((r) => defaultRestore(v, r, n, "full", table) !== null);
	if (down.every((r) => counts.some((n) => savedAt(n).includes(r)))) return null;
	const here = savedAt(cpus), min = FRESH_BOOT_MIN[v];
	if (here.length) return freshBootNote(here, down.filter((r) => !here.includes(r)), min);
	const other = counts[0];
	return other === undefined ? null : freshCpusNote(savedAt(other), other, cpus, min);
}
/** A size of the Screen switch: its value, its label and its note. */
export interface ResChoice { res: Res; label: string; note: string }
/** The sizes the Screen switch offers for version `v` at `cpus`, upwards, each with its note (or that it boots fresh). */
export const resChoices = (v: AndroidVersion, cpus: CpuCount, table: Record<AndroidVersion, VersionFacts> = VERSIONS): ResChoice[] =>
	RES_ORDER.map((res) => ({ res, label: `${res}p`, note: defaultRestore(v, res, cpus, "full", table) !== null ? SIZE_NOTES[res] : sizeFreshNote(res, cpus, FRESH_BOOT_MIN[v]) }));
/** The question a pick of another version asks while a phone runs (AndroidQuestion.tsx), its note and its buttons (and CANCEL_LABEL). */
export const switchAsk = (v: AndroidVersion) => `Switch to Android ${v}?`;
export const SWITCH_NOTE = "This phone stops. Save it first to continue it later: changes you did not save are gone.";
export const SAVE_AND_SWITCH = "Save and switch";
export const SWITCH_LABEL = "Switch";
/** Save and switch's dialog (AndroidQuestion.tsx): its title, then its title once the save and the download ended; its note; Switch now. */
export const switchingTitle = (v: AndroidVersion) => `Switching to Android ${v}`;
export const openingTitle = (v: AndroidVersion) => `Opening Android ${v}…`;
export const switchingNote = (v: AndroidVersion) => `This phone runs on until it is saved. Then the page opens Android ${v} after the download, or at once with Switch now.`;
export const SWITCH_NOW = "Switch now";
/** Its two rows' words: the save of version `v`'s phone, and the download of version `v`'s files (until the switch when it did not run). */
export const savingRow = (v: AndroidVersion) => `Saving your Android ${v} phone…`;
export const savedRow = (v: AndroidVersion) => `Your Android ${v} phone is saved`;
export const gettingRow = (v: AndroidVersion) => `Getting Android ${v} ready…`;
export const readyRow = (v: AndroidVersion) => `Android ${v} is ready`;
export const AFTER_SWITCH = "after the switch";
/** About's first line (AboutSheet.tsx), for the visit's version. */
export const aboutText = (v: AndroidVersion) =>
	`LineageOS ${VERSIONS[v].lineage} (Android ${v}) on a real Linux kernel compiled to WebAssembly. It runs here, in this browser tab.`;
/** The footer on every page: who wasmdroid is not. */
export const LEGAL_FOOT = "wasmdroid is an independent open-source project. It is not affiliated with, endorsed or sponsored by Google LLC, the LineageOS project or microG. Android and Google Play are trademarks of Google LLC.";
export const LEGAL_LINK = "Legal";
export const LICENCES_LINK = "Licences";
export const REPORT_LABEL = "Email us the report";
/** Settings' Help row that shows the report's two links (REPORT_LABEL, GMAIL_LABEL). */
export const REPORT_PROBLEM_LABEL = "Report a problem";
export const GMAIL_LABEL = "open in Gmail";
export const GPU_TEXT = "This device's GPU cannot run wasmdroid yet.";
/** What the circle says when the browser gives pages no WebGL2 (probeWebGl2): name the setting, hedged with "if" (a blocklisted GPU gives the same result with acceleration on). */
export const WEBGL2_TEXT = "This browser gives pages no WebGL2, which wasmdroid draws Android with. If graphics acceleration is off in its settings (Chrome and Edge: Settings, System, \"Use graphics acceleration when available\"), turn it on and reload.";
export const BRAVE_TEXT = "Brave's Shields change what this browser reports about its GPU, so wasmdroid cannot run. Turn Shields off for wasmdroid.dev, then reload.";
/** The landing's notice after a start that never finished: the device ran out of memory. */
export const lastStoppedText = (mobile: boolean): string =>
	mobile
		? "Your last visit stopped while Android was starting: your phone ran out of memory. Close other apps and tabs, then try again, or use a computer."
		: "Your last visit stopped while Android was starting: this computer ran out of memory. Close other apps and tabs, then try again.";
/** Full phones on a local build. The memory choice never resizes a saved phone. */
export const BAD_MEMORY = "Choose ?memory=2048, ?memory=3072 or ?memory=4096, then reload.";
export const memoryHint = (mib: number, saved = false) => saved
	? `This phone needs ${mib} MiB and stays saved. Close other tabs and try again, or use ?memory=2048 for a new phone.`
	: `This browser could not allocate ${mib} MiB. Try ?memory=2048 for a new phone.`;
export const fullBootNote = (mib: number) => `New ${memoryText(mib)} phones boot from scratch at every screen size.`;
/** The warning before Start on a device with 2 GB of memory or less (navigator.deviceMemory); null otherwise. */
export const lowMemoryText = (memory: number | undefined, mobile: boolean): string | null => {
	if (memory === undefined || !Number.isFinite(memory) || memory <= 0 || memory > 2) return null;
	return mobile
		? "Your phone has 2 GB of memory or less, so Android may run out of memory while it starts. Close other apps and tabs before Start, or use a computer."
		: "This computer has 2 GB of memory or less, so Android may run out of memory while it starts. Close other apps and tabs before Start.";
};
/** What the circle says in an app's built-in browser. */
export const INAPP_TEXT = "This app's built-in browser cannot run wasmdroid. Open wasmdroid.dev in Chrome.";
export const PHONES_TEXT = "wasmdroid does not run on iPhone or iPad yet. Open wasmdroid.dev on a computer, or in Chrome on an Android phone.";

/** What About says about the phone's internet (its Wisp server). */
export const INTERNET_TEXT = "The phone's internet goes through wasmdroid's server in Finland. Each visitor gets up to 3 MB/s.";

/** What About says about a local run's internet: its relay is on the person's own computer (`host`). */
export const localInternetText = (host: string): string => `The phone's internet goes through your own connection: the relay at ${host} runs on this computer, with no speed cap.`;

/** The circle's title while the session starts: the human check on the site, nothing of the kind on a local run. */
export const checkingText = (local: boolean): string => (local ? "Getting ready…" : "Checking you're human…");
/** New phone's sheet while the human check asks the person: the check is in the phone's screen, which the sheet covers. */
export const HUMAN_ON_PHONE = "The human check is on the phone: close Phones to answer it.";

/** "Will my app work?": what works, and what does not. */
export const APK_WORKS = [
	"Single .apk files built for 64-bit ARM phones (arm64-v8a), or apps with no native code, such as most open-source apps from F-Droid.",
	"App bundles: .apks (from SAI or bundletool), .xapk with its game data, and .apkm. Only the parts for 64-bit ARM are installed.",
	"Many apps that use Google Play services, through microG. Sign in with your Google account in Android's settings.",
] as const;
export const APK_DOES_NOT = [
	// Aurora's token dispenser answers 403 to the Wisp server's address (measured 2026-12-09).
	"Aurora Store's anonymous login: Aurora's server refuses wasmdroid's network. Sign in with your Google account instead.",
	"Apps that need Google Play Integrity, such as many banking apps.",
	".aab files: an upload format for app stores, not for phones.",
	"Several files at once, such as a base.apk with its split_*.apk files. Install the bundle file they came in.",
	"Games that need Vulkan or OpenGL ES newer than 3.0.",
	"Camera, GPS, calls and SMS.",
	"32-bit-only apps (the kernel has no AArch32).",
	"Saving a phone with more than 1.1 GB of new apps and data, such as one with a big game. Remove the game to save again.",
] as const;

/** "Does not work" for a build: a local run's phone uses the person's own connection, where Aurora's anonymous login works, so its item is left out. */
export const apkDoesNot = (local: boolean): readonly string[] => (local ? APK_DOES_NOT.slice(1) : APK_DOES_NOT);

/** What a visit's download is kept as: `bytes` is what is stored; `memory`: the browser refused storage, so it is kept for this visit only. */
export type Kept = { bytes: number; memory?: boolean };

/** Bytes as whole MB (10^6), as the page's words write sizes: "N MB before Start", "N of M MB". */
export const MB = (n: number) => Math.round(n / 1e6);

/** Delete and Restart Android: the controls' words (SettingsPanel.tsx, ThisPhone.tsx). */
export const DELETE_LABEL = "Delete";
export const CANCEL_LABEL = "Cancel";
export const DOWNLOAD_AGAIN = "Download again";
export const deleteAsk = (bytes: number) => `Delete ${MB(bytes)} MB? Your next visit downloads it again.`;
export const DELETED_TEXT = "Deleted. Nothing is kept in this browser.";
/** Versions in words: "16", "15 and 16", "15, 16 and 17". */
const versionsWords = (vs: readonly AndroidVersion[]) => (vs.length < 2 ? vs.join("") : `${vs.slice(0, -1).join(", ")} and ${vs.at(-1)}`);
/** The landing's line when other served versions keep a saved phone (`vs`, ascending): where to continue it. */
export const otherSavesText = (vs: readonly AndroidVersion[]) =>
	(vs.length === 1 ? `Your Android ${vs[0]} saved phone is kept: switch to ${vs[0]} to continue it.` : `Your Android ${versionsWords(vs)} saved phones are kept: switch to one to continue it.`);
/** A saved phone the full Delete keeps, by its name (the circle only), and their count (the status line). */
export const phoneStays = (name: string) => `${name} stays (another tab runs it)`;
export const savedStay = (n: number) => (n === 1 ? "1 saved phone stays" : `${n} saved phones stay`);
/**
 * What the circle says after the full Delete: DELETED_TEXT, or what stays: the version's saved phones another tab runs
 * (`phones`, by name), the other versions' saved phones (deleteOthers), and the files of those another tab runs.
 */
export function deletedText(o?: { stays: readonly AndroidVersion[]; skipped: readonly AndroidVersion[]; phones?: readonly string[] }): string {
	if (!o || (!o.stays.length && !o.skipped.length && !o.phones?.length)) return DELETED_TEXT;
	const out = ["Deleted."];
	for (const name of o.phones ?? []) out.push(`${phoneStays(name)}.`);
	if (o.stays.length) out.push(`Your Android ${versionsWords(o.stays)} saved ${o.stays.length === 1 ? "phone stays" : "phones stay"}.`);
	if (o.skipped.length) out.push(o.skipped.length === 1 ? `Android ${o.skipped[0]} is open in another tab, so its files stay.` : `Android ${versionsWords(o.skipped)} are open in other tabs, so their files stay.`);
	return out.join(" ");
}
/** What the circle says after Delete download, when the browser's saved phone stays. */
export const DELETED_SAVE_KEPT = "Deleted the download. Your saved phone stays in this browser.";
/**
 * What it says after Delete download of version `v` with no saved phone of it, on a page that serves more than one
 * version, when another version keeps files (wasmdroid-delete.ts othersKeep).
 */
export const deletedDownload = (v: AndroidVersion) => `Deleted Android ${v}'s download. Other Android versions' files stay.`;
export const RESTART_LABEL = "Restart Android";
export const RESTART_NOTE = "Starts again from the first home screen. Apps you installed are gone.";
/** RESTART_NOTE when the browser has a saved phone: the reload offers it again, and never picks for the visitor. */
export const RESTART_NOTE_SAVED = "Reloads the page, which offers your saved phone again. What changed since that save is gone.";
/** Restart's note: RESTART_NOTE, or RESTART_NOTE_SAVED with a saved phone in the browser. */
export const restartNote = (hasSave: boolean) => (hasSave ? RESTART_NOTE_SAVED : RESTART_NOTE);
/** The line under Restart Android in This phone's list; restartNote says the rest. */
export const RESTART_SHORT = "Your saved phone is offered again.";
export const RESTART_SHORT_FRESH = "Starts again from the first home screen.";
export const restartShort = (hasSave: boolean) => (hasSave ? RESTART_SHORT : RESTART_SHORT_FRESH);
/** The question Restart Android asks first (RestartQuestion.tsx), with RESTART_NOTE. */
export const RESTART_ASK = "Restart Android?";
export const DELETE_DOWNLOAD_LABEL = "Delete download";
export const deleteDownloadNote = (bytes: number) => `Stops Android and deletes the ${MB(bytes)} MB this browser keeps for wasmdroid`;
/** No phone number is free (phone-locks.ts PHONES_MAX): the circle's failed card. */
export const PHONES_FULL = "8 phones run in this browser already. Close one of their tabs, then retry.";
export const deleteFailed = (why: string) => `Could not delete: ${why}. Close other wasmdroid tabs, then retry.`;
export const NO_STORAGE = "This browser refused the page's storage, so it cannot do this. Reload the page instead.";
/** A download kept in storage (not only in memory) can be deleted. */
export const canDelete = (kept: Kept | null | undefined): boolean => !!kept && !kept.memory;
/**
 * The Download row of the landing: "kept in this browser" once the files are in storage (canDelete), else the size the
 * visit fetches before Start (null while unknown: no row). Files kept in memory only download again on the next visit.
 */
export const downloadRow = (total: number | null, kept: Kept | null): string | null =>
	canDelete(kept) ? "kept in this browser" : total === null ? null : `${MB(total)} MB before Start`;

/** The time of day (HH:MM) of `d` in `tz` (an IANA zone; default this browser's). */
export const clock = (d: Date, tz?: string) =>
	new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: tz }).format(d);

/** Save my phone (This phone's first button) and what it shows (SaveCards.tsx). */
export const SAVE_PHONE_LABEL = "Save my phone";
/** Hover help of Save my phone (#row-save). */
export const SAVE_PHONE_TIP = "Saves this phone in this browser, with its apps and files. Next time you open wasmdroid, Continue picks up here.";
/** The card after a save: its title, its facts (savedFacts) and its button. */
export const SAVED_TITLE = "Saved in this browser";
export const NOT_NOW = "Not now";
/** A save's size: MB under a gigabyte, else GB with one decimal. */
export const sizeText = (bytes: number) => (bytes < 999.5e6 ? `${MB(bytes)} MB` : `${(bytes / 1e9).toFixed(1)} GB`);
/** The saved card's facts: the save's size and the time of day it was made (in `tz`). */
export const savedFacts = (bytes: number, made: Date, tz?: string) => `${sizeText(bytes)} · ${clock(made, tz)}`;
/** The browser's free room and the room a save needs, when it has too little (`free`, `need`: bytes). */
export const roomLine = (free: number, need: number) =>
	`This browser keeps too little for a save (${sizeText(free)} free, ${sizeText(need)} needed). Download a copy instead.`;
/** Why a receiver refuses a shared phone before any part: too little room (`free`, `need`: bytes; the refusal's note). */
export const receiveNoRoom = (free: number, need: number) => `this browser keeps too little for it (${sizeText(free)} free, ${sizeText(need)} needed)`;

/** This phone's Download (a save, then its download), the saved card's question and button, and the line under them. */
export const DOWNLOAD_LABEL = "Download";
export const DOWNLOAD_ASK = "Download a copy?";
export const DOWNLOAD_COPY = "Download a copy";
export const COPY_PRIVATE = "A copy holds the phone's accounts and logins. Keep it private.";
/** Before the link to a copy made for want of room, should the browser have held its download back. */
export const COPY_FALLBACK = "If your copy did not download, take it here:";
/** Delete's question, when the browser has a saved phone: its copy first. */
export const DOWNLOAD_FIRST = "Download a copy first";
/** Before Start: a downloaded copy (a .wasmdroid file) becomes the browser's saved phone and continues. */
export const LOAD_FILE_LABEL = "Load from file";
/** After Load from file at the Phones panel's foot: what a phone downloads, once. */
export const LOAD_FILE_ONCE = "about 400 MB once";
/** Beside the Load from file button on the landing, when nothing is saved in this browser. */
export const LOAD_FILE_HINT = "Have a downloaded phone? Open its .wasmdroid file, or drop it on this page.";
/** The question when the phone's screen size is switched (`size`: the switch's label, 480p to 1440p). */
export const screenAsk = (size: string) => `Switch to ${size}?`;
/** The note under that question; `hasSave`: the browser holds a saved phone (readable or not), which stays. */
export const screenNote = (size: string, hasSave: boolean) => restartsFresh(`at ${size}`, hasSave);
/** The note under the Kind question (kindAsk). */
export const kindNote = (kind: string, hasSave: boolean) => restartsFresh(`as ${kind}`, hasSave);
const restartsFresh = (how: string, hasSave: boolean) =>
	`Android restarts from its home screen ${how}. Changes you did not save are gone.${hasSave ? " Your saved phone stays in this browser." : ""}`;
/** The switch of dark and light: Settings' row, and its command's name. */
export const THEME_LABEL = "Theme";
/** The settings' Phone group (SettingsPanel.tsx): its title, and the one note under its card. */
export const PHONE_LABEL = "Phone";
/** The note under the Phone card; `screen`: the card has the Screen row. */
export const PHONE_RESTART_NOTE = "Changing CPUs, Screen or Kind restarts Android. Save first to keep this phone.";
/** Settings (SettingsPanel.tsx): its search, its rows and the words each row is found by (settings-search.ts). */
export const SETTINGS_SEARCH_LABEL = "Search settings";
export const settingsNone = (q: string) => `No setting matches “${q}”.`;
export const KIND_LABEL = "Kind";
export const THIS_BROWSER_LABEL = "This browser";
export const downloadName = (v: AndroidVersion) => `Android ${v} download`;
export const SAVED_PHONES_ROW = "Saved phones";
export const savedTotal = (n: number, bytes: number) => (n === 0 ? "None" : `${n} · ${gbText(bytes)}`);
export const DELETE_EVERYTHING_LABEL = "Delete everything wasmdroid keeps";
export const APP_WORKS_LABEL = "Will my app work?";
export const DETAILS_LABEL = "Details";
/**
 * The page's keys and its two lists (commands.ts): the status bar's "⌘K every action", the command list
 * (CommandList.tsx), the shortcuts list (Shortcuts.tsx, Settings' Help row) and its rows, and the commands' names.
 */
export const EVERY_ACTION = "every action";
export const COMMANDS_LABEL = "Every action";
export const COMMANDS_SEARCH_LABEL = "Search actions";
export const commandsNone = (q: string) => `No action matches “${q}”.`;
export const KEYS_LABEL = "Keyboard shortcuts";
export const KEYS_ROWS = { back: "Back, while the phone's screen has the focus", start: "Start or Continue, before Android runs", commands: "Every action, with a search" } as const;
/** The shortcuts list's foot: `mod` is the platform's modifier as the list writes it (⌘ or Ctrl+). */
export const keysNote = (mod: string) => `${mod}S, ${mod}K and ${mod}/ are the page's, also on the phone's screen: Android does not get them.`;
export const INSTALL_APK_LABEL = "Install APK", ABOUT_LABEL = "About";
export const THEME_CHOICES = { auto: "Auto", dark: "Dark", light: "Light" } as const;
export const themeCommand = (choice: string) => `${THEME_LABEL}: ${choice}`;
/** Why an action of the command list cannot run now, where the page has no words of its own for that state. */
export const NOT_RUNNING = "Android is not running yet";
export const STILL_STARTING = "Android is still starting; try again in a moment";
export const SESSION_ENDED = "this session has ended; reload the page to start it again";
export const APK_RUNS = "an APK install runs; try again when it is done";
export const SETTINGS_WORDS = {
	keys: `${KEYS_LABEL} keys`,
	android: "Android version 15 16 17",
	cpus: "CPUs processors cores",
	screen: "Screen size resolution 480p 720p 1080p 1440p",
	kind: "Kind Full Lite memory",
	theme: "Theme Auto Dark Light appearance",
	download: "storage",
	delete: "delete",
	saved: `${SAVED_PHONES_ROW} storage`,
	everything: `${DELETE_EVERYTHING_LABEL} download storage`,
	news: "What's new changes",
	app: `${APP_WORKS_LABEL} APK`,
	report: "Report a problem bug",
	details: DETAILS_LABEL,
	legal: "Legal Licences licenses",
} as const;
/** The question a change of the running phone's Kind asks (RestartQuestion.tsx). */
export const kindAsk = (kind: string) => `Switch to ${kind}?`;
/** Hover help of Download (#row-download). */
export const DOWNLOAD_TIP = "Saves this phone, then downloads it as a .wasmdroid file. Open it later with Load from file, here or in another browser. It holds your logins: keep it private.";
/** Hover help of Install APK (#row-apk). */
export const INSTALL_APK_TIP = "Installs one app file: an .apk built for 64-bit ARM (arm64-v8a) or with no native code, or an app bundle (.apks, .xapk or .apkm). Pick a file, or drop it anywhere on the page.";
/** A file that was not loaded (`why`: its refusal, a sentence's own end dropped); the browser's saved phone is unchanged. */
export const fileRefused = (why: string) => `This file was not loaded: ${why.replace(/\.$/, "")}.`;
/** Why a .wasmdroid file dropped or picked while a phone runs, or before the visit can start one, is not loaded. */
export const LOAD_NOT_NOW = "a saved phone loads from a file before Start: reload the page, then load it";
export const LOAD_NOT_READY = "this page is not ready to load a saved phone; try again once it shows Start";
export const LOAD_RUNS = "a file loads; try again when it is done";
/** Why a saved phone was not downloaded: none, or another save since the card's (the card offers only its own). */
export const NO_SAVED_PHONE = "this browser has no saved phone";
export const SAVED_CHANGED = "the saved phone changed since this card; save again, then download it";

/** The calendar day of `d` in `tz`, as YYYY-MM-DD. */
export const dayOf = (d: Date, tz?: string) => new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: tz }).format(d);
/** When a save was made, for a sentence, at `now` in `tz`: "today 14:02", "yesterday 14:02", else "on 5 Dec 14:02" (with the year when it is another). */
export function savedWhen(made: Date, now: Date, tz?: string): string {
	const day = dayOf(made, tz), today = dayOf(now, tz), at = clock(made, tz);
	const ago = Math.round((Date.parse(today) - Date.parse(day)) / 864e5);
	if (ago === 0) return `today ${at}`;
	if (ago === 1) return `yesterday ${at}`;
	const date = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", ...(day.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }), timeZone: tz }).format(made);
	return `on ${date} ${at}`;
}

/** Recent's row (SaveCards.tsx WelcomeCard), a saved phone this page continues: under its name, its Android version, when it was saved (savedWhen), its size, CPUs, memory (local runs) and screen. */
export const recentFacts = (android: AndroidVersion, when: string, bytes: number, cpus: number, width: number, height: number, memoryMiB?: number) =>
	`Android ${android} · ${when} · ${sizeText(bytes)} · ${cpus} CPUs${memoryMiB ? ` · ${memoryText(memoryMiB)} RAM` : ""} · ${width}x${height}`;
/** A " · " list that breaks only after a dot: each fact's spaces and the space before its dot do not break (a line with
 * no dot is left as it is). */
export const wrapAtDots = (line: string) => (line.includes(" · ") ? line.replace(/(?<!·) /g, "\u00a0") : line);
export const CONTINUE_LABEL = "Continue";
export const START_NEW_LABEL = "Start a new phone";
export const DELETE_SAVE_LABEL = "Delete save";
/** Start's word when a press continues the saved phone. */
export const CONTINUE_RING = "Continue";
/** The question before Delete save (with DELETE_SAVE_NOTE). */
export const DELETE_SAVE_ASK = "Delete your saved phone?";
export const DELETE_SAVE_NOTE = "This cannot be undone.";
/** The line Delete's question adds when the browser has a saved phone, which that Delete removes too. */
export const deleteSavedLine = (when: string, bytes: number) => `This also deletes your saved phone (${when}, ${sizeText(bytes)}).`;
/** deleteSavedLine for a saved phone this page cannot read (`when` it was made, if that could be read). */
export const deleteUnreadableLine = (when: string | null) => `This also deletes the saved phone this page cannot read${when ? ` (${when})` : ""}.`;
/**
 * Delete everything's question's line for the saved phones it removes (`d`: how many, their bytes, and the one's time
 * and whether this page reads it): one as deleteSavedLine or deleteUnreadableLine says it, several by count and size.
 */
export function deleteSavesLine(d: { count: number; bytes: number; made: string | null; readable: boolean }, v: string, now: Date, local = LOCAL_RUN): string {
	if (d.count === 0) return "";
	const when = d.made ? savedWhen(new Date(d.made), now) : null;
	const line = d.count === 1 ? (d.readable && when ? deleteSavedLine(when, d.bytes) : deleteUnreadableLine(when))
		: `This also deletes your ${d.count} saved phones of Android ${v}${d.bytes > 0 ? ` (${sizeText(d.bytes)})` : ""}.`;
	return local ? `${line} Delete covers all memory sizes. Phones open in other tabs stay.` : line;
}
/**
 * The card of a visit whose browser holds a saved phone this page cannot read (another format, a newer release's, a
 * damaged one): the release it names, when that could be read. Delete save goes with it, and on a release's own page
 * (not the site's root) the link to the latest page.
 */
export const unreadableLine = (release: string | null) =>
	release ? `Your saved phone is on ${release}, and this page cannot read it.` : "This browser holds a saved phone this page cannot read.";
export const OPEN_LATEST = "Open the latest wasmdroid";
/** Why the saved phone was not downloaded: this page cannot read it. */
export const SAVED_UNREADABLE = "this page cannot read the saved phone";
/** Another tab holds the saved phone (its one-tab lock), so this one changes nothing. */
export const OTHER_TAB_SAVED = "Another tab runs your saved phone. Close it, then try again.";
/** A continued phone with more CPUs than this computer's cores, else null: it runs anyway, slower. */
export const coresNote = (cpus: number, cores: number | undefined): string | null =>
	cores !== undefined && cores > 0 && cores < cpus ? `This phone was saved with ${cpus} CPUs. This computer has ${cores} cores, so it runs slower.` : null;
/** The welcome card's line after a Continue that failed (`why`: the restore's reason); the save stays. */
export const continueFailed = (why: string) => `Your phone could not continue here: ${why}. It stays saved in this browser.`;

/**
 * The update card (SaveCards.tsx UpdateCard): a saved phone of another kept release (`old`), on a visit where `latest` is
 * the site's newest, with its change lines (sentences; the Copy's full stop only when they lack their own end).
 */
export function updateLine(latest: string, changes: readonly string[], old: string): string {
	const lines = changes.map((c) => c.trim()).filter(Boolean).join(" ");
	const news = lines ? `: ${lines}${/[.!?]$/.test(lines) ? "" : "."}` : ".";
	return `There is a new phone image (${latest})${news} Your saved phone is on ${old}.`;
}
export const continueOn = (old: string) => `Continue on ${old}`;
export const startNewOn = (latest: string) => `Start a new phone on ${latest}`;
/** The gone card: a saved phone whose build no kept release runs (`old`: the release it names); Delete save goes with it. */
export const goneLine = (old: string) => `Your saved phone is on ${old}, which this site no longer runs.`;
/** The update card on an older release's page whose saved phone is on the site's newest release (`old`): no "new image" news then. */
export const newerLine = (old: string) => `Your saved phone is on ${old}, a newer release than this page.`;
/** Why a loaded file of another kept release is not loaded here (fileRefused's `why`), and the link to that release's page. */
export const fileOnRelease = (old: string) => `its phone runs on ${old}; open ${old} and load it there`;
export const openRelease = (old: string) => `Open ${old}`;
/** Why a loaded file whose build no kept release runs is not loaded. */
export const fileGone = (old: string) => `its phone is on ${old}, which this site no longer runs`;

/** Why a save is refused (android-cpus.ts saveBlocker); an APK install's is cpusBusy's. */
export const SAVE_NOT_HOME = "Android is not at the home screen yet; try again when it is";
export const SAVE_RUNNING = "a save runs; try again when it is done";
/** A Save's stage while it waits for the wake's tweaks to end (android.ts waitForTweaks; the toast "Saving: …"). */
export const SAVE_WAITS_WAKE = "waiting for the phone to finish starting";
/** Why Off, Stop, Restart, a screen change or Delete download waits: a save runs (or a file loads into the browser). */
export const SAVE_HOLDS = "A save runs. Off, Restart and a reload wait until it is done.";
/** Share: the tile, its question and warning, the sender's card and the receiver's, and why a share ends. */
export const SHARE_LABEL = "Share";
export const SHARE_TIP = "Sends a copy of this phone to someone on a call with you. They go on with it in their own browser.";
/** Share is beta for now: the tile's badge, and its hint (the tile's description, first in its hover help). */
export const SHARE_BETA_LABEL = "Beta";
export const SHARE_BETA_HINT = "Experimental: Share is still a work in progress, so expect some bugs.";
export const SHARE_ASK = "Share your phone?";
export const SHARE_WARNING = "They get everything in this phone: your accounts, logins, messages and 2FA codes. Some apps may sign one of the two phones out. Each of you sees the other's internet address. Share only with someone you trust.";
export const SHARE_OK = "Save and make a link";
export const SHARE_TITLE = "Share your phone";
export const SHARE_SAVING = "Saving your phone for the share…";
export const SHARE_LINK_NOTE = "Send this link to the person on your call. It works once, for 10 minutes.";
export const COPY_LINK_LABEL = "Copy link";
export const LINK_COPIED = "Link copied.";
/** The sender's wait for the link to be opened: `ms` left, as m:ss. */
export const shareLeft = (ms: number) => {
	const s = Math.max(0, Math.floor(ms / 1000));
	return `Waiting for them to open it · ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")} left`;
};
export const SHARE_JOINED = "Someone opened your link.";
export const SHARE_COMPARE = "Read these words to them. Press Send only if their screen shows the same words.";
export const SEND_LABEL = "Send";
export const CLOSE_LABEL = "Close";
export const checkWordsText = (w: readonly [string, string]) => `${w[0]} · ${w[1]}`;
export const shareProgress = (n: number, total: number) => `Sending your phone: ${MB(n)} of ${MB(total)} MB`;
export const receiveProgress = (n: number, total: number) => `Receiving the phone: ${MB(n)} of ${MB(total)} MB`;
export const SHARE_VIA_DIRECT = "Straight to their browser.";
/** A duration: seconds under a minute, else minutes and seconds. */
export const durText = (ms: number) => {
	const s = Math.round(ms / 1000);
	return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
};
export const shareSentText = (bytes: number, ms: number) => `Sent ${sizeText(bytes)} in ${durText(ms)}. They now have their own copy of your phone.`;
export const RECEIVE_TITLE = "Someone is sharing a phone with you";
export const RECEIVE_JOINING = "Connecting to the sender…";
export const RECEIVE_COMPARE = "Read these words to the sender. They press Send when their screen shows the same words.";
export const RECEIVE_RUNNING_ASK = "This ends your running phone. Save it first?";
export const RECEIVE_RUNNING_NOTE = "This browser keeps one saved phone, and the shared phone takes its place. To keep yours, download a copy first.";
export const RECEIVE_NO_SAVE = "Don't save";
/** The design's S6 question, asked where the phone runs. */
export const RECEIVE_OTHER_TAB = "Your phone is running in another tab. Save it there if you want to keep it, close that tab, then press Retry.";
export const SHARE_RUNS = "a share is sending your phone; try again when it is done";
/** A share link opened in the tab while a phone loads into the browser (a file, or a shared one): the link is dropped. */
export const RECEIVE_WAITS = "A phone is loading into this browser. Open the link again when it is done.";
export const SHARE_HOLDS = "A share runs. Restart and a reload wait until it is done or cancelled.";
/** The share card's end when the saved phone is no longer the one the share's save made. */
export const SHARE_SAVED_CHANGED = "The share stopped: the saved phone changed before it was sent. Press Share to try again.";
export const SHARE_ABOUT = "Share sends your phone straight from your browser to theirs, encrypted. wasmdroid keeps nothing of it.";
const NO_PATH = "Your browsers could not connect directly. Some networks block it, such as phone networks, offices and hotels.";
const NEW_LINK = "Make a new link to try again.";
/**
 * A share's end, for `side` ("send" or "get"); `note`: the refusing side's reason, its final full stop dropped (on the
 * sender's side its "this browser" is theirs); `joined`: someone opened the sender's link before it expired.
 */
export function shareEndText(side: Side, why: EndWhy, note?: string, joined = false): string {
	const n = (note ?? "").replace(/\.$/, "");
	const send = side === "send";
	switch (why) {
		case "expired":
			if (send && joined) return "The link expired: Send was not pressed within 10 minutes.";
			return send ? `No one opened your link within 10 minutes. ${NEW_LINK}` : "The link expired before the sender pressed Send. Ask them for a new link.";
		case "cancelled": return send ? "They cancelled the share." : "The sender cancelled the share.";
		case "refused": return send ? `They cannot run this phone: ${n.replace(/^this browser /, "their browser ")}.` : `This browser cannot run the shared phone: ${n}. Nothing was received.`;
		case "stalled": return `The share stopped: nothing came through for too long. ${NEW_LINK}`;
		case "too-long": return "The share took over three hours and was stopped.";
		case "unverified": return `The share stopped: the connection could not be verified. ${NEW_LINK}`;
		case "broken": return `The share stopped: the two pages did not agree. ${NEW_LINK}`;
		case "no-path": return send ? `${NO_PATH} Download a copy and send them the file instead.` : `${NO_PATH} Ask the sender for a downloaded copy instead.`;
		case "gone": return send ? `The share stopped: the link no longer works. ${NEW_LINK}` : "This link has expired or was used already. Ask the sender for a new link.";
		case "taken": return send ? `The share stopped: the link no longer works. ${NEW_LINK}` : "Someone else opened this link first. Tell the sender, and ask for a new link.";
		case "unreachable": return send ? "Could not reach wasmdroid's share service. Check your connection, then make a new link." : "Could not reach wasmdroid's share service. Check your connection, then open the link again.";
		case "used": return send ? `The share stopped: the link no longer works. ${NEW_LINK}` : "This link was used already. Ask for a new one.";
	}
}

/** A save refused for a GPU state (the head) or a data disk larger than a saved phone may hold (`bytes`, at most `most`). */
export const saveGpuTooBig = (bytes: number, most: number) => `Android's GPU state is too large to save (${sizeText(bytes)}, at most ${sizeText(most)}): close some apps, then try again`;
export const saveDataTooBig = (bytes: number, most: number) => `the phone's data is too large to save (${sizeText(bytes)}, at most ${sizeText(most)}): remove some apps or files, then try again`;
export const FINGER_DOWN = "a finger is down on the screen: lift it, then save";
export const saveLookWaits = (waits: string) => `Android's look is not in place yet (${waits}); try again when it is`;

/** A download's percent: rounded, but 100 only once everything is there. */
const pct = (got: number, total: number) => (total > 0 ? (got >= total ? 100 : Math.min(99, Math.round((got / total) * 100))) : 0);

/** The circle's words while a shared phone arrives (shared-circle.ts): `title` in the ring, `sub` under it. */
export function sharedCircleWords(s: SharedCircle): { title: string; sub: string } {
	switch (s.kind) {
		case "joining": return { title: "Shared phone", sub: RECEIVE_JOINING };
		case "words": return { title: "Shared phone", sub: "Check the two words with the sender." };
		case "receiving": return { title: `${pct(s.n, s.total)}%`, sub: `Shared phone · receiving ${MB(s.n)} of ${MB(s.total)} MB` };
	}
}

/**
 * Start's state in words (the start block's, and the command list's): `title` (Start's words, or the sentence in the
 * outline's place for a state with no Start) and `sub` (under Start). `kept` says what the ready state's files are kept
 * as; `continues`: Start continues the saved phone. A
 * resting circle names the time in `tz`; `now` is the moment the words are for.
 */
export function circleWords(c: Circle, now: Date, tz?: string, kept?: Kept, continues = false): { title: string; sub: string } {
	switch (c.kind) {
		case "phone": return { title: PHONES_TEXT, sub: "" };
		case "inapp": return { title: INAPP_TEXT, sub: "" };
		case "unsupported": return { title: `This browser cannot run wasmdroid: ${c.why}. Use a current Chrome or Edge on a computer, or Chrome on an Android phone.`, sub: "" };
		case "checking": return { title: checkingText(LOCAL_RUN), sub: "" };
		case "downloading": return { title: `${pct(c.got, c.total)}%`, sub: `Getting your phone · ${MB(c.got)} of ${MB(c.total)} MB` };
		case "ready":
			return { title: continues ? CONTINUE_RING : "Start", sub: kept?.memory ? "Downloads again on your next visit" : `Kept in your browser for your next visit${kept ? ` (${MB(kept.bytes)} MB)` : ""}` };
		case "starting": return { title: "Starting…", sub: "" };
		case "running": return { title: "", sub: "" };
		case "resting": {
			const until = c.until.getTime() > now.getTime() ? clock(c.until, tz) : clock(now, tz);
			return { title: `wasmdroid is resting until ${until} (its free daily limit). Try again then.`, sub: "" };
		}
		case "gpu": return { title: c.brave ? BRAVE_TEXT : GPU_TEXT, sub: "" };
		case "no-webgl2": return { title: WEBGL2_TEXT, sub: "" };
		case "captcha-failed": return { title: "The human check could not run. An ad blocker or VPN may block it.", sub: "" };
		case "failed": return { title: c.text, sub: "" };
		case "deleted": return { title: c.saved ? DELETED_SAVE_KEPT : c.download ? deletedDownload(c.download) : deletedText(c.others), sub: "" };
	}
}

/** The root terminal (android-term.ts): a panel beside the phone on wide pages, a line console in a sheet on stacked ones. */
export const TERM_LABEL = "Terminal";
export const TERM_TIP = "A root shell in your phone: look around inside Android and run commands.";
/** The note at the top of the panel and the sheet. */
export const TERM_NOTE = "Root shell in your phone. Commands can break it; Restart Android brings back your last save, or a fresh phone.";
/** The panel shell's PS1, which the guest's sh expands (its folder, or ? when PWD is unset); the console's own prompt at `cwd`. */
export const TERM_PS1 = "root@wasmdroid:${PWD:-?} # ";
export const termPrompt = (cwd: string) => `root@wasmdroid:${cwd} #`;
export const TERM_STARTING = "Starting a root shell in the phone…";
export const TERM_NEW_LABEL = "New shell";
export const TERM_STOP_LABEL = "Stop";
/** The console's line after a command that Stop ended. */
export const TERM_STOPPED = "Stopped.";
/** The console's input: its name and its placeholder. */
export const TERM_INPUT_LABEL = "Command";
export const TERM_INPUT_HINT = "Type a command, then Enter";
/** Said once when zygote64's environment could not be read: the shell starts with kwtty's own. */
export const TERM_NO_ANDROID_ENV = "Android's environment was not found, so some commands may print nothing.";
export const TERM_NO_SERVER = "The phone's terminal server did not answer within 30 s. Restart Android starts it again.";
/** A shell that could not start (`why`: the reason, kwtty's prefix dropped). */
export const termFailed = (why: string) => `Could not start a root shell: ${why}`;
/**
 * Why the page ended a shell: a save or a share comes (the shell ends first), the phone goes off, the layout changed, or
 * Stop was pressed again after its KILL (the console's command never ended).
 */
export type TermEndWhy = "save" | "share" | "off" | "layout" | "stop";
/** How a shell ended: the page's reasons (TermEndWhy), the shell's own exit or signal, or its connection lost. */
export type TermEnd = { kind: TermEndWhy } | { kind: "exit"; code: number } | { kind: "signal"; signal: number } | { kind: "lost" };
/** The line the panel or the console shows when the shell ended: what happened, never what a save holds. */
export function termEndText(e: TermEnd): string {
	switch (e.kind) {
		case "save": return "The shell ended before the save.";
		case "share": return "The shell ended before the share.";
		case "off": return "The phone is off, and the shell with it.";
		case "layout": return "The shell ended when the layout changed.";
		case "stop": return "Stop ended the shell.";
		case "exit": return e.code === 0 ? "The shell exited." : `The shell exited with status ${e.code}.`;
		case "signal": return `The shell was killed by signal ${e.signal}.`;
		case "lost": return "The phone's terminal server closed the shell. If New shell does not start, Restart Android.";
	}
}
/** The Debug panel (DebugPanel.tsx) and its tile (#row-debug): the tile's name, its hover help, and its label with the badge's count. */
export const DEBUG_LABEL = "Debug";
export const DEBUG_TIP = "Your app's crashes, a live log, adb for Android Studio, and the phone's screen, language, time zone, location and network.";
export const debugTileLabel = (unseen: number) => (unseen === 0 ? DEBUG_LABEL : `${DEBUG_LABEL}, ${unseen} new crash${unseen === 1 ? "" : "es"}`);
/** Debug's foot: Download status, its hover help, and its label while the file is made. */
export const STATUS_LABEL = "Download status";
export const STATUS_TIP = "The phone's setup, this browser, your app's crashes and its recent log, in one .txt file. The page adds no IDs, keys or internet addresses; the crashes and the log are as the phone wrote them.";
export const STATUS_BUSY = "Making the file…";
/** The Debug panel's parts, each under its label; the app picker's name, and the line under it (`underTest`: the app installed last). */
export const DEBUG_PARTS = { app: "App", device: "Device", adb: "adb" } as const;
export const PICK_LABEL = "The app Logcat and Crashes show";
export const pickNote = (underTest: boolean) => `${underTest ? "The app installed last. " : ""}Logcat and Crashes show this app.`;
export const PICK_NONE = "Install an APK, or pick an app: Logcat and Crashes show it.";
/** Device (DevicePane.tsx): the Network row's name, each pick's name and the line under the row, the kept line, and the note when a pick failed. */
export const NET_LABEL = "Network";
export const NET_SPEED_LABEL = "Network speed";
export const NET_NAMES: Record<NetPreset, string> = { fast: "Fast", "4g": "4G", "3g": "3G", slow: "Slow", offline: "Offline" };
export const NET_NOTES: Record<NetPreset, string> = {
	fast: "As fast as the relay",
	"4g": "About 10 Mbit/s, 50 ms delay",
	"3g": "About 1.5 Mbit/s, 150 ms delay",
	slow: "About 400 kbit/s, 400 ms delay",
	offline: "No internet; apps see no network",
};
export const DEVICE_KEPT = "Screen, language, time zone and location are kept in your saved phone; network speed is this page's and is not saved.";
export const SCREEN_LABEL = "Screen";
export const SCREEN_NAMES = { small: "Small phone", this: "This phone (default)", large: "Large phone", tablet: "Tablet", custom: "Custom…" } as const;
export const SCREEN_SIZE = (w: number, h: number, dpi: number) => `${w} × ${h} px · ${dpi} dpi`;
export const SIZE_LABELS = { w: "Width in pixels", h: "Height in pixels", dpi: "Density in dpi" } as const;
export const LANG_LABEL = "Language";
export const LANGUAGE_LABELS: Record<string, string> = {
	"en-US": "English (United States)", "en-GB": "English (United Kingdom)", "de-DE": "Deutsch (Deutschland)", "es-ES": "Español (España)",
	"fr-FR": "Français (France)", "hi-IN": "हिन्दी (भारत)", "ja-JP": "日本語 (日本)", "ar-EG": "العربية (مصر)",
};
export const ZONE_LABEL = "Time zone";
export const ZONE_LABELS: Record<string, string> = { auto: "Same as this computer", UTC: "UTC" };
export const LOC_LABEL = "Location";
export const LOC_NAMES = { off: "Off", city: "City", custom: "Custom" } as const;
export const LOC_OFF_NOTE = "The phone has no location.";
export const CITY_LABEL = "City";
export const LAT_LABEL = "Latitude";
export const LON_LABEL = "Longitude";
export const RESET_LABEL = "Reset to default";
export const DEVICE_REFUSED_SIZE = "Give whole numbers: width and height from 320 to 3840 px, density from 120 to 800 dpi.";
export const DEVICE_REFUSED_LOCATION = "Give a latitude from −90 to 90 and a longitude from −180 to 180.";
export const DEVICE_NOT_KNOWN = "The panel does not know that choice.";
export const DEVICE_CHANGING = "Changing…";
export const deviceFailed = (why: string) => `The phone did not change: ${why}`;
export const netFailed = (why: string) => `The network did not change: ${why}`;
/** Crashes (CrashesPane.tsx): the folded row of the other apps' crashes, none at all or none of the picked app, each kind's name, Copy. */
export const otherAppsLine = (n: number) => `Other apps · ${n}`;
export const NO_CRASHES = "No crashes.";
export const noCrashesOf = (a: { pkg: string; label: string | null }) => `No crashes of ${a.label ?? a.pkg}.`;
export const CRASH_KINDS: Record<CrashKind, string> = { crash: "Crash", native: "Native crash", anr: "Not responding" };
/** A crash's name in the list: a Java crash's root cause (its last "Caused by:", else its head), a native crash's signal, else its kind. */
export function crashTitle(r: Pick<CrashRow, "kind" | "head"> & { text?: string }): string {
	// The line's first word, as java.lang.NullPointerException: its last name, if it names a throwable.
	if (r.kind === "crash") {
		const cause = [...(r.text ?? "").matchAll(/^[ \t]*Caused by: ([^:\s]{1,200})/gm)].at(-1)?.[1];
		return /(?:^|\.)([\w$]*(?:Exception|Error|Throwable))$/.exec(cause ?? r.head.trim().split(/[:\s]/, 1)[0]!.slice(0, 200))?.[1] ?? CRASH_KINDS.crash;
	}
	if (r.kind === "native") {
		const sig = /\b(SIG[A-Z]+)\b/.exec(r.head)?.[1];
		return sig ? `${CRASH_KINDS.native} · ${sig}` : CRASH_KINDS.native;
	}
	return CRASH_KINDS.anr;
}
/** The Crashes tab's name for screen readers, with the count of crashes not seen yet. */
export const crashTabLabel = (unseen: number) => (unseen === 0 ? "Crashes" : `Crashes, ${unseen} new`);
export const COPY_LABEL = "Copy";
export const COPIED_LABEL = "Copied";
/** Download full log (CrashesPane.tsx): its name, its file's kind, and its name once the file went to the downloads. */
export const DOWNLOAD_LOG_LABEL = "Download full log";
export const DOWNLOAD_LOG_EXT = ".txt";
export const DOWNLOADED_LABEL = "Downloaded";
/** Logcat (LogPane.tsx; its app is Debug's picker's): the picker's first choice, the filter, Pause, Resume, Clear, the live line, the lines' box and the note under it. */
export const LOG_PICK_APP = "Pick an app";
export const LOG_FILTER = "Filter";
export const LOG_FILTER_LABEL = "Filter the lines";
export const PAUSE_LABEL = "Pause";
export const RESUME_LABEL = "Resume";
export const CLEAR_LABEL = "Clear";
export const LOG_LIVE = "Live";
export const LOG_PAUSED = "Paused";
/** The side panel's and the bottom panel's tab row's names for screen readers (the rail is "Panels"). */
export const SIDE_LABEL = "Side panel";
export const BOTTOM_TABS_LABEL = "Bottom panel tabs";
/** The handles on the side panel's right edge and the bottom panel's top edge (Splitter.tsx), and the command list's action that sets both sizes back. */
export const RESIZE_SIDE_LABEL = "Resize the side panel", RESIZE_BOTTOM_LABEL = "Resize the bottom panel", RESET_SIZES_LABEL = "Reset panel sizes";
/** Logcat's state while no reader runs (no app yet, or the reader stopped). */
export const LOG_OFF = "Off";
export const LOG_LINES_LABEL = "Log lines";
export const LOG_NOTE = "Lines stay in this page only. A reload clears them.";
export const LOG_NONE = "No lines yet.";
export const LOG_NONE_MATCH = "No line matches the filter.";
export const LOG_NO_APP = "No app yet: install an APK, or pick an app in Debug.";
/** An app in the picker: its label and package, or its package. */
export const logAppOption = (a: { pkg: string; label: string | null }) => (a.label ? `${a.label} · ${a.pkg}` : a.pkg);
/** The live line's app: the app under test is "the app installed last". */
export const logAppNote = (a: { pkg: string; label: string | null }, underTest: boolean) => `${a.label ?? a.pkg}${underTest ? ", the app installed last" : ""}`;
/** Full screen's tile (#row-full): its icon alone below 640 px, so this is its name there. */
export const FULL_SCREEN_LABEL = "Full screen";
/** The panel's key bar: each key's face, and the spoken name of a key whose face is a symbol. */
export type TermKey = "esc" | "tab" | "ctrl" | "^c" | "left" | "up" | "down" | "right" | "|" | "/" | "-" | "~";
export const TERM_KEY_LABELS: Record<TermKey, string> = { esc: "Esc", tab: "Tab", ctrl: "Ctrl", "^c": "^C", left: "←", up: "↑", down: "↓", right: "→", "|": "|", "/": "/", "-": "-", "~": "~" };
export const TERM_KEY_NAMES: Partial<Record<TermKey, string>> = { "^c": "Ctrl-C", left: "Left", up: "Up", down: "Down", right: "Right" };
export const TERM_KEYS_LABEL = "Extra keys";
/** What's new's line for the terminal. */
export const TERM_NEWS = "A root terminal into your phone (Terminal, beside the phone).";

/** One day's changes to wasmdroid.dev (What's new): `date` is ISO (YYYY-MM-DD); `version`, the release it shipped in. */
export type NewsEntry = { readonly date: string; readonly version?: string; readonly lines: readonly string[] };
/** What's new (WhatsNewSheet.tsx), newest first: each release adds its entry on top, with its version. */
export const WHATS_NEW: readonly NewsEntry[] = [
	{ date: "2027-01-01", version: "v13.1", lines: [
		"Panels: on a wide screen, drag the edge of the side or bottom panel to make it wider or taller. Or select the edge, for example with Tab, then use the arrow keys. This browser keeps the size, and Reset panel sizes in the command list puts it back.",
		"This phone: its controls are now a list of rows.",
		"On a wide screen, Settings is now right under Internet in the strip on the left.",
		"Install APK is larger and has a download sign. Once Android runs, it is right beside What's new at the top on a wide screen, and the icon at the top right on a phone.",
	] },
	{ date: "2026-12-31", version: "v13", lines: [
		"A new page, laid out as a workbench: the phone stays in the middle, a strip of panels runs down the left and a status bar along the bottom.",
		"Panels: Phones, Files, Debug, AI, Internet and Settings open beside the phone. Logcat, Crashes, Terminal, AI steps and Transfers open under it.",
		"Command list: press ⌘K (Ctrl+K on Windows and Linux) to find a panel or an action and run it.",
		"Phone layout: on a phone, a tab bar at the bottom, and each panel opens as a sheet over the screen.",
		"Phones saved on v12 continue here with one press.",
	] },
	{ date: "2026-12-25", version: "v12", lines: [
		"AI, beside Debug: turn on Let an AI use this phone, give the AI the link, and it drives the phone once you accept it. Stop or a touch of yours takes the phone back at once.",
		"The AI can open phones of its own, with a relay on your computer: lite Android 17 phones by default.",
		"Smaller phones: 720p and 480p, on Android 15, 16 and 17, lighter to run: about 4 % and 7 % less memory than 1080p.",
		"A lite Android 17: 1.5 GB for Android, 480p and 4 CPUs. It runs your apps, microG and Aurora Store too.",
		"Android 17 phones saved on v11 continue on v11: the page offers it.",
	] },
	{ date: "2026-12-21", version: "v11.1", lines: [
		"Touch-only Linux devices: the page no longer takes them for an iPhone or iPad.",
		"No WebGL2: when the browser gives pages none, the page names the setting that may be off.",
	] },
	{ date: "2026-12-21", version: "v11", lines: [
		"Debug, beside Terminal: your app's crashes as they happen, a live log of one app, and the phone's screen, language, time zone, location and network speed.",
		"adb and Android Studio: turn on Allow adb, run your own relay, then adb connect 127.0.0.1:15555 on this computer (127.0.0.1:15557 for the phone in a second tab).",
		"Download status, in Debug: the phone's setup, your app's crashes and its recent log in one file, to set up the same case again.",
		"Every new phone gets IDs of its own: its Android ID and the IDs its apps make are no longer the same for every visitor.",
		"Several phones: open wasmdroid in another tab, or New phone in a new tab in More, for another phone, also of the same Android version. The phones in this browser see each other on a local network (10.0.2.15, 10.0.2.16, \u2026) for LAN games and nearby search.",
		"Every phone has a name, such as hallowing-woods-23, and saves on its own. Change the name when you save.",
		"Saved phones, from the phone's name, from More or before Start: every phone saved in this browser, when it was saved and its setup. Open, rename, download or delete them there.",
		"Phones saved on v10 continue on v10: the page offers it.",
	] },
	{ date: "2026-12-14", version: "v10.1", lines: [
		"Android 15 joins 16 and 17. Choose it before Start.",
		"Android 17's dark look has a new wallpaper, ocean night.",
		"A dot at the phone's top left shows when Android is starting, still getting the rest in the background, or fully ready.",
		"Install APK, Save my phone and Save and switch show their progress, and Save and switch gets the other version ready while it saves.",
	] },
	{ date: "2026-12-13", version: "v10", lines: [
		"Choose your Android, 16 or 17, before Start. Each version starts from its own saved phone and keeps its own data, and a shared phone or a downloaded phone file opens on its own version.",
	] },
	{ date: "2026-12-12", version: "v9", lines: [
		"A new phone image: less to download before Start and when you switch CPUs or screen size, and a lighter phone when idle. Phones saved before it continue on v7: the page offers it.",
	] },
	{ date: "2026-12-11", lines: [
		"Files in and out of the phone: Add files sends your files into its Download folder, and Get files saves the phone's files to your computer.",
		"A private relay: the phone's internet can go through a relay you run, on your computer or your server, with no speed cap. Choose it under Internet in the settings.",
		"Internet in the settings and in About says what wasmdroid's relay sees: it passes your encrypted connections on and keeps no record of them.",
		"Lighter when idle: less CPU, and animations twice as fast.",
		"The first switch between light and dark is faster.",
		TERM_NEWS,
		"The phone's screen shows a shared phone while it arrives.",
		"A shared phone now opens without downloading a phone first.",
	] },
	{ date: "2026-12-10", lines: [
		"Share your phone with someone on a call: press Share, send them the link, and they go on with your phone in their own browser.",
		"Before anything is sent, you both see two check words. Read them to each other, then press Send.",
		"App bundles install too: drop a .apks, .xapk or .apkm file on the phone, or pick it with Install APK.",
		"Games in .xapk files get their game data.",
	] },
	{ date: "2026-12-09", lines: [
		"Google Play services through microG, and Aurora Store: sign in with your Google account and install apps.",
		"Save your phone in this browser and continue it later.",
		"Download your phone as one file and load it on another computer.",
		"A smaller first download: about 400\u00a0MB (it was about 600\u00a0MB).",
		"The phone is ready to touch about 2.6\u00a0s after Start (it was about 4\u00a0s).",
		"The phone's internet: up to 3\u00a0MB/s (it was 1\u00a0MB/s).",
		"More graphics chips can run it, among them NVIDIA and AMD on Windows.",
		"A new page: the phone on a stage with its controls beside it, a light or dark Theme, and a mascot.",
	] },
	{ date: "2026-12-08", lines: ["On a first visit, the phone is no longer slow in its first seconds."] },
	{ date: "2026-12-07", lines: [
		"Internet in the phone: open the browser and load any site.",
		"More Windows computers and phones with Mali graphics can run it, and Brave users get a message on what to change.",
	] },
	{ date: "2026-12-06", lines: [
		"wasmdroid launched: Android 17 in a browser tab. Drop an APK on the phone to install and open it.",
		"Chrome on Android phones can run it.",
		"New buttons: Report a problem, Delete download and Restart Android.",
	] },
];
export const NEWS_LABEL = "What's new";
/** The button's name while the dot shows, so a screen reader hears the news too. */
export const NEWS_NEW_LABEL = "What's new, with news you have not read";
export const NEWS_TITLE = "What's new";
export const NEWS_LEAD = "What changed on wasmdroid.dev, newest first.";
/** The button's name while the sign shows (NewsSign.tsx): the newest entry's version, else NEWS_NEW_LABEL. */
export const newsSignLabel = (version: string | undefined) => (version ? `What's new: new version ${version}` : NEWS_NEW_LABEL);
/** The sheet's mark on the newest entry, and its closed group of the days without a version. */
export const NEWS_NEW_TAG = "NEW";
export const NEWS_EARLIER = "Earlier";
/** About's sections (AboutSheet.tsx), in order: their headings and the jump links under the sheet's head. */
export const ABOUT_SECTIONS = [
	["use", "Using the phone"], ["apps", "Its apps"], ["own", "Your own apps"], ["files", "Your files"], ["net", "Internet"],
	["needs", "What it needs"], ["credits", "Credits, source and licences"],
] as const;
export const ABOUT_JUMP_LABEL = "About's sections";

/** The status line `apk room`: a change leaves the data disk's save image (`bytes`) over what a save holds (`most`); `removable` false: it was over already, so removing the app would not help. `after` names the change ("this install", "these files"). */
export const saveRoomLost = (bytes: number, most: number, removable = true, after = "this install") =>
	`After ${after}, this phone can no longer be saved: its new data would be about ${sizeText(bytes)}, and a save holds at most ${sizeText(most)}.${removable ? " Remove the app to save again." : ""}`;

// The files portal: files in and out of the phone (Download, Camera, Pictures, Documents, Music, Movies).
export const ADD_FILES_LABEL = "Add files";
export const FILES_TABS = ["Download", "Camera", "Pictures", "Documents", "Music", "Movies"] as const;
export type FilesTab = (typeof FILES_TABS)[number];
/** The drop targets over the stage while a file is dragged over the page (DropTargets.tsx). */
export const DROP_TARGETS = { install: "Install the app", download: "Add to Download" } as const;

export const portalSending = (i: number, n: number, name: string, got: number, size: number): [string, string] => [`SENDING ${i} OF ${n}`, `${name} · ${pct(got, size)}%`];
export const sendingTile = (got: number, total: number) => `Sending ${pct(got, total)}%`;

export type HudFor =
	| { kind: "in"; names: readonly string[] }
	| { kind: "out"; name: string; cut?: { n: number; of: number } }
	| { kind: "cancelled"; k: number; n: number }
	| { kind: "zip-cancelled" }
	| { kind: "failed"; short: string };
export const HUD_TAP = "TAP TO OPEN";
/** A zip that a limit cut: the newest n of the folder's `of` files. */
export const zipCut = (n: number, of: number) => `the newest ${n} of ${of} files`;
/** The HUD after a transfer: its title, its line, whether it offers HUD_TAP, and its tone. */
export function hudText(h: HudFor): { title: string; line: string; tap: boolean; tone: "ok" | "warn" } {
	switch (h.kind) {
		case "in": return { title: "◇ TRANSFER COMPLETE ◇", line: `${h.names.length === 1 ? h.names[0] : `${h.names.length} FILES`} → DOWNLOADS`, tap: true, tone: "ok" };
		case "out": return h.cut
			? { title: "◇ TRANSFER COMPLETE ◇", line: `${zipCut(h.cut.n, h.cut.of).toUpperCase()} → YOUR COMPUTER`, tap: false, tone: "warn" }
			: { title: "◇ TRANSFER COMPLETE ◇", line: `${h.name} → YOUR COMPUTER`, tap: false, tone: "ok" };
		case "cancelled": return { title: "◇ TRANSFER CANCELLED ◇", line: `${h.k} OF ${h.n} FILES IN DOWNLOADS`, tap: false, tone: "ok" };
		case "zip-cancelled": return { title: "◇ TRANSFER CANCELLED ◇", line: "NO ZIP SAVED", tap: false, tone: "ok" };
		case "failed": return { title: "◇ TRANSFER FAILED ◇", line: h.short, tap: false, tone: "warn" };
	}
}
/** The HUD's one-line reasons for a failed transfer. */
export const FILES_SHORT = { room: "NOT ENOUGH ROOM IN THE PHONE", read: "A FILE COULD NOT BE READ", idle: "THE PHONE STOPPED ANSWERING", phone: "THE PHONE REFUSED THE FILE", out: "COULD NOT READ IT FROM THE PHONE" } as const;

/** A file's size: B, whole KB, then MB and GB with one decimal. */
export const fileSizeText = (bytes: number) =>
	bytes < 1e3 ? `${bytes} B` : bytes < 999.5e3 ? `${Math.round(bytes / 1e3)} KB` : bytes < 999.95e6 ? `${(bytes / 1e6).toFixed(1)} MB` : `${(bytes / 1e9).toFixed(1)} GB`;

export const filesNoRoom = (free: number, need: number) => `The phone has room for ${fileSizeText(free)}. These files need ${fileSizeText(need)}.`;
export const FOLDER_REFUSED = "Folders cannot go in yet. Send the files inside it.";
export const tooBigText = (bytes: number) => `Too big to save from the page: ${fileSizeText(bytes)}. One save can be up to 1 GB.`;
export const FILES_KEEP = "Files you add stay only if you save your phone.";
export const roomFree = (free: number) => `Room in the phone: ${fileSizeText(free)} free`;
export const olderNotListed = (k: number) => (k === 1 ? "1 older file is not listed." : `${k} older files are not listed.`);
export const FILES_READING = "Reading the phone's files…";
export const FILES_EMPTY = "No files here yet.";
export const filesListFailed = (why: string) => `Could not read the phone's files: ${why}`;
export const SAVE_LABEL = "Save";
export const SAVING_LABEL = "Saving…";
// The Files panel's tree: the six folders (Camera under DCIM), each with its count and size, files under an open one.
export const FILES_TREE_LABEL = "The phone's folders";
export const DCIM_LABEL = "DCIM";
/** A folder's line in the tree: its files and their size (a whole ".0" left out), or "empty". */
export const folderLine = (f: { count: number; bytes: number }) =>
	(f.count === 0 ? "empty" : `${f.count} ${f.count === 1 ? "file" : "files"} · ${fileSizeText(f.bytes).replace(/\.0 /, " ")}`);
export const GET_LABEL = "Get";
export const GET_ZIP_LABEL = "Get as .zip";
export const GETTING_LABEL = "Getting…";
/** Get's and Get as .zip's names, with the file's or the folder's. */
export const getFileLabel = (name: string) => `${GET_LABEL} ${name}`;
export const getFolderLabel = (name: string) => `Get ${name} as .zip`;
export const REFRESH_LABEL = "Refresh";
/** The drop area at the panel's foot: its title, then its line, whose last part chooses files. */
export const FILES_DROP = ["Drop files here", "They go to Download · or ", "choose files"] as const;
/** The guest listed fewer folders than it was asked for. */
export const foldersShort = (n: number, of: number) => `the phone listed ${n} of ${of} folders`;
export const FILES_RUN = "a file transfer runs; try again when it is done";
/** Why a save of the phone waits after files went in: Android's index has not taken them yet (they would stay hidden in the saved phone). */
export const FILES_INDEXING = "Android is still listing the files you added; try again in a few seconds";
/** The status line `files index`: landed files Android's index did not take, so its Files app may not show them. */
export const filesNotListed = (names: readonly string[]) =>
	names.length === 1
		? `Android has not listed ${names[0]} yet: it is in the phone's Download folder, but its Files app may not show it.`
		: `Android has not listed ${names.length} of the files you added yet: they are in the phone's Download folder, but its Files app may not show them.`;
export const FILES_NOT_READY = "Android is not ready yet (the restore or boot still runs): try again once the home screen shows";
/** The sending portal's hint (its title and its description for assistive tech): a click cancels the transfer. */
export const FILES_CANCEL_HINT = "Click to cancel";
export const FILES_ENDED = "this session has ended; reload the page to send files";
export const filesFailed = (why: string, k: number, n: number) => (k > 0 ? `${k} of ${n} files went into Download, then the transfer stopped: ${why}` : `The files did not go in: ${why}`);
export const saveFailed = (name: string, why: string) => `Could not save ${name}: ${why}`;
// The guest side's reasons (android-files.ts), which filesFailed and saveFailed carry; the flow's shortReason matches
// FILES_UNREAD and FILES_IDLE.
export const FILES_UNREAD = "the browser could not read";
/** `why`: pipeCounted's "after N MiB: {the browser's message}", or FILE_CHANGED. */
export const filesUnread = (name: string, why: string) => `${FILES_UNREAD} ${name} ${why}`;
export const FILE_CHANGED = "(it changed since it was chosen)";
export const FILES_IDLE = "no progress from the phone";
export const filesIdle = (ms: number) => `${FILES_IDLE} for ${ms / 1000} s`;
/** IN_SH's `short N`: the phone got fewer bytes than the file has. */
export const filesShort = (got: number, size: number) => `the phone got ${got} of ${size} bytes`;
/** IN_SH's `taken`: the name and its 999 numbered copies are all in Download (STEM and EXT split as the script does). */
export function filesTaken(name: string): string {
	const dot = name.lastIndexOf(".");
	const [stem, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
	return `${name} and ${stem} (1)${ext} to ${stem} (999)${ext} are taken in Download`;
}
/** Why a listed file cannot be saved now: it went, or a folder took its name. */
export const FILE_GONE = "it is no longer in the phone, or it is a folder now";
export const filesUserFailed = (why: string) => `the phone could not be set up for files: ${why}`;

/** How long ago `made` was at `now`: `words.now` under a minute, `words.min(n)` under an hour, then savedWhen's words. */
export function timeAgo(made: Date, now: Date, words: { now: string; min: (n: number) => string }, tz?: string): string {
	const s = (now.getTime() - made.getTime()) / 1000;
	if (s < 60) return words.now;
	if (s < 3600) return words.min(Math.floor(s / 60));
	return savedWhen(made, now, tz);
}
/** How long ago a file was made: "just now", "N min ago", then savedWhen's words. */
export const fileAge = (made: Date, now: Date, tz?: string): string => timeAgo(made, now, { now: "just now", min: (n) => `${n} min ago` }, tz);

/** About's "Your files". */
export const FILES_ABOUT: readonly string[] = [
	"Add files sends files from your computer into the phone's Download folder, where its apps find them: drag them onto the phone and drop them on Add to Download, or press Add files in Files.",
	"Files lists the files in the phone's shared folders: Get saves one file to your computer, and Get as .zip a folder's files.",
	FILES_KEEP,
];

/** Why a typed relay address is refused (checkOwnRelay, chooseOwnRelay), in the order they are checked. */
export const RELAY_EMPTY = "Enter your relay's address.";
export const RELAY_NOT_ADDRESS = "This is not an address. A relay's address starts with ws:// or wss://.";
export const RELAY_SCHEME = "A relay's address starts with ws:// or wss://.";
export const RELAY_NO_LOGIN = "An address with a name and @ before its host cannot be used.";
export const RELAY_NO_HASH = "An address with # cannot be used. Remove the # and what follows it.";
export const RELAY_NEEDS_WSS = "An address that is not on this computer must start with wss://.";
export const RELAY_NOT_KEPT = "This browser refused to keep the address, so the page cannot use it.";

/** The Internet panel (RelayRow.tsx: its three cards, the pending banner), the relay guide in it and the notice for a relay that does not answer. */
export const RELAY_LABEL = "Internet";
export const RELAY_OURS = "wasmdroid's relay";
export const RELAY_OURS_TAG = "Finland";
export const RELAY_OURS_LINE = "web ports · 3 MB/s · no UDP";
/** Your relay: the script's relay on this computer (the relay guide's steps); Your server: an address typed in its field. */
export const RELAY_OWN = "Your relay";
export const RELAY_OWN_TAG = "this computer";
export const RELAY_OWN_LINE = "no cap · UDP · adb";
export const RELAY_SERVER_NAME = "Your server";
export const RELAY_SERVER_LINE = "wss://… behind HTTPS";
export const RELAY_URL_LABEL = "Your server's address";
/** The local relay's port and address (the wasmdroid repo's relay/: 127.0.0.1, its port and path). */
export const RELAY_PORT = 6001;
export const RELAY_LOCAL = `ws://127.0.0.1:${RELAY_PORT}/`;
/**
 * The card that names an own relay's address, in the Internet panel and its route alike: Your relay for the script's
 * own address (RELAY_LOCAL) only, Your server for any other, one on this computer too.
 */
export function ownRelayCard(url: string): "relay" | "server" {
	try {
		return new URL(url).href === RELAY_LOCAL ? "relay" : "server";
	} catch {
		return "server";
	}
}
export const RELAY_PLACEHOLDER = "wss://relay.example.com/";
export const RELAY_USE = "Use";
export const RELAY_TRUST_NOTE = "Your sign-ins are encrypted from the phone to the site. Our relay in Finland passes them on but cannot read them, and it keeps no record of your address or the sites the phone visits. Sites see the relay's address, not yours.";
/** About's line under RELAY_TRUST_NOTE (#about-relay), which opens the relay guide. */
export const RELAY_CAUTIOUS = "Extra cautious? Run a private relay with one script.";
export const ownRelayNote = (host: string): string => `The phone's internet goes through your private relay at ${host}.`;
/** The pending banner's title, by the card of the relay a restart switches to. */
export const relaySwitchTitle = (card: "ours" | "relay" | "server"): string =>
	`Restart Android to switch to ${card === "relay" ? "your relay" : card === "server" ? "your server" : "wasmdroid's relay"}`;
/** The banner's line for a private relay on this computer. */
export const RELAY_ALLOW_LOCAL = "Allow local network access when your browser asks.";
/** The banner's second button; after it, RELAY_PENDING stands in for the banner. */
export const RELAY_LATER = "Later";
export const RELAY_PENDING = "Restart Android to use this relay.";
export const RELAY_HOWTO_LINK = "How to run a private relay";
/** The notice for the person's own relay that does not answer; `local`: it runs on this computer. */
export const relayDownText = (host: string, local: boolean): string =>
	`Your relay at ${host} does not answer.${local ? " Check that it runs, and if Chrome asks, allow this page to reach devices on your local network." : ""}`;
export const USE_OURS_LABEL = "Use wasmdroid's relay";
/** The relay guide (RelaySheet.tsx, under Your relay): its name and lead, the system switch, four numbered steps, then the folded parts. */
export const RELAY_HOWTO_TITLE = "Run a private relay";
export const RELAY_GUIDE_LEAD = "The phone's internet then goes through your computer, not through our relay in Finland. Your own connection is the only speed limit.";
export type RelayOs = "unix" | "windows";
export const RELAY_OS_LABEL: Record<RelayOs, string> = { unix: "macOS or Linux", windows: "Windows" };
/** The command that fetches and runs the script from `host` (wasmdroid.dev; the test site names its own copies). */
export const relayCommand = (os: RelayOs, host: string): string =>
	os === "windows" ? `irm https://${host}/relay.ps1 | iex` : `curl -fsSL https://${host}/relay.sh | sh`;
export const relayScriptUrl = (os: RelayOs, host: string): string => `https://${host}/relay.${os === "windows" ? "ps1" : "sh"}`;
/** The link the script prints (RELAY_SCRIPT_SAYS[1] for wasmdroid.dev). */
export const relayLink = (host: string): string => `https://${host}/?wisp=${RELAY_LOCAL}`;
export const RELAY_COPY = "Copy";
export const RELAY_COPIED = "Copied";
/** The steps: a title, then what to do (per system for the first). */
export const RELAY_STEP_TERMINAL = "Open a terminal";
export const RELAY_TERMINAL: Record<RelayOs, string> = {
	unix: "On a Mac, open Terminal (in Applications, then Utilities). On Linux, open your terminal.",
	windows: "Open PowerShell: press the Windows key, type PowerShell and press Enter.",
};
export const RELAY_STEP_RUN = "Run this command";
export const RELAY_RUN_NOTE = "It downloads a small open-source Wisp server into a folder of its own, checks its SHA-256 and starts it. Nothing else to install. To read the script first, open";
/** Step 3: one button chooses the script's relay and restarts Android with it (RelaySheet.tsx useMine). */
export const RELAY_STEP_USE = "Ran the command? Leave the rest to us";
export const RELAY_USE_MINE = "Use my relay";
export const RELAY_USE_NOTE = `This chooses your relay, ${RELAY_LOCAL}, and restarts Android with it; while a phone runs, it asks first. When your browser asks to let this page reach devices on your local network, allow it.`;
export const RELAY_IN_USE = "Your relay is in use.";
export const RELAY_STEP_CHECK = "Check that it works";
export const RELAY_CHECK = "After the restart, the route at the top says your relay. Open a website in the phone.";
export const RELAY_STOP = "To stop the relay, press Ctrl+C in the terminal. Your relay stays chosen for later visits: start it before each visit, or choose wasmdroid's relay under Internet.";
/** A local build's: its relay is the build's own, chosen by nothing on the page. */
export const RELAY_STOP_LOCAL = "To stop the relay, press Ctrl+C in the terminal. The phone's internet stops with it: start it before each visit.";
/** The closed section for doing step 3 by hand. */
export const RELAY_HAND_TITLE = "Do it by hand";
export const RELAY_HAND: readonly string[] = [
	"Open the link the script prints:",
	`If you changed the script's port, choose ${RELAY_SERVER_NAME} and enter your address (ws://127.0.0.1: and your port). Press ${RELAY_USE}, then ${RESTART_LABEL}.`,
];
export const RELAY_SERVER_TITLE = "On a phone, or on your own server";
export const RELAY_SERVER = `The script runs on computers only. On a phone, use a relay on your own server: run a Wisp server behind HTTPS, then choose ${RELAY_SERVER_NAME} and enter its address, such as`;
export const RELAY_SERVER_EXAMPLE = "wss://relay.example.com/";
export const RELAY_SOURCE_LINK = "Inspect the relay's code";
export const RELAY_SEES_TITLE = "What your relay sees";
export const RELAY_SEES: readonly string[] = [
	"Which sites the phone connects to, not what it sends: your sign-ins stay encrypted, as with ours.",
	"If it allows UDP, the phone's DNS and QUIC traffic go through it too.",
	"The script's relay listens on this computer only. It refuses connections to this computer and to the private addresses of your network.",
	"It answers wasmdroid's page only: other sites in your browser cannot use it.",
];
/** What the local relay prints once it listens (main.go in the wasmdroid repo's relay/). */
export const RELAY_SCRIPT_SAYS: readonly string[] = [
	"Your relay runs on this computer.",
	`Open this link to use it: https://wasmdroid.dev/?wisp=${RELAY_LOCAL}`,
	"Chrome may ask to let wasmdroid reach devices on your local network: allow it. Press Ctrl+C to stop the relay.",
];

/** The Internet panel's back link, to the part that opened the relay guide (NetPanel.tsx #net-back). */
export const NET_BACK: Readonly<Record<"about" | "debug", string>> = { about: "Back to About", debug: "Back to Debug" };
/** The route line (NetPanel.tsx #net-route): the phone, Wisp, what carries its internet and where, the internet and its cap. */
export const ROUTE_LABEL = "Where the phone's internet goes";
export const ROUTE_PHONE = "phone";
export const ROUTE_WISP = "Wisp";
export const ROUTE_INTERNET = "internet";
export type RouteRelay = { kind: "ours" | "relay" | "server" | "ai" | "none"; name: string; where: string; cap: string };
/** The relay in use, or the AI's computer while its link carries the internet (`ai`). */
export function routeOf(use: RelayUse, ai: boolean): RouteRelay {
	if (ai) return { kind: "ai", name: "the AI's computer", where: "while connected", cap: "" };
	if (use.kind === "ours") return { kind: "ours", name: RELAY_OURS, where: RELAY_OURS_TAG, cap: "3 MB/s" };
	if (use.kind === "none") return { kind: "none", name: "no relay", where: "", cap: "off" };
	if (use.kind === "own" && ownRelayCard(use.url) === "server") return { kind: "server", name: "your server", where: use.host, cap: "no cap" };
	// The script's relay on this computer, or a local build's.
	return { kind: "relay", name: "your relay", where: RELAY_OWN_TAG, cap: "no cap" };
}
/** The local network at the panel's foot: the phones of this browser's tabs, by their address. */
export const LAN_THIS = "this phone";
export const LAN_OTHER = "another tab";
export const LAN_NONE = "No phone runs in this browser yet.";
export const lanTitle = (n: number) => (n === 0 ? "Local network" : `Local network · ${n} phone${n === 1 ? "" : "s"}`);

/** The status file's [agent] section (android-status.ts): the link, the AI and the internet, as one of these words each. */
export const STATUS_AGENT = {
	link: { on: "on", off: "off" },
	ai: { none: "none", connected: "connected", driving: "driving" },
	internet: { own: "own", program: "ai program", none: "none" },
} as const;

/** The relay guide's part for an AI (RelaySheet.tsx): the phones an agent opens on this computer, adb, and an AI anywhere. */
export const RELAY_AI_TITLE = "For an AI agent";
export const RELAY_AI: readonly string[] = [
	"An AI agent on this computer can open phones of its own in new tabs of your browser. Start the relay with WASMDROID_AGENT=open (Let your AI open its own phones, in the AI panel, gives the whole command). The relay answers only the agent's program on this computer, which needs a token the relay writes into its folder.",
	"adb reaches the phone only from this computer, on 127.0.0.1 (the adb tab names its port).",
	"An AI on any other computer reaches a phone only through its link, and only after you accept it in the page.",
];
/** About's lines for the AI link (AboutSheet.tsx, under Internet). */
export const ABOUT_AI: readonly string[] = [
	"An AI agent can use a phone through the AI link: turn on Let an AI use this phone in the AI panel, paste the link into the agent's chat, and accept it when it asks. The first time, the agent runs agent.sh (agent.ps1 on Windows) on its computer to get wasmdroid's small program; an agent that can run commands does this by itself.",
	"While an AI is connected, the phone's internet goes through the AI's computer. Turn the link off, or Stop, and it ends.",
];

/** adb (AdbPane.tsx): the switch and its note, the relay's line, the two steps with the command, Android's question, the notes. */
export const ADB_ALLOW = "Allow adb";
export const ADB_OFF_NOTE = "Off by default. While it is off, adb cannot reach the phone.";
export const ADB_CHECKING = `Looking for your relay on this computer. ${RELAY_ALLOW_LOCAL}`;
export const ADB_RELAY_RUNNING = "Your relay: running";
export const ADB_RELAY_NONE = "Your relay: not found on this computer";
export const ADB_RELAY_OLD = "Your relay is an older version: run its command again to update it.";
export const ADB_STARTING = "Starting adb in the phone…";
export const ADB_WAITING = "Waiting for adb connect";
export const ADB_CONNECTED = "adb is connected";
/** The relay answered busy: another page holds the phone's port (`port`: the port the command names). */
export const adbBusy = (port: number) => `Another wasmdroid page on this computer uses port ${port} for adb: turn adb off there first.`;
export const ADB_CHECK_AGAIN = "Check again";
export const ADB_STEP_RELAY = "Run your own relay";
/** Step 1's line around its link to the relay guide. */
export const ADB_RELAY_LINE: readonly [string, string, string] = ["A small program on this computer. The ", "relay guide", " shows how."];
export const ADB_STEP_CONNECT = "Connect adb";
export const ADB_IN_TERMINAL = "In a terminal on this computer:";
export const adbConnectCommand = (port: number) => `adb connect 127.0.0.1:${port}`;
export const ADB_INSTALL = "To install your app:";
export const ADB_INSTALL_COMMAND = "adb install --no-incremental <apk>";
/** Android's question, its words between the quotes. */
export const ADB_ASK: readonly [string, string, string] = ["The first time, Android asks ", "Allow USB debugging?", " on the phone. Tap Allow."];
export const ADB_ONLY_HERE = "adb reaches the phone only from this computer.";
/** After adb was connected and Allow adb went off: adb on the computer keeps reconnecting until told to stop. */
export const adbStopNote = (port: number) => `adb on this computer keeps trying to reach the phone: run adb disconnect 127.0.0.1:${port} to stop it.`;
export const adbStartFailed = (why: string) => `adb did not start in the phone: ${why}`;
export const adbStopFailed = (why: string) => `adb did not stop in the phone: ${why}`;

/** Where the page says the phone's internet goes (the Internet group's note): what our relay keeps, or whose relay it is. */
export function relayNote(use: RelayUse): string {
	if (use.kind === "own") return ownRelayNote(use.host);
	if (use.kind === "local") return localInternetText(use.host);
	return RELAY_TRUST_NOTE;
}

/** About's internet paragraphs: our relay's place and cap with what it keeps, or the person's own or local relay. */
export function internetLines(use: RelayUse): string[] {
	return use.kind === "ours" || use.kind === "none" ? [INTERNET_TEXT, RELAY_TRUST_NOTE] : [relayNote(use)];
}

/** The rule a saved phone's name follows (phone-names.ts NAME_OK), and the refusal of a name another phone of the version has. */
export const NAME_RULE_TEXT = "1 to 40 characters: letters, digits, spaces, dashes and underscores";
export const nameTaken = (v: AndroidVersion) => `Another saved phone of Android ${v} has this name.`;

/** Under Save / Download / Share: opens a second phone in its own tab. */
export const NEW_TAB_PHONE = "New phone in a new tab";
export const NEW_TAB_NOTE = "Each tab runs its own phone. To watch two at once, put their windows side by side.";
/** The page's warning when the running phones use more CPUs than this computer has, or more memory than it reports. */
export const cpusWarning = (phones: number, cpus: number, cores: number) => `These ${phones} phones use ${cpus} CPUs, and this computer has ${cores}: each runs slower.`;
export const memoryWarning = (phones: number, needGb: number, memGb: number) => `These ${phones} phones need about ${needGb} GB of memory, and Chrome reports ${memGb} GB here: a phone may stop.`;

/** The Save card (SaveCards.tsx SaveNameCard): where Save my phone asks for the phone's name. */
export const SAVE_CARD_TITLE = "Save this phone", NAME_LABEL = "Name", NEW_NAME = "New name", SAVE_CARD_NOTE = "Saved in this browser, with its apps and files. Saving again keeps one save per phone.";
/** The saved card's first line. */
export const savedAs = (name: string) => `Saved as ${name}, just now`;
/** The tab's title while it has a phone. */
export const tabTitle = (name: string, v: AndroidVersion) => `${name} · Android ${v}`;

/** The saved-phones drawer (PhonesDrawer.tsx), in the Phones panel. */
export const PHONES_LABEL = "Saved phones";
export const PHONES_EMPTY = "No saved phones. Save this phone, and it shows here.";
/** Bytes in GB with one decimal, as the drawer shows sizes. */
export const gbText = (bytes: number) => `${(bytes / 1e9).toFixed(1)} GB`;
export const phonesSum = (n: number, bytes: number) => `${n} ${n === 1 ? "phone" : "phones"}, ${gbText(bytes)} on this computer. Newest first.`;
export const PHONE_SIZE_TIP = "Size on this computer";
/** When a phone was saved, for timeAgo: "Saved just now", "Saved 2 minutes ago", then savedWhen's words. */
export const SAVED_AGO_WORDS = { now: "just now", min: (n: number) => (n === 1 ? "1 minute ago" : `${n} minutes ago`) };
/** Where a phone runs (its chip). */
export const RUN_CHIPS = { this: "This tab", other: "Another tab" } as const;
/** A phone's memory in words: 2048 MiB "2 GB", 1536 MiB "1.5 GB". */
export const memoryText = (mib: number) => `${Number((mib / 1024).toFixed(1))} GB`;
/** Lite's word (a saved phone's tag), the note under New phone's versions for 17 and for 17 L, and the Screen row's note while Lite is on. */
export const KIND_LITE = "Lite";
export const KIND_FULL = "Full";
export const KIND_NOTE_FULL = LOCAL_RUN && FULL_MEMORY_MIB
	? `New Full phones get ${memoryText(FULL_MEMORY_MIB)}. Saved phones keep their own memory size.`
	: "2 GB for Android. Lite gives it 1.5 GB.";
export const KIND_NOTE_LITE = "1.5 GB, Android's low-memory mode. Big apps close sooner in the background.";
export const LITE_SCREEN_NOTE = "Lite always runs at 480p.";
export const cpusText = (n: number) => (n === 1 ? "1 CPU" : `${n} CPUs`);
export const SETUP_NOT_KNOWN = "Setup not known", SETUP_BEFORE_V11 = "Setup not known (saved before v11)";
/** The apps line: how many the person installed, and the first names. */
export const appsText = (count: number, names: readonly string[]) => (count === 0 ? "Your apps: none" : `Your apps: ${count} · ${names.join(", ")}`);
/** A phone this page cannot read, with the release it names when that could be read. */
export const phoneUnreadable = (release: string | null) => (release ? `Saved on ${release}: this page cannot read it.` : "This page cannot read it.");
export const OPEN_LABEL = "Open", RENAME_LABEL = "Rename";
/** The landing's pick: the Continue card's link to the drawer, and each row's Start there. */
export const CHOOSE_PHONE = "Choose another phone", START_THIS_ONE = "Start this one";
export const START_GONE = "This phone is no longer saved in this browser.";
export const START_WAITS = "A phone is being added to this browser: try again when it is done.";
export const OPEN_THIS_TIP = "This phone runs in this tab.";
export const OPEN_GONE_TIP = "No kept release of wasmdroid runs this phone.";
export const OPEN_UNREADABLE_TIP = "This page cannot read this phone.";
export const OPEN_RELEASE_TIP = "Opens in a new tab, on the release it was saved on.";
export const OPEN_LEGACY_TIP = "This page does not open phones saved before v11.";
export const DOWNLOAD_OTHER_TIP = "It runs in another tab. Download it there, or close that tab first.";
export const DELETE_OTHER_TIP = "It runs in another tab. Close that tab first to delete it.";
/** The drawer's toasts. */
export const RUNS_OTHER_OPEN = "Runs in another tab: switch to it there";
export const RUNS_OTHER_DELETE = "Runs in another tab: close it there first";
export const RUNS_OTHER_DOWNLOAD = "Runs in another tab: download it there";
/** A pre-v11 phone held by a page of an older release (lockOf), which renames, downloads or deletes nothing for the drawer. */
export const RUNS_OLDER_PAGE = "Runs in an older wasmdroid page: close that page first";
/** After Open here's reload, at the drawer's first showing. */
export const openedHere = (name: string) => `Opened in this tab. ${name} stays saved.`;
/** Open here while this tab runs a phone: the question, as Restart's. */
export const openAskTitle = (to: string) => `Open ${to} here?`;
/** Open here's note: `made` is the running phone's own save time, null when saved at an unknown time, "never" when it has no save. */
export function openAskNote(name: string, made: Date | null | "never", now: Date, tz?: string): string {
	if (made === "never") return `${name} ends in this tab. It was never saved, so all of it is gone.`;
	if (!made) return `${name} ends in this tab. What changed since its last save is gone.`;
	const at = clock(made, tz), when = savedWhen(made, now, tz);
	return `${name} ends in this tab. What changed since its save ${when === `today ${at}` ? "" : when.slice(0, -at.length)}at ${at} is gone.`;
}
export const SAVE_AND_OPEN = "Save and open";
export const OPEN_NOT_SAVED = "This phone was not saved, so the other one did not open.";
/** A load whose opened phone (the drawer's) this tab could not take: `name` when it is still saved. */
export const openMissed = (name: string | null) =>
	name ? `${name} runs in another tab, so this tab did not open it.` : "The phone you opened is no longer saved in this browser.";
/** Rename in the row: its keys, and why it was not renamed when the tab that runs it does not answer. */
export const RENAME_KEYS = "Enter saves, Esc cancels";
export const RENAME_NO_ANSWER = "The tab that runs this phone did not answer. Try again.";
/** Delete's question in the row, around the phone's name. */
export const DELETE_ROW_ASK = ["Delete ", "? This cannot be undone."] as const;

/** The Device tab's line: the address this tab's phone has on the browser's LAN. */
export const lanLine = (address: string) => `On the LAN as ${address}`;

/** The AI rail icon and panel (Rail.tsx #row-ai, AgentPanel.tsx): the tile's name and marks, the mode and its link, the state line, the set-up. */
export const AI_LABEL = "AI";
/** The tile's mark per state (android-ui.ts agentTile): words beside the name on a wide page, a dot on the slim row. */
export const AI_MARKS = { linkOn: "link on", needs: "needs you", connecting: "connecting", on: "on", lost: "lost", paused: "paused", turn: "your turn" } as const;
/** The tile's name for screen readers, with its mark. */
export const agentTileLabel = (mark: string | null) => (mark ? `${AI_LABEL}, AI ${mark}` : AI_LABEL);
/** Off's name (#row-off), its aria-label too: below 640 px the button is its icon. */
export const OFF_LABEL = "Off";
/** The key pill's power key (#row-power) and its menu: Lock screen, Restart Android (RESTART_LABEL), Turn off. */
export const POWER_LABEL = "Power";
/** Once the session ended: the button in the phone's place (TurnOn.tsx) and the power key's name. */
export const TURN_ON_LABEL = "Turn on";
export const LOCK_SCREEN_LABEL = "Lock screen";
export const LOCK_SCREEN_NOTE = "Turns Android's screen off; Power, a touch or a key on the screen wakes it";
/** The power menu's Turn off (#row-off): the same stop as Stop. */
export const TURN_OFF_LABEL = "Turn off";
export const TURN_OFF_NOTE = "Stops Android. Turn on starts it again from your saved phone, or fresh.";
export const AI_MODE = "Let an AI use this phone";
export const AI_MODE_NOTE = "Turn this on to get a link for your AI. You accept each AI before it sees anything.";
/** The note once the link shows (the layout's first state): who gets the link. */
export const AI_LINK_WHO = "You get a link. Paste it into your AI agent, or send it to someone whose AI should use this phone. You accept each AI before it sees anything.";
/** The steps (AgentPanel.tsx): the guide's name, step 1 (the AI sets itself up, or by hand), step 2 (copy), 3 (paste), 4 (accept). */
export const AI_GUIDE = "The steps to connect an AI";
export const AI_STEP_SETUP = "Your AI sets itself up";
export const AI_FIRST_TIME = "First time only";
export const AI_SETUP_NOTE = "The first time, it asks you to allow one command, then to restart it. This works in AI apps that can run commands, such as Claude Code.";
export const AI_BY_HAND = "Set it up by hand";
export const AI_SET_UP = "Your AI's computer is set up";
export const AI_NEEDS_COMPUTER = "The AI needs a computer: Claude in a browser tab or on a phone cannot use the link.";
export const AI_STEP_COPY = "Copy the link";
export const AI_STEP_PASTE = "Paste it into your AI's chat, with what it should do.";
export const AI_PASTE_EXAMPLE = "For example: \u201cUse this phone: <the link>. Add my 3 pm call to a calendar.\u201d";
export const AI_STEP_ACCEPT = "Press Accept on the phone when your AI asks.";
export const AI_ACCEPT_NOTE = "Accept only if its two words are the ones your AI tells you.";
/** The panel's two folds, and the question beside the words on the phone. */
export const AI_FOLD_SETUP = "Set up your agent";
export const AI_FOLD_SEES = "What your agent sees";
export const AI_ASK_CHECK = "Same words in your AI's chat? Press Accept on the phone.";
/** The link's field: its start, then the hidden secret; set-up step 2 says this, or how to turn the link on while it is off. */
export const AI_LINK_TIP = "The secret is hidden. Copy copies all of it.";
export const AI_LINK_OFF_TIP = "Turn on Let an AI use this phone: the link and Copy show above.";
export const AI_LINK_HIDDEN = "the secret, hidden";
export const AI_LINK_NOTE = "Anyone with this link can ask to use this phone. The link ends when you turn this off or close the tab.";
export const AI_COPY_REFUSED = "The link was not copied: this browser refused the clipboard.";
export const AI_NET = "While an AI is connected, this phone's internet goes through the AI's computer. Open connections drop once when it connects and once when it leaves.";
/** The Internet group's line, and the panel's, while the AI's program carries the phone's internet. */
export const AI_NET_NOW = "Through the AI's computer (while it is connected)";
/** A phone the AI opened: its card, its note, and Let the AI go on after Stop. */
export const AI_OPENED = "The AI opened this phone.";
/** A saved phone an AI opened (PhonesDrawer.tsx): its own line under the name. */
export const AGENT_PHONE_LINE = "Opened by the AI";
export const AI_OPENED_NOTE = "You see each step and can stop it.";
export const AI_GO_ON = "Let the AI go on";
/** The link's state line (linkLine, linkTitle), a second line where a next step helps (linkHint), and the path's note (linkPathNote). */
const LINK_LINES: Record<Exclude<LinkUi["state"], "off">, string> = {
	waiting: "Waiting for your AI", asking: "Your AI asks to use this phone", connecting: "AI connecting…", connected: "An AI uses this phone",
	lost: "AI connection lost · trying again", no_path: "The AI's computer could not connect to this browser", ended: "The link ended: turn it on again for a new link",
	old: "The AI's program is older than this page",
};
export const linkLine = (l: LinkUi): string => (l.state === "off" ? "" : LINK_LINES[l.state]);
/** A line's parts: words, and the AI's name as its client gives it, which the panel isolates (<bdi>). */
export type HintPart = string | { who: string };
/** What a connected AI waits for (android-ui.ts agentWait): the person's Resume, the person's turn to end, or an answer on
 * the hand-over card; null while it acts. */
export type LinkWait = "paused" | "turn" | "asks" | null;
/** The state's title: a connected AI asking on its card names itself, one waiting for the person says so, else it names
 * the AI; every other is the state line. */
export function linkTitle(l: LinkUi, wait: LinkWait = null): readonly HintPart[] {
	if (l.state !== "connected") return [linkLine(l)];
	if (wait === "asks") return l.who ? ["\u201c", { who: l.who }, "\u201d asks for you"] : ["An AI asks for you"];
	if (wait) return ["An AI uses this phone \u00b7 waiting for you"];
	return l.who ? ["\u201c", { who: l.who }, "\u201d uses this phone"] : [linkLine(l)];
}
export function linkHint(l: LinkUi, wait: LinkWait = null): readonly HintPart[] | null {
	switch (l.state) {
		case "waiting": return ["The link ends when you turn this off or close the tab."];
		case "asking":
			if (l.words) return l.who ? ["It calls itself \u201c", { who: l.who }, "\u201d. Its words:"] : ["Its words:"];
			return l.who ? ["It calls itself \u201c", { who: l.who }, "\u201d."] : null;
		case "connected":
			if (wait === "paused") return ["Resume gives it the phone back. Stop ends it."];
			if (wait === "asks") return ["Answer on the card over the phone. Stop ends it."];
			return [wait === "turn" ? "Hand back when you are done. Stop ends it." : "Touch the phone to pause it. Stop ends it."];
		case "lost": return ["The phone has no internet until the connection is back."];
		case "no_path": return ["The link stays on, so the AI can try again. Some networks block direct connections, such as phone networks, offices and hotels."];
		case "old": return ["On the AI's computer, run the set-up command again (step 1, Set it up by hand)."];
		default: return null;
	}
}
/** How the AI's computer reaches this browser, once the page knows. */
export const linkPathNote = (l: LinkUi): string | null =>
	l.path === "direct" ? "Direct and encrypted, between this browser and its computer."
		: l.path === "relay" ? "Encrypted, through a relay server between this browser and its computer." : null;
/** Set it up by hand: the system switch's name, the command's notes, and the AI's own phones on this computer. */
export const AI_OS_LABEL = "The AI's computer";
export const AI_FOR_CLAUDE = "Claude Code";
export const AI_ONCE_NOTE = "It fetches wasmdroid's small program, checks it, and adds it to Claude Code. Then restart Claude Code.";
export const AI_FOR_OTHERS = "Other AI apps (Codex, Cursor, Gemini CLI and others)";
export const AI_OTHER_FETCH = "Run the command above. It fetches the program.";
export const AI_OTHER: readonly [string, string, string] = ["In the app's MCP settings, add a server with this command and the argument ", "mcp", ":"];
export const AI_OTHER_RESTART = "Then restart the app.";
/** The other apps' line for the program's arguments (setupLines args): "mcp", or with the relay's port more than one. */
export const otherLine = (args: string): readonly [string, string, string] =>
	(args === AI_OTHER[1] ? AI_OTHER : ["In the app's MCP settings, add a server with this command and the arguments ", args, ":"]);
export const AI_MAC_NET = "On a Mac, macOS may ask whether the app your agent runs in may find devices on your local network: allow it.";
export const AI_OWN_PHONES = "Let your AI open its own phones (an AI on this computer)";
export const AI_OWN_NOTE = "Only for an AI on this computer. Start your relay with this command, and your AI can open phones in new tabs, with no link.";
export const AI_BROWSER: readonly [string, string, string] = ["Your agent's phones open in your default browser. Use wasmdroid there, or set ", "WASMDROID_BROWSER", "."];
/**
 * The set-up's commands from `origin` (the site's, or the test site's own copies): the agent's program, the relay with
 * the AI's own phones allowed (relay.sh takes WASMDROID_AGENT=open in lower case), and the program's path and arguments
 * for another client; on `port` when not the script's, for the relay and the program alike.
 */
export function setupLines(os: RelayOs, o: { origin: string; port: number }): { agent: string; relay: string; other: string; args: string } {
	const other = o.port === RELAY_PORT ? null : String(o.port);
	const args = other ? `mcp -relay-port ${other}` : "mcp";
	return os === "windows"
		? {
			agent: `${other ? `$env:WASMDROID_RELAY_PORT = '${other}'; ` : ""}irm ${o.origin}/agent.ps1 | iex`,
			relay: `$env:WASMDROID_AGENT = 'open'; ${other ? `$env:WASMDROID_RELAY_PORT = '${other}'; ` : ""}irm ${o.origin}/relay.ps1 | iex`,
			other: "$env:USERPROFILE\\.wasmdroid-relay\\wasmdroid-relay.exe",
			args,
		}
		: {
			agent: `curl -fsSL ${o.origin}/agent.sh | ${other ? `WASMDROID_RELAY_PORT=${other} ` : ""}sh`,
			relay: `curl -fsSL ${o.origin}/relay.sh | WASMDROID_AGENT=open ${other ? `WASMDROID_RELAY_PORT=${other} ` : ""}sh`,
			other: "~/.wasmdroid-relay/wasmdroid-relay",
			args,
		};
}
/** The relay's line under the AI's own phones: adb's words, and before the first look a button only. */
export const AI_RELAY_NOT = "Your relay: not looked for yet";
export const AI_LOOK = "Look for it";
export function agentRelayLine(r: AdbUi["relay"]): { text: string; tone: "ok" | "warn" | "looking" | null; again: string | null } {
	switch (r) {
		case "unknown": return { text: AI_RELAY_NOT, tone: null, again: AI_LOOK };
		case "checking": return { text: ADB_CHECKING, tone: "looking", again: null };
		case "running": return { text: ADB_RELAY_RUNNING, tone: "ok", again: ADB_CHECK_AGAIN };
		case "none": return { text: ADB_RELAY_NONE, tone: "warn", again: ADB_CHECK_AGAIN };
		case "old": return { text: ADB_RELAY_OLD, tone: "warn", again: ADB_CHECK_AGAIN };
	}
}
/** What the AI sees, and the empty steps' line. */
export const AI_SEES = "What the AI sees";
export const AI_SEES_TEXT = "This phone's screen, its apps' text, your app's log and crashes. While it is your turn, nothing of this phone. While it is connected, its computer carries this phone's internet.";
export const AI_NO_STEPS = "No steps yet. They show here as the AI works.";
/** The link's own rows in the AI steps (agent-link.ts LinkRow): what the AI's program did, and the person's Accept and Refuse. */
export const LINK_ROWS: Readonly<Record<LinkRow, string>> = {
	asked: "An AI asked to connect", accepted: "You accepted", refused: "You refused", left: "The AI left", dropped: "The connection dropped",
	back: "The connection is back", noPath: "The AI could not connect", old: "The AI's program is older than this page",
};

/** What an agent tab says to the person (agent-open.ts, agent-link.ts, android.ts; the owner's words, 2026-12-23). */
export const OPEN_TEXT = {
	expired: "This link from the AI has expired.",
	unreachable: "This tab could not reach the AI's program on this computer. You can close this tab.",
	reloaded: "This tab was opened by the AI. Its link ended with the reload.",
	refused: "The AI asked for a phone this browser cannot give it. You can close this tab.",
	closed: "The AI closed this phone. You can close this tab.",
	left: (name: string) => `The AI left. This phone is saved as ${name}.`,
	leftUnsaved: "The AI left. This phone could not be saved.",
	allow: "Press Allow in Chrome's question.",
	human: "Finish the human check below.",
	yours: "This tab is the AI's phone. Open yours in another tab.",
	notContinued: "The AI's phone could not continue here. Its save stays in this browser.",
} as const;

/** The session's own rows in the Steps (android-agent.ts): what the person did, and the AI's ask for the person. */
export const SESSION_ROWS = {
	tookOver: "You took over", letType: "You let the AI type it", letDo: "You let the AI do it", touched: "You touched the phone",
	handedBack: "You handed back", resumed: "You resumed the AI", stopped: "You stopped the AI", goOn: "You let the AI go on",
} as const;
export const needsYou = (reason: string) => `Needs you: ${reason}`;

/**
 * The badge over the stage (AgentBadge.tsx, agent-badge.ts badgeOf): each row as its bold start and the rest, for screen
 * readers its name; the words open the AI panel.
 */
export const BADGE_LABEL = "The AI agent";
export const BADGE_TIP = "Open the AI panel";
export const BADGE_ROWS = {
	linkOn: ["AI link on", " · waiting for an AI"], connecting: ["AI connecting…", ""], lost: ["AI connection lost", " · trying again"],
	connected: ["AI connected", ""], paused: ["AI paused:", " you touched the phone"], asks: ["The AI needs you", ""], turn: ["Your turn:", " "],
	stopped: ["AI stopped", ""], stoppedOff: ["AI stopped", " · the link is off"], saving: ["AI waits", " while the phone saves"],
	accept: ["An AI wants to use this phone", ""], opened: ["The AI opened this phone.", " "],
} as const;
/** The driving row: "AI · <step>". */
export const BADGE_AI = "AI";
export const badgeStep = (step: string) => `${BADGE_AI} · ${step}`;
/** Under "Your turn": the person's turn hides the phone from the AI. */
export const BADGE_TURN_NOTE = "The AI sees nothing now.";
/** The badge's buttons and the cards' choices. */
export const BADGE_STOP = "Stop", BADGE_RESUME = "Resume AI", BADGE_BACK = "Hand back", BADGE_SHOW_SWITCH = "Show the switch", BADGE_DISMISS = "Close this message";
export const ASK_MINE = "I'll do it";
/** The second choice: "type" for a password or a code, "do" for the rest. */
export const askLet = (kind: AskKind) => (kind === "password" || kind === "code" ? "Let the AI type it" : "Let the AI do it");
export const ASK_MINE_NOTE = "The AI sees nothing of this phone until you hand back.";
export const askLetNote = (kind: AskKind) => (kind === "payment"
	? "The AI pays. If it needs a card number, it asks in its own chat. What it is given there, it sees. Choose this only if you are the one talking to it."
	: "The AI will ask in its own chat. What it is given there, it sees. Choose this only if you are the one talking to it.");
export const ASK_KINDS: Readonly<Record<AskKind, string>> = { password: "Password", code: "Code", payment: "Payment", captcha: "Captcha", confirm: "Confirm", other: "Other" };
/** The cards' first line: the phone's name, then its Android. */
export const cardAndroid = (v: AndroidVersion, lite = false) => `Android ${v}${lite && v === "17" ? " Lite" : ""}`;
/** The accept card: the AI's name as its client gives it, the two words, the notes, its choices. */
export const ACCEPT_CALLS = "It calls itself";
export const ACCEPT_WORDS_SR = "The check words: ";
export const ACCEPT_WORDS_NOTE = "The AI shows two words too. Accept only if they are the same. Someone else's AI? Ask them for its words.";
export const ACCEPT_NET = "While it is connected, this phone's internet goes through its computer. Apps' secure connections stay private, but that computer sees which sites this phone connects to.";
export const ACCEPT_ADDR = "Your browser and its computer also see each other's internet address.";
export const ACCEPT_LABEL = "Accept", REFUSE_LABEL = "Refuse";
export const ACCEPT_REFUSE_NOTE = "Not an AI you expect? Refuse, or turn the link off and nobody can use it.";
