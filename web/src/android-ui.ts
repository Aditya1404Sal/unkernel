// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The android page's UI state: one store (store.ts createStore) that android.ts feeds through the setters below and
// the page's components (components/android/) read with useAndroidUi. android.ts keeps its own records (state,
// marks, facts: window.android) and the DOM properties it sets by id (.disabled of #row-back, #row-home, #row-apps,
// #row-power, #row-apk, #row-off, #sync and #stop, .hidden of #save; #cpus's options, value and disabled; .onclick of
// #row-save, #row-download and #row-share): React renders those elements once (#cpus disabled and #save hidden at
// first) and never writes those properties again, so a render never undoes a write of android.ts. Save my phone
// (#row-save) is the store's: shown with canSave, disabled once the session ended, aria-disabled while a save runs
// (its focus stays; android.ts ignores its clicks then). A share's cards (share, receive)
// and its questions are android.ts's to set, and their buttons its to wire; a share that sends holds a reload
// (reloadWith: SHARE_HOLDS).
// The browser's saved phone (savedPhone), Recent's card (welcome) and the update or gone card (oldSave) are
// android.ts's to set; New phone's pick (pickNewPhone, newPick) makes the stage start a new phone instead
// (stageContinues); their buttons (#continue-saved, #start-new, #delete-saved, #continue-old, #start-latest,
// #delete-gone) are wired by android.ts too, and so are the downloads of a saved phone (#row-download, #saved-download,
// #room-download, #download-first) and Load from file (#load-file, canLoad, loading, loadNote, loadRelease).
// The files portal's state (portal, hud, files*) is files-flow.ts's to set during a transfer (the portal shows only while
// files move), and its controls call files-flow.ts through filesApi(). A file drag's targets over the stage (drop) are
// android-apk.ts's to set, through uiDrop.
// The root terminal's state (term) is its session's (android-term.ts termSession, through uiTerm); the components reach
// the session through termApi, and setLayout tells it of a change of layout.
// The visit's Android version and the versions the page serves (android, versions) are android.ts's to set (uiAndroid);
// the switch (AndroidSwitch.tsx) picks another through chooseAndroid, its question (androidAsk) first while a phone
// runs, and a pick reloads the page on that version (pickAndroid). The question's Save and switch is android.ts's to wire;
// its dialog (switchProgress) is switchFlow's. The CPU count and the counts #cpus offers (cpus, cpusOffered) are
// android.ts's (uiCpus); the 4 | 8 control (CpuSeg.tsx) picks through #cpus (pickCpus).
// The Debug panel's state (debug) is per phone, keyed by the tab's phone number (debug.phone); its sessions write it
// (uiCrashes, uiPhoneDebug), and the panes reach the session (android-debug.ts) through debugApi, as termApi.
// The tab's phone (tab: its number, version, id, name and whether it is saved) is android.ts's to set (uiTab), once it
// has claimed it (tab-phone.ts); the number comes first (uiPhoneNumber), and names the tab's start mark.
// What the workbench has open is one record, bench (uiPanel, uiBottom, uiPower): the side panel, one at a time (Phones,
// Files, Debug, AI, Internet, Settings; More in the phone layout), the bottom panel's tab and the power key's menu (its
// items: powerItems), and the side and bottom panels' sizes (uiPanelW, uiBottomH, resetPanelSizes); the openers of its
// parts (uiPhonesOpen, uiDebugOpen, uiAgentPanel, uiFiles, showTerm, openMore) and their views (phonesShown,
// debugShown, filesShown, termShown) read and write it. The saved-phones
// drawer's rows (uiPhones) and its actions (setPhonesApi) are android.ts's, which PhonesDrawer.tsx calls through
// phonesApi. The AI panel reaches the AI's session and the link through agentApi and agentLinkApi, as termApi.
import { useSyncExternalStore } from "react";
import type { AgentLink, LinkRow, LinkUi } from "./agent-link.ts";
import type { AgentNet } from "./agent-net.ts";
import type { AgentApi } from "./android-agent.ts";
import type { AdbApi } from "./android-adb.ts";
import type { DebugApi } from "./android-debug.ts";
import type { DrawerGroup } from "./phones-drawer.ts";
import type { PhoneKey } from "./saved-phones.ts";
import type { NetApi } from "./android-net.ts";
import type { DeviceApi } from "./android-device.ts";
import type { DropUi } from "./android-drop.ts";
import type { FolderCount, SharedFile } from "./android-files.ts";
import {
	BOTTOM_H_KEY, BOTTOM_MIN_H, PANEL_W, PANEL_W_KEY, chooseBench, clampBottomH, clampPanelW, panelRanges, type Bars, type PanelRange, type PanelRanges, type Size,
} from "./android-layout.ts";
import type { PrefetchOutcome } from "./android-prefetch-version.ts";
import type { StatusApi } from "./android-status.ts";
import type { TermApi } from "./android-term.ts";
import { transferRow, withTransfer, type Transfer, type TransferStart } from "./android-transfers.ts";
import type { Shown, ThemePref, watchTheme } from "./android-theme.ts";
import { CPUS_KEY, storedCount } from "./android-manifest.ts";
import { madeUpName, nameProblem } from "./phone-names.ts";
import { KIND_KEY, hasPhoneRow, pickKind } from "./wasmdroid-kind.ts";
import { ANDROID_KEY, DEFAULT_ANDROID, switchPick, type AndroidVersion } from "./android-versions.ts";
import { releaseHref, type Release, type SaveChoice } from "./releases.ts";
import type { GetState, SendState } from "./share.ts";
import { createStore } from "./store.ts";
import { reloadFor, type Next } from "./wasmdroid-delete.ts";
import { markSetUp, setUpSeen } from "./agent-setup.ts";
import { NEWS_SEEN_KEY, hasNews, markNewsSeen } from "./wasmdroid-news.ts";
import { relayDown, relayRow, withoutWisp, type RelayAt, type RelayChoice, type RelayUse } from "./wasmdroid-relay.ts";
import { startMarkOf } from "./wasmdroid-report.ts";
import {
	AFTER_SWITCH, AI_MARKS, LINK_ROWS, LOCK_SCREEN_LABEL, MB, RESTART_LABEL, SAVE_HOLDS, SAVING_LABEL, SHARE_HOLDS, TURN_OFF_LABEL, WHATS_NEW, gettingRow, openingTitle, readyRow, resChoices,
	savedRow, savingRow, switchingTitle,
	type FilesTab, type Kept, type LinkWait, type ResChoice,
} from "./wasmdroid-text.ts";
import { resOf, type Circle, type Res, type Variant } from "./wasmdroid-visit.ts";
import { LOCAL_RUN, RES_KEY, localRelayHost } from "./wasmdroid.ts";

/**
 * The browser's saved phone, once read (PhoneSlot.read): its id (never shown), when it was made (ISO), its size in bytes, its CPUs, memory and screen,
 * its Android version (the visit's); `mine`: this page continues it (its build is this page's); `slower`: the cores line
 * (coresNote) when this computer has fewer cores than its CPUs.
 */
export type SavedPhone = { id: string; made: string; bytes: number; cpus: number; memoryMiB: number; width: number; height: number; android: AndroidVersion; mine: boolean; slower: string | null };

/**
 * A toast: it goes after TOAST_MS; `stay`: an end or a refusal to read, until a press on the phone (uiPhonePress),
 * STAY_MS or the next toast; `progress`: a stage of a long action (a Save), until the next toast.
 */
export type Toast = { msg: string; stay?: true; progress?: true };

/** A report as the two links that open the visitor's mail app, or Gmail, with its text filled in. */
export type ReportLinks = { mailto: string; gmail: string };

/** The root terminal's two shapes (android-term.ts): a pty in the panel on wide pages, the line console on stacked ones. */
export type TermShape = "pty" | "line";
/** A line of the line console: a command as typed (after its prompt), the shell's output, or the page's own note. */
export type ConsoleLine = { readonly id: number; readonly kind: "cmd" | "out" | "note"; readonly text: string };
/** The root terminal as the page shows it: its session's state (termSession keeps it); whether it shows is bench's (termShown). */
export interface TermUi {
	/** A machine runs that a shell can start in (termSession's ready). */
	ready: boolean;
	/** The shape of the session, once one started. */
	shape: TermShape | null;
	state: "none" | "opening" | "open" | "ended";
	/** Why the session ended or did not start (termEndText, termFailed), else null. */
	note: string | null;
	/** The console: a command runs (Stop shows), and the shell's folder (its prompt's). */
	running: boolean;
	cwd: string;
	/** The console's lines (ConsoleFeed), at most once a frame. */
	lines: readonly ConsoleLine[];
	/** Ctrl is latched for the next key or typed character. */
	ctrl: boolean;
}
/** No terminal yet. */
export const TERM_NONE: TermUi = { ready: false, shape: null, state: "none", note: null, running: false, cwd: "/", lines: [], ctrl: false };

/** The sender's share card: the save for it, the share's own states, its end (`copy`: the save's `made`, for Download a copy). */
export type ShareUi = { stage: "saving" } | SendState | { stage: "sent"; bytes: number; ms: number } | { stage: "ended"; text: string; copy?: string };
/** The receiver's card: the share's own states, or its end. */
export type ReceiveUi = GetState | { stage: "ended"; text: string };

/**
 * The files portal, shown only while files move: closed; files going in (the move's step, and the card of the i-th file
 * of n: its name, size and the bytes sent of it; `ring`: the progress ring shows) or a Save going out (its step and the
 * name it is saved under). A transfer runs exactly while the portal is `in` or `out` (files-flow.ts transferring()).
 */
export type PortalUi =
	| { kind: "closed" }
	| { kind: "in"; step: "suck" | "send" | "beam" | "close"; name: string; size: number; i: number; n: number; got: number; ring: boolean }
	| { kind: "out"; step: "read" | "fly" | "close"; name: string };
/** The message after a transfer: hudText's words, on the phone's screen or over the stage, its step, and an id for each new one. */
export type HudUi = { title: string; line: string; tap: boolean; tone: "ok" | "warn"; where: "phone" | "stage"; step: "open" | "show" | "end"; id: number };
/**
 * One folder's files: being read, the answer (newest first; `more`: older files left out; `guestNow`: the guest's
 * clock in seconds; `at`: Date.now() of the answer), or why it could not be read.
 */
export type FilesListUi =
	| { tab: FilesTab; state: "reading" }
	| { tab: FilesTab; state: "ok"; files: readonly SharedFile[]; more: number; guestNow: number; at: number }
	| { tab: FilesTab; state: "error"; why: string };
/**
 * The tree's six folders: being read, their counts and the room (the bytes files can still take, the phone's free room
 * less FILES_MARGIN, null when unknown), or why they could not be read.
 */
export type FoldersUi = { state: "reading" } | { state: "ok"; folders: readonly FolderCount[]; room: number | null } | { state: "error"; why: string };
/** What the files portal's controls call (files-flow.ts filesFlow; android.ts sets it with setFilesApi). */
export interface FilesApi {
	/** Files into the phone's Download folder (`folders`: folders dropped with them, refused). */
	take(files: readonly File[], folders: number, via: "drop" | "target" | "pick"): void;
	/** Ends the files going in; the ones landed stay. */
	cancel(): void;
	/** Opens a folder in the tree and reads its files into filesList. */
	list(tab: FilesTab): void;
	/** Reads the six folders' counts and the room into filesFolders, and the open folder's files again. */
	refresh(): void;
	/** Saves one listed file to the computer. */
	save(f: SharedFile): void;
	/** Saves a folder's files as one .zip: the open folder's whole list, else the folder listed first (up to ZIP_MAX_ENTRIES). */
	saveAll(tab: FilesTab): void;
	/** The HUD's tap: Download opens on the phone, then the HUD goes. */
	openDownloads(): void;
}

