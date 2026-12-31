// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for wasmdroid.dev's words (src/wasmdroid-text.ts): what the circle says for each state, and the page's
// constant copy; the AI panel's set-up commands, link line and relay line.
//
//   node --test web/test/wasmdroid-text.test.ts
import test from "node:test";
import { LOAD_FILE_ONCE, lanLine, savedAgo } from "../src/wasmdroid-text.ts";
import {
	ABOUT_AI, RELAY_AI, RELAY_AI_TITLE, ADB_CHECKING, ADB_CHECK_AGAIN, ADB_RELAY_NONE, ADB_RELAY_OLD, ADB_RELAY_RUNNING, AI_BROWSER, AI_GO_ON, AI_LABEL, AI_LINK_NOTE, AI_LINK_TIP, AI_MAC_NET, AI_MODE, AI_MODE_NOTE, AI_NET,
	AI_NET_NOW, AI_NO_STEPS, AI_ONCE_NOTE, AI_FOR_CLAUDE, AI_FOR_OTHERS, AI_OTHER_FETCH, AI_OTHER_RESTART, AI_OPENED, AI_OPENED_NOTE, AI_OS_LABEL, AI_OTHER, AI_OWN_NOTE, AI_OWN_PHONES, AI_SEES, AI_SEES_TEXT,
	OPEN_TEXT, SESSION_ROWS, agentRelayLine, linkHint, linkLine, needsYou, otherLine, setupLines,
} from "../src/wasmdroid-text.ts";
import {
	AI_ACCEPT_NOTE, AI_ASK_CHECK, AI_BY_HAND, AI_FIRST_TIME, AI_FOLD_SEES, AI_FOLD_SETUP, AI_GUIDE, AI_LINK_WHO, AI_NEEDS_COMPUTER, AI_PASTE_EXAMPLE, AI_SETUP_NOTE, AI_SET_UP,
	AI_STEP_ACCEPT, AI_STEP_COPY, AI_STEP_PASTE, AI_STEP_SETUP, linkPathNote, linkTitle,
} from "../src/wasmdroid-text.ts";
import type { LinkUi } from "../src/agent-link.ts";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import type { EndWhy, Side } from "../src/share-signal.ts";
import { CLOSE_LABEL, COPY_LINK_LABEL, LINK_COPIED, NEWS_LABEL, NEWS_LEAD, NEWS_NEW_LABEL, NEWS_TITLE, RECEIVE_COMPARE, RECEIVE_JOINING, RECEIVE_NO_SAVE, RECEIVE_OTHER_TAB, RECEIVE_RUNNING_ASK, RECEIVE_RUNNING_NOTE, RECEIVE_TITLE, SEND_LABEL, SHARE_ABOUT, SHARE_ASK, SHARE_COMPARE, SHARE_HOLDS, SHARE_JOINED, SHARE_LABEL, SHARE_LINK_NOTE, SHARE_OK, SHARE_RUNS, SHARE_SAVED_CHANGED, SHARE_SAVING, SHARE_TIP, SHARE_TITLE, SHARE_VIA_DIRECT, SHARE_WARNING, WHATS_NEW, checkWordsText, durText, receiveNoRoom, receiveProgress, shareEndText, shareLeft, shareProgress, shareSentText } from "../src/wasmdroid-text.ts";
import { APK_DOES_NOT, apkDoesNot, INTERNET_TEXT, APK_WORKS, BRAVE_TEXT, GMAIL_LABEL, GPU_TEXT, WEBGL2_TEXT, REPORT_LABEL, HEADLINE, howSteps, INAPP_TEXT, leadText, PHONES_TEXT, REQS, circleWords, DELETED_TEXT, canDelete, deleteAsk, deleteDownloadNote, deletedDownload, deletedText, downloadRow, otherSavesText } from "../src/wasmdroid-text.ts";
import { CANCEL_LABEL, NOT_NOW, PHONES_FULL, SAVED_TITLE, SAVE_PHONE_LABEL, phoneStays, roomLine, savedStay, savedFacts, savedWhen, sizeText } from "../src/wasmdroid-text.ts";
import { COPY_PRIVATE, DOWNLOAD_ASK, DOWNLOAD_COPY, DOWNLOAD_FIRST, DOWNLOAD_LABEL, LOAD_FILE_LABEL, LOAD_NOT_NOW, LOAD_NOT_READY, LOAD_RUNS, NO_SAVED_PHONE, SAVED_CHANGED, fileRefused } from "../src/wasmdroid-text.ts";
import {
	CONTINUE_LABEL, DELETED_SAVE_KEPT, DELETE_SAVE_ASK, DELETE_SAVE_LABEL, DELETE_SAVE_NOTE, OTHER_TAB_SAVED, START_NEW_LABEL, continueFailed,
	BAD_MEMORY, fullBootNote, memoryHint, deleteSavedLine, deleteSavesLine, recentFacts, thisAndroid,
} from "../src/wasmdroid-text.ts";

import { COPY_FALLBACK, OPEN_LATEST, RESTART_NOTE, RESTART_NOTE_SAVED, SAVED_UNREADABLE, SAVE_HOLDS, deleteUnreadableLine, newerLine, restartNote, restartShort, saveDataTooBig, saveGpuTooBig, unreadableLine } from "../src/wasmdroid-text.ts";
import { RECEIVE_WAITS, SHARE_BETA_HINT, SHARE_BETA_LABEL, saveRoomLost, sharedCircleWords } from "../src/wasmdroid-text.ts";
import { NEW_TAB_NOTE, NEW_TAB_PHONE, cpusWarning, memoryWarning } from "../src/wasmdroid-text.ts";
import { checkingText, lastStoppedText, localInternetText, lowMemoryText } from "../src/wasmdroid-text.ts";
import { THEME_LABEL, DOWNLOAD_TIP, INSTALL_APK_TIP, LOAD_FILE_HINT, SAVE_PHONE_TIP, screenAsk, screenNote } from "../src/wasmdroid-text.ts";
import { FILES_CANCEL_HINT, LEGAL_FOOT } from "../src/wasmdroid-text.ts";
import { CRASH_KINDS, NO_CRASHES, PICK_NONE, crashTabLabel, crashTitle, noCrashesOf, otherAppsLine, pickNote } from "../src/wasmdroid-text.ts";
import type { CrashKind } from "../src/android-ui.ts";
import { SITE } from "../src/wasmdroid.ts";
import { DATA_RAW_MAX } from "../src/android-manifest.ts";
import { RELEASE, RELEASE_CHANGES } from "../src/releases.ts";
import { continueOn, fileGone, fileOnRelease, goneLine, openRelease, startNewOn, updateLine } from "../src/wasmdroid-text.ts";
import {
	RELAY_CAUTIOUS, RELAY_CHECK, RELAY_COPIED, RELAY_COPY, RELAY_EMPTY, RELAY_GUIDE_LEAD, RELAY_HOWTO_LINK, RELAY_HAND, RELAY_HAND_TITLE, RELAY_HOWTO_TITLE, RELAY_IN_USE,
	RELAY_OS_LABEL, RELAY_RUN_NOTE, RELAY_SEES, RELAY_SEES_TITLE, RELAY_SERVER, RELAY_SERVER_EXAMPLE, RELAY_SERVER_TITLE, RELAY_STEP_CHECK,
	RELAY_STEP_RUN, RELAY_STEP_TERMINAL, RELAY_STEP_USE, RELAY_STOP, RELAY_STOP_LOCAL, RELAY_TERMINAL, RELAY_USE_MINE, RELAY_USE_NOTE, relayCommand, relayLink, relayScriptUrl, RELAY_LABEL, RELAY_LOCAL, RELAY_NEEDS_WSS, RELAY_NO_HASH, RELAY_NO_LOGIN,
	RELAY_NOT_ADDRESS, RELAY_NOT_KEPT, RELAY_OURS, RELAY_OWN, RELAY_PENDING, RELAY_PLACEHOLDER, RELAY_SCHEME, RELAY_SCRIPT_SAYS, RELAY_TRUST_NOTE, RELAY_URL_LABEL,
	RELAY_USE, USE_OURS_LABEL, internetLines, ownRelayNote, relayDownText, relayNote,
} from "../src/wasmdroid-text.ts";
import {
	NET_BACK, PHONE_LABEL, RELAY_ALLOW_LOCAL, RELAY_LATER, RELAY_OURS_LINE, RELAY_OURS_TAG, RELAY_OWN_LINE, RELAY_OWN_TAG, RELAY_SERVER_LINE, RELAY_SERVER_NAME,
	ROUTE_INTERNET, ROUTE_LABEL, ROUTE_PHONE, ROUTE_WISP, PHONE_RESTART_NOTE, relaySwitchTitle, statusRelay,
} from "../src/wasmdroid-text.ts";
import type { RelayUse } from "../src/wasmdroid-relay.ts";
import { TERM_KEY_LABELS, TERM_KEY_NAMES, TERM_NEWS, TERM_NOTE, TERM_PS1, termEndText, termFailed, termPrompt } from "../src/wasmdroid-text.ts";
import { hasNews, splitNews } from "../src/wasmdroid-news.ts";
import { NEWS_EARLIER, NEWS_NEW_TAG, newsSignLabel } from "../src/wasmdroid-text.ts";
import { SAVE_AND_SWITCH, SIZE_NOTES, SWITCH_LABEL, SWITCH_NOTE, aboutText, freshBootNote, freshCpusNote, resChoices, setNote, sizeFreshNote, switchAsk, versionNote } from "../src/wasmdroid-text.ts";
import { AFTER_SWITCH, SWITCH_NOW, gettingRow, openingTitle, readyRow, savedRow, savingRow, switchingNote, switchingTitle } from "../src/wasmdroid-text.ts";
import { FRESH_BOOT_MIN, VERSIONS, type AndroidVersion, type VersionFacts } from "../src/android-versions.ts";

const now = new Date("2026-12-05T20:00:00Z");

test("circleWords: the GPU circle says GPU_TEXT, or BRAVE_TEXT in Brave", () => {
	assert.deepEqual(circleWords({ kind: "gpu" }, now), { title: GPU_TEXT, sub: "" });
	assert.deepEqual(circleWords({ kind: "gpu", brave: true }, now), { title: BRAVE_TEXT, sub: "" });
	assert.equal(BRAVE_TEXT, "Brave's Shields change what this browser reports about its GPU, so wasmdroid cannot run. Turn Shields off for wasmdroid.dev, then reload.");
});

test("circleWords: the no-WebGL2 circle names the graphics acceleration setting, hedged with \"if\"", () => {
	assert.deepEqual(circleWords({ kind: "no-webgl2" }, now), { title: WEBGL2_TEXT, sub: "" });
	assert.equal(WEBGL2_TEXT, "This browser gives pages no WebGL2, which wasmdroid draws Android with. If graphics acceleration is off in its settings (Chrome and Edge: Settings, System, \"Use graphics acceleration when available\"), turn it on and reload.");
});

test("circleWords: checking, downloading, ready, starting", () => {
	assert.deepEqual(circleWords({ kind: "checking" }, now), { title: "Checking you're human…", sub: "" });
	assert.deepEqual(circleWords({ kind: "downloading", got: 205e6, total: 570e6 }, now), { title: "36%", sub: "Getting your phone · 205 of 570 MB" });
	assert.deepEqual(circleWords({ kind: "downloading", got: 0, total: 0 }, now), { title: "0%", sub: "Getting your phone · 0 of 0 MB" });
	assert.equal(circleWords({ kind: "downloading", got: 570e6, total: 570e6 }, now).title, "100%");
	assert.deepEqual(circleWords({ kind: "ready" }, now, undefined, { bytes: 570e6 }), { title: "Start", sub: "Kept in your browser for your next visit (570 MB)" });
	assert.equal(circleWords({ kind: "ready" }, now, undefined, { bytes: 569.6e6 }).sub, "Kept in your browser for your next visit (570 MB)", "rounded to MB");
	assert.deepEqual(circleWords({ kind: "ready" }, now, undefined, { bytes: 570e6, memory: true }), { title: "Start", sub: "Downloads again on your next visit" });
	assert.equal(circleWords({ kind: "starting" }, now).title, "Starting…");
});

test("sharedCircleWords: each stage's title and line, exactly", () => {
	assert.deepEqual(sharedCircleWords({ kind: "joining" }), { title: "Shared phone", sub: "Connecting to the sender\u2026" });
	assert.deepEqual(sharedCircleWords({ kind: "words" }), { title: "Shared phone", sub: "Check the two words with the sender." });
	assert.deepEqual(sharedCircleWords({ kind: "receiving", n: 10e6, total: 40e6 }), { title: "25%", sub: "Shared phone \u00b7 receiving 10 of 40 MB" });
	// The downloading rule: rounded, 100% only once everything is in.
	assert.equal(sharedCircleWords({ kind: "receiving", n: 40e6 - 1, total: 40e6 }).title, "99%");
	assert.equal(sharedCircleWords({ kind: "receiving", n: 40e6, total: 40e6 }).title, "100%");
	assert.equal(sharedCircleWords({ kind: "receiving", n: 0, total: 0 }).title, "0%");
});

test("circleWords: phone, unsupported, captcha-failed, failed", () => {
	assert.equal(circleWords({ kind: "phone" }, now).title, "wasmdroid does not run on iPhone or iPad yet. Open wasmdroid.dev on a computer, or in Chrome on an Android phone.");
	assert.equal(circleWords({ kind: "inapp" }, now).title, INAPP_TEXT);
	assert.equal(INAPP_TEXT, "This app's built-in browser cannot run wasmdroid. Open wasmdroid.dev in Chrome.");
	assert.equal(circleWords({ kind: "unsupported", why: "it has no JSPI" }, now).title, "This browser cannot run wasmdroid: it has no JSPI. Use a current Chrome or Edge on a computer, or Chrome on an Android phone.");
	assert.equal(circleWords({ kind: "captcha-failed" }, now).title, "The human check could not run. An ad blocker or VPN may block it.");
	assert.equal(circleWords({ kind: "failed", text: "The download stopped: network" }, now).title, "The download stopped: network");
});

test("circleWords: resting shows the time the limit lifts in the zone asked for", () => {
	const until = new Date("2026-12-06T00:00:00Z");
	const w = (tz: string) => circleWords({ kind: "resting", until }, now, tz).title;
	assert.equal(w("UTC"), "wasmdroid is resting until 00:00 (its free daily limit). Try again then.");
	assert.equal(w("Asia/Kolkata"), "wasmdroid is resting until 05:30 (its free daily limit). Try again then.");
	assert.equal(w("America/New_York"), "wasmdroid is resting until 19:00 (its free daily limit). Try again then.");
	assert.match(circleWords({ kind: "resting", until }, now).title, /^wasmdroid is resting until \d\d:\d\d \(its free daily limit\)\. Try again then\.$/);
});

test("the constant copy is the design's, with Android 17", () => {
	assert.equal(HEADLINE, "Android, running entirely in your browser.");
	assert.equal(leadText("17"), "A real Android 17 phone, booted inside this tab. No app to install, no server running it: Linux compiled to WebAssembly runs it on your own device.");
	assert.deepEqual(howSteps("17"), ["Your browser", "Linux in WebAssembly", "Android 17", "your screen"]);
	assert.equal(REQS, "Chrome or Edge on a computer, or Chrome on an Android phone");
	assert.equal(PHONES_TEXT, "wasmdroid does not run on iPhone or iPad yet. Open wasmdroid.dev on a computer, or in Chrome on an Android phone.");
	assert.deepEqual(APK_WORKS, [
		"Single .apk files built for 64-bit ARM phones (arm64-v8a), or apps with no native code, such as most open-source apps from F-Droid.",
		"App bundles: .apks (from SAI or bundletool), .xapk with its game data, and .apkm. Only the parts for 64-bit ARM are installed.",
		"Many apps that use Google Play services, through microG. Sign in with your Google account in Android's settings.",
	]);
	assert.deepEqual(APK_DOES_NOT, [
		"Aurora Store's anonymous login: Aurora's server refuses wasmdroid's network. Sign in with your Google account instead.",
		"Apps that need Google Play Integrity, such as many banking apps.",
		".aab files: an upload format for app stores, not for phones.",
		"Several files at once, such as a base.apk with its split_*.apk files. Install the bundle file they came in.",
		"Games that need Vulkan or OpenGL ES newer than 3.0.",
		"Camera, GPS, calls and SMS.",
		"32-bit-only apps (the kernel has no AArch32).",
		"Saving a phone with more than 1.1 GB of new apps and data, such as one with a big game. Remove the game to save again.",
	]);
	assert.equal(sizeText(DATA_RAW_MAX), "1.1 GB");
});

test("a local build drops Aurora's anonymous login from the list that does not work", () => {
	assert.equal(apkDoesNot(false), APK_DOES_NOT);
	const local = apkDoesNot(true);
	assert.equal(local.length, APK_DOES_NOT.length - 1);
	assert.deepEqual(local, APK_DOES_NOT.slice(1));
	assert.ok(!local.some((t) => t.includes("Aurora")));
});

test("the internet line says where the phone's internet goes", () => {
	assert.equal(INTERNET_TEXT, "The phone's internet goes through wasmdroid's server in Finland. Each visitor gets up to 3 MB/s.");
});

test("the report words", () => {
	assert.equal(REPORT_LABEL, "Email us the report");
	assert.equal(GMAIL_LABEL, "open in Gmail");
	assert.equal(GPU_TEXT, "This device's GPU cannot run wasmdroid yet.");
});

const STOP_PHONE = "Your last visit stopped while Android was starting: your phone ran out of memory. Close other apps and tabs, then try again, or use a computer.";
const STOP_PC = "Your last visit stopped while Android was starting: this computer ran out of memory. Close other apps and tabs, then try again.";
const LOW_PHONE = "Your phone has 2 GB of memory or less, so Android may run out of memory while it starts. Close other apps and tabs before Start, or use a computer.";
const LOW_PC = "This computer has 2 GB of memory or less, so Android may run out of memory while it starts. Close other apps and tabs before Start.";

test("lastStoppedText: the phone ran out of memory, plainly", () => {
	assert.equal(lastStoppedText(true), STOP_PHONE);
	assert.equal(lastStoppedText(false), STOP_PC);
});

test("lowMemoryText: 2 GB or less warns", () => {
	for (const m of [0.25, 0.5, 1, 2]) {
		assert.equal(lowMemoryText(m, true), LOW_PHONE);
		assert.equal(lowMemoryText(m, false), LOW_PC);
	}
	for (const m of [undefined, 0, -1, NaN, 2.5, 4, 8]) assert.equal(lowMemoryText(m, true), null);
});

test("the landing shows the memory texts", () => {
	const src = (f: string) => readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");
	const cards = src("components/android/Notices.tsx"), notices = src("notices.ts"), ui = src("android-ui.ts");
	assert.match(cards, /lastStoppedText\(MOBILE\)/);
	assert.match(cards, /id="low-memory"/);
	assert.match(notices, /lowMemoryText\(/);
	assert.match(notices, /isBrave\(nav, undefined\) \? null/);
	// The warning waits for a landing that offers Start, with no last-stopped notice there or due.
	const offers = ui.slice(ui.indexOf("const offersStart"), ui.indexOf("const CAUSES"));
	for (const c of [/!s\.lastStopped\b/, /!s\.lastStoppedPending/, /s\.phase === "landing"/, /circle\.kind === "ready"/]) assert.match(offers, c);
	assert.ok(!/unsupported|"gpu"|"inapp"|"resting"|"failed"/.test(offers));
	for (const f of [cards, notices]) assert.ok(!f.includes("LAST_STOPPED"));
});

test("a reload during Start leaves no start mark", () => {
	const src = readFileSync(new URL("../src/android.ts", import.meta.url), "utf8");
	// Only a tab that took its number has a mark: startMark returns without one.
	assert.match(src, /addEventListener\("pagehide", \(\) => startMark\(false\)\);/);
	assert.match(src, /function startMark\(on: boolean\) \{\n\tif \(tabN === null\) return;/);
});

test("the last-stopped notice is set late only if no Start came, and guarded", () => {
	const src = readFileSync(new URL("../src/android.ts", import.meta.url), "utf8");
	assert.match(src, /if \(!phoneEntered\) uiLastStopped\(/);
	assert.match(src, /phoneEntered = true;/);
	assert.match(src, /uiLastStoppedPending\(true\)/);
	assert.match(src, /finally \{\s*uiLastStoppedPending\(false\)/);
});

test("otherSavesText: the landing's line names the other versions' saved phones and the switch", () => {
	assert.equal(otherSavesText(["17"]), "Your Android 17 saved phone is kept: switch to 17 to continue it.");
	assert.equal(otherSavesText(["16"]), "Your Android 16 saved phone is kept: switch to 16 to continue it.");
	assert.equal(otherSavesText(["15", "17"]), "Your Android 15 and 17 saved phones are kept: switch to one to continue it.");
});

test("circleWords: the full Delete says what stays of the other versions: their saved phones, and the files of one another tab runs", () => {
	assert.deepEqual(circleWords({ kind: "deleted", others: { stays: ["16"], skipped: [] } }, now), { title: "Deleted. Your Android 16 saved phone stays.", sub: "" });
	assert.equal(deletedText({ stays: ["15", "16"], skipped: [] }), "Deleted. Your Android 15 and 16 saved phones stay.");
	assert.equal(deletedText({ stays: [], skipped: ["16"] }), "Deleted. Android 16 is open in another tab, so its files stay.");
	assert.equal(deletedText({ stays: ["17"], skipped: ["15", "16"] }), "Deleted. Your Android 17 saved phone stays. Android 15 and 16 are open in other tabs, so their files stay.");
	assert.equal(deletedText({ stays: ["15", "16", "17"], skipped: [] }), "Deleted. Your Android 15, 16 and 17 saved phones stay.");
	assert.equal(deletedText(), DELETED_TEXT);
	// A phone another tab runs stays, by its name in the circle only.
	assert.equal(phoneStays("game host"), "game host stays (another tab runs it)");
	assert.equal(deletedText({ stays: [], skipped: [], phones: ["game host", "misty-fern-07"] }), "Deleted. game host stays (another tab runs it). misty-fern-07 stays (another tab runs it).");
	assert.equal(savedStay(1), "1 saved phone stays");
	assert.equal(savedStay(2), "2 saved phones stay");
	assert.equal(PHONES_FULL, "8 phones run in this browser already. Close one of their tabs, then retry.");
	// Delete download's circle is unchanged.
	assert.deepEqual(circleWords({ kind: "deleted", saved: true, others: { stays: ["16"], skipped: [] } }, now).title, "Deleted the download. Your saved phone stays in this browser.");
});

test("circleWords: Delete download with no saved phone, on a page of more than one version, says the other versions' files stay", () => {
	assert.deepEqual(circleWords({ kind: "deleted", download: "17" }, now), { title: "Deleted Android 17's download. Other Android versions' files stay.", sub: "" });
	assert.equal(deletedDownload("16"), "Deleted Android 16's download. Other Android versions' files stay.");
	// Its saved phone staying keeps DELETED_SAVE_KEPT; a page of 17 alone sends no version and keeps DELETED_TEXT.
	assert.equal(circleWords({ kind: "deleted", saved: true, download: "17" }, now).title, DELETED_SAVE_KEPT);
	assert.equal(circleWords({ kind: "deleted" }, now).title, DELETED_TEXT);
});

test("circleWords: deleted says nothing is kept", () => {
	assert.deepEqual(circleWords({ kind: "deleted" }, now), { title: DELETED_TEXT, sub: "" });
	assert.deepEqual(circleWords({ kind: "deleted", others: { stays: [], skipped: [] } }, now), { title: DELETED_TEXT, sub: "" });
});

test("circleWords: Delete download keeps the saved phone, and says so", () => {
	assert.deepEqual(circleWords({ kind: "deleted", saved: true }, now), { title: DELETED_SAVE_KEPT, sub: "" });
	assert.equal(DELETED_SAVE_KEPT, "Deleted the download. Your saved phone stays in this browser.");
});

test("circleWords: with a saved phone to continue, the ring reads Continue", () => {
	assert.deepEqual(circleWords({ kind: "ready" }, now, undefined, { bytes: 570e6 }, true), { title: "Continue", sub: "Kept in your browser for your next visit (570 MB)" });
	assert.equal(circleWords({ kind: "ready" }, now, undefined, { bytes: 570e6 }, false).title, "Start");
});

test("Recent's, the delete confirms' and the other tab's words are the copy's", () => {
	assert.equal(recentFacts("17", "today 14:02", 1_234_000_000, 4, 1080, 1920), "Android 17 · today 14:02 · 1.2 GB · 4 CPUs · 1080x1920");
	assert.equal(CONTINUE_LABEL, "Continue");
	assert.equal(START_NEW_LABEL, "Start a new phone");
	assert.equal(DELETE_SAVE_LABEL, "Delete save");
	assert.equal(`${DELETE_SAVE_ASK} ${DELETE_SAVE_NOTE}`, "Delete your saved phone? This cannot be undone.");
	assert.equal(deleteSavedLine("yesterday 09:00", 297_200_000), "This also deletes your saved phone (yesterday 09:00, 297 MB).");
	assert.equal(OTHER_TAB_SAVED, "Another tab runs your saved phone. Close it, then try again.");
	assert.equal(continueFailed("this browser could not allocate the machine's memory (Array buffer allocation failed)"),
		"Your phone could not continue here: this browser could not allocate the machine's memory (Array buffer allocation failed). It stays saved in this browser.");
});

test("the local landing and Delete explain memory choices, and allocation failures suggest the smaller size", () => {
	assert.equal(recentFacts("17", "today 14:02", 400_000_000, 4, 1080, 1920, 4096), "Android 17 · today 14:02 · 400 MB · 4 CPUs · 4 GB RAM · 1080x1920");
	assert.match(BAD_MEMORY, /memory=2048.*memory=3072.*memory=4096/);
	assert.match(memoryHint(4096), /4096 MiB.*\?memory=2048.*new phone/);
	assert.match(memoryHint(4096, true), /4096 MiB.*stays saved.*\?memory=2048.*new phone/);
	assert.match(fullBootNote(3072), /3 GB.*boot from scratch/);
	const d = { count: 2, bytes: 414_000_000, made: null, readable: false };
	assert.match(deleteSavesLine(d, "17", new Date(), true), /all memory sizes.*other tabs/);
	assert.equal(deleteSavesLine({ ...d, count: 0 }, "17", new Date(), true), "");
});

test("deleteSavesLine: the circle's Delete question names every saved phone it removes: one as before, several by count and size, none: nothing", () => {
	const at = "2026-12-20T09:58:00Z", now = new Date("2026-12-20T10:00:00Z");
	assert.equal(deleteSavesLine({ count: 0, bytes: 0, made: null, readable: false }, "17", now), "");
	assert.equal(deleteSavesLine({ count: 1, bytes: 297_200_000, made: at, readable: true }, "17", now), deleteSavedLine(savedWhen(new Date(at), now), 297_200_000));
	assert.equal(deleteSavesLine({ count: 1, bytes: 0, made: null, readable: false }, "17", now), "This also deletes the saved phone this page cannot read.");
	assert.equal(deleteSavesLine({ count: 1, bytes: 0, made: at, readable: false }, "17", now), deleteUnreadableLine(savedWhen(new Date(at), now)));
	assert.equal(deleteSavesLine({ count: 3, bytes: 2_900_000_000, made: null, readable: false }, "17", now), "This also deletes your 3 saved phones of Android 17 (2.9 GB).");
	assert.equal(deleteSavesLine({ count: 2, bytes: 414_000_000, made: null, readable: false }, "16", now), "This also deletes your 2 saved phones of Android 16 (414 MB).");
	assert.equal(deleteSavesLine({ count: 2, bytes: 0, made: null, readable: false }, "15", now), "This also deletes your 2 saved phones of Android 15.");
});

test("deleteAsk and deleteDownloadNote name the megabytes", () => {
	assert.equal(deleteAsk(1_180_400_000), "Delete 1180 MB? Your next visit downloads it again.");
	assert.equal(deleteDownloadNote(1_180_400_000), "Stops Android and deletes the 1180 MB this browser keeps for wasmdroid");
});

test("canDelete: only a download kept in storage", () => {
	assert.equal(canDelete({ bytes: 5 }), true);
	assert.equal(canDelete({ bytes: 5, memory: true }), false);
	assert.equal(canDelete(null), false);
	assert.equal(canDelete(undefined), false);
});

test("the requirements carry no download size; This phone's Android fact names its version", () => {
	assert.doesNotMatch(REQS, /GB|MB/);
	assert.equal(thisAndroid("17", "full"), "17 · LineageOS 24");
});

test("downloadRow: files kept in storage say so; else (none yet, or memory only) the visit's size once known, else nothing", () => {
	assert.equal(downloadRow(null, null), null);
	assert.equal(downloadRow(null, { bytes: 414_000_000 }), "kept in this browser");
	assert.equal(downloadRow(414_000_000, null), "414 MB before Start");
	assert.equal(downloadRow(414_000_000, { bytes: 414_000_000 }), "kept in this browser");
	// A private window: the files are in memory for this visit only, and the next visit downloads them again.
	assert.equal(downloadRow(414_000_000, { bytes: 414_000_000, memory: true }), "414 MB before Start");
	assert.equal(downloadRow(null, { bytes: 414_000_000, memory: true }), null);
});

test("the save's words are the copy's", () => {
	assert.equal(SAVE_PHONE_LABEL, "Save my phone");
	assert.equal(SAVED_TITLE, "Saved in this browser");
	assert.equal(NOT_NOW, "Not now");
	assert.equal(CANCEL_LABEL, "Cancel");
	assert.equal(roomLine(1_234_000_000, 480_400_000), "This browser keeps too little for a save (1.2 GB free, 480 MB needed). Download a copy instead.");
	assert.equal(savedFacts(297_200_000, new Date("2026-12-09T14:02:40Z"), "UTC"), "297 MB · 14:02");
});

test("the download's and the load's words are the copy's", () => {
	assert.equal(DOWNLOAD_LABEL, "Download");
	assert.equal(LOAD_FILE_LABEL, "Load from file");
	assert.equal(DOWNLOAD_ASK, "Download a copy?");
	assert.equal(DOWNLOAD_COPY, "Download a copy");
	assert.equal(COPY_PRIVATE, "A copy holds the phone's accounts and logins. Keep it private.");
	assert.equal(DOWNLOAD_FIRST, "Download a copy first");
	assert.equal(fileRefused("its manifest is not JSON"), "This file was not loaded: its manifest is not JSON.");
	assert.equal(fileRefused("Another tab runs your saved phone. Close it, then try again."), "This file was not loaded: Another tab runs your saved phone. Close it, then try again.");
	assert.equal(LOAD_NOT_NOW, "a saved phone loads from a file before Start: reload the page, then load it");
	assert.equal(LOAD_NOT_READY, "this page is not ready to load a saved phone; try again once it shows Start");
	assert.equal(LOAD_RUNS, "a file loads; try again when it is done");
	assert.equal(NO_SAVED_PHONE, "this browser has no saved phone");
	assert.equal(SAVED_CHANGED, "the saved phone changed since this card; save again, then download it");
});

test("sizeText: MB under a gigabyte, else GB with one decimal", () => {
	assert.equal(sizeText(0), "0 MB");
	assert.equal(sizeText(440_400_000), "440 MB");
	assert.equal(sizeText(999_400_000), "999 MB");
	assert.equal(sizeText(999_600_000), "1.0 GB");
	assert.equal(sizeText(12_345_000_000), "12.3 GB");
});

test("savedWhen: today, yesterday, else the day (and the year when it is another), in the zone asked for", () => {
	const now = new Date("2026-12-09T20:00:00Z");
	assert.equal(savedWhen(new Date("2026-12-09T14:02:00Z"), now, "UTC"), "today 14:02");
	assert.equal(savedWhen(new Date("2026-12-08T23:59:00Z"), now, "UTC"), "yesterday 23:59");
	assert.equal(savedWhen(new Date("2026-12-05T08:15:00Z"), now, "UTC"), "on 5 Dec 08:15");
	assert.equal(savedWhen(new Date("2025-12-05T08:15:00Z"), now, "UTC"), "on 5 Dec 2025 08:15");
	// 20:00 UTC is 01:30 the next day in Kolkata: a save at 14:02 UTC (19:32 there) was yesterday there.
	assert.equal(savedWhen(new Date("2026-12-09T14:02:00Z"), now, "Asia/Kolkata"), "yesterday 19:32");
});

test("the update card and the gone card: the Copy's words", () => {
	assert.equal(updateLine("v8", ["Faster saves.", "A newer Android."], "v7"), "There is a new phone image (v8): Faster saves. A newer Android. Your saved phone is on v7.");
	assert.equal(updateLine("v8", ["faster saves", "a newer Android"], "v7"), "There is a new phone image (v8): faster saves a newer Android. Your saved phone is on v7.",
		"lines without their own end get the Copy's full stop");
	assert.equal(updateLine("v8", ["  ", ""], "v7"), "There is a new phone image (v8). Your saved phone is on v7.", "no change lines");
	assert.equal(updateLine("v9", RELEASE_CHANGES, "v7"), `There is a new phone image (v9): ${RELEASE_CHANGES.join(" ")} Your saved phone is on v7.`);
	assert.equal(continueOn("v7"), "Continue on v7");
	assert.equal(startNewOn("v8"), "Start a new phone on v8");
	assert.equal(goneLine("v6"), "Your saved phone is on v6, which this site no longer runs.");
});

test("a loaded file of another release: where it runs, or that none does", () => {
	assert.equal(fileRefused(fileOnRelease("v7")), "This file was not loaded: its phone runs on v7; open v7 and load it there.");
	assert.equal(openRelease("v7"), "Open v7");
	assert.equal(fileRefused(fileGone("v6")), "This file was not loaded: its phone is on v6, which this site no longer runs.");
});

test("Restart's note, a save without a time, an unreadable save, a newer save, a save that holds", () => {
	assert.equal(restartNote(false), RESTART_NOTE);
	assert.equal(restartNote(true), RESTART_NOTE_SAVED);
	// Without a saved phone the row's short line is the note's first sentence: one name for that start ("saved" means a saved phone).
	assert.equal(RESTART_NOTE, "Starts again from the first home screen. Apps you installed are gone.");
	assert.ok(RESTART_NOTE.startsWith(`${restartShort(false)} `));
	assert.equal(deleteUnreadableLine("today 14:02"), "This also deletes the saved phone this page cannot read (today 14:02).");
	assert.equal(deleteUnreadableLine(null), "This also deletes the saved phone this page cannot read.");
	assert.equal(unreadableLine("v9"), "Your saved phone is on v9, and this page cannot read it.");
	assert.equal(unreadableLine(null), "This browser holds a saved phone this page cannot read.");
	assert.equal(OPEN_LATEST, "Open the latest wasmdroid");
	assert.equal(SAVED_UNREADABLE, "this page cannot read the saved phone");
	assert.equal(newerLine("v8"), "Your saved phone is on v8, a newer release than this page.");
	assert.equal(SAVE_HOLDS, "A save runs. Off, Restart and a reload wait until it is done.");
	assert.equal(saveGpuTooBig(600e6, 512 * 2 ** 20), "Android's GPU state is too large to save (600 MB, at most 537 MB): close some apps, then try again");
	assert.equal(saveDataTooBig(1.2e9, 2 ** 30), "the phone's data is too large to save (1.2 GB, at most 1.1 GB): remove some apps or files, then try again");
	assert.equal(COPY_FALLBACK, "If your copy did not download, take it here:");
});

test("Load from file's hint, the screen-change question and the tiles' hover help", () => {
	assert.equal(LOAD_FILE_HINT, "Have a downloaded phone? Open its .wasmdroid file, or drop it on this page.");
	assert.equal(screenAsk("1440p"), "Switch to 1440p?");
	assert.equal(screenNote("1440p", false), "Android restarts from its home screen at 1440p. Changes you did not save are gone.");
	const saved = screenNote("1080p", true);
	assert.equal(saved, "Android restarts from its home screen at 1080p. Changes you did not save are gone. Your saved phone stays in this browser.");
	assert.ok(!saved.includes("offers your saved phone again") && !screenNote("1440p", false).includes("offers your saved phone again"));
	assert.equal(SAVE_PHONE_TIP, "Saves this phone in this browser, with its apps and files. Next time you open wasmdroid, Continue picks up here.");
	assert.equal(DOWNLOAD_TIP, "Saves this phone, then downloads it as a .wasmdroid file. Open it later with Load from file, here or in another browser. It holds your logins: keep it private.");
	assert.equal(INSTALL_APK_TIP, "Installs one app file: an .apk built for 64-bit ARM (arm64-v8a) or with no native code, or an app bundle (.apks, .xapk or .apkm). Pick a file, or drop it anywhere on the page.");
});

test("the theme switch is called Theme", () => {
	assert.equal(THEME_LABEL, "Theme");
});

/** v9's entry: the new phone image. */
const V9_NEWS = "A new phone image: less to download before Start and when you switch CPUs or screen size, and a lighter phone when idle. Phones saved before it continue on v7: the page offers it.";
/** v10's entry: the Android switch. */
const V10_NEWS = "Choose your Android, 16 or 17, before Start. Each version starts from its own saved phone and keeps its own data, and a shared phone or a downloaded phone file opens on its own version.";

/** v10.1's entry: Android 15, the ocean night wallpaper, the state dot and the progress of the saves. */
const V10_1_NEWS = [
	"Android 15 joins 16 and 17. Choose it before Start.",
	"Android 17's dark look has a new wallpaper, ocean night.",
	"A dot at the phone's top left shows when Android is starting, still getting the rest in the background, or fully ready.",
	"Install APK, Save my phone and Save and switch show their progress, and Save and switch gets the other version ready while it saves.",
];

/** v11's entry: Debug, adb, IDs of its own, several phones and Saved phones. */
const V11_NEWS = [
	"Debug, beside Terminal: your app's crashes as they happen, a live log of one app, and the phone's screen, language, time zone, location and network speed.",
	"adb and Android Studio: turn on Allow adb, run your own relay, then adb connect 127.0.0.1:15555 on this computer (127.0.0.1:15557 for the phone in a second tab).",
	"Download status, in Debug: the phone's setup, your app's crashes and its recent log in one file, to set up the same case again.",
	"Every new phone gets IDs of its own: its Android ID and the IDs its apps make are no longer the same for every visitor.",
	"Several phones: open wasmdroid in another tab, or New phone in a new tab in More, for another phone, also of the same Android version. The phones in this browser see each other on a local network (10.0.2.15, 10.0.2.16, \u2026) for LAN games and nearby search.",
	"Every phone has a name, such as hallowing-woods-23, and saves on its own. Change the name when you save.",
	"Saved phones, from the phone's name, from More or before Start: every phone saved in this browser, when it was saved and its setup. Open, rename, download or delete them there.",
	"Phones saved on v10 continue on v10: the page offers it.",
];

/** v11.1's entry: the phone gate refuses only iOS, and the no-WebGL2 text. */
const V11_1_NEWS = [
	"Touch-only Linux devices: the page no longer takes them for an iPhone or iPad.",
	"No WebGL2: when the browser gives pages none, the page names the setting that may be off.",
];

/** v12's entry: the AI's own phone, the small sizes and the lite phone. */
const V12_NEWS = [
	"AI, beside Debug: turn on Let an AI use this phone, give the AI the link, and it drives the phone once you accept it. Stop or a touch of yours takes the phone back at once.",
	"The AI can open phones of its own, with a relay on your computer: lite Android 17 phones by default.",
	"Smaller phones: 720p and 480p, on Android 15, 16 and 17, lighter to run: about 4 % and 7 % less memory than 1080p.",
	"A lite Android 17: 1.5 GB for Android, 480p and 4 CPUs. It runs your apps, microG and Aurora Store too.",
	"Android 17 phones saved on v11 continue on v11: the page offers it.",
];

/** v13's entry: the new page. */
const V13_NEWS = [
	"A new page, laid out as a workbench: the phone stays in the middle, a strip of panels runs down the left and a status bar along the bottom.",
	"Panels: Phones, Files, Debug, AI, Internet and Settings open beside the phone. Logcat, Crashes, Terminal, AI steps and Transfers open under it.",
	"Command list: press ⌘K (Ctrl+K on Windows and Linux) to find a panel or an action and run it.",
	"Phone layout: on a phone, a tab bar at the bottom, and each panel opens as a sheet over the screen.",
	"Phones saved on v12 continue here with one press.",
];

/** v13.1's entry: the page's patch. */
const V13_1_NEWS = [
	"Panels: on a wide screen, drag the edge of the side or bottom panel to make it wider or taller. Or select the edge, for example with Tab, then use the arrow keys. This browser keeps the size, and Reset panel sizes in the command list puts it back.",
	"This phone: its controls are now a list of rows.",
	"On a wide screen, Settings is now right under Internet in the strip on the left.",
	"Install APK is larger and has a download sign. Once Android runs, it is right beside What's new at the top on a wide screen, and the icon at the top right on a phone.",
];

test("WHATS_NEW: v13.1's entry is first, v13's second, v12's third, v11.1's fourth, v11's fifth, v10.1's sixth, v10's seventh; only a release and its patch may share a day", () => {
	assert.deepEqual(WHATS_NEW[0], { date: "2027-01-01", version: "v13.1", lines: V13_1_NEWS });
	assert.deepEqual(WHATS_NEW[1], { date: "2026-12-31", version: "v13", lines: V13_NEWS });
	assert.deepEqual(WHATS_NEW[2], { date: "2026-12-25", version: "v12", lines: V12_NEWS });
	assert.deepEqual(WHATS_NEW[3], { date: "2026-12-21", version: "v11.1", lines: V11_1_NEWS });
	assert.deepEqual(WHATS_NEW[4], { date: "2026-12-21", version: "v11", lines: V11_NEWS });
	assert.deepEqual(WHATS_NEW[5], { date: "2026-12-14", version: "v10.1", lines: V10_1_NEWS });
	assert.deepEqual(WHATS_NEW[6], { date: "2026-12-13", version: "v10", lines: [V10_NEWS] });
	const days = WHATS_NEW.map((e) => `${e.date} ${e.version?.replace(/\.\d+$/, "") ?? ""}`);
	assert.equal(new Set(WHATS_NEW.map((e) => e.date)).size, new Set(days).size, "two releases never share a day");
	assert.equal(new Set(WHATS_NEW.map((e) => e.version ?? e.date)).size, WHATS_NEW.length, "each card has a key of its own");
	assert.equal(WHATS_NEW.filter((e) => e.lines.includes(V10_NEWS)).length, 1);
});

test("WHATS_NEW: the newest entry is this release's or a page-only patch of it (v11.1 keeps v11's phones), each version names one entry, newest first; Earlier holds the entries without one", () => {
	assert.equal(WHATS_NEW[0]!.version?.replace(/\.\d+$/, ""), RELEASE);
	const versions = WHATS_NEW.flatMap((e) => (e.version ? [e.version] : []));
	assert.deepEqual(versions, ["v13.1", "v13", "v12", "v11.1", "v11", "v10.1", "v10", "v9"]);
	assert.equal(new Set(versions).size, versions.length, "no version twice");
	for (const v of versions) assert.match(v, /^v\d+(\.\d+)?$/);
	// The entries with a version come first; the days before v9 have none.
	const last = WHATS_NEW.findLastIndex((e) => e.version);
	assert.ok(WHATS_NEW.slice(0, last + 1).every((e) => e.version));
	assert.deepEqual(splitNews(WHATS_NEW).earlier.map((e) => e.date), ["2026-12-11", "2026-12-10", "2026-12-09", "2026-12-08", "2026-12-07", "2026-12-06"]);
	assert.deepEqual([NEWS_NEW_TAG, NEWS_EARLIER, newsSignLabel("v13.1")], ["NEW", "Earlier", "What's new: new version v13.1"]);
});

test("WHATS_NEW: the exact entries, newest first", () => {
	assert.deepEqual(WHATS_NEW, [
		{ date: "2027-01-01", version: "v13.1", lines: V13_1_NEWS },
		{ date: "2026-12-31", version: "v13", lines: V13_NEWS },
		{ date: "2026-12-25", version: "v12", lines: V12_NEWS },
		{ date: "2026-12-21", version: "v11.1", lines: V11_1_NEWS },
		{ date: "2026-12-21", version: "v11", lines: V11_NEWS },
		{ date: "2026-12-14", version: "v10.1", lines: V10_1_NEWS },
		{ date: "2026-12-13", version: "v10", lines: [V10_NEWS] },
		{ date: "2026-12-12", version: "v9", lines: [V9_NEWS] },
		{ date: "2026-12-11", lines: [
			"Files in and out of the phone: Add files sends your files into its Download folder, and Get files saves the phone's files to your computer.",
			"A private relay: the phone's internet can go through a relay you run, on your computer or your server, with no speed cap. Choose it under Internet in the settings.",
			"Internet in the settings and in About says what wasmdroid's relay sees: it passes your encrypted connections on and keeps no record of them.",
			"Lighter when idle: less CPU, and animations twice as fast.",
			"The first switch between light and dark is faster.",
			"A root terminal into your phone (Terminal, beside the phone).",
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
	]);
	assert.equal(hasNews(() => "2026-12-10", WHATS_NEW[0]!.date), true, "the sign shows for a visitor who read the 2026-12-10 entry");
	const dates = WHATS_NEW.map((e) => e.date);
	assert.deepEqual(dates, [...dates].sort().reverse());
	assert.equal(new Set(WHATS_NEW.map((e) => e.version ?? e.date)).size, WHATS_NEW.length);
	for (const e of WHATS_NEW) {
		assert.match(e.date, /^\d{4}-\d{2}-\d{2}$/);
		assert.equal(new Date(e.date + "T00:00:00Z").toISOString().slice(0, 10), e.date);
		assert.ok(e.lines.length > 0);
		for (const l of e.lines) assert.match(l, /\S/);
	}
	assert.deepEqual([NEWS_LABEL, NEWS_NEW_LABEL, NEWS_TITLE, NEWS_LEAD],
		["What's new", "What's new, with news you have not read", "What's new", "What changed on wasmdroid.dev, newest first."]);
});

test("terminal: the design's copy, word for word", () => {
	assert.equal(TERM_NOTE, "Root shell in your phone. Commands can break it; Restart Android brings back your last save, or a fresh phone.");
	assert.equal(TERM_NEWS, "A root terminal into your phone (Terminal, beside the phone).");
	assert.equal(termPrompt("/"), "root@wasmdroid:/ #");
	assert.equal(TERM_PS1, "root@wasmdroid:${PWD:-?} # ");
	assert.equal(termFailed("no user 0"), "Could not start a root shell: no user 0");
});

test("termEndText: each end in its words, saying only what happened, with no claim about what a save holds", () => {
	assert.equal(termEndText({ kind: "save" }), "The shell ended before the save.");
	assert.equal(termEndText({ kind: "share" }), "The shell ended before the share.");
	assert.equal(termEndText({ kind: "off" }), "The phone is off, and the shell with it.");
	assert.equal(termEndText({ kind: "layout" }), "The shell ended when the layout changed.");
	assert.equal(termEndText({ kind: "stop" }), "Stop ended the shell.");
	assert.equal(termEndText({ kind: "exit", code: 0 }), "The shell exited.");
	assert.equal(termEndText({ kind: "exit", code: 3 }), "The shell exited with status 3.");
	assert.equal(termEndText({ kind: "signal", signal: 9 }), "The shell was killed by signal 9.");
	assert.equal(termEndText({ kind: "lost" }), "The phone's terminal server closed the shell. If New shell does not start, Restart Android.");
});

test("the terminal's sheet and panel take their visible words from here: Close is CLOSE_LABEL", () => {
	const src = (f: string) => readFileSync(new URL(`../src/components/android/${f}`, import.meta.url), "utf8");
	for (const f of ["TermSheet.tsx", "TermPanel.tsx"]) {
		assert.ok(src(f).includes("{CLOSE_LABEL}"), f);
		assert.ok(!/>\s*Close\s*</.test(src(f)), `${f}: no literal Close`);
	}
});

test("the line console's input is editable while the shell opens (a phone's keyboard rises on the first tap); Enter waits for the shell", () => {
	const sheet = readFileSync(new URL("../src/components/android/TermSheet.tsx", import.meta.url), "utf8");
	assert.ok(sheet.includes('id="term-input"'));
	assert.ok(!/readOnly/.test(sheet), "never read-only");
	assert.ok(sheet.includes("if (termApi()?.run(el.value)) el.value = \"\";"), "run() refuses until the shell is open; the typed line stays");
});

test("the key bar's labels and names", () => {
	assert.deepEqual(TERM_KEY_LABELS, { esc: "Esc", tab: "Tab", ctrl: "Ctrl", "^c": "^C", left: "←", up: "↑", down: "↓", right: "→", "|": "|", "/": "/", "-": "-", "~": "~" });
	assert.deepEqual(TERM_KEY_NAMES, { "^c": "Ctrl-C", left: "Left", up: "Up", down: "Down", right: "Right" });
});

test("About's text matches the image's apps and what a reload keeps", () => {
	const src = readFileSync(new URL("../src/components/android/AboutSheet.tsx", import.meta.url), "utf8");
	for (const want of [
		"Six open-source apps from F-Droid come with it, and microG, which stands in for Google Play services.",
		"Each app's name links to its F-Droid page, which links its source; microG's line links its source.",
		"An app you install stays only if you save your phone (Save my phone); otherwise it is gone when you reload the page.",
		"com.aurora.store",
		"github.com/microg/GmsCore",
		"Drop an app file (.apk, .apks, .xapk or .apkm) on the phone, or pick one with Install APK. Android installs it and opens it.",
	]) assert.ok(src.includes(want), want);
	assert.ok(!src.includes("Seven open-source apps"));
});

test("the APK picker's accept list names the bundle types", () => {
	const src = readFileSync(new URL("../src/components/android/TopBar.tsx", import.meta.url), "utf8");
	assert.match(src, /accept="\.apk,\.apks,\.xapk,\.apkm,application\/vnd\.android\.package-archive,application\/zip,application\/octet-stream"/);
});

test("saveRoomLost: both sizes, and how to save again", () => {
	assert.equal(saveRoomLost(1_190_164_128, 1024 ** 3),
		"After this install, this phone can no longer be saved: its new data would be about 1.2 GB, and a save holds at most 1.1 GB. Remove the app to save again.");
});

test("Share's texts: each constant is its copy, the functions format as the brief says", () => {
	assert.deepEqual([SHARE_LABEL, SHARE_ASK, SHARE_OK, SHARE_TITLE, SHARE_SAVING, SHARE_LINK_NOTE, COPY_LINK_LABEL, LINK_COPIED, SHARE_JOINED, SEND_LABEL, CLOSE_LABEL, SHARE_VIA_DIRECT],
		["Share", "Share your phone?", "Save and make a link", "Share your phone", "Saving your phone for the share\u2026", "Send this link to the person on your call. It works once, for 10 minutes.", "Copy link", "Link copied.",
			"Someone opened your link.", "Send", "Close", "Straight to their browser."]);
	assert.equal(SHARE_TIP, "Sends a copy of this phone to someone on a call with you. They go on with it in their own browser.");
	assert.equal(SHARE_WARNING, "They get everything in this phone: your accounts, logins, messages and 2FA codes. Some apps may sign one of the two phones out. Each of you sees the other's internet address. Share only with someone you trust.");
	assert.equal(SHARE_COMPARE, "Read these words to them. Press Send only if their screen shows the same words.");
	assert.deepEqual([RECEIVE_TITLE, RECEIVE_JOINING, RECEIVE_COMPARE, RECEIVE_RUNNING_ASK, RECEIVE_RUNNING_NOTE, RECEIVE_NO_SAVE, RECEIVE_OTHER_TAB],
		["Someone is sharing a phone with you", "Connecting to the sender\u2026", "Read these words to the sender. They press Send when their screen shows the same words.", "This ends your running phone. Save it first?",
			"This browser keeps one saved phone, and the shared phone takes its place. To keep yours, download a copy first.", "Don't save",
			"Your phone is running in another tab. Save it there if you want to keep it, close that tab, then press Retry."]);
	assert.deepEqual([SHARE_RUNS, SHARE_HOLDS, SHARE_SAVED_CHANGED],
		["a share is sending your phone; try again when it is done", "A share runs. Restart and a reload wait until it is done or cancelled.", "The share stopped: the saved phone changed before it was sent. Press Share to try again."]);
	assert.equal(SHARE_ABOUT, "Share sends your phone straight from your browser to theirs, encrypted. wasmdroid keeps nothing of it.");
	assert.equal(shareLeft(581000), "Waiting for them to open it \u00b7 9:41 left");
	assert.equal(shareLeft(9000), "Waiting for them to open it \u00b7 0:09 left");
	assert.equal(shareLeft(-5), "Waiting for them to open it \u00b7 0:00 left");
	assert.equal(shareProgress(210e6, 440e6), "Sending your phone: 210 of 440 MB");
	assert.equal(receiveProgress(210e6, 440e6), "Receiving the phone: 210 of 440 MB");
	assert.equal(durText(48000), "48 s");
	assert.equal(durText(151000), "2 min 31 s");
	assert.equal(shareSentText(440e6, 151000), "Sent 440 MB in 2 min 31 s. They now have their own copy of your phone.");
	assert.equal(checkWordsText(["maple", "river"]), "maple \u00b7 river");
	assert.equal(receiveNoRoom(100e6, 330e6), "this browser keeps too little for it (100 MB free, 330 MB needed)");
});

test("Share is beta for now: its badge says Beta, its hint says to expect bugs", () => {
	assert.equal(SHARE_BETA_LABEL, "Beta");
	assert.equal(SHARE_BETA_HINT, "Experimental: Share is still a work in progress, so expect some bugs.");
});

test("shareEndText: every reason, on each side where it differs", () => {
	const noPath = "Your browsers could not connect directly. Some networks block it, such as phone networks, offices and hotels.";
	const gone = "The share stopped: the link no longer works. Make a new link to try again.";
	const rows: Array<[Side, EndWhy, string | undefined, string]> = [
		["send", "expired", undefined, "No one opened your link within 10 minutes. Make a new link to try again."],
		["get", "expired", undefined, "The link expired before the sender pressed Send. Ask them for a new link."],
		["send", "cancelled", undefined, "They cancelled the share."],
		["get", "cancelled", undefined, "The sender cancelled the share."],
		["send", "refused", "this device's GPU cannot run it.", "They cannot run this phone: this device's GPU cannot run it."],
		["send", "refused", "no room", "They cannot run this phone: no room."],
		["get", "refused", "this device's GPU cannot run it.", "This browser cannot run the shared phone: this device's GPU cannot run it. Nothing was received."],
		["send", "stalled", undefined, "The share stopped: nothing came through for too long. Make a new link to try again."],
		["get", "stalled", undefined, "The share stopped: nothing came through for too long. Make a new link to try again."],
		["send", "too-long", undefined, "The share took over three hours and was stopped."],
		["get", "too-long", undefined, "The share took over three hours and was stopped."],
		["send", "unverified", undefined, "The share stopped: the connection could not be verified. Make a new link to try again."],
		["get", "unverified", undefined, "The share stopped: the connection could not be verified. Make a new link to try again."],
		["send", "broken", undefined, "The share stopped: the two pages did not agree. Make a new link to try again."],
		["get", "broken", undefined, "The share stopped: the two pages did not agree. Make a new link to try again."],
		["send", "no-path", undefined, `${noPath} Download a copy and send them the file instead.`],
		["get", "no-path", undefined, `${noPath} Ask the sender for a downloaded copy instead.`],
		["send", "gone", undefined, gone],
		["get", "gone", undefined, "This link has expired or was used already. Ask the sender for a new link."],
		["send", "taken", undefined, gone],
		["get", "taken", undefined, "Someone else opened this link first. Tell the sender, and ask for a new link."],
		["send", "unreachable", undefined, "Could not reach wasmdroid's share service. Check your connection, then make a new link."],
		["get", "unreachable", undefined, "Could not reach wasmdroid's share service. Check your connection, then open the link again."],
		["send", "used", undefined, gone],
		["get", "used", undefined, "This link was used already. Ask for a new one."],
		// The receiver's own words about its browser, on the sender's side.
		["send", "refused", receiveNoRoom(100e6, 330e6), "They cannot run this phone: their browser keeps too little for it (100 MB free, 330 MB needed)."],
		["get", "refused", receiveNoRoom(100e6, 330e6), "This browser cannot run the shared phone: this browser keeps too little for it (100 MB free, 330 MB needed). Nothing was received."],
	];
	for (const [side, why, note, want] of rows) assert.equal(shareEndText(side, why, note), want, `${side} ${why}`);
	// The link expired after someone opened it: Send was the step not taken.
	assert.equal(shareEndText("send", "expired", undefined, true), "The link expired: Send was not pressed within 10 minutes.");
	assert.equal(shareEndText("send", "expired", undefined, false), rows[0]![3]);
	assert.equal(shareEndText("get", "expired", undefined, true), rows[1]![3]);
	assert.equal(RECEIVE_WAITS, "A phone is loading into this browser. Open the link again when it is done.");
});

test("Share's cards and the page that mounts them: ids, copy constants and places", () => {
	const src = (f: string) => readFileSync(new URL(`../src/components/android/${f}`, import.meta.url), "utf8");
	const cards = src("ShareCards.tsx");
	for (const id of ["share-card", "share-ask", "share-link", "share-copy", "share-send", "share-cancel", "share-close", "share-download", "receive-card", "receive-running", "receive-cancel", "receive-download", "receive-nosave", "receive-cancel-ask", "cc-words"])
		assert.ok(cards.includes(id), id);
	assert.ok(cards.includes("DOWNLOAD_FIRST"));
	// No relay: the sending and received cards say the phone goes straight to their browser.
	assert.ok(!cards.includes("RELAY") && cards.split("SHARE_VIA_DIRECT").length === 4, "SHARE_VIA_DIRECT imported and on both cards");
	// Cancel on the joined card; the running-phone question's buttons are android.ts's alone (Esc stays the Dialog's).
	const joined = cards.slice(cards.indexOf('share.stage === "joined"'), cards.indexOf('share.stage === "words"'));
	assert.ok(joined.includes('id="share-cancel"') && joined.includes("CANCEL_LABEL"), "Cancel on the joined card");
	assert.ok(!/onClick=\{\(\) => answerReceiveRunning/.test(cards), "no onClick of the running-phone question");
	assert.ok(cards.includes("onCancel={() => answerReceiveRunning(null)}"));
	const pop = src("ThisPhone.tsx");
	for (const want of ['id="row-share"', "SHARE_TIP", "SHARE_LABEL"]) assert.ok(pop.includes(want), want);
	assert.ok(pop.indexOf("<ShareCard />") >= 0 && pop.indexOf("<ShareCard />") < pop.indexOf("<SaveCard />"));
	const col = src("PhonesPanel.tsx");
	assert.ok(col.indexOf("<ReceiveCard />") >= 0 && col.indexOf("<ReceiveCard />") < col.indexOf("<WelcomeCard />"));
	const page = src("Page.tsx");
	assert.ok(page.includes("<ShareQuestion />") && page.includes("<ReceiveRunningQuestion />"));
	assert.ok(src("StartBlock.tsx").includes("disabled={!ready || loading || receiving}"));
	assert.ok(src("AboutSheet.tsx").includes("SHARE_ABOUT"));
	assert.ok(src("SaveCards.tsx").includes("if (share) return null;"));
});

test("android.ts wires Share and the receive: the sessions, the questions, the secret taken first and kept only across its own reload", () => {
	const src = readFileSync(new URL("../src/android.ts", import.meta.url), "utf8");
	for (const want of ['"hashchange"', "shareSend(", "shareReceive(", '"row-share"', "await askShare()", "answerReceiveRunning(", "RECEIVE_OTHER_TAB", "fitsHere(", "offerLoaded("])
		assert.ok(src.includes(want), want);
	// No TURN relay for Share: no ?relay= parameter, no relay=1, no ICE transport policy (the Wisp relay is another thing).
	assert.ok(!/q\.get\(["'`]relay["'`]\)|relay=1|iceTransportPolicy/.test(src), "no ?relay=1, no TURN relay option for Share");
	const take = src.indexOf("takeShareSecret(globalThis)");
	assert.ok(take >= 0 && take < src.indexOf("async function main("), "the secret is taken at the module's evaluation, before main()");
	assert.ok(!src.includes("__wasmdroidTakeShare") && !src.includes("SHARE_GET_KEY"), "share-key.ts and android.html's first script name them; android.ts does not");
	const lines = src.split("\n");
	const keeps = lines.flatMap((l, i) => (l.includes("keepForReload(") ? [i] : []));
	assert.ok(keeps.length > 0);
	for (const i of keeps) {
		const rest = lines[i]!.slice(lines[i]!.indexOf("keepForReload("));
		assert.ok(rest.includes("location.reload()") || lines[i + 1]!.includes("location.reload()"), `line ${i + 1}: keepForReload right before location.reload()`);
	}
	// The share is its own saved-phone task after the save's, never one inside the other.
	assert.ok(src.includes("phone.withLock(() => sendSaved("));
	assert.equal(src.split("sendSaved(").length - 1, 2, "its definition and that call");
	assert.ok(src.includes("function sendSaved("));
	const run = src.indexOf("const run = async", src.indexOf("function phoneSaves("));
	const fin = src.indexOf("} finally {", run);
	assert.ok(run >= 0 && fin > run && src.indexOf("await share?.()", run) > fin, "the share is awaited after the save's finally");
	// Off and Stop wait only for writes to the saved phone, never for a share; closing the tab asks for both.
	assert.match(src, /if \(!writesSaved\(\)\) \{\s*void vm\.stop\(/);
	assert.ok(src.includes("if (!writesSaved() && !shareRuns()) return;"));
	// A CPU change waits for a share as for a save.
	assert.ok(src.includes("cpusBusy(phoneSaving ? \"running\" : saveState(), apk.installing(), shareRuns(), files.transferring())"));
	// A link opened in the tab: refused while a phone loads or is received (its secret dropped); after the phone
	// ended, a reload with it; where a phone runs, the question, again after a refused save.
	const hash = src.slice(src.indexOf('addEventListener("hashchange"'));
	const busy = hash.indexOf("RECEIVE_WAITS"), kept = hash.indexOf("shareSecret = secret");
	assert.ok(busy > 0 && kept > busy && hash.slice(0, busy).includes("receiveRuns") && hash.slice(0, busy).includes(".loading"), "refused before the secret is kept");
	const ended = hash.indexOf(".ended) return reloadKeepingShare()");
	assert.ok(ended > kept && ended < hash.indexOf("receiveWhileRunning(secret)"), "an ended phone reloads with the link, no question");
	const ask = src.slice(src.indexOf("async function receiveWhileRunning("), src.indexOf('addEventListener("hashchange"'));
	assert.ok(ask.includes("for (;;)") && ask.includes("SAVE_NOT_HOME") && !/!== "saved"\) return/.test(ask), "a refused save asks again, the link kept");
	// A receive asks nothing: it adds a new phone, whose lock is let go after the receive's end unless the tab took it.
	const recv = src.slice(src.indexOf("function startReceive("), src.indexOf("function reloadKeepingShare("));
	assert.ok(recv.includes("replace: async () => true,"));
	assert.ok(recv.lastIndexOf("claim.drop()") > recv.indexOf("await r.done"), "the new phone's lock let go after the receive's end");
	// The expired text knows whether someone opened the link.
	assert.ok(src.includes('shareEndText("send", r.why, r.note, joined)'));
});

import { FILES_ABOUT, FILES_ENDED, FILES_KEEP, FILES_NOT_READY, FILES_RUN, FILES_SHORT, FOLDER_REFUSED, fileAge, fileSizeText, filesFailed, filesNoRoom, hudText, olderNotListed, portalSending, roomFree, saveFailed, sendingTile, tooBigText, zipCut } from "../src/wasmdroid-text.ts";

test("files: the files portal's copy, word for word", () => {
	assert.deepEqual(hudText({ kind: "in", names: ["trip-notes.pdf"] }), { title: "◇ TRANSFER COMPLETE ◇", line: "trip-notes.pdf → DOWNLOADS", tap: true, tone: "ok" });
	assert.equal(hudText({ kind: "in", names: ["a", "b", "c"] }).line, "3 FILES → DOWNLOADS");
	assert.deepEqual(hudText({ kind: "out", name: "photo.jpg" }), { title: "◇ TRANSFER COMPLETE ◇", line: "photo.jpg → YOUR COMPUTER", tap: false, tone: "ok" });
	// A zip a limit cut: the newest N of M, in the warning tone.
	assert.deepEqual(hudText({ kind: "out", name: "phone-Download.zip", cut: { n: 65534, of: 70000 } }), { title: "◇ TRANSFER COMPLETE ◇", line: "THE NEWEST 65534 OF 70000 FILES → YOUR COMPUTER", tap: false, tone: "warn" });
	assert.equal(zipCut(65534, 70000), "the newest 65534 of 70000 files");
	assert.deepEqual(hudText({ kind: "cancelled", k: 1, n: 3 }), { title: "◇ TRANSFER CANCELLED ◇", line: "1 OF 3 FILES IN DOWNLOADS", tap: false, tone: "ok" });
	assert.deepEqual(hudText({ kind: "failed", short: FILES_SHORT.room }), { title: "◇ TRANSFER FAILED ◇", line: "NOT ENOUGH ROOM IN THE PHONE", tap: false, tone: "warn" });
	assert.deepEqual(portalSending(2, 3, "holiday.mp4", 61, 100), ["SENDING 2 OF 3", "holiday.mp4 · 61%"]);
	assert.equal(sendingTile(61, 100), "Sending 61%");
	assert.equal(sendingTile(999, 1000), "Sending 99%", "100 only once every byte is in");
	assert.equal(filesNoRoom(2.1e9, 3.4e9), "The phone has room for 2.1 GB. These files need 3.4 GB.");
	assert.equal(FOLDER_REFUSED, "Folders cannot go in yet. Send the files inside it.");
	assert.equal(tooBigText(1.5e9), "Too big to save from the page: 1.5 GB. One save can be up to 1 GB.");
	assert.equal(FILES_KEEP, "Files you add stay only if you save your phone.");
	assert.equal(roomFree(2.1e9), "Room in the phone: 2.1 GB free");
	assert.equal(olderNotListed(1), "1 older file is not listed.");
	assert.equal(olderNotListed(140), "140 older files are not listed.");
});
test("files: failures and the refusals' words", () => {
	assert.equal(filesFailed("no progress from the phone", 2, 5), "2 of 5 files went into Download, then the transfer stopped: no progress from the phone");
	assert.equal(filesFailed("x", 0, 5), "The files did not go in: x");
	assert.equal(saveFailed("a.pdf", "gone"), "Could not save a.pdf: gone");
	assert.equal(FILES_RUN, "a file transfer runs; try again when it is done");
	assert.match(FILES_NOT_READY, /^Android is not ready yet/);
	assert.match(FILES_ENDED, /reload the page to send files$/);
	assert.equal(FILES_ABOUT.length, 3);
	// About's Files: dropped on Add to Download over the phone, or Add files in Files (the portal no longer takes files).
	assert.equal(FILES_ABOUT[0], "Add files sends files from your computer into the phone's Download folder, where its apps find them: drag them onto the phone and drop them on Add to Download, or press Add files in Files.");
	assert.match(FILES_ABOUT[1]!, /^Files lists /);
	assert.equal(FILES_ABOUT[2], FILES_KEEP);
});
test("fileSizeText: B, KB, MB with one decimal, GB with one decimal", () => {
	for (const [n, t] of [[0, "0 B"], [512, "512 B"], [1500, "2 KB"], [2_100_000, "2.1 MB"], [6_000_000, "6.0 MB"], [999_960_000, "1.0 GB"], [2_100_000_000, "2.1 GB"]] as const) assert.equal(fileSizeText(n), t);
});
test("fileAge: just now, minutes, today's time, then savedWhen's words", () => {
	const at = new Date(2026, 11, 10, 14, 2, 0);
	const ago = (s: number) => fileAge(new Date(at.getTime() - s * 1000), at);
	assert.equal(ago(20), "just now");
	assert.equal(ago(61), "1 min ago");
	assert.equal(ago(59 * 60), "59 min ago");
	assert.equal(ago(3 * 3600), "today 11:02");
	assert.equal(ago(24 * 3600), "yesterday 14:02");
	assert.equal(ago(5 * 86400), "on 5 Dec 14:02");
});
test("saveRoomLost: the files' words, and no Remove sentence", () => {
	assert.equal(saveRoomLost(1.3e9, 1.2e9, false, "these files"), "After these files, this phone can no longer be saved: its new data would be about 1.3 GB, and a save holds at most 1.2 GB.");
	assert.match(saveRoomLost(1.3e9, 1.2e9), /^After this install, .* Remove the app to save again\.$/, "the install's text as before");
});

test("FILES_CANCEL_HINT: the sending portal's hint", () => {
	assert.equal(FILES_CANCEL_HINT, "Click to cancel");
});

test("a local build's words: its internet, and no human check", () => {
	assert.equal(localInternetText("127.0.0.1:8497"), "The phone's internet goes through your own connection: the relay at 127.0.0.1:8497 runs on this computer, with no speed cap.");
	assert.deepEqual(internetLines({ kind: "local", host: "127.0.0.1:8497" }), [localInternetText("127.0.0.1:8497")]);
	assert.equal(checkingText(true), "Getting ready…");
	assert.equal(checkingText(false), "Checking you're human…");
	assert.equal(circleWords({ kind: "checking" }, now).title, "Checking you're human…");
	const about = readFileSync(new URL("../src/components/android/AboutSheet.tsx", import.meta.url), "utf8");
	assert.match(about, /internetLines\(use\)/);
	assert.match(about, /useAndroidUi\(relayUseOf\)/);
	assert.ok(!about.includes("aboutInternet"), "the old equality-checked paragraph is gone");
	assert.match(about, /!LOCAL_RUN && <p>\{SHARE_ABOUT\}<\/p>/);
	const pop = readFileSync(new URL("../src/components/android/ThisPhone.tsx", import.meta.url), "utf8");
	assert.match(pop, /\{!LOCAL_RUN && \(\s*<button id="row-share"/);
	const page = readFileSync(new URL("../src/android.ts", import.meta.url), "utf8");
	assert.match(page, /sessionTokens\(LOCAL_RUN, \(\) => captchaIn\(/);
	assert.equal(page.match(/captchaIn\(/g)?.length, 1, "the human check is made only through sessionTokens");
	assert.match(page, /if \(!LOCAL_RUN\) \$<HTMLButtonElement>\("row-share"\)\.onclick/, "a local page has no Share button to wire");
});

test("the relay's words are the copy's", () => {
	assert.deepEqual(
		[RELAY_LABEL, RELAY_OURS, RELAY_OWN, RELAY_SERVER_NAME, RELAY_URL_LABEL, RELAY_PLACEHOLDER, RELAY_USE, RELAY_PENDING, RELAY_HOWTO_LINK, USE_OURS_LABEL, RELAY_HOWTO_TITLE],
		["Internet", "wasmdroid's relay", "Your relay", "Your server", "Your server's address", "wss://relay.example.com/", "Use", "Restart Android to use this relay.", "How to run a private relay", "Use wasmdroid's relay", "Run a private relay"],
	);
	// The three cards' tags and lines, and the pending banner.
	assert.deepEqual(
		[RELAY_OURS_TAG, RELAY_OURS_LINE, RELAY_OWN_TAG, RELAY_OWN_LINE, RELAY_SERVER_LINE, RELAY_ALLOW_LOCAL, RELAY_LATER],
		["Finland", "web ports · 3 MB/s · no UDP", "this computer", "no cap · UDP · adb", "wss://… behind HTTPS", "Allow local network access when your browser asks.", "Later"],
	);
	// The route line's stops, the back link's words, and the status bar's relay by the same names as the cards.
	assert.deepEqual([ROUTE_LABEL, ROUTE_PHONE, ROUTE_WISP, ROUTE_INTERNET], ["Where the phone's internet goes", "phone", "Wisp", "internet"]);
	assert.deepEqual(NET_BACK, { about: "Back to About", debug: "Back to Debug" });
	assert.deepEqual([statusRelay({ kind: "ours" }), statusRelay({ kind: "own", url: "ws://127.0.0.1:6001/", host: "127.0.0.1:6001", loopback: true, typed: true }),
		statusRelay({ kind: "own", url: "wss://relay.example.com/", host: "relay.example.com", loopback: false, typed: true }), statusRelay({ kind: "local", host: "127.0.0.1:8497" }), statusRelay({ kind: "none" })],
	["relay · Finland", "your relay · this computer", "your server", "relay · this computer", "no internet"]);
	assert.deepEqual((["ours", "relay", "server"] as const).map(relaySwitchTitle),
		["Restart Android to switch to wasmdroid's relay", "Restart Android to switch to your relay", "Restart Android to switch to your server"]);
	assert.equal(RELAY_TRUST_NOTE, "Your sign-ins are encrypted from the phone to the site. Our relay in Finland passes them on but cannot read them, and it keeps no record of your address or the sites the phone visits. Sites see the relay's address, not yours.");
	assert.equal(RELAY_CAUTIOUS, "Extra cautious? Run a private relay with one script.");
	assert.equal(ownRelayNote("relay.example.com"), "The phone's internet goes through your private relay at relay.example.com.");
	assert.equal(relayDownText("127.0.0.1:6001", true), "Your relay at 127.0.0.1:6001 does not answer. Check that it runs, and if Chrome asks, allow this page to reach devices on your local network.");
	assert.equal(relayDownText("relay.example.com", false), "Your relay at relay.example.com does not answer.");
	// The local relay's address and what it prints (pinned against the program and scripts in the wasmdroid repo's
	// relay/ by its scripts.test.mjs).
	assert.equal(RELAY_LOCAL, "ws://127.0.0.1:6001/");
	assert.deepEqual(RELAY_SCRIPT_SAYS, [
		"Your relay runs on this computer.",
		"Open this link to use it: https://wasmdroid.dev/?wisp=ws://127.0.0.1:6001/",
		"Chrome may ask to let wasmdroid reach devices on your local network: allow it. Press Ctrl+C to stop the relay.",
	]);
});

test("the relay guide: its words, exactly, and the test site's host in its commands", () => {
	assert.equal(RELAY_GUIDE_LEAD, "The phone's internet then goes through your computer, not through our relay in Finland. Your own connection is the only speed limit.");
	assert.deepEqual(RELAY_OS_LABEL, { unix: "macOS or Linux", windows: "Windows" });
	assert.deepEqual([RELAY_COPY, RELAY_COPIED], ["Copy", "Copied"]);
	assert.deepEqual([RELAY_STEP_TERMINAL, RELAY_STEP_RUN, RELAY_STEP_USE, RELAY_STEP_CHECK], ["Open a terminal", "Run this command", "Ran the command? Leave the rest to us", "Check that it works"]);
	assert.deepEqual(RELAY_TERMINAL, {
		unix: "On a Mac, open Terminal (in Applications, then Utilities). On Linux, open your terminal.",
		windows: "Open PowerShell: press the Windows key, type PowerShell and press Enter.",
	});
	assert.equal(RELAY_RUN_NOTE, "It downloads a small open-source Wisp server into a folder of its own, checks its SHA-256 and starts it. Nothing else to install. To read the script first, open");
	assert.deepEqual([RELAY_USE_MINE, RELAY_IN_USE], ["Use my relay", "Your relay is in use."]);
	assert.equal(RELAY_USE_NOTE, "This chooses your relay, ws://127.0.0.1:6001/, and restarts Android with it; while a phone runs, it asks first. When your browser asks to let this page reach devices on your local network, allow it.");
	assert.equal(RELAY_CHECK, "After the restart, the route at the top says your relay. Open a website in the phone.");
	assert.equal(RELAY_STOP, "To stop the relay, press Ctrl+C in the terminal. Your relay stays chosen for later visits: start it before each visit, or choose wasmdroid's relay under Internet.");
	// A local build's relay is the build's own: nothing on its page chose it, and there are no cards to choose another.
	assert.equal(RELAY_STOP_LOCAL, "To stop the relay, press Ctrl+C in the terminal. The phone's internet stops with it: start it before each visit.");
	assert.equal(RELAY_HAND_TITLE, "Do it by hand");
	// The script's own address is Your relay's (Use my relay chooses it): Your server only for another port.
	assert.deepEqual(RELAY_HAND, [
		"Open the link the script prints:",
		"If you changed the script's port, choose Your server and enter your address (ws://127.0.0.1: and your port). Press Use, then Restart Android.",
	]);
	assert.ok(!RELAY_HAND.some((l) => l.includes(RELAY_LOCAL)));
	assert.equal(RELAY_SERVER_TITLE, "On a phone, or on your own server");
	assert.equal(RELAY_SERVER, "The script runs on computers only. On a phone, use a relay on your own server: run a Wisp server behind HTTPS, then choose Your server and enter its address, such as");
	assert.equal(RELAY_SERVER_EXAMPLE, "wss://relay.example.com/");
	assert.equal(RELAY_SEES_TITLE, "What your relay sees");
	assert.deepEqual(RELAY_SEES, [
		"Which sites the phone connects to, not what it sends: your sign-ins stay encrypted, as with ours.",
		"If it allows UDP, the phone's DNS and QUIC traffic go through it too.",
		"The script's relay listens on this computer only. It refuses connections to this computer and to the private addresses of your network.",
		"It answers wasmdroid's page only: other sites in your browser cannot use it.",
	]);
	// The test site names its own copies of the scripts, and its link.
	assert.equal(relayCommand("unix", "test.wasmdroid.dev"), "curl -fsSL https://test.wasmdroid.dev/relay.sh | sh");
	assert.equal(relayCommand("windows", "test.wasmdroid.dev"), "irm https://test.wasmdroid.dev/relay.ps1 | iex");
	assert.equal(relayScriptUrl("windows", "test.wasmdroid.dev"), "https://test.wasmdroid.dev/relay.ps1");
	assert.equal(relayLink("test.wasmdroid.dev"), "https://test.wasmdroid.dev/?wisp=ws://127.0.0.1:6001/");
});

test("internetLines and relayNote: ours or none, the person's own (typed or a link's), a local build's", () => {
	const ours: RelayUse = { kind: "ours" };
	const none: RelayUse = { kind: "none" };
	const typed: RelayUse = { kind: "own", url: "wss://relay.example.com/", host: "relay.example.com", loopback: false, typed: true };
	const link: RelayUse = { kind: "own", url: "ws://127.0.0.1:6001/", host: "127.0.0.1:6001", loopback: true, typed: false };
	const local: RelayUse = { kind: "local", host: "127.0.0.1:8497" };
	assert.deepEqual(internetLines(ours), [INTERNET_TEXT, RELAY_TRUST_NOTE]);
	assert.deepEqual(internetLines(none), [INTERNET_TEXT, RELAY_TRUST_NOTE]);
	assert.deepEqual(internetLines(typed), ["The phone's internet goes through your private relay at relay.example.com."]);
	assert.deepEqual(internetLines(link), ["The phone's internet goes through your private relay at 127.0.0.1:6001."]);
	assert.deepEqual(internetLines(local), [localInternetText("127.0.0.1:8497")]);
	assert.equal(relayNote(ours), RELAY_TRUST_NOTE);
	assert.equal(relayNote(none), RELAY_TRUST_NOTE);
	assert.equal(relayNote(typed), ownRelayNote("relay.example.com"));
	assert.equal(relayNote(link), ownRelayNote("127.0.0.1:6001"));
	assert.equal(relayNote(local), localInternetText("127.0.0.1:8497"));
});

test("a typed relay's refusals are the copy's (wasmdroid-relay.ts)", () => {
	assert.deepEqual([RELAY_EMPTY, RELAY_NOT_ADDRESS, RELAY_SCHEME, RELAY_NO_LOGIN, RELAY_NO_HASH, RELAY_NEEDS_WSS, RELAY_NOT_KEPT], [
		"Enter your relay's address.",
		"This is not an address. A relay's address starts with ws:// or wss://.",
		"A relay's address starts with ws:// or wss://.",
		"An address with a name and @ before its host cannot be used.",
		"An address with # cannot be used. Remove the # and what follows it.",
		"An address that is not on this computer must start with wss://.",
		"This browser refused to keep the address, so the page cannot use it.",
	]);
});

test("the Internet group, the no-answer notice and About use the relay's copy and rules", () => {
	const src = (n: string) => readFileSync(new URL(`../src/components/android/${n}`, import.meta.url), "utf8");
	const row = src("RelayRow.tsx");
	/** A function's body in `row`, from its head to its closing line. */
	const body = (head: string): string => {
		const at = row.indexOf(head);
		assert.ok(at >= 0, head);
		return row.slice(at, row.indexOf("\n\t};", at));
	};
	for (const c of [
		"RELAY_LABEL", "RELAY_OURS", "RELAY_OURS_TAG", "RELAY_OURS_LINE", "RELAY_OWN", "RELAY_OWN_TAG", "RELAY_OWN_LINE", "RELAY_SERVER_NAME", "RELAY_SERVER_LINE", "RELAY_URL_LABEL",
		"RELAY_PLACEHOLDER", "RELAY_USE", "RELAY_PENDING", "RELAY_ALLOW_LOCAL", "RELAY_LATER", "RESTART_LABEL", "relaySwitchTitle(",
	]) assert.ok(row.includes(c), c);
	for (const c of ["chooseOwnRelay(", "chooseOurRelay(", "uiRelayChosen(", "uiRelayStored(", "relayNote(", "relayUseOf", "readRelay(", "RELAY_KEY", "LOCAL_RUN"]) assert.ok(row.includes(c), c);
	// The group shows what a restart runs, from the store once android.ts read the relay, else the stored choice; a card
	// picked and not stored yet (relayPick) shows over it.
	assert.match(row, /const relay = useAndroidUi\(\(s\) => s\.relay\);/);
	assert.match(row, /const row = relay \? relayRow\(relay\.use, relay\.stored, relay\.at\) : choiceRow\(early\);/);
	assert.match(row, /const card: RelayCard = picked \?\? cardOf\(row\);/);
	// Three cards with radio semantics: a radiogroup named by the group's title, the chosen card the Tab stop, arrows move.
	assert.match(row, /<h3 id="relay-label" className="sr-only">\{RELAY_LABEL\}<\/h3>/);
	assert.match(row, /id="relay" role="radiogroup" aria-labelledby="relay-label"/);
	assert.match(row, /<button ref=\{radio\} id=\{id\} type="button" role="radio" aria-checked=\{on\} tabIndex=\{on \? 0 : -1\} aria-describedby=\{lineId\}/);
	assert.equal(row.match(/onKeyDown=\{arrows\}/g)?.length, 1, "every card's radio");
	assert.deepEqual([...row.matchAll(/<Choice id="([\w-]+)" lineId="[\w-]+" on=\{card === "(\w+)"\}/g)].map((m) => [m[1], m[2]]),
		[["relay-tile-ours", "ours"], ["relay-tile-own", "relay"], ["relay-tile-server", "server"]]);
	const arrows = row.slice(row.indexOf("const STEPS"), row.indexOf("/** A card:"));
	assert.match(arrows, /\{ ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 \}/);
	assert.match(arrows, /e\.preventDefault\(\);[\s\S]*\.focus\(\);/);
	assert.ok(!/chooseOur|pickCard|onClick|click\(\)/.test(arrows), "arrows move the focus only; Space or Enter choose");
	// Your relay's steps between it and Your server; Your server holds the field and Use, hidden while another card shows.
	assert.match(row, /id="relay-tile-own"[^\n]*\n\t+<RelayGuide shown=\{card === "relay"\} local=\{false\} \/>\n\t+<Choice id="relay-tile-server"/);
	assert.match(row, /<div id="relay-server-more" className="cc-choice-more" hidden=\{card !== "server"\}>[\s\S]*id="relay-url"[\s\S]*id="relay-use"/);
	assert.ok(!row.includes("relay-cautious") && !row.includes("openRelayGuide"), "Your relay is the guide's card: no Set up button");
	// Only Use or Enter stores a typed relay; picking a card stores nothing (Your server leaves the script's address out).
	assert.equal(row.match(/chooseOwnRelay\(/g)?.length, 1);
	assert.match(body("const useOwn = () => {"), /chooseOwnRelay\(text, localStorage\)[\s\S]*uiRelayChosen\(r\.choice\)/);
	assert.match(row, /id="relay-use" type="button" className="b-btn small" onClick=\{useOwn\}/);
	assert.match(row, /<input id="relay-url"(?:(?!\/>)[\s\S])*onKeyDown=\{enter\} \/>/);
	assert.match(body("const enter = ("), /if \(e\.key !== "Enter"\) return;\s*e\.preventDefault\(\);\s*useOwn\(\);/);
	const pickCard = body("const pickCard = (c: \"relay\" | \"server\") => {");
	assert.match(pickCard, /if \(c === "server"\) setText\(\(t\) => \(t === RELAY_LOCAL \? "" : t\)\);\s*uiRelayPick\(c\);/);
	assert.ok(!/chooseO|localStorage|uiRelayChosen|useOwn/.test(pickCard), "picking a card stores nothing");
	assert.equal(row.match(/\buseOwn\b/g)?.length, 3, "useOwn: its definition, Use and Enter");
	assert.match(row, /id="relay-tile-own"[^\n]*onPick=\{\(\) => pickCard\("relay"\)\}/);
	assert.match(row, /id="relay-tile-server"[^\n]*onPick=\{\(\) => pickCard\("server"\)\}/);
	// wasmdroid's card stores ours at once.
	assert.match(row, /id="relay-tile-ours"[^\n]*onPick=\{chooseOurs\}/);
	const ours = body("const chooseOurs = () => {");
	assert.match(ours, /kept = chooseOurRelay\(localStorage\);[\s\S]*if \(!kept\) return setRefusal\(RELAY_NOT_KEPT\);[\s\S]*setEarly\(OURS\);\s*uiRelayChosen\(OURS\);/);
	assert.equal(row.match(/uiRelayChosen\(/g)?.length, 2, "Use and wasmdroid's relay are choices made here; another tab's is uiRelayStored");
	// Another tab's choice is followed.
	assert.match(row, /if \(e\.key !== RELAY_KEY && e\.key !== null\) return;\s*const c = storedChoice\(\);[\s\S]*uiRelayStored\(c\);/);
	assert.match(row, /addEventListener\("storage", f\)/);
	// The pending banner: its title by the pending choice, the local network line for one on this computer, Restart
	// through Restart's question, and Later, which leaves RELAY_PENDING's line until what the group shows changes.
	assert.match(row, /\{!local && row\.pending && \(later \? <p className="android-pop-note">\{RELAY_PENDING\}<\/p> : \(/);
	assert.match(row, /\{relaySwitchTitle\(cardOf\(row\)\)\}/);
	assert.match(row, /const next = row\.value === "own" \? checkOwnRelay\(row\.text\) : null;\s*const askLocal = !!next && !\("refused" in next\) && next\.loopback;/);
	assert.match(row, /\{askLocal && <p className="cc-relay-banner-line">\{RELAY_ALLOW_LOCAL\}<\/p>\}/);
	assert.match(row, /id="relay-restart" type="button" className="b-btn primary small" onClick=\{\(\) => androidUi\.set\(\{ restartAsk: \{\} \}\)\}>\{RESTART_LABEL\}/);
	assert.match(row, /id="relay-later" type="button" className="b-btn small" onClick=\{putOff\}>\{RELAY_LATER\}/);
	assert.match(body("const putOff = () => {"), /setLater\(true\);\s*radio\[card\]\.current\?\.focus\(\);/);
	assert.match(row, /setText\(row\.text\);\s*if \(!local\) uiRelayPick\(null\);\s*setLater\(false\);\s*\}, \[row\.value, row\.text\]\);/);
	// A local build (LOCAL_RUN, a prop for the tests) has the title and the note, and the guide's steps once asked for.
	assert.match(row, /export function RelayRow\(\{ local = LOCAL_RUN \}: \{ local\?: boolean \}\) \{/);
	assert.equal(row.match(/\{!local && /g)?.length, 2, "the choices and the banner");
	assert.match(row, /\{local && <RelayGuide shown=\{picked === "relay"\} local \/>\}/);
	// The note names the relay in use, or the AI's computer while its program carries the phone's internet.
	assert.match(row, /\n\t\t\t<p id="relay-note" className="android-pop-note">\{carried \? AI_NET_NOW : relayNote\(use\)\}<\/p>\n\t\t<\/div>/);
	assert.match(row, /const carried = useAndroidUi\(\(s\) => agentOf\(s\)\.net === "program"\);/);
	for (const c of ['inputMode="url"', 'autoCapitalize="none"', "spellCheck={false}", 'autoComplete="off"', 'role="alert"', 'htmlFor="relay-url"']) assert.ok(row.includes(c), c);
	const net = src("NetPanel.tsx");
	assert.match(net, /export function NetPanel\(\{ local = LOCAL_RUN \}: \{ local\?: boolean \}\) \{/);
	assert.match(net, /<RelayRow local=\{local\} \/>/);
	assert.match(net, /\{!local && <RelayMore \/>\}/);
	assert.ok(!src("SettingsPanel.tsx").includes("<RelayRow"), "its own panel, Internet");
	const page = src("Notices.tsx");
	for (const c of ["relayDownText(", "USE_OURS_LABEL", "chooseOurRelay(", "uiRelayChosen(", "RELAY_NOT_KEPT", "restartAsk: {}", 'id="relay-down"', 'id="relay-ours"']) assert.ok(page.includes(c), c);
	assert.ok(page.indexOf("uiRelayChosen(") < page.indexOf("restartAsk: {}"), "a link relay's ?wisp= goes before Restart's question");
	assert.ok(!page.includes("RelaySheet"), "the guide is the Internet panel's, not a sheet");
	const about = src("AboutSheet.tsx");
	for (const c of ["internetLines(", "RELAY_HOWTO_LINK", 'id="about-relay"', "aboutAt", "RELAY_CAUTIOUS"]) assert.ok(about.includes(c), c);
	assert.match(about, /!LOCAL_RUN && \(?[\s\S]*?id="about-relay"[\s\S]*?onClick=\{\(e\) => openGuideFrom\(e\.currentTarget\)\}/);
	assert.ok(!row.includes("openAboutAt") && !about.includes("RELAY_HOWTO_TITLE"));
	// The guide: Copy on its commands, its host the test site's there; Use my relay stores the script's address, then asks.
	const guide = src("RelaySheet.tsx");
	assert.match(guide, /const HOST = TEST_SITE \? location\.host : "wasmdroid\.dev";/);
	for (const c of ['id="relay-guide"', "copyLink(text, navigator.clipboard)", "relayCommand(os, HOST)", "relayLink(HOST)", "aria-pressed={os === o}", "chooseOwnRelay(RELAY_LOCAL, localStorage)", 'id="relay-use-mine"', "agentRelayLine(look)", "checkAgentRelay(use)"]) assert.ok(guide.includes(c), c);
	assert.equal(guide.match(/<details>/g)?.length, 4, "by hand, a phone or a server, an AI agent, and what the relay sees start closed");
	const mine = guide.slice(guide.indexOf("export function chooseMyRelay"), guide.indexOf("\n}\n", guide.indexOf("export function chooseMyRelay")));
	assert.match(mine, /uiRelayChosen\(r\.choice\);\s*if \(androidUi\.get\(\)\.phase === "phone"\) androidUi\.set\(\{ restartAsk: \{\} \}\);\s*else reloadWith\("restart"\);/);
	assert.match(about, /aboutAt: null/);
	const details = src("DetailsSheet.tsx");
	assert.ok(details.replace(/\s+/g, " ").includes("A link may name only this page's own server or one on this computer, and your private relay, chosen under Internet in the settings, wins over it."));
});

const ordered = (src: string, parts: readonly string[]) => {
	const at = parts.map((x) => src.indexOf(x));
	assert.ok(at.every((n, i) => n >= 0 && (i === 0 || n > at[i - 1]!)), parts.map((x, i) => `${x} ${at[i]}`).join(", "));
};

test("the settings' Phone group: Android (where more than one version is served), CPUs, Screen, Kind, the restart line and Theme in one card", () => {
	assert.equal(PHONE_LABEL, "Phone");
	assert.equal(PHONE_RESTART_NOTE, "Changing CPUs, Screen or Kind restarts Android. Save first to keep this phone.");
	const src = (n: string) => readFileSync(new URL(`../src/components/android/${n}`, import.meta.url), "utf8");
	const pop = src("SettingsPanel.tsx");
	const at = pop.indexOf("<Group title={PHONE_LABEL}");
	const card = pop.slice(at, pop.indexOf("</Group>", at));
	ordered(card, ["<AndroidSwitch running />", "<CpuSeg />", '<select id="cpus" className="field h-7 px-2" hidden disabled />', "<ResSwitch running />", "{KIND_LABEL}", '<p className="b-warn-line"', 'id="look-label"']);
	assert.equal(card.match(/className="cc-card-row"/g)?.length, 5);
	assert.match(pop, /const versionRow = useAndroidUi\(\(s\) => s\.phase === "phone" && s\.versions\.length > 1\);/);
	assert.match(pop, /const kindRow = useAndroidUi\(\(s\) => s\.phase === "phone" && hasPhoneRow\(s\.android\)\);/);
	assert.equal(card.match(/android-pop-note/g), null, "no row has a note of its own");
	assert.match(pop, /const screen = phase === "phone" && has1440;/);
	assert.ok(!pop.includes("A change restarts Android"));
	// A Kind press asks Restart's question first.
	assert.match(card, /if \(value !== kind\) androidUi\.set\(\{ restartAsk: \{ kind: value \} \}\);/);
	// The running switch leaves its note to the card's; the landing's keeps its own: the version's, else the chosen size's.
	const sw = src("ResSwitch.tsx");
	assert.match(sw, /\{!running && note && <span className="android-res-note">\{note\}<\/span>\}/);
	assert.match(sw, /const own = useAndroidUi\(\(s\) => s\.freshNote \?\? s\.sizes\.find\(\(c\) => c\.res === s\.res\)\?\.note \?\? null\);/);
	assert.match(sw, /\{sizes\.map\(\(\{ res: value, label \}\) => \(/);
});

test("LEGAL_FOOT is the footer sentence, exactly", () => {
	assert.equal(LEGAL_FOOT, "wasmdroid is an independent open-source project. It is not affiliated with, endorsed or sponsored by Google LLC, the LineageOS project or microG. Android and Google Play are trademarks of Google LLC.");
});

test("SITE.legal is legal.html beside the page", () => {
	assert.equal(SITE.legal, "/legal.html");
});

test("legal: the legal line is on the stage in both phases", () => {
	const stage = readFileSync(new URL("../src/components/android/Stage.tsx", import.meta.url), "utf8");
	assert.equal(stage.match(/<LegalFoot/g)?.length, 1);
	// At the stage's foot, after the phone and its keys, with no phase or condition around it.
	assert.match(stage, /<\/nav>\n\t+<LegalFoot \/>\n\t+<\/div>/);
	assert.ok(stage.indexOf("<Phone />") < stage.indexOf("<LegalFoot />"));
	const page = readFileSync(new URL("../src/components/android/Page.tsx", import.meta.url), "utf8");
	assert.match(page, /\n\t+<Stage \/>\n/, "the stage on the page in both phases");
	// Nothing makes it inert or hides it: it covers nothing.
	const foot = readFileSync(new URL("../src/components/android/LegalFoot.tsx", import.meta.url), "utf8");
	assert.match(foot, /<footer className="android-legal">/);
	assert.ok(!/inert|hidden/.test(foot));
});

test("LegalFoot links Legal, Licences and the contact, in that order", () => {
	const src = readFileSync(new URL("../src/components/android/LegalFoot.tsx", import.meta.url), "utf8");
	const a = src.indexOf("SITE.legal"), b = src.indexOf("SITE.licenses"), c = src.indexOf("`mailto:${SITE.contact}`");
	assert.ok(a >= 0 && a < b && b < c, "order legal, licences, contact");
});

const legalPage = readFileSync(new URL("../public/legal.html", import.meta.url), "utf8");

test("legal.html has the nine sections in order", () => {
	const heads = [...legalPage.matchAll(/<h2[^>]*>([^<]*)<\/h2>/g)].map((m) => m[1]);
	assert.deepEqual(heads, ["Not affiliated", "Trademarks", "microG", "Aurora Store", "Your apps and files", "No warranty", "Notices", "Privacy", "Licences and source"]);
});

test("legal.html carries the footer sentence, contact@wasmdroid.dev and \"within 7 days\"", () => {
	assert.ok(legalPage.includes(LEGAL_FOOT));
	assert.ok(legalPage.includes(`mailto:${SITE.contact}`));
	assert.ok(legalPage.includes("within 7 days"));
});

test("legal.html has no script element and no external resource but links", () => {
	assert.ok(!/<script/i.test(legalPage));
	assert.ok(!/<(img|link|iframe|video|audio|source|embed|object)\b/i.test(legalPage));
	assert.ok(!/url\(|@import|src=/i.test(legalPage));
});

test("legal.html carries every source link of SITE and the licences page", () => {
	for (const href of [...SITE.source.map((l) => l.href), SITE.lineage.source, SITE.lineage.build]) assert.ok(legalPage.includes(`href="${href}"`), href);
	// Relative, so /<id>/legal leads to that release's licences and page, and /legal to the latest's.
	assert.ok(legalPage.includes('href="licenses.md"'));
	assert.ok(legalPage.includes('href="./"'));
	assert.ok(!/href="\/[^"]*"/.test(legalPage), "no root-absolute link");
});

test("legal.html links the jqssun build of each shipped Android version", () => {
	for (const v of ["15", "16", "17"] as const) assert.ok(legalPage.includes(`href="${VERSIONS[v].build}"`), v);
});

/** legal.html's words, without tags and with spaces made single. */
const legalText = legalPage.replace(/<[^>]+>/g, "").replace(/\s+/g, " ");

test("legal.html: a share never passes through a relay of ours", () => {
	assert.ok(!/our relay/i.test(legalText));
	assert.ok(legalText.includes("A shared phone goes straight from one browser to the other, encrypted. Our server only passes the two browsers' set-up messages and stores nothing of the phone. If the two browsers cannot connect directly, the share does not start."));
});

test("legal.html: the relay, the cookie and the analytics say no more than is proven", () => {
	assert.ok(legalText.includes("What the phone's apps encrypt (HTTPS) passes through it unread."));
	assert.ok(legalText.includes("It keeps no record of your address or of those sites: its log holds errors only."));
	assert.ok(!legalText.includes("passes its encrypted connections"));
	assert.ok(legalText.includes("one cookie of its own for 12 hours"));
	assert.ok(legalText.includes("The page loads no analytics or tracking scripts."));
	assert.ok(legalText.includes("Its anonymous login uses an account that Aurora's own server hands out. wasmdroid provides no Google accounts."));
	assert.ok(!legalText.includes("shared accounts"));
	assert.ok(legalText.includes("We aim to answer within 7 days."));
	assert.ok(legalText.includes("Other names may be trademarks of their owners."));
});

test("legal.html: not affiliated with Mozilla, F-Droid or Aurora OSS either, and Google's line for the Android robot", () => {
	assert.ok(legalText.includes("Nor is it affiliated with, endorsed or sponsored by Mozilla, F-Droid, Aurora OSS"));
	assert.ok(legalText.includes("For the wasmdroid mascot, where it is modelled on the Android robot: The Android robot is reproduced or modified from work created and shared by Google and used according to terms described in the Creative Commons 3.0 Attribution License."));
	assert.ok(legalPage.includes('href="https://creativecommons.org/licenses/by/3.0/"'));
});

test("legal.html and About say the licences page tells where the Android image's source is", () => {
	assert.ok(legalText.includes("Licences and notices: the open-source code in the page, where the source of the Android image is, and the written offer"));
	const about = readFileSync(new URL("../src/components/android/AboutSheet.tsx", import.meta.url), "utf8");
	assert.ok(about.includes("the open-source code in this page and its notices</a>, and where the Android image's source is."));
});

const thirdParty = readFileSync(new URL("../../THIRD-PARTY.md", import.meta.url), "utf8");
const androidPart = thirdParty.slice(thirdParty.indexOf("## The Android image (wasmdroid.dev)"), thirdParty.indexOf("## The distro images"));

test("THIRD-PARTY.md: the written offer is per image, three years, the list of sources we keep, by mail, at no charge", () => {
	const offer = androidPart.slice(androidPart.indexOf("**Written offer.**"), androidPart.indexOf("### Android 15 (")).replace(/\s+/g, " ");
	assert.ok(offer.includes("For each Android image wasmdroid.dev serves, and for three years from the day the site last serves that image"));
	assert.ok(offer.includes("that image's list of sources we keep"));
	assert.ok(offer.includes("[contact@wasmdroid.dev](mailto:contact@wasmdroid.dev)"));
	assert.ok(offer.includes("at no charge"));
	assert.ok(offer.includes("LineageOS's public manifest at commit e3c809a4"));
	assert.ok(offer.includes("LineageOS's public manifest at commit eabe6837"));
	assert.ok(offer.includes("LineageOS's public manifest at commit 913c6baa"));
	assert.ok(offer.includes("The kernel bundle is not part of this offer"));
	assert.ok(!/complete source/i.test(androidPart));
});

/** Each shipped version's part of the Android section: its heading, the next heading, its rows, its AOSP tag and projects, its kernel (15 ships no modules). */
const versionParts = [
	{ v: "15", next: "### Android 16 (", rows: 46, tag: "android-15.0.0_r32", aosp: 17, linux: "" },
	{ v: "16", next: "### Android 17 (", rows: 48, tag: "android-16.0.0_r4", aosp: 18, linux: "Linux 6.12.81" },
	{ v: "17", next: "### Fennec F-Droid", rows: 48, tag: "android-17.0.0_r1", aosp: 16, linux: "Linux 6.18.32" },
] as const;
const partOf = (v: string, next: string) => androidPart.slice(androidPart.indexOf(`### Android ${v} (`), androidPart.indexOf(next));

test("THIRD-PARTY.md: each image's list of sources we keep has its sources, each with a licence and a revision", () => {
	for (const { v, next, rows: count, tag, aosp, linux } of versionParts) {
		const part = partOf(v, next);
		const list = part.slice(part.indexOf(`#### The list of sources we keep for Android ${v}`));
		const rows = list.split("\n").filter((l) => l.startsWith("| ") && !l.startsWith("| Part "));
		assert.equal(rows.length, count, v);
		for (const r of rows) assert.equal(r.split(" | ").length, 4, r);
		for (const name of ["bash", "libnl", "jqssun's changes", "Aurora Store", "Firefox"]) assert.ok(rows.some((r) => r.includes(name)), `${v}: ${name}`);
		assert.equal(rows.some((r) => r.includes("android_kernel_virt_virtio")), linux !== "", `${v}: the kernel row`);
		if (linux) assert.ok(rows.some((r) => r.includes(linux)), `${v}: ${linux}`);
		assert.equal(rows.filter((r) => r.includes(tag)).length, aosp, `${v}: the AOSP projects at the manifest's tag`);
	}
});

test("THIRD-PARTY.md: microG's Cronet is in both images' parts and lists, at Chromium's tag 102.0.5005.125", () => {
	const row = "| microG's Cronet 102.0.5005.125 (GmsCore's `libcronet.102.0.5005.125.so`): Chromium's `prtime` and `url_parse` | MPL-1.1, GPL-2.0-or-later or LGPL-2.1-or-later | chromium.googlesource.com/chromium/src, its folders `base/third_party/nspr` and `url/third_party/mozilla` | 102.0.5005.125 (c77ce0c0fc9e) |";
	for (const { v, next } of versionParts) {
		const part = partOf(v, next), flat = part.replace(/\s+/g, " ");
		assert.ok(part.split("\n").includes(row), v);
		assert.ok(flat.includes("In microG's GmsCore (`/product/priv-app/com.google.android.gms`): Chromium's `prtime` and `url_parse` in its Cronet, `libcronet.102.0.5005.125.so` (MPL-1.1, GPL-2.0-or-later or LGPL-2.1-or-later)."), v);
	}
	const flat17 = partOf("17", "### Fennec F-Droid").replace(/\s+/g, " ");
	assert.ok(flat17.includes("[Chromium's source at the release tag `102.0.5005.125`](https://chromium.googlesource.com/chromium/src/+/c77ce0c0fc9ea1554d15ff6c72a7670268b128e4)"));
	for (const [v, next] of [["15", "### Android 16 ("], ["16", "### Android 17 ("]] as const) assert.ok(partOf(v, next).replace(/\s+/g, " ").includes("The F-Droid apps, Fennec F-Droid and microG's Cronet: the same versions and source as Android 17's, below."), v);
});

test("THIRD-PARTY.md: JUnit's classes in android.test.base.jar are in each image's part and list, under CPL-1.0", () => {
	for (const { v, next } of versionParts) {
		const part = partOf(v, next);
		assert.ok(part.split("\n").some((l) => l.startsWith("| JUnit's `junit.framework` classes (in `android.test.base.jar`) | CPL-1.0 | github.com/LineageOS/android_frameworks_base, its folder `test-junit` (the same files as AOSP's at ")), v);
		assert.ok(part.replace(/\s+/g, " ").includes("JUnit's `junit.framework` classes in `android.test.base.jar` (CPL-1.0)"), v);
	}
});

test("THIRD-PARTY.md: Fennec's part links each image's apk-edits, 15's at c320818, 16's at d37b036 and 17's at 814c65a", () => {
	const fennec = androidPart.slice(androidPart.indexOf("### Fennec F-Droid"));
	assert.ok(fennec.includes("[Android 15's](https://github.com/Aditya1404Sal/unkernel/blob/c3208189c1f05f6e50436c27832268c8e810886e/guest/distro/android/versions/15/apk-edits)"));
	assert.ok(fennec.includes("[Android 16's](https://github.com/Aditya1404Sal/unkernel/blob/d37b03661ac5f4d3b523cf55eaaedbf657ac9354/guest/distro/android/versions/16/apk-edits)"));
	assert.ok(fennec.includes("[Android 17's](https://github.com/Aditya1404Sal/unkernel/blob/814c65ae45b6b909dbc0ce9c1d13de90d95155f7/guest/distro/android/apk-edits)"));
	assert.ok(fennec.replace(/\s+/g, " ").includes("Fennec F-Droid 160.0.1 (MPL-2.0), in all three images, is F-Droid's build with its APK changed by the recipe's `apk-edits`, the same line in all three"));
});

test("THIRD-PARTY.md: each image's part names its zip's pinned SHA-256", () => {
	for (const { v, next } of versionParts) {
		const pins = readFileSync(new URL(`../../guest/distro/android/versions/${v}/version.sh`, import.meta.url), "utf8");
		const sha = /^ANDROID_SHA256=([0-9a-f]{64})$/m.exec(pins)?.[1];
		assert.ok(sha && partOf(v, next).includes(sha), v);
	}
});

test("THIRD-PARTY.md: the kernel bundle's source is the fork's, the recipe is a commit, and the Fennec tarball is its recipe only", () => {
	assert.match(thirdParty, /is at <https:\/\/github\.com\/pithings\/unkernel>, unless a section below\nsays otherwise\./);
	assert.ok(androidPart.includes("wasmdroid.dev's kernel bundle (`/<release>/_android/unkernel.wasm`) is"));
	assert.ok(androidPart.includes("https://github.com/Aditya1404Sal/unkernel/tree/814c65ae45b6b909dbc0ce9c1d13de90d95155f7/guest/distro/android"));
	assert.ok(androidPart.includes("https://github.com/Aditya1404Sal/unkernel/tree/895a31e1f3a55e2f12c3e4b82cb95e007ea63ab5/kernel/patches/linux"));
	assert.ok(!androidPart.includes("tree/wasmdroid/v3"));
	assert.ok(!androidPart.includes("tree/wasmdroid/main"));
	assert.ok(!androidPart.includes("the owner's"));
	assert.ok(partOf("16", "### Android 17 (").includes("https://github.com/Aditya1404Sal/unkernel/tree/c3208189c1f05f6e50436c27832268c8e810886e/guest/distro/android"));
	const part15 = partOf("15", "### Android 16 (");
	assert.ok(part15.includes("https://github.com/Aditya1404Sal/unkernel/tree/c3208189c1f05f6e50436c27832268c8e810886e/guest/distro/android"));
	assert.ok(part15.includes("This build has no build attestation: we pin its zip by its SHA-256 (2c25663c…f78) and name the source revisions from its build date."));
	const flat = androidPart.replace(/\s+/g, " ");
	assert.ok(flat.includes("on 2026-11-29 at about 03:33 UTC"));
	assert.ok(flat.includes("iproute2, iptables, libnl, f2fs-tools, dnsmasq, erofs-utils, elfutils, ethtool, libfuse, libexif, fec, system/bpfprogs, the hyphenation patterns, Eigen, libcore and oj-libjdwp from AOSP at its tag `android-17.0.0_r1`"));
	assert.ok(flat.includes("on 2026-10-19 at about 10:29 UTC"));
	assert.ok(flat.includes("before the build began on 2025-10-11 at 21:51 UTC"));
	assert.ok(flat.includes("iproute2, iptables, libnl, f2fs-tools, SELinux, dnsmasq, erofs-utils, elfutils, ethtool, libfuse, libexif, fec, system/bpfprogs, the hyphenation patterns, Eigen, libcore and oj-libjdwp from AOSP at its tag `android-15.0.0_r32`"));
	assert.ok(flat.includes("iproute2, iptables, libnl, f2fs-tools, SELinux, dnsmasq, erofs-utils, elfutils, ethtool, libfuse, libexif, fec, system/bpfprogs, the hyphenation patterns, Eigen, libcore, oj-libjdwp and Cronet from AOSP at its tag `android-16.0.0_r4`"));
	assert.ok(flat.includes("holds only that build recipe, not Firefox's source"));
});

test("the About sheet's Aurora note says unofficial and links Legal", () => {
	const src = readFileSync(new URL("../src/components/android/AboutSheet.tsx", import.meta.url), "utf8");
	assert.ok(src.includes("an unofficial Google Play client, not made or endorsed by Google; using it may break Google Play's terms (see Legal)"));
	assert.ok(!src.includes("sign in with your Google account\""));
	assert.ok(src.includes("href={SITE.legal}"));
});

test("recentFacts names the version first", () => {
	assert.equal(recentFacts("16", "today 14:02", 1_234_000_000, 4, 1440, 2560), "Android 16 · today 14:02 · 1.2 GB · 4 CPUs · 1440x2560");
	assert.match(recentFacts("15", "yesterday 09:00", 1, 4, 1440, 2560), /^Android 15 · /);
});

test("the note of each version", () => {
	assert.equal(versionNote(VERSIONS["15"]), "LineageOS 22.2 · security patches from October 2025");
	assert.equal(versionNote(VERSIONS["16"]), "LineageOS 23.2 · security patches from October 2026");
	assert.equal(versionNote(VERSIONS["17"]), "LineageOS 24 · security patches from November 2026");
});

test("the sign-in note", () => {
	assert.equal(versionNote({ lineage: "23.2", patch: "October 2026", signIn: false }), "LineageOS 23.2 · security patches from October 2026 · Google sign-in does not work on this version");
	assert.doesNotMatch(versionNote({ lineage: "23.2", patch: "October 2026", signIn: true }), /sign-in/);
});

test("LEAD and HOW name the version", () => {
	for (const v of ["15", "16"] as const) {
		assert.equal(leadText(v), `A real Android ${v} phone, booted inside this tab. No app to install, no server running it: Linux compiled to WebAssembly runs it on your own device.`);
		assert.deepEqual(howSteps(v), ["Your browser", "Linux in WebAssembly", `Android ${v}`, "your screen"]);
	}
	// 17's are the words of the page before the switch.
	assert.equal(leadText("17"), "A real Android 17 phone, booted inside this tab. No app to install, no server running it: Linux compiled to WebAssembly runs it on your own device.");
	assert.deepEqual(howSteps("17"), ["Your browser", "Linux in WebAssembly", "Android 17", "your screen"]);
});

test("the Screen note, with and without minutes, at 4 and 8 CPUs", () => {
	assert.equal(freshBootNote(["1440"], ["1080"], 3), "Saved phone at 1440p. 1080p boots fresh (about 3 min).");
	assert.equal(freshBootNote(["1440"], ["1080"], undefined), "Saved phone at 1440p. 1080p boots fresh.");
	assert.equal(freshBootNote(["1440", "720", "480"], ["1080"], 1), "Saved phones at 1440p, 720p and 480p. 1080p boots fresh (about 1 min).");
	assert.equal(freshBootNote(["1440"], ["1080", "720", "480"], 1), "Saved phone at 1440p. 1080p, 720p and 480p boot fresh (about 1 min).");
	assert.equal(freshCpusNote(["1440"], 4, 8, 3), "Saved phone at 1440p with 4 CPUs. 8 CPUs boot fresh (about 3 min).");
	assert.equal(freshCpusNote(["1440"], 4, 8, undefined), "Saved phone at 1440p with 4 CPUs. 8 CPUs boot fresh.");
	assert.equal(freshCpusNote(["1440", "720", "480"], 4, 8, 1), "Saved phones at 1440p, 720p and 480p with 4 CPUs. 8 CPUs boot fresh (about 1 min).");
	assert.equal(sizeFreshNote("720", 8, undefined), "720p with 8 CPUs boots fresh.");
	assert.equal(sizeFreshNote("480", 8, 2), "480p with 8 CPUs boots fresh (about 2 min).");
	// 15 and 16 have 1440p, 720p and 480p at 4 CPUs; 17 has every size at 4, so it has nothing to say.
	for (const v of ["15", "16"] as const) {
		assert.equal(setNote(v, 4), "Saved phones at 1440p, 720p and 480p. 1080p boots fresh (about 1 min).", v);
		assert.equal(setNote(v, 8), "Saved phones at 1440p, 720p and 480p with 4 CPUs. 8 CPUs boot fresh (about 1 min).", v);
	}
	assert.equal(setNote("17", 4), null);
	assert.equal(setNote("17", 8), null);
	assert.equal(FRESH_BOOT_MIN["15"], 1);
});

/** The versions with the sets v12 serves: 15 and 16 at 1440p, 720p and 480p; 17 at all four, and lite. */
const small = (v: AndroidVersion) => ({ ...VERSIONS[v].set, "720": `/lineage/v12/${v}/720/set.json`, "480": `/lineage/v12/${v}/480/set.json` });
const V12: Record<AndroidVersion, VersionFacts> = {
	"15": { ...VERSIONS["15"], set: small("15"), saved: ["1440-4", "720-4", "480-4"] },
	"16": { ...VERSIONS["16"], set: small("16"), saved: ["1440-4", "720-4", "480-4"] },
	"17": { ...VERSIONS["17"], set: small("17"), saved: [...VERSIONS["17"].saved, "720-4", "480-4", "480-4-lite"], liteSet: "/lineage/v12/17/480-lite/set.json" },
};

test("notes: 15 and 16 say \"Saved phones at 1440p, 720p and 480p. 1080p boots fresh (about 1 min).\"; 17 at 720p with 8 CPUs says it boots fresh", () => {
	for (const v of ["15", "16"] as const) {
		assert.equal(setNote(v, 4, V12), "Saved phones at 1440p, 720p and 480p. 1080p boots fresh (about 1 min).", v);
		assert.equal(setNote(v, 8, V12), "Saved phones at 1440p, 720p and 480p with 4 CPUs. 8 CPUs boot fresh (about 1 min).", v);
	}
	// 17 has a set of every size, so each size says its own: 720p and 480p with 8 CPUs boot fresh.
	assert.equal(setNote("17", 4, V12), null);
	assert.equal(setNote("17", 8, V12), null);
	const at8 = new Map(resChoices("17", 8, V12).map((c) => [c.res, c.note]));
	assert.equal(at8.get("720"), "720p with 8 CPUs boots fresh.");
	assert.equal(at8.get("480"), "480p with 8 CPUs boots fresh.");
	assert.equal(at8.get("1080"), "(the usual size)");
	assert.equal(at8.get("1440"), "(sharper, a little slower)");
	assert.equal(new Map(resChoices("17", 4, V12).map((c) => [c.res, c.note])).get("720"), "(about 4 % less memory than 1080p, a little softer)");
});

test("sizes: resChoices runs upwards, each with its note", () => {
	assert.deepEqual(SIZE_NOTES, {
		"480": "(about 7 % less memory than 1080p, a softer picture)",
		"720": "(about 4 % less memory than 1080p, a little softer)",
		"1080": "(the usual size)",
		"1440": "(sharper, a little slower)",
	});
	assert.deepEqual(resChoices("17", 4, V12), [
		{ res: "480", label: "480p", note: "(about 7 % less memory than 1080p, a softer picture)" },
		{ res: "720", label: "720p", note: "(about 4 % less memory than 1080p, a little softer)" },
		{ res: "1080", label: "1080p", note: "(the usual size)" },
		{ res: "1440", label: "1440p", note: "(sharper, a little slower)" },
	]);
	// A size without a set at the count says it boots fresh, with 15's and 16's minutes.
	assert.deepEqual(resChoices("16", 4, V12).map((c) => [c.label, c.note]), [
		["480p", "(about 7 % less memory than 1080p, a softer picture)"],
		["720p", "(about 4 % less memory than 1080p, a little softer)"],
		["1080p", "1080p with 4 CPUs boots fresh (about 1 min)."],
		["1440p", "(sharper, a little slower)"],
	]);
	for (const v of ["15", "16", "17"] as const) assert.deepEqual(resChoices(v, 4).map((c) => c.res), ["480", "720", "1080", "1440"], v);
});

test("notes: 720p and 480p name their measured saving", () => {
	// The tab's memory at idle (renderer and GPU process) against 1080p, Android 17 with 4 CPUs.
	assert.equal(SIZE_NOTES["720"], "(about 4 % less memory than 1080p, a little softer)");
	assert.equal(SIZE_NOTES["480"], "(about 7 % less memory than 1080p, a softer picture)");
});

test("the question's copy", () => {
	assert.equal(switchAsk("16"), "Switch to Android 16?");
	assert.equal(switchAsk("15"), "Switch to Android 15?");
	assert.equal(SWITCH_NOTE, "This phone stops. Save it first to continue it later: changes you did not save are gone.");
	assert.equal(SAVE_AND_SWITCH, "Save and switch");
	assert.equal(SWITCH_LABEL, "Switch");
	assert.equal(CANCEL_LABEL, "Cancel");
});

test("Save and switch's dialog: the approved title and rows; the note says the page opens after the download or at Switch now", () => {
	assert.equal(switchingTitle("16"), "Switching to Android 16");
	assert.equal(openingTitle("16"), "Opening Android 16…");
	assert.equal(switchingNote("16"), "This phone runs on until it is saved. Then the page opens Android 16 after the download, or at once with Switch now.");
	assert.equal(SWITCH_NOW, "Switch now");
	assert.equal(savingRow("17"), "Saving your Android 17 phone…");
	assert.equal(savedRow("17"), "Your Android 17 phone is saved");
	assert.equal(gettingRow("16"), "Getting Android 16 ready…");
	assert.equal(readyRow("16"), "Android 16 is ready");
	assert.equal(AFTER_SWITCH, "after the switch");
});

test("About names the visit's version; 17's words are the page's before the switch", () => {
	assert.equal(aboutText("17"), "LineageOS 24 (Android 17) on a real Linux kernel compiled to WebAssembly. It runs here, in this browser tab.");
	assert.equal(aboutText("16"), "LineageOS 23.2 (Android 16) on a real Linux kernel compiled to WebAssembly. It runs here, in this browser tab.");
	assert.equal(aboutText("15"), "LineageOS 22.2 (Android 15) on a real Linux kernel compiled to WebAssembly. It runs here, in this browser tab.");
	const src = readFileSync(new URL("../src/components/android/AboutSheet.tsx", import.meta.url), "utf8");
	assert.match(src, /<p id="about-msg" className="sheet-lead">\{aboutText\(android\)\}<\/p>/);
	assert.match(src, /<li>Android is LineageOS \{VERSIONS\[android\]\.lineage\}, from <a href=\{VERSIONS\[android\]\.build\} target="_blank" rel="noopener">jqssun's build for QEMU<\/a>\./);
	assert.equal(VERSIONS["17"].build, SITE.lineage.build, "17's build link is the page's before the switch");
});

test("the name rule and the taken-name sentence", async () => {
	const t = await import("../src/wasmdroid-text.ts");
	assert.equal(t.NAME_RULE_TEXT, "1 to 40 characters: letters, digits, spaces, dashes and underscores");
	assert.equal(t.nameTaken("17"), "Another saved phone of Android 17 has this name.");
});

test("the new-tab and phones-budget words are verbatim", () => {
	assert.equal(NEW_TAB_PHONE, "New phone in a new tab");
	assert.equal(NEW_TAB_NOTE, "Each tab runs its own phone. To watch two at once, put their windows side by side.");
	assert.equal(cpusWarning(3, 20, 18), "These 3 phones use 20 CPUs, and this computer has 18: each runs slower.");
	assert.equal(memoryWarning(4, 12, 8), "These 4 phones need about 12 GB of memory, and Chrome reports 8 GB here: a phone may stop.");
});

import { NAME_LABEL, NEW_NAME, SAVE_CARD_NOTE, SAVE_CARD_TITLE, savedAs, tabTitle } from "../src/wasmdroid-text.ts";
test("the Save card's texts and savedAs are the copy's", () => {
	assert.equal(SAVE_CARD_TITLE, "Save this phone");
	assert.equal(NAME_LABEL, "Name");
	assert.equal(NEW_NAME, "New name");
	assert.equal(SAVE_CARD_NOTE, "Saved in this browser, with its apps and files. Saving again keeps one save per phone.");
	assert.equal(savedAs("hallowing-woods-23"), "Saved as hallowing-woods-23, just now");
});

test("tabTitle: hallowing-woods-23 · Android 17", () => {
	assert.equal(tabTitle("hallowing-woods-23", "17"), "hallowing-woods-23 · Android 17");
	assert.equal(tabTitle("game host", "15"), "game host · Android 15");
});

test("lanLine: On the LAN as the tab's address", () => {
	assert.equal(lanLine("10.0.2.16"), "On the LAN as 10.0.2.16");
	assert.equal(lanLine("10.0.2.15"), "On the LAN as 10.0.2.15");
});

// The AI panel (AgentPanel.tsx): the set-up's commands, the link's state line, the relay's line, and the panel's words.
const SITE_ORIGIN = "https://wasmdroid.dev";

test("setup: the command lines are the design's, with the site's origin and the chosen port", () => {
	assert.deepEqual(setupLines("unix", { origin: SITE_ORIGIN, port: 6001 }), {
		agent: "curl -fsSL https://wasmdroid.dev/agent.sh | sh",
		relay: "curl -fsSL https://wasmdroid.dev/relay.sh | WASMDROID_AGENT=open sh",
		other: "~/.wasmdroid-relay/wasmdroid-relay",
		args: "mcp",
	});
	assert.deepEqual(setupLines("windows", { origin: SITE_ORIGIN, port: 6001 }), {
		agent: "irm https://wasmdroid.dev/agent.ps1 | iex",
		relay: "$env:WASMDROID_AGENT = 'open'; irm https://wasmdroid.dev/relay.ps1 | iex",
		other: "$env:USERPROFILE\\.wasmdroid-relay\\wasmdroid-relay.exe",
		args: "mcp",
	});
	// Another port: the scripts' own variable, set as the relay's port-in-use answer sets it (sh's and PowerShell's),
	// for the relay and the agent's program alike; another client starts the program with that port.
	const test = "https://test.wasmdroid.dev";
	assert.deepEqual(setupLines("unix", { origin: test, port: 6002 }), {
		agent: "curl -fsSL https://test.wasmdroid.dev/agent.sh | WASMDROID_RELAY_PORT=6002 sh",
		relay: "curl -fsSL https://test.wasmdroid.dev/relay.sh | WASMDROID_AGENT=open WASMDROID_RELAY_PORT=6002 sh",
		other: "~/.wasmdroid-relay/wasmdroid-relay",
		args: "mcp -relay-port 6002",
	});
	assert.deepEqual(setupLines("windows", { origin: test, port: 6002 }), {
		agent: "$env:WASMDROID_RELAY_PORT = '6002'; irm https://test.wasmdroid.dev/agent.ps1 | iex",
		relay: "$env:WASMDROID_AGENT = 'open'; $env:WASMDROID_RELAY_PORT = '6002'; irm https://test.wasmdroid.dev/relay.ps1 | iex",
		other: "$env:USERPROFILE\\.wasmdroid-relay\\wasmdroid-relay.exe",
		args: "mcp -relay-port 6002",
	});
	// The other client's line: "the argument mcp", or with a port "the arguments mcp -relay-port <p>".
	assert.equal(otherLine("mcp"), AI_OTHER);
	assert.deepEqual(otherLine("mcp -relay-port 6002"), ["In the app's MCP settings, add a server with this command and the arguments ", "mcp -relay-port 6002", ":"]);
	const panel = readFileSync(new URL("../src/components/android/AgentPanel.tsx", import.meta.url), "utf8");
	assert.match(panel, /const other = otherLine\(c\.args\);/);
	assert.match(panel, /\{other\[0\]\}<code>\{other\[1\]\}<\/code>\{other\[2\]\}/);
	// relay.sh takes WASMDROID_AGENT=open in lower case only, and relay.ps1 compares it with -ceq 'open'.
	for (const os of ["unix", "windows"] as const) assert.match(setupLines(os, { origin: SITE_ORIGIN, port: 6001 }).relay, /WASMDROID_AGENT(=| = ')open/);
	// The other relay command, without the allowance, is the relay guide's.
	assert.equal(setupLines("unix", { origin: SITE_ORIGIN, port: 6001 }).relay.replace(" WASMDROID_AGENT=open", ""), relayCommand("unix", "wasmdroid.dev"));
	assert.equal(setupLines("windows", { origin: SITE_ORIGIN, port: 6001 }).relay.replace("$env:WASMDROID_AGENT = 'open'; ", ""), relayCommand("windows", "wasmdroid.dev"));
	assert.deepEqual([AI_FOR_CLAUDE, AI_FOR_OTHERS, AI_OTHER_FETCH, AI_OTHER_RESTART], ["Claude Code", "Other AI apps (Codex, Cursor, Gemini CLI and others)", "Run the command above. It fetches the program.", "Then restart the app."]);
	const byHand = panel.slice(panel.indexOf("function ByHand"), panel.indexOf("\nfunction ", panel.indexOf("function ByHand") + 1));
	const at = ["{AI_FOR_CLAUDE}", "text={c.agent}", "{AI_ONCE_NOTE}", "{AI_FOR_OTHERS}", "{AI_OTHER_FETCH}", "{other[0]}", "text={c.other}", "{AI_OTHER_RESTART}", "{AI_NEEDS_COMPUTER}"].map((k) => byHand.indexOf(k));
	assert.ok(at.every((i, n) => i >= 0 && (n === 0 || i > at[n - 1]!)), `ByHand order: ${at}`);
	const o2 = byHand.indexOf("{other[2]}");
	assert.ok(byHand.indexOf("text={c.other}") > o2 && byHand.indexOf("text={c.other}") < byHand.indexOf("</li>", o2));
	assert.deepEqual([AI_ONCE_NOTE, AI_OTHER, AI_MAC_NET, AI_OWN_PHONES, AI_OWN_NOTE, AI_BROWSER, AI_OS_LABEL], [
		"It fetches wasmdroid's small program, checks it, and adds it to Claude Code. Then restart Claude Code.",
		["In the app's MCP settings, add a server with this command and the argument ", "mcp", ":"],
		"On a Mac, macOS may ask whether the app your agent runs in may find devices on your local network: allow it.",
		"Let your AI open its own phones (an AI on this computer)",
		"Only for an AI on this computer. Start your relay with this command, and your AI can open phones in new tabs, with no link.",
		["Your agent's phones open in your default browser. Use wasmdroid there, or set ", "WASMDROID_BROWSER", "."], "The AI's computer",
	]);
});

const link = (state: LinkUi["state"], o: Partial<LinkUi> = {}): LinkUi => ({ on: true, state, shown: null, words: null, who: null, path: null, ...o });
/** The hint as one line of text, the name in its place; `w`: what the AI waits for. */
const hintText = (l: LinkUi, w: Parameters<typeof linkHint>[1] = null) => linkHint(l, w)?.map((p) => (typeof p === "string" ? p : p.who)).join("") ?? null;

test("agent panel: the steps' words are the design's", () => {
	assert.deepEqual([AI_MODE_NOTE, AI_LINK_WHO, AI_GUIDE, AI_STEP_SETUP, AI_FIRST_TIME, AI_SETUP_NOTE, AI_BY_HAND, AI_SET_UP, AI_NEEDS_COMPUTER,
		AI_STEP_COPY, AI_STEP_PASTE, AI_PASTE_EXAMPLE, AI_STEP_ACCEPT, AI_ACCEPT_NOTE, AI_FOLD_SETUP, AI_OWN_PHONES, AI_FOLD_SEES, AI_ASK_CHECK], [
		"Turn this on to get a link for your AI. You accept each AI before it sees anything.",
		"You get a link. Paste it into your AI agent, or send it to someone whose AI should use this phone. You accept each AI before it sees anything.",
		"The steps to connect an AI", "Your AI sets itself up", "First time only",
		"The first time, it asks you to allow one command, then to restart it. This works in AI apps that can run commands, such as Claude Code.",
		"Set it up by hand", "Your AI's computer is set up",
		"The AI needs a computer: Claude in a browser tab or on a phone cannot use the link.",
		"Copy the link", "Paste it into your AI's chat, with what it should do.",
		"For example: \u201cUse this phone: <the link>. Add my 3 pm call to a calendar.\u201d",
		"Press Accept on the phone when your AI asks.", "Accept only if its two words are the ones your AI tells you.",
		"Set up your agent", "Let your AI open its own phones (an AI on this computer)",
		"What your agent sees", "Same words in your AI's chat? Press Accept on the phone.",
	]);
});

test("agent panel: the four steps in their order and the set-up folds", () => {
	const panel = readFileSync(new URL("../src/components/android/AgentPanel.tsx", import.meta.url), "utf8");
	const at = (s: string) => panel.indexOf(s);
	for (const c of ["AI_STEP_SETUP", "AI_STEP_COPY", "AI_STEP_PASTE", "AI_STEP_ACCEPT"]) assert.ok(at(`{${c}}`) > 0, c);
	assert.ok(at("{AI_STEP_SETUP}") < at("{AI_STEP_COPY}") && at("{AI_STEP_COPY}") < at("{AI_STEP_PASTE}") && at("{AI_STEP_PASTE}") < at("{AI_STEP_ACCEPT}"));
	assert.match(panel, /firstOpen\(link, /);
	assert.match(panel, /\{AI_SET_UP\}/);
	assert.match(panel, /aria-describedby=\{!on \? "ai-mode-note" : undefined\}/, "the note describes the switch only while it shows");
	assert.match(panel, /\{!on && <p className="android-pop-note" id="ai-mode-note">/, "the note shows only while the switch is off");
	assert.match(panel, /<OwnPhones os=\{os\} \/>/);
	assert.match(panel, /panelLink\(agent\)/);
	assert.match(panel, /old=\{link\?\.state === "old"\}/, "the by-hand fold starts open for an older program");
	assert.match(panel, /key=\{old \? "old" : "new"\}[^\n]*open=\{old\}/, "its key restarts it with that");
	assert.match(panel, /\{AI_STEP_SETUP\}\{" "\}<span className="ai-tag">/, "a space before the tag");
	assert.doesNotMatch(panel, /id="ai-words"|id="ai-who"/, "the card's ids stay the card's");
	assert.doesNotMatch(panel, /\{AI_SETUP\}|\{AI_ONCE\}|\{AI_PASTE\}/);
	assert.match(panel, /typeof p === "string" \? p : <bdi key=\{i\}>\{p\.who\}<\/bdi>/);
	assert.match(panel, /linkTitle\(link, wait\)/);
	assert.match(panel, /linkHint\(link, wait\)/);
	assert.match(panel, /\{link\?\.on \? AI_LINK_TIP : AI_LINK_OFF_TIP\}/, "step 2 says how to turn the link on while it is off");
	assert.match(panel, /words=\{link\.state === "asking" \? link\.words : undefined\}/, "the words show only while it asks");
});

test("link: the state line's title, hint and path note per state", () => {
	assert.equal(linkLine(link("waiting")), "Waiting for your AI");
	assert.equal(linkLine(link("asking")), "Your AI asks to use this phone");
	assert.deepEqual(linkTitle(link("connected", { who: "claude-code" })), ["\u201c", { who: "claude-code" }, "\u201d uses this phone"]);
	assert.deepEqual(linkTitle(link("connected")), ["An AI uses this phone"]);
	assert.deepEqual(linkTitle(link("waiting")), ["Waiting for your AI"]);
	assert.equal(hintText(link("waiting")), "The link ends when you turn this off or close the tab.");
	assert.deepEqual(linkHint(link("asking", { who: "claude-code", words: ["earth", "hammer"] })), ["It calls itself \u201c", { who: "claude-code" }, "\u201d. Its words:"]);
	assert.equal(hintText(link("asking", { words: ["earth", "hammer"] })), "Its words:");
	assert.equal(hintText(link("asking", { who: "claude-code" })), "It calls itself \u201cclaude-code\u201d.");
	assert.equal(linkHint(link("asking")), null);
	assert.equal(hintText(link("connected", { who: "claude-code", path: "direct" })), "Touch the phone to pause it. Stop ends it.");
	assert.equal(hintText(link("old")), "On the AI's computer, run the set-up command again (step 1, Set it up by hand).");
	assert.equal(linkPathNote(link("connected", { path: "direct" })), "Direct and encrypted, between this browser and its computer.");
	assert.equal(linkPathNote(link("connected", { path: "relay" })), "Encrypted, through a relay server between this browser and its computer.");
	assert.equal(linkPathNote(link("connected")), null);
	// A right-to-left name stays one part of its own.
	assert.deepEqual(linkTitle(link("connected", { who: "\u0645\u0633\u0627\u0639\u062f" })), ["\u201c", { who: "\u0645\u0633\u0627\u0639\u062f" }, "\u201d uses this phone"]);
	assert.equal(linkLine(link("connecting")), "AI connecting\u2026", "the badge's words while it connects");
	assert.equal(linkLine(link("off", { on: false })), "", "none on a fresh page");
	assert.equal(hintText(link("no_path")), "The link stays on, so the AI can try again. Some networks block direct connections, such as phone networks, offices and hotels.");
	assert.deepEqual(["connected", "no_path", "ended"].map((s) => linkLine(link(s as LinkUi["state"]))), [
		"An AI uses this phone", "The AI's computer could not connect to this browser", "The link ended: turn it on again for a new link",
	]);
	for (const s of ["connecting", "ended", "off"] as const) assert.equal(linkHint(link(s)), null, s);
});

test("agent panel: step 2 says how to turn the link on while the switch is off; the field's tip stays the secret's", async () => {
	const T = await import("../src/wasmdroid-text.ts");
	assert.equal((T as Record<string, unknown>).AI_LINK_OFF_TIP, "Turn on Let an AI use this phone: the link and Copy show above.");
	assert.equal(T.AI_LINK_TIP, "The secret is hidden. Copy copies all of it.");
});

test("link: while the AI waits for the person (paused, or the person's turn) the state line says so and how to go on", () => {
	const waits = "An AI uses this phone \u00b7 waiting for you";
	for (const w of ["paused", "turn"] as const) {
		assert.deepEqual(linkTitle(link("connected"), w), [waits], w);
		assert.deepEqual(linkTitle(link("connected", { who: "claude-code" }), w), [waits], `${w}, with the AI's name`);
	}
	assert.equal(hintText(link("connected"), "paused"), "Resume gives it the phone back. Stop ends it.");
	assert.equal(hintText(link("connected", { who: "claude-code" }), "turn"), "Hand back when you are done. Stop ends it.");
	// While the AI acts: today's title and hint.
	assert.deepEqual(linkTitle(link("connected", { who: "claude-code" }), null), ["\u201c", { who: "claude-code" }, "\u201d uses this phone"]);
	assert.deepEqual(linkTitle(link("connected"), null), ["An AI uses this phone"]);
	assert.equal(hintText(link("connected"), null), "Touch the phone to pause it. Stop ends it.");
	// The link's other states keep their lines.
	for (const s of ["waiting", "asking", "connecting", "lost", "no_path", "old", "ended"] as const) {
		for (const w of ["paused", "turn"] as const) assert.deepEqual([linkTitle(link(s), w), linkHint(link(s), w)], [linkTitle(link(s)), linkHint(link(s))], `${s} ${w}`);
	}
});

test("link: while the hand-over card asks, the state line names the AI and sends the person to the card", () => {
	assert.deepEqual(linkTitle(link("connected", { who: "claude-code" }), "asks"), ["\u201c", { who: "claude-code" }, "\u201d asks for you"]);
	assert.deepEqual(linkTitle(link("connected"), "asks"), ["An AI asks for you"]);
	assert.equal(hintText(link("connected", { who: "claude-code" }), "asks"), "Answer on the card over the phone. Stop ends it.");
	assert.equal(hintText(link("connected"), "asks"), "Answer on the card over the phone. Stop ends it.");
	// The link's other states keep their lines.
	for (const s of ["waiting", "asking", "connecting", "lost", "no_path", "old", "ended"] as const) {
		assert.deepEqual([linkTitle(link(s), "asks"), linkHint(link(s), "asks")], [linkTitle(link(s)), linkHint(link(s))], s);
	}
});

test("link: old says \"The AI's program is older than this page\" and lost says \"AI connection lost · trying again\"", () => {
	assert.equal(linkLine(link("old")), "The AI's program is older than this page");
	assert.equal(linkLine(link("lost")), "AI connection lost · trying again");
	assert.equal(hintText(link("lost")), "The phone has no internet until the connection is back.");
});

test("agent: the relay's three states use adb's words", () => {
	assert.deepEqual(agentRelayLine("running"), { text: ADB_RELAY_RUNNING, tone: "ok", again: ADB_CHECK_AGAIN });
	assert.deepEqual(agentRelayLine("none"), { text: ADB_RELAY_NONE, tone: "warn", again: ADB_CHECK_AGAIN });
	assert.deepEqual(agentRelayLine("old"), { text: ADB_RELAY_OLD, tone: "warn", again: ADB_CHECK_AGAIN });
	assert.deepEqual([ADB_RELAY_RUNNING, ADB_RELAY_NONE, ADB_RELAY_OLD, ADB_CHECK_AGAIN],
		["Your relay: running", "Your relay: not found on this computer", "Your relay is an older version: run its command again to update it.", "Check again"]);
	// Before any look a button and no answer; while it looks, adb's words with no button.
	assert.deepEqual(agentRelayLine("unknown"), { text: "Your relay: not looked for yet", tone: null, again: "Look for it" });
	assert.deepEqual(agentRelayLine("checking"), { text: ADB_CHECKING, tone: "looking", again: null }, "an amber dot while it looks");
	const line = readFileSync(new URL("../src/components/android/RelayLine.tsx", import.meta.url), "utf8");
	assert.match(line, /data-state=\{line\.tone === "ok" \? "ok" : line\.tone === "warn" \? "none" : undefined\}/, "its box stays plain");
	assert.match(line, /<span className="cc-dot" data-tone=\{line\.tone === "looking" \? "warn" : line\.tone \?\? undefined\}/);
	assert.equal(ADB_CHECKING, "Looking for your relay on this computer. Allow local network access when your browser asks.");
});

test("agent: the panel's words are the approved ones", () => {
	assert.deepEqual([AI_LABEL, AI_MODE, AI_MODE_NOTE, AI_LINK_TIP, AI_LINK_NOTE, AI_NET, AI_NET_NOW, AI_OPENED, AI_OPENED_NOTE, AI_GO_ON, AI_SEES, AI_SEES_TEXT, AI_NO_STEPS], [
		"AI", "Let an AI use this phone",
		"Turn this on to get a link for your AI. You accept each AI before it sees anything.",
		"The secret is hidden. Copy copies all of it.",
		"Anyone with this link can ask to use this phone. The link ends when you turn this off or close the tab.",
		"While an AI is connected, this phone's internet goes through the AI's computer. Open connections drop once when it connects and once when it leaves.",
		"Through the AI's computer (while it is connected)", "The AI opened this phone.", "You see each step and can stop it.", "Let the AI go on", "What the AI sees",
		"This phone's screen, its apps' text, your app's log and crashes. While it is your turn, nothing of this phone. While it is connected, its computer carries this phone's internet.",
		"No steps yet. They show here as the AI works.",
	]);
	// The panel names the AI as "the AI": no "your AI's" or "your agent" outside the steps and the state line's waiting and asking words, which speak of the person's own AI.
	for (const t of [AI_MODE, AI_LINK_NOTE, AI_NET, AI_NET_NOW, AI_OPENED, AI_OPENED_NOTE, AI_SEES, AI_SEES_TEXT, AI_NO_STEPS, linkLine(link("old"))]) assert.ok(!/your (AI's|agent)/i.test(t), t);
});

test("text: the relay guide names WASMDROID_AGENT for the phones an agent opens on this computer, says that adb reaches the phone only from this computer, and an AI anywhere only through a link the person accepts", () => {
	const [own, adb, link] = RELAY_AI;
	assert.equal(RELAY_AI_TITLE, "For an AI agent");
	assert.match(own!, /WASMDROID_AGENT=open/);
	assert.match(own!, /on this computer/);
	assert.equal(adb, "adb reaches the phone only from this computer, on 127.0.0.1 (the adb tab names its port).", "adb's own port, not the relay's");
	assert.equal(link, "An AI on any other computer reaches a phone only through its link, and only after you accept it in the page.");
	const sheet = readFileSync(new URL("../src/components/android/RelaySheet.tsx", import.meta.url), "utf8");
	assert.match(sheet, /RELAY_AI\.map/);
});

test("text: About names the AI link and agent.sh", () => {
	const all = ABOUT_AI.join("\n");
	assert.match(all, /AI link/);
	assert.match(all, /agent\.sh/);
	assert.match(all, /accept/);
	const about = readFileSync(new URL("../src/components/android/AboutSheet.tsx", import.meta.url), "utf8");
	assert.match(about, /ABOUT_AI\.map/);
});

test("text: an agent tab's texts and the session's own Steps rows are here, with their words, and their modules import them", () => {
	assert.deepEqual({ ...OPEN_TEXT, left: OPEN_TEXT.left("made-up-phone-7") }, {
		expired: "This link from the AI has expired.",
		unreachable: "This tab could not reach the AI's program on this computer. You can close this tab.",
		reloaded: "This tab was opened by the AI. Its link ended with the reload.",
		refused: "The AI asked for a phone this browser cannot give it. You can close this tab.",
		closed: "The AI closed this phone. You can close this tab.",
		left: "The AI left. This phone is saved as made-up-phone-7.",
		leftUnsaved: "The AI left. This phone could not be saved.",
		allow: "Press Allow in Chrome's question.",
		human: "Finish the human check below.",
		yours: "This tab is the AI's phone. Open yours in another tab.",
		notContinued: "The AI's phone could not continue here. Its save stays in this browser.",
	});
	assert.deepEqual(SESSION_ROWS, {
		tookOver: "You took over", letType: "You let the AI type it", letDo: "You let the AI do it", touched: "You touched the phone",
		handedBack: "You handed back", resumed: "You resumed the AI", stopped: "You stopped the AI", goOn: "You let the AI go on",
	});
	assert.equal(needsYou("made-up reason"), "Needs you: made-up reason");
	const src = (f: string) => readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");
	assert.ok(!src("agent-open.ts").includes("export const OPEN_TEXT"), "agent-open.ts imports them");
	assert.match(src("agent-open.ts"), /import \{ OPEN_TEXT \} from "\.\/wasmdroid-text\.ts";/);
	const session = src("android-agent.ts");
	assert.ok(!/row\((`|")(You |Needs you)/.test(session), "no row's words in android-agent.ts");
	assert.match(session, /import \{ SESSION_ROWS, needsYou \} from "\.\/wasmdroid-text\.ts";/);
});

test("texts: the Phone row's notes, the memory words and the AI cards' Android line", async () => {
	const t = await import("../src/wasmdroid-text.ts");
	assert.equal(t.KIND_NOTE_FULL, "2 GB for Android. Lite gives it 1.5 GB.");
	assert.equal(t.KIND_NOTE_LITE, "1.5 GB, Android's low-memory mode. Big apps close sooner in the background.");
	assert.deepEqual([2048, 1536, 4096, 1024].map(t.memoryText), ["2 GB", "1.5 GB", "4 GB", "1 GB"]);
	assert.equal(t.cardAndroid("17"), "Android 17");
	assert.equal(t.cardAndroid("17", true), "Android 17 Lite");
	assert.equal(t.cardAndroid("16", true), "Android 16", "only 17 has a lite phone");
});

test("status: savedAgo's texts", () => {
	const now = Date.parse("2026-12-29T12:00:00Z"), ago = (s: number) => savedAgo(now, now - s * 1000);
	assert.equal(savedAgo(now, null), "not saved");
	assert.equal(ago(0), "saved just now");
	assert.equal(ago(59), "saved just now");
	assert.equal(ago(60), "saved 1 min ago");
	assert.equal(ago(5 * 60 + 30), "saved 5 min ago");
	assert.equal(ago(59 * 60 + 59), "saved 59 min ago");
	assert.equal(ago(2 * 3600), "saved 2 h ago");
	assert.equal(ago(23 * 3600 + 59 * 60), "saved 23 h ago");
	assert.equal(ago(3 * 86400 + 7200), "saved 3 d ago");
	// A clock that went back since the save: just now, never a negative age.
	assert.equal(savedAgo(now, now + 5000), "saved just now");
	assert.equal(savedAgo(0, "unknown"), "saved", "saved, its time not known");
});

test("phones: the panel's foot is \"Load from file · about 400 MB once\"", () => {
	assert.equal(`${LOAD_FILE_LABEL} · ${LOAD_FILE_ONCE}`, "Load from file · about 400 MB once");
});

test("crashes: a crash's name in the list, the tab's name, the empty list's lines and the picker's notes", () => {
	const title = (kind: CrashKind, head: string) => crashTitle({ kind, head });
	assert.deepEqual(CRASH_KINDS, { crash: "Crash", native: "Native crash", anr: "Not responding" });
	// A Java crash: the last name of the throwable its head names, a nested class's too; a head that names none is a Crash.
	assert.equal(title("crash", "java.lang.NullPointerException: Attempt to invoke 'length()' on a null object"), "NullPointerException");
	assert.equal(title("crash", "  java.lang.OutOfMemoryError"), "OutOfMemoryError");
	assert.equal(title("crash", "java.lang.Throwable"), "Throwable");
	assert.equal(title("crash", "dev.debug.check.Main$BadStateException: no state"), "Main$BadStateException");
	for (const head of ["FATAL EXCEPTION: main", "dev.debug.check.Main$Boom: thrown", ""]) assert.equal(title("crash", head), "Crash", head);
	// With the text: the root cause, the last "Caused by:" (as "Unable to start activity" wraps the app's own exception).
	const wrapped = ["java.lang.RuntimeException: Unable to start activity ComponentInfo{dev.debug.check/dev.debug.check.Main}", "\tat android.app.ActivityThread.performLaunchActivity(ActivityThread.java:4000)",
		"Caused by: java.lang.IllegalStateException: wrapped", "\tat dev.debug.check.Main.a(Main.java:3)", "  Caused by: java.lang.NullPointerException: Attempt to read", "\tat dev.debug.check.Main.b(Main.java:9)"].join("\n");
	assert.equal(crashTitle({ kind: "crash", head: wrapped.split("\n")[0]!, text: wrapped }), "NullPointerException");
	assert.equal(crashTitle({ kind: "crash", head: "java.lang.IllegalStateException: x", text: "java.lang.IllegalStateException: x\n\tat a.B.c(B.java:1)" }), "IllegalStateException", "no cause: the head");
	assert.equal(crashTitle({ kind: "native", head: "signal 6 (SIGABRT)", text: "Caused by: java.lang.Error" }), "Native crash · SIGABRT", "a native crash keeps its signal");
	// A native crash: its signal, if the head names one; a phone that does not respond: its kind.
	assert.equal(title("native", "Fatal signal 11 (SIGSEGV), code 1 (SEGV_MAPERR), fault addr 0x0"), "Native crash · SIGSEGV");
	assert.equal(title("native", "signal 6 (SIGABRT), code -1 (SI_QUEUE)"), "Native crash · SIGABRT");
	assert.equal(title("native", "Abort message: 'check failed'"), "Native crash");
	assert.equal(title("anr", "Input dispatching timed out (java.lang.IllegalStateException)"), "Not responding");
	// The tab's name for screen readers, with the crashes not seen yet.
	assert.deepEqual([crashTabLabel(0), crashTabLabel(1), crashTabLabel(12)], ["Crashes", "Crashes, 1 new", "Crashes, 12 new"]);
	// The empty list: the app picked by its name, else its package; no app picked; the folded row of the other apps.
	assert.equal(noCrashesOf({ pkg: "dev.debug.check", label: "debug-check" }), "No crashes of debug-check.");
	assert.equal(noCrashesOf({ pkg: "dev.debug.check", label: null }), "No crashes of dev.debug.check.");
	assert.deepEqual([NO_CRASHES, otherAppsLine(2)], ["No crashes.", "Other apps · 2"]);
	// The picker's note: the app under test says so; no app yet.
	assert.equal(pickNote(true), "The app installed last. Logcat and Crashes show this app.");
	assert.equal(pickNote(false), "Logcat and Crashes show this app.");
	assert.equal(PICK_NONE, "Install an APK, or pick an app: Logcat and Crashes show it.");
});