/** A crash row's kind, an app on the phone (its package, user id and label when known). */
export type CrashKind = "crash" | "native" | "anr";
export interface AppRef { pkg: string; uid: number; label: string | null }
/** A crash: when it came (ms), the app or process, its kind, its first line (head), its full text, its pid and a note. */
export interface CrashRow { id: number; at: number; pkg: string; label: string | null; kind: CrashKind; head: string; text: string; pid: number; note: string }
/** A line of the live log. */
export interface LogLine { id: number; time: string; level: string; tag: string; msg: string }
/** adb in the page: allowed, the person's relay and the link to it, the relay's port for the phone, a note. */
export interface AdbUi {
	allow: boolean;
	relay: "unknown" | "checking" | "running" | "old" | "none";
	link: "off" | "starting" | "waiting" | "connected" | "busy" | "failed";
	port: number | null;
	note: string | null;
}
export type ScreenPick = { preset: "small" | "this" | "large" | "tablet" } | { preset: "custom"; w: number; h: number; dpi: number };
export type LocationPick = { kind: "off" } | { kind: "city"; city: string } | { kind: "custom"; lat: number; lon: number };
export type NetPreset = "fast" | "4g" | "3g" | "slow" | "offline";
/** The device values the person picks (`tz`: "auto" or an IANA id), and with them the network, whether the phone's own were read, a note. */
export interface DeviceWant { screen: ScreenPick; lang: string; tz: string; loc: LocationPick }
export interface DeviceUi extends DeviceWant { net: NetPreset; read: boolean; note: string | null }
/** One phone's Debug state: its crash rows and how many are not seen yet, the app under test, the apps, the live log, adb, the device. */
export interface PhoneDebug {
	crashes: readonly CrashRow[];
	unseen: number;
	app: AppRef | null;
	apps: readonly AppRef[];
	/** The live log; `live` while its reader runs (android-debug.ts), which Logcat's Live shows. */
	log: { app: AppRef | null; lines: readonly LogLine[]; paused: boolean; filter: string; live?: true };
	adb: AdbUi;
	device: DeviceUi;
}
/** The Debug state: for the tab's phone number, each phone's (bench.panel says whether its panel is open). */
export interface DebugUi { phone: number; phones: Readonly<Record<number, PhoneDebug>> }
/** A phone with no Debug state yet. */
export const PHONE_DEBUG_NONE: PhoneDebug = {
	crashes: [], unseen: 0, app: null, apps: [], log: { app: null, lines: [], paused: false, filter: "" },
	adb: { allow: false, relay: "unknown", link: "off", port: null, note: null },
	device: { screen: { preset: "this" }, lang: "en-US", tz: "auto", loc: { kind: "off" }, net: "fast", read: false, note: null },
};

/**
 * An AI's hold on a phone (android-agent.ts): off (none accepted), accepted, driving (from its first call), paused (the
 * person's input), asking (ask_person's card), person (the person's turn), stopped, saving.
 */
export type AgentState = "off" | "accepted" | "driving" | "paused" | "asking" | "person" | "stopped" | "saving";
export type AskKind = "password" | "code" | "payment" | "captcha" | "confirm" | "other";
/** A row of the AI panel's Steps: at is its time (Date.now()); by: the AI's step, the person's, or the link's. */
export interface AgentStep { id: number; at: number; text: string; by: "ai" | "person" | "link" }
/**
 * One phone's AI state: the person's phone or an agent's, the state, the step shown, the open ask, the steps (newest
 * first), a note; its AI link (agent-link.ts: null before its phone runs), where its internet goes, and whether its
 * link was on in this page (linked: an off link after that reads ended).
 */
export interface AgentUi {
	by: "person" | "agent"; state: AgentState; step: string | null; ask: { kind: AskKind; reason: string } | null; steps: readonly AgentStep[]; note: string | null;
	link: LinkUi | null; net: AgentNet["via"]; linked: boolean;
}
/**
 * The AI panel: for the tab's phone number, each phone's state; whether this page passed the human check (the mode goes
 * on only after it), the last look for the relay on this computer (its /agent/: checkAgentRelay), and whether an AI has
 * connected before (the stored set-up mark). bench.panel says whether it is open.
 */
export interface AgentPanelUi { phone: number; phones: Readonly<Record<number, AgentUi>>; human: boolean; relay: AdbUi["relay"]; setUp: boolean }
/** A phone with no AI state yet. */
export const AGENT_NONE: AgentUi = { by: "person", state: "off", step: null, ask: null, steps: [], note: null, link: null, net: "none", linked: false };
/** The steps a phone keeps; a step's and an ask's reason's most characters (code points). */
export const AGENT_STEPS_MAX = 50, STEP_CHARS = 80, REASON_CHARS = 120;

/** The workbench's side panels, one at a time: "more" is the phone layout's More (a wide page has Settings instead). */
export type BenchPanel = "phones" | "files" | "debug" | "ai" | "net" | "settings" | "more";
/** The bottom panel's tabs (the phone layout opens each as a sheet). */
export type BottomTab = "logcat" | "crashes" | "terminal" | "steps" | "transfers";
/** The notices: each is a v12 note, by its element's id. */
export type NoticeId = "relay-down" | "android-error" | "fresh" | "saved" | "last-stopped" | "phones-warn" | "low-memory";
/**
 * What the workbench has open, its one record: the side panel (null: none), the bottom panel's tab and whether it is
 * open, how the side panel meets the stage (chooseBench), the notices the bell holds (hidden behind it on a wide page)
 * and those closed, each until its cause comes again, the command list or the shortcuts list over the page, and the
 * power key's menu (PowerKey.tsx). `panelW`, `bottomH`: the side panel's width and the open bottom panel's height a
 * person set (or kept from a visit before), clamped to the window at the last layout pass (setLayout); null: the
 * defaults (280 px, the 2 : 1 split), also before the first pass. `ranges`: their handles' values (Splitter.tsx), the
 * last wide pass's (panelRanges).
 */
export interface BenchUi {
	panel: BenchPanel | null;
	bottom: BottomTab;
	bottomOpen: boolean;
	side: "push" | "overlay";
	panelW: number | null;
	bottomH: number | null;
	ranges: PanelRanges;
	bell: readonly NoticeId[];
	closed: readonly NoticeId[];
	palette: "commands" | "keys" | null;
	power: boolean;
}
/** The handles' values before the first wide layout pass: no window yet (the page starts in the phone layout, with no handle). */
export const RANGES_NONE: PanelRanges = { side: { now: PANEL_W, max: PANEL_W }, bottom: { now: BOTTOM_MIN_H, max: BOTTOM_MIN_H } };

export interface AndroidUi {
	/** The status lines, a copy of android.ts's state (uiStatus: at most one a frame). */
	status: Record<string, string>;
	/** The toast (uiToast). */
	toast: Toast | null;
	/** The sheet open over the page, if any. */
	sheet: "about" | "details" | "whatsnew" | null;
	/** The element About opens at (the relay guide's way back), else null: About opens at its top. */
	aboutAt: string | null;
	/** Internet opened with the relay guide from About or Debug (openRelayGuide): its back link goes there; null once another panel opens or Internet closes. */
	relayBack: "about" | "debug" | null;
	/** The Internet card picked and not stored yet: Your relay (the guide's steps) or Your server (its field); null: the stored choice's card. */
	relayPick: "relay" | "server" | null;
	/** What's new has an entry this browser has not read: the brand row's sign (wasmdroid-news.ts); read when the store is made. */
	news: boolean;
	/** Advanced (This phone's fold) is open. */
	advanced: boolean;
	/**
	 * Install APK's label and progress while an install runs (the share of its bytes sent; null while none are, and while
	 * Android installs), and its fill line's share (`sent`: the last share told, 0 before any), else null.
	 */
	apkBusy: { label: string; progress: number | null; sent: number } | null;
	/** Why Android does not run on this visit: a card among the notices (Notices.tsx). */
	error: { title: string; msg: string } | null;
	/** A Save's files, as links to download (again). */
	saved: Array<{ name: string; url: string; mib: number }> | null;
	/** A restore whose screen failed its check: why, and the link that boots fresh. */
	fresh: { why: string; href: string } | null;
	/** What runs (a fresh boot, a restore, nothing), in a sentence. */
	what: string;
	/** The session's CPU count, once known, and the counts #cpus offers (New phone's CPUs draws them: CpuSeg.tsx). */
	cpus: number | null;
	cpusOffered: readonly number[];
	/** The CPU question (askCpus) while it is open: the count asked for, its text, and its answer. */
	cpuAsk: { n: number; text: string; resolve: (ok: boolean) => void } | null;
	/** Restart Android's question (RestartQuestion.tsx) while it is open: for Restart Android, or for a change of the running phone's screen (`res`) or Kind (`kind`). */
	restartAsk: { res?: Res; kind?: Variant } | null;
	/** The session ended: a Save ended it, or the machine stopped (Off, Stop, a failure). */
	ended: boolean;
	/** The theme the page shows (android-theme.ts), and the visitor's choice of it (Look). */
	theme: Shown;
	look: ThemePref;
	/** The landing's circle, and what the ready state's files are kept as. */
	circle: Circle;
	kept: Kept | null;
	/** The screen size chosen, and whether the site serves 1440p (the switch shows only then). */
	res: Res;
	has1440: boolean;
	/** The screen size the running phone has (Start sets it; `res` may change after, for the next visit), else null. */
	ran: Res | null;
	/** Before Start (the start block in the phone's screen) or the running phone. */
	phase: "landing" | "phone";
	/** The workbench ("wide") or the phone layout ("stack"); setLayout. */
	layout: "wide" | "stack";
	/** Full screen is on (#left fills the screen: uiFull, from android-main.tsx). */
	full: boolean;
	/** What the workbench has open (BenchUi). */
	bench: BenchUi;
	/**
	 * The links of the report to the site's contact (reportLinks): a visit that cannot run shows them; the panel's Report
	 * a problem makes them at its click.
	 */
	report: ReportLinks | null;
	/** The same, for the notice that the last visit stopped while Android was starting (landing only). */
	lastStopped: ReportLinks | null;
	/** The last-stopped notice's links are still being made (a HEAD is pending): the low-memory warning waits. */
	lastStoppedPending: boolean;
	/** The running phones outgrow this computer (phonesWarning's sentence), else null. */
	phonesWarn: string | null;
	/** The human check asks the person (Turnstile's interactive step), in the phone's screen. */
	humanAsks: boolean;
	/** The Delete question that is open: Settings' Delete everything, or This phone's Delete download ("settings"); else null. */
	confirmDelete: "everything" | "settings" | null;
	/** The browser refused the page's storage, so Delete or Restart cannot run. */
	noStorage: boolean;
	/** "Will my app work?" (ApkPanel.tsx) is open. */
	apkPanel: boolean;
	/** The page's link as text to copy by hand, after Copy link could not write it to the clipboard (copyLink). */
	copyText: string | null;
	/** The phone's internet as android.ts knows it (setNet): "off" without a Wisp server or while none answers; null: unknown (also once its connection closed). */
	net: "on" | "off" | null;
	/** The running machine's address on the browser's LAN (uiLan; lanShown says when it is shown), else null. */
	lan: string | null;
	/**
	 * The relay (uiRelay, at load): the one in use (wasmdroid-relay.ts relayFor), the choice stored now (uiRelayStored,
	 * uiRelayChosen) and what relayFor took besides it (at.param: the address's ?wisp=, null once a choice made here
	 * took it off); null until android.ts has read it.
	 */
	relay: { use: RelayUse; stored: RelayChoice; at: RelayAt } | null;
	/** performance.now() when the phone became touchable; null before that and once it stopped (setRunningSince). */
	runningSince: number | null;
	/** Bytes this visit downloads before Start, kernel included (setDownloadTotal); null until android.ts knows them. */
	downloadTotal: number | null;
	/**
	 * The image's pieces the running phone gets in the background (uiPieces): their bytes and how many are in, the stored
	 * ones counted; `done` once all are in (or none was left to get); `network`: none comes and the phone reads the image
	 * from the server (no stored front, a fresh boot with pieces left, a refused front). Null before they are planned, at
	 * touchable.
	 */
	pieces: { got: number; total: number; done: boolean; network?: true } | null;
	/** Save my phone is offered (a snapshot session runs: uiCanSave), a save of it runs (uiSaving), and the share of its bytes made (0 from its start). */
	canSave: boolean;
	saving: boolean;
	saveProgress: number | null;
	/** The card after a save (SaveCards.tsx): the save's size in bytes and when it was made (ISO); null: none, or Not now. */
	savedCard: { bytes: number; made: string } | null;
	/** A save refused for want of room: the browser's free bytes and the bytes it needs (roomLine), until the next save. */
	saveRoom: { free: number; need: number } | null;
	/** The room line's copy, as a link to take it by hand (its Blob URL, which android.ts revokes), until the next save. */
	copyFile: { name: string; url: string; bytes: number } | null;
	/** The browser's saved phone, of any build (Delete names it), else null; once android.ts has read it, and after each save. */
	savedPhone: SavedPhone | null;
	/**
	 * A saved phone this page cannot read (saved-phone.ts Unreadable: what could be read of it), else null: the landing's
	 * card says so and offers Delete save.
	 */
	unreadableSave: { release: string | null; made: string | null } | null;
	/** The bytes each served version's download keeps in this browser, read while Settings shows (storedBytes). */
	downloads: Partial<Record<AndroidVersion, number>>;
	/** What Delete everything removes of the saved phones (deletesOf): how many, their bytes, the one's time and whether it reads; null: not counted. */
	deletes: { count: number; bytes: number; made: string | null; readable: boolean } | null;
	/** The welcome card shows (a saved phone this page continues, on a landing that waits for the visitor): `note` says why the last Continue failed, or that another tab holds the save. */
	welcome: { note: string | null } | null;
	/**
	 * The update card (a saved phone of another kept release's build: `choice` names it and the latest, `here` whether
	 * this page is the latest) or the gone card (no kept release runs it), on the landing; `note`: why Delete save failed.
	 */
	oldSave: { choice: Exclude<SaveChoice, { kind: "continue" }>; here: boolean; note: string | null } | null;
	/** Delete save's question (askDeleteSave) while it is open: its answer. */
	deleteSaveAsk: { resolve: (ok: boolean) => void } | null;
	/** Load from file (PhonesPanel.tsx) may run (a visit that waits for Start), one runs, and why the last file was not loaded (with its release's page, when another kept release runs it). */
	canLoad: boolean;
	loading: boolean;
	loadNote: string | null;
	loadRelease: Pick<Release, "id" | "path"> | null;
	/** The sender's share card and the receiver's card (null: none). */
	share: ShareUi | null;
	receive: ReceiveUi | null;
	/** The question before a share (askShare), and the receiver's question about the running phone (askReceiveRunning), while open. */
	shareAsk: { resolve(ok: boolean): void } | null;
	receiveAsk: { resolve(a: "download" | "nosave" | null): void } | null;
	/** The files portal (PortalUi) and the message after a transfer (HudUi), else null. */
	portal: PortalUi;
	hud: HudUi | null;
	/** A file drag over the page: the stage's targets and the one under the pointer (uiDrop), else null. */
	drop: DropUi | null;
	/** The tree's open folder (null: none) and its list (null: not read yet); filesShown says whether the panel is open. */
	filesTab: FilesTab | null;
	/** DCIM is open in the tree, showing Camera under it. */
	filesDcimOpen: boolean;
	filesList: FilesListUi | null;
	/** The tree's six folders (null: not read yet). */
	filesFolders: FoldersUi | null;
	/** Add files' label while files go in ("Sending 42%"), else null. */
	filesTile: string | null;
	/** The path a Save reads now (Save all: each in turn), else null. */
	filesSaving: string | null;
	/** The folder a Get as .zip runs for, from the press to its end, else null. */
	filesZip: FilesTab | null;
	/** The Transfers tab's rows: this tab's file transfers and APK installs, newest first (android-transfers.ts). */
	transfers: readonly Transfer[];
	/** The root terminal (TermUi). */
	term: TermUi;
	/** The visit's Android version, the versions the page serves (ascending), and the landing's Screen note for them (setNote; null: none). */
	android: AndroidVersion;
	/** The kind of phone the visit starts (android.ts visitVariant): New phone in a new tab asks for the same. */
	kind: Variant;
	versions: readonly AndroidVersion[];
	freshNote: string | null;
	/** The Screen switch's sizes for the version at the visit's CPU count, upwards, with their notes (resChoices). */
	sizes: readonly ResChoice[];
	/** The other served versions whose saved phone the browser keeps (the landing's line under the Android switch), ascending. */
	otherSaves: readonly AndroidVersion[];
	/** The version question (AndroidQuestion.tsx) while it is open: the version picked while a phone runs. */
	androidAsk: AndroidVersion | null;
	/** Save and switch's dialog (switchFlow) while it is open, else null. */
	switchProgress: SwitchProgress | null;
	/** The Debug panel (DebugUi). */
	debug: DebugUi;
	/** The tab holds its phone number (uiPhoneNumber, uiTab): until then debug.phone's 0 is no phone of this tab's. */
	numbered: boolean;
	/** The AI panel and each phone's AI state (AgentPanelUi); android-agent.ts writes it through uiAgent. */
	agent: AgentPanelUi;
	/** The phone this tab runs, once claimed (uiTab), else null. */
	tab: TabPhone | null;
	/** The Save card (null: closed). */
	saveName: SaveNameUi | null;
	/** The saved-phones drawer's rows by version and its toast; phonesShown says whether it is open. */
	phones: { groups: readonly DrawerGroup[]; toast: string | null };
	/** Open here's question while this tab runs a phone (OpenQuestion, PhonesDrawer.tsx): the phone to open, its words. */
	openAsk: { key: PhoneKey; title: string; note: string } | null;
	/** New phone was picked on the landing (pickNewPhone): the stage starts a new phone, not the saved one (stageContinues). */
	newPick: boolean;
}

/** The tab's phone: its number n (adb port, LAN address), version, saved-phone id (never shown), name and whether it is saved. */
export interface TabPhone { n: number; v: AndroidVersion; id: string; name: string; saved: boolean }

/**
 * Save and switch from `from` to `to`: the save's share made (null: no number) and its end, and the early download of
 * `to`'s files (prefetchVersion): its bytes and its state.
 */
export type SwitchProgress = {
	to: AndroidVersion;
	from: AndroidVersion;
	save: { fraction: number | null; done: boolean };
	get: { got: number; total: number; state: "running" | PrefetchOutcome };
};

export const androidUi = createStore<AndroidUi>({
	status: {}, toast: null, sheet: null, aboutAt: null, relayBack: null, relayPick: null, news: hasNews(() => localStorage.getItem(NEWS_SEEN_KEY), WHATS_NEW[0]!.date), advanced: false, apkBusy: null, error: null, saved: null, fresh: null,
	what: "", cpus: null, cpusOffered: [], cpuAsk: null, restartAsk: null, ended: false, theme: "dark", look: "auto",
	circle: { kind: "checking" }, kept: null, res: "1080", ran: null, has1440: false, phase: "landing", apkPanel: false, confirmDelete: null, noStorage: false, report: null, lastStopped: null, lastStoppedPending: false, phonesWarn: null, humanAsks: false,
	copyText: null, layout: "stack", full: false, bench: { panel: null, bottom: "logcat", bottomOpen: false, side: "overlay", panelW: null, bottomH: null, ranges: RANGES_NONE, bell: [], closed: [], palette: null, power: false }, net: null, lan: null, relay: null, runningSince: null, downloadTotal: null, pieces: null,
	canSave: false, saving: false, saveProgress: null, savedCard: null, saveRoom: null, copyFile: null, savedPhone: null, unreadableSave: null, deletes: null, downloads: {}, welcome: null, oldSave: null, deleteSaveAsk: null,
	canLoad: false, loading: false, loadNote: null, loadRelease: null,
	share: null, receive: null, shareAsk: null, receiveAsk: null, term: TERM_NONE,
	portal: { kind: "closed" }, hud: null, drop: null, filesTab: "Download", filesDcimOpen: false, filesList: null, filesFolders: null, filesTile: null, filesSaving: null, filesZip: null, transfers: [],
	android: DEFAULT_ANDROID, kind: "full", versions: [DEFAULT_ANDROID], freshNote: null, sizes: resChoices(DEFAULT_ANDROID, 4), otherSaves: [], androidAsk: null, switchProgress: null,
	debug: { phone: 0, phones: { 0: PHONE_DEBUG_NONE } }, numbered: false, agent: { phone: 0, phones: {}, human: false, relay: "unknown", setUp: setUpSeen((k) => localStorage.getItem(k)) }, tab: null, saveName: null,
	phones: { groups: [], toast: null }, openAsk: null, newPick: false,
});

/** Full screen came on or went (the browser's fullscreenchange). */
export const uiFull = (full: boolean) => androidUi.set({ full });

/** A field of the page's UI state; the component re-renders when it changes. A render to text (the tests) reads it too. */
export function useAndroidUi<U>(select: (s: AndroidUi) => U): U {
	const now = () => select(androidUi.get());
	return useSyncExternalStore(androidUi.subscribe, now, now);
}

type ThemeWatch = ReturnType<typeof watchTheme>;
/** The page's theme (watchTheme), which android-main.tsx starts before the first render (uiTheme). */
export let pageTheme: ThemeWatch;
/** Keeps the page's theme as pageTheme, the theme it shows and the choice in the store. */
export function uiTheme(t: ThemeWatch) {
	pageTheme = t;
	androidUi.set({ theme: t.shown(), look: t.pref() });
}
/** Calls `f` whenever the shown theme or the choice changes (a new choice can keep the theme: Dark on a dark computer). */
export function onTheme(f: (shown: Shown) => void) {
	let { theme, look } = androidUi.get();
	androidUi.subscribe(() => {
		const now = androidUi.get();
		if (now.theme === theme && now.look === look) return;
		({ theme, look } = now);
		f(theme);
	});
}

/** The next frame's callback (a timer where there are no frames, as in a unit test). */
const nextFrame: (f: () => void) => unknown = typeof requestAnimationFrame === "function" ? requestAnimationFrame : (f) => setTimeout(f, 16);
let statusQueued: Record<string, string> | null = null;
/**
 * The status lines (`state`, android.ts's record), copied into the store at the next frame: a run of lines (a
 * restore's decode writes one per 32 MiB, on the thread that decodes) costs one copy and one render.
 */
export function uiStatus(state: Record<string, string>) {
	const queued = statusQueued !== null;
	statusQueued = state;
	if (queued) return;
	nextFrame(() => {
		const s = statusQueued!;
		statusQueued = null;
		androidUi.set({ status: { ...s } });
	});
}
export const setCircle = (circle: Circle) => androidUi.set({ circle });
export const setKept = (kept: Kept | null) => androidUi.set({ kept });
export const setRes = (res: Res) => androidUi.set({ res });
export const setRan = (ran: Res | null) => androidUi.set({ ran });
export const setHas1440 = (has1440: boolean) => androidUi.set({ has1440 });
export const setPhase = (phase: AndroidUi["phase"]) => androidUi.set({ phase });
/** The page was measured once: its first layout is the load's. */
let measured = false;
/** The side panel the crossing into the phone layout closed for the bottom tab's sheet; the crossing back may open it again. */
let dropped: BenchPanel | null = null;
/** A size kept in localStorage, read at load: whole px, else null (none kept, not a size, or the browser refuses storage). */
function keptSize(key: string): number | null {
	try {
		const v = localStorage.getItem(key);
		const n = v === null || v.trim() === "" ? NaN : Number(v);
		return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
	} catch {
		return null;
	}
}
/** Keeps a size (null: forgets it); a browser that refuses storage keeps it for this visit only. */
function keepSize(key: string, v: number | null): void {
	try {
		if (v === null) localStorage.removeItem(key);
		else localStorage.setItem(key, String(v));
	} catch {
		// refused: no NO_STORAGE card for a size
	}
}
/**
 * The sizes as set (or kept from a visit before); each layout pass clamps them to its window into bench, so a window
 * that grows back gets them again. The last pass's window, screen and bars lay the page out again when one is set.
 */
const sizes = { panelW: keptSize(PANEL_W_KEY), bottomH: keptSize(BOTTOM_H_KEY) };
let lastPass: { win: Size; screen: Size; bars: Bars } | null = null;
/**
 * chooseBench's pick, set on a change. The load opens Phones on a wide page (nothing in the phone layout). A crossing
 * keeps the open panel (More is Settings on a wide page, and Settings More in the phone layout) and an open bottom tab,
 * then tells the terminal's session (layoutChanged), which ends a shell of the other layout's shape: the new layout's
 * view shows that end and New shell. The phone layout shows one sheet: a wide page's open bottom tab keeps its place
 * there and the side panel closes (a wide page opens Phones by itself, a bottom tab only by a press); the crossing back
 * opens that panel again while the bottom tab's sheet still shows, no panel is open there, and the panel is on.
 * A wide pass also gives the handles' values (ranges), so a window that moves only the limits still reaches them.
 */
export function setLayout(win: Size, screen: Size, bars: Bars = {}) {
	lastPass = { win, screen, bars };
	const now = androidUi.get(), b = now.bench;
	const panelW = sizes.panelW === null ? null : clampPanelW(sizes.panelW, win);
	const bottomH = sizes.bottomH === null ? null : clampBottomH(sizes.bottomH, win, bars);
	const { layout, side } = chooseBench(win, screen, { panel: b.panel !== null, bottomOpen: b.bottomOpen, panelW, bottomH, ...bars });
	const ranges = layout === "wide" ? sameRanges(b.ranges, panelRanges(win, bars, panelW, bottomH)) : b.ranges;
	const load = !measured;
	measured = true;
	const crossed = now.layout !== layout;
	if (!crossed && b.side === side && b.panelW === panelW && b.bottomH === bottomH && b.ranges === ranges && !(load && layout === "wide")) return;
	let panel = crossed && b.panel ? panelFor(b.panel, layout) : b.panel;
	const back = crossed && layout === "wide" ? dropped : null;
	if (crossed) dropped = null;
	if (crossed && layout === "stack" && b.bottomOpen) [dropped, panel] = [b.panel, null];
	if (back && panel === null && b.bottomOpen && railOn(now, back)) panel = panelFor(back, layout);
	if (load && layout === "wide") panel ??= "phones";
	androidUi.set({ layout, bench: { ...b, panel, side, panelW, bottomH, ranges }, ...(panel === null && b.panel !== null ? { relayBack: null } : {}) });
	if (crossed) termApi()?.layoutChanged(layout);
}
/** `was` while `next` holds the same values (a component reads the record by reference), else `next`. */
function sameRanges(was: PanelRanges, next: PanelRanges): PanelRanges {
	const same = (a: PanelRange, b: PanelRange) => a.now === b.now && a.max === b.max;
	return same(was.side, next.side) && same(was.bottom, next.bottom) ? was : next;
}
/** The last layout pass again, with the sizes as now set. */
function relayout(): void {
	if (lastPass) setLayout(lastPass.win, lastPass.screen, lastPass.bars);
}
/**
 * The side panel's width (null: the default): clamped to the window of the last layout pass, kept in localStorage (null
 * forgets it), and the page laid out again. Before the first pass there is no window and no panel to size: nothing;
 * NaN is no size: nothing either.
 */
export function uiPanelW(w: number | null): void {
	if (!lastPass || Number.isNaN(w)) return;
	sizes.panelW = w === null ? null : clampPanelW(w, lastPass.win);
	keepSize(PANEL_W_KEY, sizes.panelW);
	relayout();
}
/** The open bottom panel's height, its tab row in it (null: the 2 : 1 split), as uiPanelW. */
export function uiBottomH(h: number | null): void {
	if (!lastPass || Number.isNaN(h)) return;
	sizes.bottomH = h === null ? null : clampBottomH(h, lastPass.win, lastPass.bars);
	keepSize(BOTTOM_H_KEY, sizes.bottomH);
	relayout();
}
/** Both panels back to their defaults (the command list's Reset panel sizes): both keys removed. */
export function resetPanelSizes(): void {
	sizes.panelW = sizes.bottomH = null;
	keepSize(PANEL_W_KEY, null);
	keepSize(BOTTOM_H_KEY, null);
	androidUi.set((s) => ({ bench: { ...s.bench, panelW: null, bottomH: null } }));
	relayout();
}
export const setNet = (net: AndroidUi["net"]) => androidUi.set({ net });
/** The visit's relay, the choice read at load and what relayFor took besides it (android.ts, once). */
export const uiRelay = (use: RelayUse, choice: RelayChoice, at: RelayAt) => androidUi.set({ relay: { use, stored: choice, at } });
/** A choice another tab stored; nothing before android.ts read the relay. */
export const uiRelayStored = (stored: RelayChoice) => androidUi.set((s) => (s.relay ? { relay: { ...s.relay, stored } } : {}));
/** A choice made on this page (the Internet group, the no-answer notice): ?wisp= leaves the address, so Restart runs the choice. */
export function uiRelayChosen(stored: RelayChoice) {
	if (new URL(location.href).searchParams.has("wisp")) history.replaceState(history.state, "", withoutWisp(location.href));
	androidUi.set((s) => (s.relay ? { relay: { ...s.relay, stored, at: { ...s.relay.at, param: null } } } : {}));
}
/** What the Internet group shows is not the relay in use: it applies when Android restarts. */
export const relayPending = (s: AndroidUi): boolean => !!s.relay && relayRow(s.relay.use, s.relay.stored, s.relay.at).pending;
/** The relay in use; before android.ts set it, a local build's own relay, else wasmdroid's. */
export const relayUseOf = (s: AndroidUi): RelayUse => s.relay?.use ?? beforeRelay();
const OURS_USE: RelayUse = { kind: "ours" };
let localUse: RelayUse | null = null;
/** The relay before android.ts set one; the same object each time, so a component selecting it does not re-render forever. */
function beforeRelay(): RelayUse {
	if (!LOCAL_RUN) return OURS_USE;
	const host = localRelayHost(__KW_WISP__, location.host);
	if (localUse?.kind !== "local" || localUse.host !== host) localUse = { kind: "local", host };
	return localUse;
}
/** Opens Internet at Your relay's steps, the relay guide (RelaySheet.tsx); opened from About (which closes) or Debug, its back link goes there. */
export const openRelayGuide = () =>
	androidUi.set((s) => ({ ...panelPatch(s, "net"), sheet: null, relayPick: "relay", relayBack: s.sheet === "about" ? "about" : panelShown(s) === "debug" ? "debug" : null }));
/** The way back Internet shows (its back link): while Internet shows, and Debug's only while Debug can show. */
export const relayBackShown = (s: AndroidUi): AndroidUi["relayBack"] =>
	panelShown(s) !== "net" || (s.relayBack === "debug" && debugOff(s)) ? null : s.relayBack;
/** The back link: to About at its relay line, or to Debug, whichever opened the guide. */
export const relayGuideBack = () =>
	androidUi.set((s) => {
		const back = relayBackShown(s);
		return back === "about" ? { sheet: "about", aboutAt: "about-relay", relayBack: null } : back === "debug" ? panelPatch(s, "debug") : {};
	});
/** The Internet card picked, not stored (null: the stored choice's). */
export const uiRelayPick = (relayPick: AndroidUi["relayPick"]) => androidUi.set({ relayPick });
export const setDownloadTotal = (downloadTotal: number | null) => androidUi.set({ downloadTotal });
export const setRunningSince = (runningSince: number | null) => androidUi.set({ runningSince });
export const uiPieces = (pieces: AndroidUi["pieces"]) => androidUi.set({ pieces });
/**
 * Sets the flag for `next` and reloads (wasmdroid-delete.ts); where the browser refuses the page's storage, shows NO_STORAGE
 * instead. While a save runs, a file loads or a share is received into the browser it reloads nothing: the toast says
 * to wait (SAVE_HOLDS); while a share sends the phone (shareRuns), SHARE_HOLDS.
 */
export function reloadWith(next: Next) {
	if (writesSaved()) return uiToast({ msg: SAVE_HOLDS, stay: true });
	if (shareRuns()) return uiToast({ msg: SHARE_HOLDS, stay: true });
	flagAndReload(next, () => location.reload());
}
/** Turn on, once the session ended: Restart's yes, with no question, as there is no session left to lose. */
export const turnOn = () => reloadWith("restart");
/** reloadFor's flag and `reload`; a browser that refuses the page's storage (even its getters throw) gets NO_STORAGE. */
function flagAndReload(next: Next, reload: () => void) {
	let ok: boolean;
	try {
		ok = reloadFor(next, sessionStorage, localStorage, startMarkOf(androidUi.get().debug.phone), reload);
	} catch {
		ok = false;
	}
	if (!ok) androidUi.set({ noStorage: true });
}
/** The running phone's Kind change: chooseKind's, and the next load starts at once, as a screen change's does. */
export function restartAsKind(kind: Variant): void {
	chooseKind(kind, (href) => flagAndReload("start", () => location.assign(href)));
}
/** Opens What's new and marks its newest entry read (the brand row's link, Settings' row); `also`: what closes with it. */
export function openNews(also: (s: AndroidUi) => Partial<AndroidUi> = () => ({})) {
	androidUi.set((s) => ({ ...also(s), sheet: "whatsnew", news: false }));
	markNewsSeen(() => localStorage.getItem(NEWS_SEEN_KEY), (k, v) => localStorage.setItem(k, v), WHATS_NEW[0]!.date);
}
/** Opens or closes "Will my app work?": a failed install opens it. */
export const uiApkPanel = (open: boolean) => androidUi.set({ apkPanel: open });
export const uiReport = (report: ReportLinks | null) => androidUi.set({ report });
export const uiLastStopped = (lastStopped: ReportLinks | null) => androidUi.set({ lastStopped });
export const uiLastStoppedPending = (lastStoppedPending: boolean) => androidUi.set({ lastStoppedPending });
export const uiPhonesWarn = (phonesWarn: string | null) => androidUi.set({ phonesWarn });
export const uiWhat = (text: string) => androidUi.set({ what: text });
export const uiError = (title: string, msg: string) => androidUi.set({ error: { title, msg } });
export const uiFresh = (why: string, href: string) => androidUi.set({ fresh: { why, href } });
export const uiSaved = (files: AndroidUi["saved"]) => androidUi.set({ saved: files });
export const uiEnded = () => androidUi.set({ ended: true });
export const uiCpus = (n: number, offered: readonly number[]) => androidUi.set({ cpus: n, cpusOffered: offered });
/** New phone's CPUs pick (CpuSeg.tsx): #cpus takes the count and fires its change, which android-cpus.ts answers. */
export function pickCpus(n: 4 | 8): void {
	const select = document.getElementById("cpus") as HTMLSelectElement | null;
	if (!select || select.disabled || select.value === String(n) || !Array.from(select.options, (o) => o.value).includes(String(n))) return;
	select.value = String(n);
	select.dispatchEvent(new Event("change", { bubbles: true }));
}
export const uiApkBusy = (busy: boolean, label: string, progress: number | null = null) =>
	androidUi.set((s) => ({ apkBusy: busy ? { label, progress, sent: progress ?? s.apkBusy?.sent ?? 0 } : null }));
export const uiCanSave = (canSave: boolean) => androidUi.set({ canSave });
export const uiSaving = (saving: boolean) => androidUi.set({ saving, saveProgress: saving ? 0 : null });
export const uiSaveProgress = (saveProgress: number | null) => androidUi.set({ saveProgress });
/** A busy button's label (FillLine.tsx BusyWords): its words, and the share done as a whole percentage, or null for none. */
export type BusyLabel = { text: string; pct: string | null };
/** A share (0 to 1) as a whole percentage, rounded down. */
const percent = (progress: number) => Math.min(100, Math.max(0, Math.floor(progress * 100 + 1e-9)));
const busyLabel = (text: string, progress: number | null): BusyLabel => ({ text, pct: progress === null ? null : `${percent(progress)}%` });
/** A labelled fill bar's progressbar attributes (FillLine.tsx): its share as 0 to 100, none while it has no number. */
export const barAria = (label: string, value: number | null, done = false) => ({
	role: "progressbar" as const, "aria-label": label, "aria-valuemin": 0, "aria-valuemax": 100,
	...(done ? { "aria-valuenow": 100 } : value === null ? {} : { "aria-valuenow": percent(value) }),
});
/** Install APK's label while an install runs ("Installing… 40%", no number while Android installs), else null: its own. */
export const apkLabel = (apkBusy: { label: string; progress: number | null } | null) => (apkBusy ? busyLabel(apkBusy.label, apkBusy.progress) : null);
/** Save my phone's label while a save runs ("Saving… 60%"), else null: its own. */
export const saveLabel = (saving: boolean, progress: number | null) => (saving ? busyLabel(SAVING_LABEL, progress) : null);
/**
 * The Save card's field: its value, whether it breaks the name rule, the sentence when another saved phone of the
 * version has it, and why its Save could not run (`refused`, until the next keystroke).
 */
export interface SaveNameUi { value: string; rule: boolean; taken: string | null; refused?: string }
export const uiSaveName = (saveName: SaveNameUi | null) => androidUi.set({ saveName });
/** The tab's phone is named `name` (the title, the label, the next save). */
export const uiTabName = (name: string) => androidUi.set((s) => (s.tab ? { tab: { ...s.tab, name } } : {}));
export function checkSaveName(value: string, v: AndroidVersion, taken: readonly string[]): SaveNameUi {
	const p = nameProblem(value, v, taken);
	return { value, rule: "rule" in p, taken: "taken" in p ? p.taken : null };
}
export const saveNameOk = (s: SaveNameUi | null): boolean => !!s && !s.rule && s.taken === null;

/** The open Save card's question: the version, the other saved phones' names, who gets the answer, why a save cannot run now. */
type AskedName = { v: AndroidVersion; taken: readonly string[]; answer: (name: string | null) => void; blocked?: () => string | null | undefined };
let askedName: AskedName | null = null;
/**
 * Opens the Save card on `name`; `answer` gets the trimmed name when saved, null when cancelled. `blocked`: why a save
 * cannot run now; Save then keeps the card, its name and the reason.
 */
export function openSaveName(o: { name: string } & AskedName) {
	askedName = o;
	uiSaveName(checkSaveName(o.name, o.v, o.taken));
}
export function typeSaveName(value: string) {
	if (askedName) uiSaveName(checkSaveName(value, askedName.v, askedName.taken));
}
/** New name: a made-up name that neither the version's other phones nor the field's value has. */
export function newSaveName(rand?: Parameters<typeof madeUpName>[1]) {
	const field = androidUi.get().saveName;
	if (askedName) typeSaveName(madeUpName(field ? [...askedName.taken, field.value] : askedName.taken, rand));
}
/** Save (a good name only) or Cancel: the card closes and `answer` is told. */
export function answerSaveName(save: boolean) {
	const asked = askedName, field = androidUi.get().saveName;
	if (!asked) return;
	if (save && !saveNameOk(field)) return;
	const refused = save ? asked.blocked?.() : null;
	if (refused) return uiSaveName({ ...field!, refused });
	askedName = null;
	uiSaveName(null);
	asked.answer(save ? field!.value.trim() : null);
}
export const uiSavedCard = (savedCard: AndroidUi["savedCard"]) => androidUi.set({ savedCard });
export const uiSaveRoom = (saveRoom: AndroidUi["saveRoom"]) => androidUi.set({ saveRoom });
export const uiCopyFile = (copyFile: AndroidUi["copyFile"]) => androidUi.set({ copyFile });
export const uiSavedPhone = (savedPhone: SavedPhone | null) => androidUi.set({ savedPhone });
export const uiUnreadable = (unreadableSave: AndroidUi["unreadableSave"]) => {
	androidUi.set({ unreadableSave });
	cardCame(unreadableSave);
};
export const uiDeletes = (deletes: AndroidUi["deletes"]) => androidUi.set({ deletes });
export const uiDownloads = (downloads: AndroidUi["downloads"]) => androidUi.set({ downloads });
/** The landing cards already there: one that a receive hid and put back is not a new one. */
const cardsCame = new WeakSet<object>();
/** A card came while the human check had the phone's screen: Phones opens once it stops asking. */
let cardWaits = false;
/** The phone layout's landing cards are in the Phones sheet: a new one opens it. */
function cardCame(card: object | null) {
	if (!card || cardsCame.has(card)) return;
	cardsCame.add(card);
	const s = androidUi.get();
	if (s.layout !== "stack" || s.phase !== "landing") return;
	if (s.humanAsks) cardWaits = true;
	else uiPhonesOpen(true);
}
/** A share's card that still sends (not sent, not ended), and a receive that still runs (not ended). */
const sends = (share: ShareUi | null) => !!share && share.stage !== "sent" && share.stage !== "ended";
const arrives = (receive: ReceiveUi | null) => !!receive && receive.stage !== "ended";
/** A save runs, a file loads, or a share is received: what writes the saved phone, which a reload or the machine's end would cut short. */
export const writesSaved = () => {
	const { saving, loading, receive } = androidUi.get();
	return saving || loading || arrives(receive);
};
/** A share sends the phone (its save, waiting, the words or the parts): Restart and a reload wait; Off never does. */
export const shareRuns = () => sends(androidUi.get().share);
export const uiShare = (share: ShareUi | null) => androidUi.set({ share });
/** The visit's version, the served versions, the Screen note and sizes (android.ts, once). */
export const uiAndroid = (a: Pick<AndroidUi, "android" | "versions" | "freshNote"> & Partial<Pick<AndroidUi, "sizes" | "kind">>) => androidUi.set(a);
/** The kind of phone the tab runs (android.ts: the visit's, or a continued save's). */
export const uiKind = (kind: Variant) => androidUi.set({ kind });
/** The Phone row's pick (the landing's): held as a version switch is, then stored and a reload. */
export function chooseKind(kind: Variant, reload = (href: string) => location.assign(href)): boolean {
	const holds = writesSaved() ? SAVE_HOLDS : shareRuns() ? SHARE_HOLDS : null;
	if (holds) {
		uiToast({ msg: holds, stay: true });
		return false;
	}
	return pickKind(kind, { local: { setItem: (k, x) => localStorage.setItem(k, x) }, reload, href: location.href, current: androidUi.get().kind, writing: writesSaved });
}
/** sessionStorage: the next load's stage starts the phone New phone picked (pickNewPhone's reload), not the saved one. */
export const NEW_PICK_KEY = "wasmdroid.new-pick";
/**
 * New phone's pick of Android `v` as `kind` (the landing's list): this visit's own sets the stage to Start, #start-new's
 * choice (newPick); another reloads on it (chooseKind, switchAndroid; 17's kind stored first), the pick kept for that load.
 */
export function pickNewPhone(v: AndroidVersion, kind: Variant): void {
	const s = androidUi.get(), k: Variant = hasPhoneRow(v) ? kind : "full";
	if (v === s.android && k === s.kind) return androidUi.set({ newPick: true });
	const holds = writesSaved() ? SAVE_HOLDS : shareRuns() ? SHARE_HOLDS : null;
	if (holds) return uiToast({ msg: holds, stay: true });
	try {
		sessionStorage.setItem(NEW_PICK_KEY, "1");
	} catch { /* no session storage: the reload's stage offers its saved phone first */ }
	if (v === s.android) return void chooseKind(k);
	if (hasPhoneRow(v)) {
		try {
			localStorage.setItem(KIND_KEY, k);
		} catch { /* not kept: the stored kind runs */ }
	}
	switchAndroid(v);
}
/** Whether this load's stage starts New phone's pick (NEW_PICK_KEY, read once). */
export function takeNewPick(store: Pick<Storage, "getItem" | "removeItem">): boolean {
	try {
		const on = store.getItem(NEW_PICK_KEY) !== null;
		store.removeItem(NEW_PICK_KEY);
		return on;
	} catch {
		return false;
	}
}
export const uiNewPick = (newPick: boolean) => androidUi.set({ newPick });
/** The stage's Start continues the saved phone (Continue <name>): its card offers it and New phone was not picked. */
export const stageContinues = (s: AndroidUi) => !!s.welcome && !!s.savedPhone?.mine && !s.newPick;
/** The other served versions' saved phones (android.ts, once it has read them). */
export const uiOtherSaves = (otherSaves: readonly AndroidVersion[]) => androidUi.set({ otherSaves });
/** The Android switch is off while a share is pending (shareRuns) or one arrives. */
export const switchOff = (s: AndroidUi) => sends(s.share) || arrives(s.receive);
/** What a version switch's link leaves out: a CPU count the other version may have no set of, and a start or restore the visitor did not press. */
export const SWITCH_DROPS: readonly string[] = ["cpus", "fresh", "start", "restore"];
/**
 * Picks Android `v` for this browser: unless it is the visit's or a write of the saved phone runs (`writing`), it is
 * stored, with its default set's screen and CPUs where it has no set of the stored ones (switchPick: 15's and 16's
 * 1440p, 17's 1080p, 4), and `href` reloads with android=v, the rest kept but SWITCH_DROPS.
 */
export function pickAndroid(v: AndroidVersion, seams: { local: Pick<Storage, "setItem" | "getItem">; reload: (href: string) => void; href: string; writing: () => boolean }): boolean {
	if (v === androidUi.get().android || seams.writing()) return false;
	try {
		seams.local.setItem(ANDROID_KEY, v);
		const set = switchPick(v, { res: resOf(seams.local.getItem(RES_KEY)), cpus: storedCount(seams.local.getItem(CPUS_KEY)) });
		if (set) {
			seams.local.setItem(RES_KEY, set.res);
			seams.local.setItem(CPUS_KEY, String(set.cpus));
		}
	} catch {
		// Not kept: ?android= still runs the version, at the stored (or default) screen and CPUs.
	}
	const u = new URL(seams.href);
	seams.reload(releaseHref(u.pathname, u.search, v, SWITCH_DROPS));
	return true;
}
/** A pick on this page: held as reloadWith holds a reload (SAVE_HOLDS, SHARE_HOLDS); false when nothing reloads. */
export function switchAndroid(v: AndroidVersion): boolean {
	const holds = writesSaved() ? SAVE_HOLDS : shareRuns() ? SHARE_HOLDS : null;
	if (holds) {
		uiToast({ msg: holds, stay: true });
		return false;
	}
	// Storage is touched inside the pick's try: a browser that refuses it throws on reading localStorage too.
	return pickAndroid(v, { local: { setItem: (k, x) => localStorage.setItem(k, x), getItem: (k) => localStorage.getItem(k) }, reload: (href) => location.assign(href), href: location.href, writing: writesSaved });
}
/** The switch's pick: the version question first while a phone runs (an ended session has none to lose), else the pick. */
export function chooseAndroid(v: AndroidVersion) {
	const s = androidUi.get();
	if (v === s.android) return;
	if (s.phase === "phone" && !s.ended) return androidUi.set({ androidAsk: v });
	switchAndroid(v);
}

/** What Save and switch runs (switchFlow): the save, the early download of the picked version's files, and the switch. */
export interface SwitchSeams {
	/** The running phone's save, to its outcome ("saved" when saved); `onProgress`: its share made. */
	save: (onProgress: (fraction: number | null) => void) => Promise<string>;
	/** The early download (prefetchVersion), which `signal` stops. */
	prefetch: (signal: AbortSignal, onProgress: (got: number, total: number) => void) => Promise<PrefetchOutcome>;
	/** The switch (switchAndroid): false when nothing reloads. */
	go: () => boolean;
}
/** The Save and switch that runs (its stop, and Switch now's stop of its download), else null. */
let switching: { stop: AbortController; now: () => void } | null = null;
/**
 * Save and switch from `from` to `to`: the save and the early download start together, the dialog showing both
 * (switchProgress). Once the phone is saved and the download is done, skipped or failed (the next page fetches what is
 * left), or stopped by switchNow, the switch. A save that does not end saved stops the download and switches nothing;
 * so does cancelSwitch, whose save goes on to its end.
 */
export async function switchFlow(from: AndroidVersion, to: AndroidVersion, seams: SwitchSeams): Promise<"switched" | "held" | "unsaved" | "cancelled"> {
	switching?.stop.abort();
	const stop = new AbortController(), getStop = new AbortController();
	// The download stops with the whole flow, or alone at Switch now.
	stop.signal.addEventListener("abort", () => getStop.abort(stop.signal.reason), { once: true });
	const flow = { stop, now: () => getStop.abort(new Error("switch now")) };
	switching = flow;
	let p: SwitchProgress = { from, to, save: { fraction: 0, done: false }, get: { got: 0, total: 0, state: "running" } };
	const show = (next: Partial<SwitchProgress>) => {
		if (stop.signal.aborted) return;
		p = { ...p, ...next };
		androidUi.set({ switchProgress: p });
	};
	const close = () => {
		stop.abort();
		if (switching !== flow) return;
		switching = null;
		androidUi.set({ switchProgress: null });
	};
	show({});
	const got = seams.prefetch(getStop.signal, (n, total) => {
		// A new figure only: the bytes come a chunk at a time.
		if (total === p.get.total && n !== total && MB(n) === MB(p.get.got)) return;
		show({ get: { got: n, total, state: "running" } });
	}).catch((): PrefetchOutcome => "failed").then((state) => show({ get: { ...p.get, state } }));
	const saved = await seams.save((fraction) => show({ save: { fraction, done: false } })).catch(() => "failed");
	if (stop.signal.aborted) return "cancelled";
	if (saved !== "saved") {
		close();
		return "unsaved";
	}
	show({ save: { fraction: 1, done: true } });
	await got;
	if (stop.signal.aborted) return "cancelled";
	if (seams.go()) return "switched";
	close();
	return "held";
}
/** Save and switch's Cancel (or Esc): the dialog closes and the early download stops (what it stored stays); nothing switches. */
export function cancelSwitch() {
	const flow = switching;
	switching = null;
	androidUi.set({ switchProgress: null });
	flow?.stop.abort();
}
/** Save and switch's Switch now, once the phone is saved and the download still runs: the download stops (what it stored stays), then the switch. */
export function switchNow() {
	const p = androidUi.get().switchProgress;
	if (p?.save.done && p.get.state === "running") switching?.now();
}
/** A row of Save and switch's dialog: its words, its figure, and its bar (FillLine's share and done), null: an empty bar. */
export type SwitchRow = { name: string; fig: string; bar: { value: number | null; done: boolean } | null };
/** The dialog's title (the opening once the save and the download ended), its two rows, and whether Switch now shows. */
export function switchView(p: SwitchProgress): { title: string; save: SwitchRow; get: SwitchRow; now: boolean } {
	const { save, get } = p;
	const pct = busyLabel("", save.fraction).pct ?? "";
	const mb = `${MB(get.got)} of ${MB(get.total)} MB`;
	return {
		now: save.done && get.state === "running",
		title: save.done && get.state !== "running" ? openingTitle(p.to) : switchingTitle(p.to),
		save: save.done ? { name: savedRow(p.from), fig: "100%", bar: { value: 1, done: true } } : { name: savingRow(p.from), fig: pct, bar: { value: save.fraction, done: false } },
		get: get.state === "done" ? { name: readyRow(p.to), fig: mb, bar: { value: 1, done: true } }
			: get.state === "running" ? { name: gettingRow(p.to), fig: get.total > 0 ? mb : "", bar: { value: get.total > 0 ? get.got / get.total : 0, done: false } }
			: { name: gettingRow(p.to), fig: AFTER_SWITCH, bar: null },
	};
}
export const uiReceive = (receive: ReceiveUi | null) => {
	const appears = !androidUi.get().receive;
	androidUi.set({ receive });
	// The card's later stages are the same card.
	if (appears) cardCame(receive);
};
export const uiWelcome = (welcome: AndroidUi["welcome"]) => androidUi.set({ welcome });
export const uiOldSave = (oldSave: AndroidUi["oldSave"]) => {
	// A card that replaces one (its note) is the same card.
	if (oldSave && androidUi.get().oldSave) cardsCame.add(oldSave);
	androidUi.set({ oldSave });
	cardCame(oldSave);
};
export const uiLoad = (load: Partial<Pick<AndroidUi, "canLoad" | "loading" | "loadNote" | "loadRelease">>) => androidUi.set(load);

export const uiPortal = (portal: PortalUi) => androidUi.set({ portal });
export const uiHud = (hud: HudUi | null) => androidUi.set({ hud });
/** The Files fields; `filesOpen` opens the Files panel (uiPanel: one at a time) or closes it. */
export function uiFiles({ filesOpen, ...f }: Partial<Pick<AndroidUi, "filesTab" | "filesDcimOpen" | "filesList" | "filesFolders" | "filesTile" | "filesSaving" | "filesZip"> & { filesOpen: boolean }>) {
	androidUi.set((s) => ({ ...f, ...(filesOpen === undefined ? {} : filesOpen ? panelPatch(s, "files") : panelClosed(s, "files")) }));
}
/**
 * A file drag over the page (android-apk.ts's drag; null: it left or ended): the stage shows its targets while a phone
 * runs, its session goes on and no save runs (a drop would be refused then; outside a target it gets today's default).
 */
export function uiDrop(drop: DropUi | null) {
	const s = androidUi.get();
	const next = drop && s.runningSince !== null && !s.ended && !s.saving ? drop : null;
	const same = next === s.drop || (!!next && !!s.drop && next.at === s.drop.at && next.targets.join() === s.drop.targets.join());
	if (!same) androidUi.set({ drop: next });
}
let files: FilesApi | null = null;
export const setFilesApi = (api: FilesApi) => {
	files = api;
};
/** The files portal's controller, once android.ts made it. */
export const filesApi = () => files;
/** Files' controls (the rail's Files, the tree, Get and Get as .zip, Add files, Refresh) are off: no phone runs, the session ended, or a save runs. */
export const filesOff = (s: AndroidUi) => s.runningSince === null || s.ended || s.saving;
/** Files chosen with Add files' picker go in; a stacked page's Files sheet closes (the wide page's panel stays). */
export function filesPicked(chosen: readonly File[]) {
	if (androidUi.get().layout === "stack") uiFiles({ filesOpen: false });
	if (chosen.length) files?.take(chosen, 0, "pick");
}

/** Puts a Transfers row in its place, a new one first (transferRow's `put`). */
export const uiTransfer = (t: Transfer, added: boolean) => androidUi.set((s) => ({ transfers: withTransfer(s.transfers, t, added) }));
/** A new row in the Transfers tab, running: files-flow.ts's transfers and the APK install tell it their bytes and end. */
export const startTransfer = (o: TransferStart) => transferRow(uiTransfer, o);
/** Changes the terminal's state (termSession's `ui`). */
export const uiTerm = (t: Partial<TermUi>) => androidUi.set((s) => ({ term: { ...s.term, ...t } }));
/** The terminal's shape on a layout: the panel's pty on a wide page, the line console on a stacked one. */
export const termShapeFor = (layout: AndroidUi["layout"]): TermShape => (layout === "wide" ? "pty" : "line");
/**
 * Opening the terminal starts a shell: none ran yet, or one of the other layout's shape opens or runs. After an end it
 * starts none: the panel or the sheet shows why it ended, and New shell starts the next.
 */
export const termStartNeeded = (t: TermUi, layout: AndroidUi["layout"]) => t.state === "none" || (t.state !== "ended" && t.shape !== termShapeFor(layout));
/**
 * What the terminal's view of `shape` (the panel's pty, the sheet's console) shows: its own shell while it opens or
 * runs; an end's line and New shell after an end, or while a shell of the other shape is the session's; none yet.
 */
export const termView = (t: TermUi, shape: TermShape): "shell" | "ended" | "none" =>
	t.state === "none" ? "none" : t.state !== "ended" && t.shape === shape ? "shell" : "ended";
/** The terminal shows: the bottom panel open on its tab (wide), or its sheet (the phone layout). */
export const termShown = (s: AndroidUi) => s.bench.bottomOpen && s.bench.bottom === "terminal";
/** Shows the terminal: its tab (wide, beside the side panel), or its sheet (the phone layout: one sheet at a time). */
export const showTerm = () => uiBottom("terminal");
/** Hides the terminal; its session goes on. */
export const hideTerm = () => androidUi.set((s) => (termShown(s) ? { bench: { ...s.bench, bottomOpen: false } } : {}));
/** Opens More (its button, a share's joined step): in the phone layout its sheet, on a wide page Settings. */
export const openMore = () => uiPanel("more");
/** No shell can start now: no exec path, no running phone, the phone's session ended, or a save runs. */
export const termOff = (s: AndroidUi) => !s.term.ready || s.runningSince === null || s.ended || s.saving;
let termApiNow: TermApi | null = null;
/** The terminal's session (android.ts makes it), which the components and setLayout call; null: none. */
export const setTermApi = (api: TermApi | null) => void (termApiNow = api);
export const termApi = () => termApiNow;
let agentLinkNow: AgentLink | null = null;
/** The running phone's AI link (android.ts makes it with the phone), which the AI panel calls; null: none. */
export const setAgentLinkApi = (api: AgentLink | null) => void (agentLinkNow = api);
export const agentLinkApi = () => agentLinkNow;
let agentApiNow: AgentApi | null = null;
/** The AI's session on the tab's phone (android.ts makes it), which the AI panel calls; null: none. */
export const setAgentApi = (api: AgentApi | null) => void (agentApiNow = api);
export const agentApi = () => agentApiNow;

/** No Debug panel now: no phone runs, the session ended, the exec path does not serve yet, or a share is received. */
export const debugOff = (s: AndroidUi) => s.runningSince === null || s.ended || !s.term.ready || arrives(s.receive);
/** The Debug panel shows: open, and not off. */
export const debugShown = (s: AndroidUi) => s.bench.panel === "debug" && !debugOff(s);
/** The saved-phones drawer (Phones) shows: open, before Start and while a phone runs. */
export const phonesShown = (s: AndroidUi) => s.bench.panel === "phones";
/** The Files panel (a sheet in the phone layout) shows. */
export const filesShown = (s: AndroidUi) => s.bench.panel === "files";
/** A shared phone arrives in this tab: it shows no AI tile, panel or badge. */
export const shareArrives = (s: AndroidUi) => arrives(s.receive);
/** No AI tile or panel now: no phone runs, the session ended, or a share is received. */
export const agentOff = (s: AndroidUi) => s.runningSince === null || s.ended || arrives(s.receive);
/** The side panel that shows (SidePanel.tsx): the open one, unless it is off (Debug, AI); More shows Settings. */
export function panelShown(s: AndroidUi): Exclude<BenchPanel, "more"> | null {
	const p = s.bench.panel;
	if ((p === "debug" && debugOff(s)) || (p === "ai" && agentOff(s))) return null;
	return p === "more" ? "settings" : p;
}
/** The bottom panel is open on tab `t`. */
export const bottomShown = (s: AndroidUi, t: BottomTab) => s.bench.bottomOpen && s.bench.bottom === t;
/** The bottom panel shows the live log (Logcat) or Crashes, and Debug is not off. */
export const logcatShown = (s: AndroidUi) => bottomShown(s, "logcat") && !debugOff(s);
export const crashTabShown = (s: AndroidUi) => bottomShown(s, "crashes") && !debugOff(s);
/** Debug's readers are wanted (android-debug.ts): its panel, or the bottom panel on Logcat or Crashes, shows (so not before Android runs). */
export const debugReading = (s: AndroidUi) => debugShown(s) || logcatShown(s) || crashTabShown(s);
/** Phone `phone`'s Debug state (the tab's phone by default). */
export const phoneDebugOf = (s: AndroidUi, phone = s.debug.phone): PhoneDebug => s.debug.phones[phone] ?? PHONE_DEBUG_NONE;
/** The tab's LAN address as the Device tab and the status file show it: while its machine has one, unless Offline (eth0 down). */
export const lanShown = (s: AndroidUi): string | null => (s.lan !== null && phoneDebugOf(s).device.net !== "offline" ? s.lan : null);
/** The running machine's LAN address (its net spec's), null without one or once it ended (android.ts create()). */
export const uiLan = (lan: string | null) => androidUi.set({ lan });
/** The Crashes tab shows phone `phone`'s rows. */
const crashesShow = (s: AndroidUi, phone: number) => crashTabShown(s) && s.debug.phone === phone;
/** The debug state with phone `phone`'s changed by `patch`. */
const withPhone = (s: AndroidUi, phone: number, patch: Partial<PhoneDebug>): DebugUi =>
	({ ...s.debug, phones: { ...s.debug.phones, [phone]: { ...phoneDebugOf(s, phone), ...patch } } });
/** Opens the Debug panel, unless it is off; or closes it. Its count clears once the bottom panel's Crashes tab shows. */
export const uiDebugOpen = (open: boolean) => (open ? uiPanel("debug") : androidUi.set((s) => panelClosed(s, "debug")));
/** Opens the saved-phones drawer (Phones), or closes it. */
export const uiPhonesOpen = (open: boolean) => (open ? uiPanel("phones") : androidUi.set((s) => panelClosed(s, "phones")));
/** Opens the AI panel, unless it is off; or closes it. */
export const uiAgentPanel = (open: boolean) => (open ? uiPanel("ai") : androidUi.set((s) => panelClosed(s, "ai")));

/** Panel `p`'s rail button is on (Files, Debug and AI are off until Android runs: filesOff, debugOff, agentOff). */
const railOn = (s: AndroidUi, p: BenchPanel) => !((p === "files" && filesOff(s)) || (p === "debug" && debugOff(s)) || (p === "ai" && agentOff(s)));
/** The panel `p` opens as on a page of `layout`: More is the phone layout's (it holds Settings), a wide page has Settings in its place. */
const panelFor = (p: BenchPanel, layout: AndroidUi["layout"]): BenchPanel =>
	(p === "more" && layout === "wide" ? "settings" : p === "settings" && layout === "stack" ? "more" : p);
/**
 * Opens side panel `p` (null: none) in place of the open one, unless it is off (Debug, AI: debugOff, agentOff). In the
 * phone layout a panel is a sheet: a bottom tab's sheet closes.
 */
function panelPatch(s: AndroidUi, p: BenchPanel | null): Partial<AndroidUi> {
	const panel = p && panelFor(p, s.layout);
	if ((panel === "debug" && debugOff(s)) || (panel === "ai" && agentOff(s))) return {};
	const bench = { ...s.bench, panel, ...(panel && s.layout === "stack" ? { bottomOpen: false } : {}) };
	// Internet's way back ends with any other panel (openRelayGuide sets it after).
	return { bench, relayBack: null };
}
/** Closes side panel `p` if it is the open one. */
const panelClosed = (s: AndroidUi, p: BenchPanel): Partial<AndroidUi> =>
	(s.bench.panel === panelFor(p, s.layout) ? { bench: { ...s.bench, panel: null }, relayBack: null } : {});
/** Opens side panel `p` in place of the open one (null closes it): one at a time. */
export const uiPanel = (p: BenchPanel | null) => androidUi.set((s) => panelPatch(s, p));
/** A press on panel `p`'s control: opens it, or closes it when it is the open one. */
export const uiPanelToggle = (p: BenchPanel) => androidUi.set((s) => (s.bench.panel === panelFor(p, s.layout) ? panelClosed(s, p) : panelPatch(s, p)));
/** More closes if it is open (a part of it that opens a sheet or a popover over the page): a patch for androidUi.set. */
export const moreClosed = (s: AndroidUi): Partial<AndroidUi> => panelClosed(s, "more");
/**
 * Shows the bottom panel's tab `t`, the panel open (`open`) or closed. On a wide page it is beside the side panel; in
 * the phone layout the tab is a sheet, and the side panel's closes.
 */
export function uiBottom(t: BottomTab, open = true) {
	androidUi.set((s) => ({
		bench: { ...s.bench, bottom: t, bottomOpen: open, ...(open && s.layout === "stack" ? { panel: null } : {}) },
		...(open && s.layout === "stack" ? { relayBack: null } : {}),
	}));
}
/** A press on tab `t`: opens the bottom panel on it, or closes the panel when it shows `t`. */
export function uiBottomToggle(t: BottomTab) {
	const b = androidUi.get().bench;
	uiBottom(t, !(b.bottomOpen && b.bottom === t));
}
/** The phone layout's tab bar (TabBar.tsx): Phones, Files, Debug, AI and More, which holds Internet, Settings and the terminal. */
export type TabBarItem = "phones" | "files" | "debug" | "ai" | "more";
/** Each item's button: in the phone layout a sheet's Close gives the focus back to it. */
export const TABBAR_IDS: Readonly<Record<TabBarItem, string>> = { phones: "tabbar-phones", files: "tabbar-files", debug: "tabbar-debug", ai: "tabbar-ai", more: "tabbar-more" };
/** The item each side panel's sheet opens from, and each bottom tab's: Logcat and Crashes from Debug, the terminal from More, the steps from AI, Transfers from Files. */
export const TABBAR_OF_PANEL: Readonly<Record<Exclude<BenchPanel, "more">, TabBarItem>> = { phones: "phones", files: "files", debug: "debug", ai: "ai", net: "more", settings: "more" };
export const TABBAR_OF_TAB: Readonly<Record<BottomTab, TabBarItem>> = { logcat: "debug", crashes: "debug", terminal: "more", steps: "ai", transfers: "files" };
/** Each bottom tab's button in the wide page's tab row (BottomPanel.tsx). */
export const TAB_IDS: Readonly<Record<BottomTab, string>> = { logcat: "tab-logcat", crashes: "tab-crashes", terminal: "row-term", steps: "tab-steps", transfers: "tab-transfers" };
/** The item whose sheet shows: the open bottom tab's, else the side panel's (panelShown); null: no sheet. */
export function tabBarShown(s: AndroidUi): TabBarItem | null {
	if (s.bench.bottomOpen) return TABBAR_OF_TAB[s.bench.bottom];
	const p = panelShown(s);
	return p && TABBAR_OF_PANEL[p];
}
/** A sheet shows in the phone layout: a panel's, a bottom tab's but the line console's (fixed over the keyboard), or the AI's accept card (`accept`: agent-badge.ts acceptSheet). */
export const sheetShows = (s: AndroidUi, accept: boolean): boolean =>
	s.layout === "stack" && (accept || panelShown(s) !== null || (s.bench.bottomOpen && s.bench.bottom !== "terminal"));
/** Closes the phone layout's sheet, a side panel's or a bottom tab's. */
export const uiSheetClosed = () => androidUi.set((s) => ({ bench: { ...s.bench, panel: null, bottomOpen: false }, relayBack: null }));
/**
 * The human check starts or ends asking the person; as it starts, the phone layout's open sheet closes, so the check in
 * the phone's screen shows whole, and a focus in the sheet goes to its tab bar item, as a Close's does (else the stage).
 */
export const uiHumanAsks = (humanAsks: boolean) => {
	androidUi.set({ humanAsks });
	const s = androidUi.get();
	if (!humanAsks && cardWaits) {
		cardWaits = false;
		if (s.layout === "stack" && s.phase === "landing") uiPhonesOpen(true);
	}
	if (!humanAsks || s.layout !== "stack") return;
	const item = tabBarShown(s), held = !!document.activeElement?.closest("#android-side, #android-bottom");
	uiSheetClosed();
	if (held) document.getElementById(item ? TABBAR_IDS[item] : "android-stage")?.focus({ preventScroll: true });
};
/** Opens the command list or the shortcuts list (null: neither). */
export const uiPalette = (palette: BenchUi["palette"]) => androidUi.set((s) => ({ bench: { ...s.bench, palette } }));
/** Opens or closes the power key's menu (android.ts: a press on the key; PowerKey.tsx: a pick, Esc, a press outside). */
export const uiPower = (power: boolean) => androidUi.set((s) => (s.bench.power === power ? {} : { bench: { ...s.bench, power } }));
/** An item of the power key's menu: its name and whether it takes a press now. */
export interface PowerItem {
	id: "lock" | "restart" | "off";
	label: string;
	enabled: boolean;
}
const powerMenu = (lock: boolean): readonly PowerItem[] => [
	{ id: "lock", label: LOCK_SCREEN_LABEL, enabled: lock },
	{ id: "restart", label: RESTART_LABEL, enabled: true },
	{ id: "off", label: TURN_OFF_LABEL, enabled: true },
];
/** One list per state, so a selector of it keeps its reference. */
const POWER_MENUS = [powerMenu(false), powerMenu(true)] as const;
/**
 * The power key's menu, in order. Lock screen needs a phone that takes keys (touchable, not ended, no save running);
 * Restart Android asks first (askRestart); Turn off is always on here: its disabled is android.ts's (NEEDS_MACHINE).
 */
export const powerItems = (s: AndroidUi): readonly PowerItem[] => POWER_MENUS[s.runningSince !== null && !s.ended && !s.saving ? 1 : 0];
/** Restart Android (This phone's #restart, the power menu's #power-restart): its question first (RestartQuestion.tsx). */
export const askRestart = () => androidUi.set({ restartAsk: {} });
/** Closes notice `id` until its cause comes again. */
export const uiNoticeClose = (id: NoticeId) => androidUi.set((s) => (s.bench.closed.includes(id) ? {} : { bench: { ...s.bench, closed: [...s.bench.closed, id] } }));
/** The landing offers Start and no last-stopped notice is there, or due (the low-memory warning waits for it). */
const offersStart = (s: AndroidUi) =>
	s.phase === "landing" && !s.lastStopped && !s.lastStoppedPending && (s.circle.kind === "checking" || s.circle.kind === "downloading" || s.circle.kind === "ready");
/** Each notice's cause in the store (null: none). The low-memory warning's other part, the browser's memory, stays the same in a visit. */
const CAUSES: Record<NoticeId, (s: AndroidUi) => unknown> = {
	"relay-down": (s) => (s.relay && relayDown(s.relay.use, s.net) ? s.relay.use : null),
	"android-error": (s) => s.error,
	fresh: (s) => s.fresh,
	saved: (s) => s.saved,
	"last-stopped": (s) => (s.phase === "landing" ? s.lastStopped : null),
	"phones-warn": (s) => s.phonesWarn,
	"low-memory": (s) => (offersStart(s) || null),
};
/** What notice `id` is about now (null: nothing): a new value is the cause coming again. */
export const noticeCause = (s: AndroidUi, id: NoticeId): unknown => CAUSES[id](s);
const NOTICE_IDS = Object.keys(CAUSES) as NoticeId[];
// A notice closed, or held by the bell, comes back when its cause comes again: its close or hold is forgotten once its
// cause changes (it went, or a new one took its place).
let causes = NOTICE_IDS.map((id) => noticeCause(androidUi.get(), id));
androidUi.subscribe(() => {
	const s = androidUi.get(), now = NOTICE_IDS.map((id) => noticeCause(s, id));
	const changed = NOTICE_IDS.filter((_, i) => now[i] !== causes[i]);
	causes = now;
	const { closed, bell } = s.bench, kept = (id: NoticeId) => !changed.includes(id);
	if (!closed.every(kept) || !bell.every(kept)) androidUi.set({ bench: { ...s.bench, closed: closed.filter(kept), bell: bell.filter(kept) } });
});
/** The drawer's rows (android.ts, at each refresh). */
export const uiPhones = (groups: readonly DrawerGroup[]) => androidUi.set((s) => ({ phones: { ...s.phones, groups } }));
/** How long the drawer's toast shows. */
export const PHONES_TOAST_MS = 2800;
let phonesToastTimer: ReturnType<typeof setTimeout> | undefined;
/** The drawer's toast at the window's foot, for PHONES_TOAST_MS. */
export function uiPhonesToast(toast: string) {
	androidUi.set((s) => ({ phones: { ...s.phones, toast } }));
	clearTimeout(phonesToastTimer);
	phonesToastTimer = setTimeout(() => androidUi.set((s) => (s.phones.toast === toast ? { phones: { ...s.phones, toast: null } } : {})), PHONES_TOAST_MS);
}
/**
 * Open here's reload (phones-drawer.ts takeDrawerFlag): once its phone runs, Phones opens on a wide page (the phone
 * layout keeps the phone in view: no sheet) and the drawer's toast says what happened. Once.
 */
export function phonesAtPhone(toast: string | null) {
	let done = false;
	const atPhone = () => {
		if (done || androidUi.get().phase !== "phone") return;
		// Before the sets below: their listeners run at once, this one too.
		done = true;
		off();
		if (androidUi.get().layout === "wide") uiPhonesOpen(true);
		if (toast) uiPhonesToast(toast);
	};
	const off = androidUi.subscribe(atPhone);
	atPhone();
}
/** The drawer's actions (android.ts makes them): a string is why it was refused, shown in the row or as the toast. */
export interface PhonesApi {
	/** Lists every served version's saved phones again (uiPhones). */
	refresh(): Promise<void>;
	/** Where phone `k` runs now, from the locks read again (a row's may be old). */
	runs(k: PhoneKey): Promise<"this" | "other" | "">;
	/** Open in this tab: asks first while this tab runs a phone (uiOpenAsk), else openHere. */
	open(k: PhoneKey): Promise<void>;
	/** The tab reloads into phone `k` (its own stays saved); `save`: Save my phone first, and no reload unless it saved. */
	openHere(k: PhoneKey, save: boolean): Promise<void>;
	rename(k: PhoneKey, name: string): Promise<string | null>;
	/** Downloads phone `k` as one file; null once downloaded. */
	download(k: PhoneKey): Promise<string | null>;
	remove(k: PhoneKey): Promise<string | null>;
	/** The landing's Start this one: phone `k` becomes the tab's and starts at once; a string is why not. */
	start(k: PhoneKey): Promise<string | null>;
}
let phonesApiNow: PhonesApi | null = null;
export const uiOpenAsk = (openAsk: AndroidUi["openAsk"]) => androidUi.set({ openAsk });
/** Open here's question answered: Save and open ("save"), Open ("open"), or Cancel or Esc (null), which keeps the phone. */
export function answerOpenAsk(choice: "save" | "open" | null) {
	const ask = androidUi.get().openAsk;
	if (!ask) return;
	androidUi.set({ openAsk: null });
	if (choice) void phonesApiNow?.openHere(ask.key, choice === "save");
}
export const setPhonesApi = (api: PhonesApi | null) => void (phonesApiNow = api);
/** This phone's name, edited in place: a saved phone's renamed as the drawer renames it, an unsaved one's in the tab (its save takes it). */
export async function renameTabPhone(name: string): Promise<string | null> {
	const tab = androidUi.get().tab;
	if (!tab) return null;
	if (!tab.saved) {
		uiTabName(name);
		return null;
	}
	return (await phonesApiNow?.rename({ v: tab.v, id: tab.id }, name)) ?? null;
}
export const phonesApi = () => phonesApiNow;
/** Changes phone `phone`'s Debug state. */
/** The tab's phone number, known before its phone (takePhoneNumber): the Debug and AI states and the start mark are its. */
export const uiPhoneNumber = (n: number) => androidUi.set((s) => ({ debug: { ...s.debug, phone: n }, numbered: true, agent: { ...s.agent, phone: n } }));
/** The tab's phone (null: none); its number is the Debug and AI panels' phone too. */
export const uiTab = (t: TabPhone | null) => androidUi.set((s) => ({ tab: t, ...(t ? { debug: { ...s.debug, phone: t.n }, numbered: true, agent: { ...s.agent, phone: t.n } } : {}) }));
/** Phone `phone`'s AI state (the tab's phone by default). */
export const agentOf = (s: AndroidUi, phone = s.agent.phone): AgentUi => s.agent.phones[phone] ?? AGENT_NONE;
/** Whether the Turn on button shows: an error notice has its own words, and an AI's phone shows why it ended. */
export const turnOnShown = (s: AndroidUi) => s.ended && !s.error && agentOf(s).by !== "agent";
/** Changes phone `phone`'s AI state. */
export const uiAgent = (phone: number, f: (a: AgentUi) => Partial<AgentUi>) =>
	androidUi.set((s) => ({ agent: { ...s.agent, phones: { ...s.agent.phones, [phone]: { ...agentOf(s, phone), ...f(agentOf(s, phone)) } } } }));
let agentStepId = 0;
/** A new row in phone `phone`'s Steps, newest first; the last AGENT_STEPS_MAX stay. */
export const uiAgentStep = (phone: number, text: string, by: AgentStep["by"]) =>
	uiAgent(phone, (a) => ({ steps: [{ id: ++agentStepId, at: Date.now(), text, by }, ...a.steps].slice(0, AGENT_STEPS_MAX) }));
/** Phone `phone`'s link as agent-link.ts shows it, and where its internet goes (agent-net.ts via). */
export function uiAgentLink(phone: number, link: LinkUi, net: AgentNet["via"]): void {
	uiAgent(phone, (a) => ({ link, net, linked: a.linked || link.on }));
	if (link.state !== "connected" || androidUi.get().agent.setUp) return;
	markSetUp((k, v) => localStorage.setItem(k, v));
	androidUi.set((s) => ({ agent: { ...s.agent, setUp: true } }));
}
/** This page passed the human check: the mode can go on. */
export const uiAgentHuman = () => androidUi.set((s) => ({ agent: { ...s.agent, human: true } }));
/** The look for the relay's /agent/ on this computer (android-adb.ts checkAgentRelay). */
export const uiAgentRelay = (relay: AdbUi["relay"]) => androidUi.set((s) => ({ agent: { ...s.agent, relay } }));
/** The link as the panel shows it: an off link that was on in this page reads ended (turn it on again for a new one). */
export const linkShown = (a: AgentUi): LinkUi | null => (a.link && !a.link.on && a.linked && a.link.state === "off" ? { ...a.link, state: "ended" } : a.link);
/** The link as the panel reads it: an ended link that is still on takes a new AI (agent-link keeps it on), so it reads waiting. */
export function panelLink(a: AgentUi): LinkUi | null {
	const l = linkShown(a);
	return l && l.on && l.state === "ended" ? { ...l, state: "waiting" } : l;
}
/** Step 1 shows open: no AI has connected yet, or the AI's program is older and step 1 is where to fix it. */
export const firstOpen = (link: LinkUi | null, setUp: boolean): boolean => !setUp || link?.state === "old";
/** The link field's text while the mode is on: the link up to its `#ai=`, nothing of the secret (the field's dots stand for it). */
export function linkField(l: LinkUi | null): string | null {
	const at = l?.on && l.shown ? l.shown.indexOf("#ai=") : -1;
	return at < 0 ? null : l!.shown!.slice(0, at + 4);
}
/** The mode's switch: on makes a new link (only after the human check) and ends a Stop's "AI stopped" row, off ends the link. */
export async function agentSwitch(on: boolean): Promise<void> {
	const link = agentLinkApi();
	if (!link) return;
	if (!on) return link.off("off");
	if (!androidUi.get().agent.human) return;
	if (agentOf(androidUi.get()).state === "stopped") agentApi()?.goOn();
	await link.on();
}
/**
 * The badge's Stop: the session's (on the person's phone its link goes off too, the session's linkOff, also before the
 * AI holds it: connecting after Accept); once stopped, a person's link that is on again goes off.
 */
export function agentStop() {
	const a = agentOf(androidUi.get());
	if (a.state !== "stopped") return agentApi()?.stop();
	if (a.by === "person") agentLinkApi()?.off("stop");
}
/** One of the link's own rows in phone `phone`'s Steps: Accept and Refuse are the person's, the rest the link's. */
export const uiLinkRow = (phone: number, r: LinkRow) => uiAgentStep(phone, LINK_ROWS[r], r === "accepted" || r === "refused" ? "person" : "link");
/** Copy: the whole link to the clipboard; false when there is no link or the clipboard refused it. */
export async function agentCopy(): Promise<boolean> {
	const link = agentLinkApi();
	if (!link) return false;
	try {
		await link.copy();
		return true;
	} catch {
		return false;
	}
}
/**
 * The AI tile's mark (AI_MARKS) and its tone: the person's part first (an ask, the person's turn, a pause), then the
 * link while the AI holds the phone; on the person's phone the link's own (its accept card, or on and waiting).
 */
export function agentTile(a: AgentUi): { mark: string | null; tone: "off" | "on" | "wait" | "ok" } {
	const l = a.link?.on ? a.link.state : null;
	if (a.state === "asking") return { mark: AI_MARKS.needs, tone: "wait" };
	if (a.state === "person") return { mark: AI_MARKS.turn, tone: "ok" };
	if (a.state === "paused") return { mark: AI_MARKS.paused, tone: "wait" };
	if (a.state !== "stopped") {
		if (l === "lost") return { mark: AI_MARKS.lost, tone: "wait" };
		if (a.state === "driving" || a.state === "saving" || a.state === "accepted" || l === "connected") return { mark: AI_MARKS.on, tone: "on" };
		if (l === "connecting") return { mark: AI_MARKS.connecting, tone: "on" };
	}
	if (a.by === "person") {
		if (l === "asking") return { mark: AI_MARKS.needs, tone: "wait" };
		if (l === "waiting" || l === "no_path" || l === "old") return { mark: AI_MARKS.linkOn, tone: "off" };
	}
	return { mark: null, tone: "off" };
}
/** What the connected AI waits for, from the same state as agentTile: the person's Resume, the end of the person's turn, or
 * the answer on its hand-over card. */
export const agentWait = (a: AgentUi): LinkWait => (a.state === "paused" ? "paused" : a.state === "person" ? "turn" : a.state === "asking" ? "asks" : null);
/** The rail's AI dot: blue while an AI acts or connects; amber only while it needs the person or lost its link; else none. */
export const agentDot = (t: ReturnType<typeof agentTile>): "ai" | "warn" | null =>
	(t.tone === "on" ? "ai" : t.mark === AI_MARKS.needs || t.mark === AI_MARKS.lost ? "warn" : null);
export const uiPhoneDebug = (phone: number, f: (d: PhoneDebug) => Partial<PhoneDebug>) => androidUi.set((s) => ({ debug: withPhone(s, phone, f(phoneDebugOf(s, phone))) }));
/** The crash rows a phone keeps, newest last. */
export const CRASH_ROWS_MAX = 200;
/** New crash rows of phone `phone`: appended, the newest CRASH_ROWS_MAX kept; the badge counts them unless its Crashes tab shows. */
export function uiCrashes(phone: number, rows: readonly CrashRow[]) {
	if (rows.length === 0) return;
	androidUi.set((s) => {
		const d = phoneDebugOf(s, phone);
		const crashes = [...d.crashes, ...rows].slice(-CRASH_ROWS_MAX);
		const unseen = crashesShow(s, phone) ? 0 : Math.min(d.unseen + rows.length, crashes.length);
		return { debug: withPhone(s, phone, { crashes, unseen }) };
	});
}
// The Crashes tab that shows (again: a share hid it while rows came): its rows are seen.
let crashesShown = false;
androidUi.subscribe(() => {
	const s = androidUi.get(), shows = crashesShow(s, s.debug.phone), was = crashesShown;
	crashesShown = shows;
	if (shows && !was && phoneDebugOf(s).unseen > 0) uiPhoneDebug(s.debug.phone, () => ({ unseen: 0 }));
});
/** Newest first: the later `at`, then the later row. */
const newestFirst = (a: CrashRow, b: CrashRow) => b.at - a.at || b.id - a.id;
/** `app`'s rows (the app under test's, or the picked app's in Crashes), then the rest; newest first in each. */
export function crashGroups(d: Pick<PhoneDebug, "crashes" | "app">): { mine: CrashRow[]; other: CrashRow[] } {
	const rows = [...d.crashes].sort(newestFirst);
	const pkg = d.app?.pkg;
	return { mine: rows.filter((r) => r.pkg === pkg), other: rows.filter((r) => r.pkg !== pkg) };
}
let debugApiNow: DebugApi | null = null;
/** The Debug panel's session (android.ts makes it), which the panes call; null: none. */
export const setDebugApi = (api: DebugApi | null) => void (debugApiNow = api);
export const debugApi = () => debugApiNow;
let statusApiNow: StatusApi | null = null;
/** Download status (android.ts makes it), which the Debug panel's head calls; null: none. */
export const setStatusApi = (api: StatusApi | null) => void (statusApiNow = api);
export const statusApi = () => statusApiNow;
let netApiNow: NetApi | null = null;
/** The network speed's session (android.ts makes it), which the Device pane calls; null: none. */
export const setNetApi = (api: NetApi | null) => void (netApiNow = api);
export const netApi = () => netApiNow;
let deviceApiNow: DeviceApi | null = null;
/** The device values' session (android.ts makes it), which the Device pane calls; null: none. */
export const setDeviceApi = (api: DeviceApi | null) => void (deviceApiNow = api);
export const deviceApi = () => deviceApiNow;
let adbApiNow: AdbApi | null = null;
/** adb's session (android.ts makes it), which the adb pane calls; null: none. */
export const setAdbApi = (api: AdbApi | null) => void (adbApiNow = api);
export const adbApi = () => adbApiNow;

/** How long a toast shows, and how long one that stays shows at most. */
export const TOAST_MS = 6000, STAY_MS = 15000;
let toastTimer: ReturnType<typeof setTimeout> | undefined;
const toastGoes = (toast: Toast) => androidUi.set((s) => (s.toast === toast ? { toast: null } : {}));
/** Shows a toast in place of the one shown, for as long as its kind says (Toast). */
export function uiToast(t: Toast) {
	const toast = { ...t };
	androidUi.set({ toast });
	clearTimeout(toastTimer);
	if (!toast.progress) toastTimer = setTimeout(() => toastGoes(toast), toast.stay ? STAY_MS : TOAST_MS);
}
/** A press on the phone takes the toast away, unless it is a stage of an action that goes on (`progress`). */
export function uiPhonePress() {
	const toast = androidUi.get().toast;
	if (!toast || toast.progress) return;
	clearTimeout(toastTimer);
	toastGoes(toast);
}

/** Asks whether Android restarts with `n` CPUs (`text`: android-cpus.ts cpusConfirmText's), in the page's dialog (CpuQuestion.tsx). */
export function askCpus(text: string, n: number): Promise<boolean> {
	// One question at a time: one still open is answered no.
	androidUi.get().cpuAsk?.resolve(false);
	return new Promise((resolve) => androidUi.set({ cpuAsk: { n, text, resolve } }));
}
/** The CPU question's answer: it closes. */
export function answerCpus(ok: boolean) {
	const ask = androidUi.get().cpuAsk;
	if (!ask) return;
	androidUi.set({ cpuAsk: null });
	ask.resolve(ok);
}

/** Asks whether the saved phone is deleted (SaveCards.tsx DeleteSaveQuestion); a question still open is answered no. */
export function askDeleteSave(): Promise<boolean> {
	androidUi.get().deleteSaveAsk?.resolve(false);
	return new Promise((resolve) => androidUi.set({ deleteSaveAsk: { resolve } }));
}
/** Delete save's answer: it closes. */
export function answerDeleteSave(ok: boolean) {
	const ask = androidUi.get().deleteSaveAsk;
	if (!ask) return;
	androidUi.set({ deleteSaveAsk: null });
	ask.resolve(ok);
}

/** Asks whether the phone is shared (ShareCards.tsx ShareQuestion); a question still open is answered no. */
export function askShare(): Promise<boolean> {
	androidUi.get().shareAsk?.resolve(false);
	return new Promise((resolve) => androidUi.set({ shareAsk: { resolve } }));
}
/** The share question's answer: it closes. */
export function answerShare(ok: boolean) {
	const ask = androidUi.get().shareAsk;
	if (!ask) return;
	androidUi.set({ shareAsk: null });
	ask.resolve(ok);
}

/** Asks what becomes of the running phone when a shared one arrives (ShareCards.tsx ReceiveRunningQuestion); null: cancel. One still open is answered null. */
export function askReceiveRunning(): Promise<"download" | "nosave" | null> {
	androidUi.get().receiveAsk?.resolve(null);
	return new Promise((resolve) => androidUi.set({ receiveAsk: { resolve } }));
}
/** The running-phone question's answer: it closes. */
export function answerReceiveRunning(a: "download" | "nosave" | null) {
	const ask = androidUi.get().receiveAsk;
	if (!ask) return;
	androidUi.set({ receiveAsk: null });
	ask.resolve(a);
}

let machineRan = false;
/** android.ts ran to its end and started Android's start (main()): a failure before that is the page's (android-main.tsx). */
export const uiMachineRan = () => {
	machineRan = true;
};
export const machineHasRun = () => machineRan;
