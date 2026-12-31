// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The android page (/android.html): LineageOS 24 (Android 17) on the kernel's android variant, in GPU mode, with the
// internet (Wisp), sound, six F-Droid apps and microG in its image and the APKs a visitor drops on it. What it runs is
// what the page serves (virtual:unkernel-android, web/scripts/kernel.ts androidSource(): the variant's bundle, the
// LineageOS image read lazily with Range requests, and the SHA-256s of the GL renderer, virtual:unkernel-kernel's
// glUrl). Android's Mesa draws with its virgl driver, which the renderer runs on this page's WebGL2, and the page
// draws the virtio-gpu scanout as the renderer presents it (android-gpu.ts). Without WebGL2 nothing runs and the page
// says so (startOf); a page that serves no Android says why.
//
// wasmdroid.dev (wasmdroid.ts): a visit goes phone refusal -> browser checks -> the tab's phone number (takePhoneNumber) -> the human check
// (Turnstile, then POST /session: the cookie the big files need; a local run posts the local token instead) -> the download into the browser's storage (the
// circle: wasmdroid-store.ts, wasmdroid-flow.ts) -> Start -> the restore from the stored files. ?start=1 presses Start
// by itself (a change of the CPUs or of the running phone's screen reloads with the same press, Next "start"; Restart
// Android with Next "restart", the same unless there is a saved phone; the Delete button, whose question counts the
// saved phones it removes (countDeletes), reloads to a load that removes the stored files, the data disk, the tab's
// keys and every saved phone of the version no other tab runs, and stops there, and Advanced's Delete download
// to one that removes the files, the data disk and the start mark and keeps the saved phone, the Theme, CPUs and screen: wasmdroid-delete.ts) (a dev server, import.meta.env.DEV, skips the human check and
// the session, and presses Start by itself unless ?start=0). Each tab runs its own phone under that phone's lock
// (tab-phone.ts claimPhone: the opened one, else the newest saved one no other tab runs, else a new one); a tab an AI
// agent's relay opened (?agent=1, agent-open.ts) checks in with the relay and takes the agent's phone (claimAgentPhone)
// before its human check, and its phone's AI link is the agent's own (startOpenedLink). A tab whose
// phone is saved with this page's build (saveBuildMismatch) shows the welcome card (Recent) and Start reads
// Continue (autoStart: no load continues by itself): Continue my phone continues it from the browser's pieces
// (continueTo: its CPUs and screen, its GPU check, continuePhone, then the restore's wake and checks as a set's), Start
// a new phone starts as Start does and keeps the save, Delete save removes it after a question. A Continue that fails
// keeps the save and brings the landing back, the card saying why. Load from file (the landing's save slot), or a
// .wasmdroid file dropped on the page, adds a downloaded copy as a new saved phone (wasmdroid-file.ts loadFile: the
// file is untrusted, so its manifest, build and every part's SHA-256 are checked first) and continues it as Continue does.
// Releases (releases.ts): this page is one release, frozen at its own path (/v7/; wasmdroid.dev/ is a copy of the latest's
// page), and every kept release's page runs on. A saved phone of another build is looked up in the site's list
// (/releases.json, read only then): when a kept release runs it, the update card offers Continue on that release (its
// page, with Next "continue": that page continues it at once) and Start a new phone on the latest (here, or on its page
// with Next "start"); when none does, the gone card says so and offers Delete save. A loaded file of another kept
// release's build is not loaded here: the save slot links to that release's page, which loads it.
// No ?restore= restores the version's set of the chosen screen size at the visit's CPU count (wasmdroid-visit.ts
// defaultRestore, the count from visitCpus before any fetch; a size or count without a set boots fresh; ?fresh=1:
// boot fresh; localStorage wasmdroid.res: 480, 720, 1080 or 1440, which the Screen switch sets; localStorage wasmdroid.kind: lite or full, Android 17's Phone row, which ?lite=1 overrides). The cookie is renewed
// every 11 h 30 min (?renew=SECONDS: another period, for a check).
// Local runs only: ?memory=2048, ?memory=3072 or ?memory=4096 chooses a new Full phone's memory in MiB.
// A restore always uses its snapshot's memory. Larger Full phones have no bundled set and boot fresh.
// Query: none (on a page that restores no set) boots LineageOS fresh on a new data disk (the launcher at 53 to 57 s, its icons 6 to 8 s later,
// 2026-12-04); ?restore=URL restores the snapshot that manifest names (the Save button's three files, in one folder on
// this site), or, of a snapshot set (SET_FORMAT_2: per CPU count, the manifests of a snapshot saved in Android's dark
// look and of one saved in its light look; SET_FORMAT: count 4's), the one of the visit's CPU count and the visitor's
// look (the other look when the set lacks it or it cannot be fetched).
// A kwpset manifest is a release's set (android-sets.ts), decoded in the set worker (android-set-restore.ts); a saved
// phone of another build keeps the store unpruned (wasmdroid-visit.ts oldHoldAfter). Rules: .agents/web.md.
// The snapshot must have been saved on what this page serves: a manifest of another kernel build, image or GL
// renderer, or one whose network is not this page's (?wisp= exactly when the snapshot has a network), is refused
// before anything is downloaded (planOf), and the page boots fresh instead. Any other failure of the restore boots
// fresh too, the status line `snapshot` saying why; memory the browser could not allocate and the failures of kind
// "failed" (a download of the snapshot or the data disk, the SDK's checks) only after a second try, RETRY_PAUSE_MS
// after the first if that one started a kernel worker. After a restore, a set's phone gets IDs of its own, then
// Android is woken (its still screen made to present once, its network renewed: android-renew.ts restoreWake; a fresh
// boot turns LineageOS's stats off instead: statsOff; once touchable, a restore also gets Android's wake key on the
// page's keyboard: a phone saved asleep restores asleep), and for SCREEN_CHECK_MS the renderer must refuse no command
// and a new picture must reach the page (screenCheck); else the status line `snapshot` says so, with a link that boots
// fresh. ?cpus=N picks the CPU count (4 or 8; else the stored choice, localStorage kw.android-cpus, else 4), at most
// this machine's cores (navigator.hardwareConcurrency): a fresh boot runs on it, and a set's restore on its snapshot
// of that count, which must be one (cpusMismatch); a count not offered (more than the cores, or no snapshot of it)
// gives the nearest one below it, the status line `cpus` saying why (cpusChosen). A plain manifest restores on its own
// count, 4 or 8. The CPUs selector changes the count (android-cpus.ts: a question in the page's dialog, askCpus, then
// ?cpus=N stored and loaded), from the moment the counts are known (before a boot, or once a restore's manifest is
// read).
// ?snapshots=0 boots without the snapshot session (no Save). ?wisp=URL[,URL...] picks the Wisp servers (the
// network is the SDK's NetStack in the worker; without it, the build's KW_WISP servers when it has some, else none;
// ?wisp=0: none). The relay the person typed under Internet in the settings (wasmdroid-relay.ts relayFor) is the only
// server and wins over ?wisp=, except a link whose servers are all on this computer (for that visit); its address is
// kept out of the log, the status lines, the facts and the report (hideRelay). The snapshot keeps the Wisp server's
// fake addresses (NetBackend.saveState()), so the restored guest's cached DNS answers name the same hosts.
// Save my phone (a snapshot session's, a fresh boot's, a restore's or a continued phone's, from the home screen on, once
// the image's look service has the look of Android's night mode in place: NightMode.saveWaits) saves the phone into
// this browser (savePhone: saved-phone.ts) and the phone runs on; each tab saves into its own phone's folder, so no
// save asks. The Download tile saves the same way, then downloads
// that save as one .wasmdroid file (wasmdroid-file.ts fileOfSave, of the stored files); the saved card's Download a copy
// and Delete's Download a copy first download the saved phone as it is; a browser with too little room for a save makes
// it into Blobs instead, for the download only (the room line's Download a copy). Whatever reads or writes a saved
// phone does so under that phone's lock (phone.withLock): a phone another tab runs is left as it is. Advanced's Save
// snapshot saves the machine and ends the session: the page downloads home.kwsnap.gz, data.kwsparse.gz and
// manifest.json (android-gpu.ts), which names that look.
// Share (#row-share, after its warning) saves the phone, then sends that save over a one-time link (share.ts; browser
// to browser, no relay) while the phone runs on, the tab keeping the saved phone's lock until the share ends. A link opened here
// (#get=) receives the shared phone, as a loaded file loads, with no download of the set beside it, and continues it
// once written (once per browser: a used link is refused); a receive that brings no phone, or a Continue that fails,
// downloads the set as a plain visit does. A tab whose phone runs asks first, then reloads with the link's secret kept
// for that reload only.
// A file and a share keep their phone's Android version: a loaded file is a new saved phone of its version, continued
// on that version's load (?android=); a share link names its version, and a receive refuses another version's phone.
// The version switch (AndroidSwitch.tsx, on a page that serves more than one version) reloads with ?android=N (android-ui.ts
// pickAndroid; 15 and 16 at their saved phone's 1440p and 4 CPUs); while a phone runs it asks first (AndroidQuestion.tsx),
// whose Save and switch saves the phone while the other version's files download (android-prefetch-version.ts), then reloads.
// The look: Android's night mode follows the page's theme (android-theme.ts: unkernel.dev's kw.theme, dark, light or
// auto, which follows this computer's colour scheme; dark: the image's dark look, light: its light one; ?dark=1 or
// ?dark=0 picks one), set after a boot completes, after a restore's wake (unless the snapshot's manifest names the
// visitor's look: nightToSet) and whenever the shown theme changes (`cmd uimode night`, setNight), one command after
// another; a fresh boot also names it on the kernel command line (lineageCmdline), so Android starts in it. The
// image's look service checks every 20 s and is woken after each night mode the page sets (android-look-loop.ts
// wakeLookLoop).
// An APK dropped on the phone, or picked with "Install APK", is installed and opened (android-apk.ts); it lasts until
// the page is reloaded.
// The root terminal (Terminal, beside the phone): a root shell in the phone through kwtty (android-term.ts termSession,
// one session per page), a pty in the bottom panel's Terminal tab on a wide page (wterm, android-wterm.ts, loaded with
// import() on the first wide open) and the line console's sheet on a stacked one. Its shell can start once the exec
// path serves (term.ready, where Install APK's does), not after the machine ended. Every snapshot ends it first, after
// the save's look check (GpuSaveContext.beforeSnapshot: Save my phone, Download, the room line's copy, Share, Save
// snapshot), so the shell and the processes of its session are in no save; Off and Stop end it with the machine
// (machineEnded, no wait), and so does the machine's own end; a restore or a reload starts with none. What is typed and
// printed goes to the terminal only: window.android.term holds its runs, the status line `term` its states.
// The Debug panel's session (android-debug.ts) starts with the terminal, ends its readers in every snapshot's hook and
// starts them again when the phone goes on; window.android.debug holds its runs. adb (android-adb.ts) goes through the
// person's own relay while Allow adb is on: every snapshot's hook closes its link and stops adbd (a share leaves it off),
// and a save's end brings the link back; the status line `adb` holds its states.
// Input: the screen is Android's touchscreen (kwinput's tablet, kwinput.touch=1 on LINEAGE_CMDLINE): a press, a drag
// and a release of the mouse, a finger or a pen are one finger (android-input.ts), a right click is Back, the wheel
// scrolls (a short swipe at the pointer; Ctrl and the wheel zoom the page); no pointer lock. Keys go to Android while
// the screen has focus. While a Save runs (Save my phone: until the phone goes on), no new input reaches Android, and a
// dropped APK is refused.
// Sound: Android plays through kwsnd's card (ALSA hw:0,0, which its audio HAL finds) to this page's Web Audio, one
// AudioOut (createAudioOut) for the page's life: a boot gets the card, a restore exactly when its snapshot has one
// (soundOf). Nothing is heard until the first tap, click or key on the page starts the output, and what Android played
// before that is not kept (holdSeconds 0). ?sound=0 leaves the card out of a boot (a snapshot that has one keeps it,
// its output dropped); ?soundtap=1 keeps what the card plays for a check (page.soundTap.take(): each state change and
// chunk with its page time; page.soundTap.pcm(from, n): up to 60 s of its PCM, in base64 pieces); page.audio gives the
// output's state and stats. window.android (state, marks, facts, taps) is what the page saw, for a check driving it.
// The page's UI (android-main.tsx, components/android/) is React, fed through the store of android-ui.ts: the status
// lines, the toasts, what runs, the card of a visit that cannot run, the saved files, the CPU question. This module
// takes the elements it drives by id (#fb, #log, #android, #row-back, #row-home, #row-apps, #row-power, #power-lock,
// #row-apk, #row-off, #apkfile, #start, #retry, #copy-link, #save, #row-save, #row-download, #sync, #stop, #cpus,
// #load-file and #loadfile, the welcome card's #continue-saved, #start-new and #delete-saved, the update and gone
// cards' #continue-old, #start-latest and #delete-gone, and the downloads' #saved-download, #room-download and
// #download-first), which the page renders before this module runs (android.html), and alone sets their .disabled,
// .hidden and #cpus's options. Start's, Save my phone's and Install APK's presses are also their commands' (commands.ts
// pageAction: Enter, ⌘S and the command list run the same function). The share's buttons (#row-share's cards:
// #share-*; the receiver's #receive-*) come and go with their cards, so a click on the page is matched to them. The
// terminal's panel mounts its terminal in #term-host (TermPanel.tsx renders it on a wide page) when its first shell
// opens.
// Files (files-flow.ts, the portal beside the phone while files move): Add files (a pick, a drop on Add to Download or on
// the Files panel's drop area, a file of a drop outside the stage's targets that is not an app) sends files into the
// phone's Download folder, and Files' Get and Get as .zip save one file, or a folder's as a .zip, to the computer. One
// transfer runs at a time, in either direction; it holds a Save and a change of CPUs back (files.transferring()), and a
// running Save or an ended session refuses it (filesFlow's busy).
// A Save also waits while Android lists the files that went in (files.indexing()): a saved phone would keep them hidden.
// A file drag shows the stage's targets while the phone runs (uiDrop). The status lines `files`, `files room` and
// `files index` are its.
import { android, androidWhy } from "virtual:unkernel-android";
import { glUrl } from "virtual:unkernel-kernel";
import type { NetSpec } from "../../js/core/devices.ts";
import { probeWebGl2 } from "../../js/core/gl.ts";
import { createKernelOn, type KernelHandle } from "../../js/core/instance.ts";
import { BTN_LEFT, domCodeToLinux } from "../../js/core/input.ts";
import { decodeSnapshotStream, onStore, type KernelSnapshot } from "../../js/core/snapshot.ts";
import type { SoundEvent, SoundSink, SoundState } from "../../js/core/sound.ts";
import { checkSupport } from "../../js/core/support.ts";
import type { WorkerKernel } from "../../js/core/worker-host.ts";
import { createAudioOut, type AudioOut, type AudioOutState } from "../../js/web/audio.ts";
import { webCpuBlocker } from "../../js/web/cpu.ts";
import { importDataDisk, resetDataDisk } from "../../js/web/disk.ts";
import { webPlatform } from "../../js/web/platform.ts";
import { pacedClock, pageClock } from "./agent-clock.ts";
import { agentApps } from "./agent-apps.ts";
import { agentTitle } from "./agent-badge.ts";
import { agentLink } from "./agent-link.ts";
import { AgentError } from "./agent-error.ts";
import { agentNet, socketChannel, type AgentNet } from "./agent-net.ts";
import { agentMark, openTab, saveAgain, takeAgentOpen, type OpenFacts } from "./agent-open.ts";
import { agentSession, type AgentTool } from "./android-agent.ts";
import { apkInstall } from "./android-apk.ts";
import { SAVE_RUNS, cpusBusy, cpusSelect, percpuStatus, saveBlocker, type SaveState } from "./android-cpus.ts";
import { NoRoom, continuePhone, gpuGl, gpuRefusal, gpuStatus, guestGles, lineageCmdline, saveGpuSnapshot, saveGuess, savePhone, scanoutPainter, type AndroidGpuFacts, type GpuSaveContext, type GpuSaveFacts } from "./android-gpu.ts";
import { KEY_CAPSLOCK, KEY_WAKEUP, SCREEN_KEY_MS, ScreenKeys, TouchScreen, WHEEL_PIXELS, keyEvents, screenLock, screenPoint } from "./android-input.ts";
import { nightThenWake, wakeLookLoop } from "./android-look-loop.ts";
import { LookPrefetch, lanesFor } from "./android-look-prefetch.ts";
import { lookRangesFor } from "./android-look-ranges.ts";
import { SetRestorer, spawnSetWorker } from "./android-set-restore.ts";
import { parseSets, plainPlan, planSet, setIdOf, setKeep, storageRoom, type SetId, type SetPlan, type SetsIndex } from "./android-sets.ts";
import { SetDecodeError } from "./set-decode.ts";
import { WakeWait, setScales, wakeTweaks } from "./android-idle.ts";
import { adbBridge } from "./android-adb.ts";
import { debugSession } from "./android-debug.ts";
import { readPhoneStatus, statusDownload } from "./android-status.ts";
import { deviceControl, phoneRes } from "./android-device.ts";
import { idStep, renewFor, restoreWake, statsOff, type IdStep } from "./android-renew.ts";
import { netControl } from "./android-net.ts";
import { termSession } from "./android-term.ts";
import {
	androidUi, answerReceiveRunning, askCpus, askDeleteSave, askReceiveRunning, askShare, onTheme, pageTheme, setCircle, setDownloadTotal, setHas1440, setKept, setNet, setPhase,
	phoneDebugOf, setRan, setRes, setRunningSince, setAdbApi, setAgentApi, setAgentLinkApi, agentLinkApi, agentOf, uiAgent, uiAgentHuman, uiAgentLink, uiLinkRow, setDebugApi, setDeviceApi, setNetApi, setStatusApi, setTermApi, shareRuns, switchAndroid, switchFlow, uiAndroid, uiOtherSaves, uiPhonesWarn, uiApkBusy, uiApkPanel, uiCanSave, uiCpus, uiEnded, uiError, uiFresh, uiKind, uiLastStopped, uiLastStoppedPending, uiLoad, uiMachineRan, uiOldSave, uiPieces, uiReceive, uiRelay,
	setFilesApi, startTransfer, uiDeletes, uiDrop, uiReport, uiSaveProgress, uiSaveRoom, uiSaved, answerSaveName, openSaveName, uiSavedCard, uiTabName, uiSavedPhone, uiSaving, uiShare, uiCopyFile, uiStatus, uiTab, uiPhoneNumber, uiTerm, uiToast, uiUnreadable, uiWelcome, uiWhat, writesSaved, type AndroidUi,
	SWITCH_DROPS, phonesAtPhone, phonesShown, reloadWith, setPhonesApi, takeNewPick, uiNewPick, uiOpenAsk, uiPhones, uiPhonesOpen, uiPhonesToast, lanShown, uiLan, uiPower, turnOn, turnOnShown, uiHumanAsks,
} from "./android-ui.ts";
import { netOfLog, toastFor } from "./android-view.ts";
import { dialogKeyDown, pageAction, pageKeyDown, pageKeyOf } from "./commands.ts";
import { filesFlow } from "./files-flow.ts";
import { reducedMotion } from "./hooks.ts";
import {
	CPU_COUNTS, CPUS_KEY, MiB, NightMode, NotRestored, PHONE_KINDS, SCREEN_CHECK_MS, alongside, cpusChosen, cpusOffered, fetchManifest, fetchOk, firstLine, liteRefusal, lookLine, machineMiB, memoryRefusal, nightOf, notRestored, planOf,
	receivedRefusal, restoreManifest, restoreTwice, saveBuildMismatch, saveRefusalText, savedCpus, schemeNight, execWithin, screenCheck, screenFailStatus, screenSample, servedFor, servedVersions, setNight, sha256Hex, shaMismatch,
	runsHere, sizeMismatch, snapshotMismatch, soundOf, startOf, storedCpus, variantOf, visibleFor, visitCpus,
	dataDiskAt, storeOf, type CpuCounts, type CpuWish, type Disk, type GpuManifestPart, type Night, type Plan, type Restore, type SaveManifest, type ScreenSample, type Served,
} from "./android-manifest.ts";
import { KIND_KEY, kindCpus, storedKind } from "./wasmdroid-kind.ts";
import { FULL_MEMORY_MIB, LOCAL_RUN, PAGE_BASE, RES_KEY, SITE, TEST_SITE, copyLink, freshHref, isWorkerRoute, limitHintIn, inAppBrowser, phoneDoor, phoneRefused, siteStart } from "./wasmdroid.ts";
import { RELEASE, fetchReleases, pageBuilds, releaseHref, saveChoice, servedBuild, versionOfImage, type PageBuilds, type Release, type SaveChoice } from "./releases.ts";
import { ANDROID_KEY, DEFAULT_ANDROID, VERSIONS, linkChoices, versionOf, type AndroidVersion } from "./android-versions.ts";
import { OURS, RELAY_KEY, hideRelay, readRelay, relayFact, relayFor, relayLabel, relayReport, type RelayAt, type RelayChoice } from "./wasmdroid-relay.ts";
import { FILES_ENDED, OPEN_NOT_SAVED, OPEN_TEXT, OPEN_UNREADABLE_TIP, RUNS_OTHER_OPEN, START_GONE, START_WAITS, openAskNote, openAskTitle, openMissed, openedHere } from "./wasmdroid-text.ts";
import { piecesFor, runPieces, storedRun, waitIdle } from "./android-pieces.ts";
import { prefetchVersion, switchSet } from "./android-prefetch-version.ts";
import { Refused, captchaIn, downloadItems } from "./wasmdroid-flow.ts";
import { ResSwitched, ShareCame, settleVisit, startPhone, type StartChoice } from "./wasmdroid-start.ts";
import { fetchGated, refusalHandler, renewSession, renewalDue, sessionTiming, sessionTokens, startSession } from "./wasmdroid-session.ts";
import {
	BAD_MEMORY, LINK_COPIED, LOAD_NOT_NOW, LOAD_NOT_READY, LOAD_RUNS, NO_SAVED_PHONE, OTHER_TAB_SAVED, PHONES_FULL, RECEIVE_OTHER_TAB, RECEIVE_WAITS, RUNS_OTHER_DELETE, SAVED_CHANGED, SAVED_UNREADABLE, SAVE_HOLDS, SAVE_NOT_HOME, SAVE_WAITS_WAKE, SHARE_HOLDS,
	SHARE_JOINED, SHARE_RUNS, SHARE_SAVED_CHANGED, clock, continueFailed, coresNote, deleteFailed, fileRefused, fullBootNote, memoryHint, resChoices, savedStay, setNote, shareEndText, sizeText,
} from "./wasmdroid-text.ts";
import { OnRelease, blobSave, fileName, fileOfSave, loadFile, type LoadContext } from "./wasmdroid-file.ts";
import { NEXT_KEY, autoStart, deleteOthers, deleteStored, deletesOf, forgetChoices, lockIfFree, othersKeep, phonesKept, reloadFor, takeNext, type OthersLeft, type StoredLeft } from "./wasmdroid-delete.ts";
import { checkGpuAgainst, keptRead, phoneGpuFacts, readSavedGpu, savedGpuOf, savedGpuUrl } from "./wasmdroid-gpu-check.ts";
import { gpuOk, inFrame, isBrave, memoHeaders, pageHeaders, reportLinks, staleStart, startMarkOf, type GpuCheck, type ReportFacts, type SavedGpu } from "./wasmdroid-report.ts";
import { fileNameOf, memoryStore, openStore, askPersist, type Store, type StoreItem } from "./wasmdroid-store.ts";
import { isSaved, savedIdle, type PhoneSlot, type SaveWriter, type Saved } from "./saved-phone.ts";
import { LEGACY, addPhone, freePhone, listPhones, newPhoneWriter, phoneDisk, phoneLock, phoneSlot, readInfo, removePhone, sweepDisks, writeInfo, type PhoneEntry, type PhoneKey, type PhoneSetup } from "./saved-phones.ts";
import { LAN_CHANNEL, PHONES_CHANNEL, PHONE_N_KEY, lanAddress, heldNames, holdLock, holdMachine, holdStore, phonesMessage, storeLock, takePhoneNumber, whileFree, type Held, type PhonesMessage } from "./phone-locks.ts";
import { askRename, drawerAtNext, drawerGroups, renameInfo, renamePhone, runsOf, sameKey, setupOf, takeDrawerFlag, type DrawerRow } from "./phones-drawer.ts";
import { checkPhones } from "./phones-budget.ts";
import { madeUpName } from "./phone-names.ts";
import { OPEN_KEY, TAB_PHONE_KEY, claimAgentPhone, claimOpened, claimPhone, newKey, phoneClaim, releaseAfter, takeNewTab, type TabPick } from "./tab-phone.ts";
import { LITE, RES, answerKind, kernelItem, oldHoldAfter, pieceItems, pruneKeep, resOf, resOfDisplay, restingUntil, totalBytes, visitItems, visitKind, type Answer, type OldHold, type OldHoldEvent, type Res, type Variant } from "./wasmdroid-visit.ts";
import { keepForReload, secretOf, takeShareSecret, usedRooms } from "./share-key.ts";
import { browserEnv, shareReceive, shareSend, type GetOutcome, type GetState, type SendOutcome, type SendState, type Via } from "./share.ts";

// A share link's secret, which android.html's first script took out of the address bar: taken here first, before
// anything of another origin loads (the human check), and kept in this variable only.
let shareSecret: string | null = takeShareSecret(globalThis);
// An AI agent's open (its link's secret and the relay's open id), which the first script took out of the address bar
// the same way: read here once, and only on a tab the relay opened (agentTab).
const agentTake = takeAgentOpen(globalThis);

// New phone in a new tab's address (newTabHref): a new phone at once, read here once and taken out of the address bar.
const newTab = takeNewTab(globalThis);
// Open here's reload opens Phones again once the phone runs (drawerAtNext), with its toast then.
try {
	const d = takeDrawerFlag(sessionStorage);
	if (d) phonesAtPhone(d.toast);
} catch { /* no session storage: the drawer stays closed */ }
// A version picked in New phone reloads here: the stage starts a new phone of it.
try {
	if (takeNewPick(sessionStorage)) uiNewPick(true);
} catch { /* no session storage: the stage offers the saved phone */ }
const q = new URLSearchParams(location.search);
/** A tab an AI agent's relay opened (agent=1, which its reload keeps): it starts only the agent's phone. */
const agentTab = q.get("agent") === "1";
/** This page's URL: a restore link's manifest and its files must be on its origin (manifestUrlOf, planOf). */
const PAGE = new URL(location.href);
/** A failure's text, with the daily-limit hint (wasmdroid.ts) when it names a download of the site's Worker. */
const withLimitHint = (text: string) => {
	const hint = limitHintIn(text, PAGE);
	return hint ? `${text} ${hint}` : text;
};
/** The versions the page serves; 17 alone without Android. */
const pageVersions: readonly AndroidVersion[] = android ? servedVersions(android) : [DEFAULT_ANDROID];
/**
 * The Android version this load runs (versionOf: ?android=, a share link's 17, the stored choice, else 17), chosen once:
 * every per-version name below is its (served, the data disks, the saved phones, the store and its lock).
 */
const visitVersion = versionOf({
	param: q.get("android"), share: shareSecret !== null, served: pageVersions,
	stored: (() => { try { return localStorage.getItem(ANDROID_KEY); } catch { return null; } })(),
});
const version = visitVersion.v;
/** A localStorage value, null when none or when storage throws. */
const readStored = (key: string): string | null => {
	try {
		return localStorage.getItem(key);
	} catch {
		return null;
	}
};
/** The stored kind (KIND_KEY), read once: the visit's, and Save and switch's set. */
const storedKindChoice: Variant = storedKind(readStored(KIND_KEY));
/** The kind of phone the visit starts: lite on 17 where a new tab's address, lite=1 or the stored choice (KIND_KEY) asks for one (visitKind), at LITE's screen and CPUs. */
const visitVariant: Variant = visitKind(version, q, newTab?.variant ?? null, storedKindChoice);
/** Only for new Full phones. A bad choice stops at the landing in main(). */
const fullMiB = FULL_MEMORY_MIB ?? PHONE_KINDS.full;
/** The kind of phone the tab runs or starts (enterPhone: the visit's, or a continued save's), and its machine's memory once made (create). */
let phoneKind: Variant = visitVariant;
let phoneMiB: number | null = null;
if (visitVersion.store) {
	try {
		localStorage.setItem(ANDROID_KEY, version);
	} catch {
		// Not kept: the next visit without ?android= runs its default.
	}
}
// A link to a version (?android=16) in a browser with no Screen or CPU choice starts at its default set, as the
// switch does (pickAndroid): read below as the stored choices.
const linkSet = (() => {
	try {
		return linkChoices(version, visitVersion.store, { res: localStorage.getItem(RES_KEY), cpus: localStorage.getItem(CPUS_KEY) });
	} catch {
		return null;
	}
})();
if (linkSet) {
	try {
		localStorage.setItem(RES_KEY, linkSet.res);
		localStorage.setItem(CPUS_KEY, String(linkSet.cpus));
	} catch {
		// Not kept: the visit runs at the default screen and CPUs.
	}
}
/** What the page serves for the version; the renderer's URL is the page's GL renderer (null: none, and so no Android). */
const served: Served | null = android && glUrl ? servedFor(android, version) : null;
/** The build of each version the page serves: a loaded file's or a received phone's version is its build's. */
const builds: PageBuilds = android ? pageBuilds(android) : {};
/** The version's data disk as its sets and saves name it (their manifests: planOf, saveContext), and its name. */
const versionDisk = VERSIONS[version].disk;
const LINEAGE = `LineageOS ${VERSIONS[version].lineage} (Android ${version})`;
const unserved = android ? "this page has no GL renderer (virgl.mjs and virgl.wasm: gl/wasm/build.sh, or KW_GL=<dir>)" : androidWhy;
const gpuSnapshots = q.get("snapshots") !== "0";
const soundParam = q.get("sound") !== "0";
const soundTapParam = q.get("soundtap") === "1";
const darkParam = q.get("dark");
const wispParam = q.get("wisp");
/** The relay choice stored in this browser; ours on a local build (it never reads one) or where storage throws. */
const relayChoice = ((): RelayChoice => {
	if (LOCAL_RUN) return OURS;
	try {
		return readRelay(localStorage.getItem(RELAY_KEY));
	} catch {
		return OURS;
	}
})();
// A typed relay is the only server, with no fallback; a ?wisp= server is honoured only from the page's own host or a
// loopback host (any, on a test or dev build).
const relayAt: RelayAt = { param: wispParam, builtIn: __KW_WISP__, pageHost: location.host, open: TEST_SITE || import.meta.env.DEV, local: LOCAL_RUN };
const relay = relayFor({ ...relayAt, choice: relayChoice });
const wispServers = relay.servers;
uiRelay(relay.use, relayChoice, relayAt);
// browserNetSpec() of src/net.ts without its fetch() routes, and with no Wisp server of the project's own by default.
const net: NetSpec | undefined = wispServers.length ? { kind: "net", backend: { kind: "wisp", servers: wispServers } } : undefined;
// The panel's "internet": off without a Wisp server; with one, on once it answers and off while it is down (probeWisp),
// then as the guest's Wisp client says (netOfLog): on when it connects, off when it cannot, unknown once it closed.
if (!net) setNet("off");
const storedRes = (): Res => {
	try {
		return resOf(localStorage.getItem(RES_KEY));
	} catch {
		return "1080";
	}
};
/** LineageOS's screen (the chosen size's: useScreen at Start), and the machine a fresh boot gets: bootCpus and its kind's memory (a restore gets its snapshot's CPUs and memory). */
let W: number = RES["1080"].width, H: number = RES["1080"].height, DPI: number = RES["1080"].dpi;
const DEV = import.meta.env.DEV;
/** The visit's wish for a CPU count (cpusChosen): ?cpus= (a lite visit's LITE.cpus), else the stored choice, and this machine's cores. */
const cpuWish: CpuWish = { param: visitVariant === "lite" ? String(LITE.cpus) : q.get("cpus"), stored: storedCpus(() => localStorage.getItem(CPUS_KEY)), cores: navigator.hardwareConcurrency };
/** A fresh boot's CPU count (`why` when lowered), and the counts it may change to: CPU_COUNTS, as the cores allow (a lite visit's: LITE's alone). */
const bootOffered = kindCpus(visitVariant, cpusOffered(CPU_COUNTS, cpuWish.cores));
const bootCpus: CpuCounts = { ...cpusChosen(cpuWish.param, cpuWish.stored, bootOffered, cpuWish.cores), offered: bootOffered };
/** The count the version's own set is picked at, before any fetch (visitCpus); on 15 and 16, one without a set boots fresh. */
const visitCounts: CpuCounts = visitCpus(version, cpuWish);
uiAndroid({ android: version, versions: pageVersions, freshNote: fullMiB === PHONE_KINDS.full ? setNote(version, visitCounts.cpus) : fullBootNote(fullMiB), sizes: resChoices(version, visitCounts.cpus), kind: visitVariant });
const KEY_BACK = 158, KEY_HOMEPAGE = 172;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>("fb");
const logEl = $("log");
// Times are ms since the navigation started (performance.now()'s origin): link to home.
const secs = () => (performance.now() / 1000).toFixed(1);
const state: Record<string, string> = { stage: "starting" };
const marks: Record<string, number> = {};
const facts: Record<string, unknown> = {};
const taps: number[] = [];
const page: Record<string, unknown> = { state, marks, facts, taps };
(globalThis as { android?: unknown }).android = page;
/** One more entry of the list facts[key]. */
const record = (key: string, entry: unknown) => ((facts[key] ??= []) as unknown[]).push(entry);
facts.relay = relayFact(relay.use);
if (visitVersion.why) status("version", `Android ${version} runs: ${visitVersion.why}`);
if (relay.linkIgnored) status("relay", "the link's ?wisp= is not used: your private relay is chosen in the settings");
/**
 * A status line set (null: removed), a typed relay's address hidden: `state`, for the page (the top bar, Details:
 * uiStatus, at the next frame), and the toast it gives (toastFor). android-view.ts reads the texts of these lines (the
 * stage, snapshot, save, sync, kernel, apk and refusal lines): a line written in other words changes what the page shows.
 */
function status(k: string, v: string | null) {
	const line = v === null ? null : hideRelay(v, relay.use, location.host);
	if (line === null) delete state[k];
	else state[k] = line;
	uiStatus(state);
	const t = toastFor(k, line);
	if (t) uiToast(t);
}
function mark(name: string) {
	if (marks[name] === undefined) marks[name] = Math.round(performance.now());
}
/** The session's Save: it ended the session (marks.saved; touch.saving stays set after it), it runs, or none runs. */
const saveState = (): SaveState => (marks.saved !== undefined ? "saved" : touch.saving ? "running" : "none");
/** Save my phone runs, from its press to its end (the input waits only until the phone goes on: touch.saving). */
let phoneSaving = false;
/** The phone's id (SaveManifest.phoneId): a new one for each new phone (a fresh boot or a set's restore), kept by its saves. */
let phoneId = "";
/** A continued save's GPU facts (its manifest's gpuSaved), which the phone's next saves name again; null for a new phone. */
let sessionGpu: SavedGpu | null = null;
/** The saved phone this visit offers (the welcome card's: its build is this page's), until Delete save; and its GPU check, started with the visit. */
let offered: Saved | null = null;
let offeredGpu: Promise<GpuCheck | null> | null = null;
/** The site's releases list (releases.ts fetchReleases), read once it is needed (a save or a file of another build); a failed read is tried again next time. */
let releaseList: Promise<Release[]> | null = null;
const releases = () => (releaseList ??= fetchReleases().catch((e: unknown) => { releaseList = null; throw e; }));
/** The version's GPU facts (its gpu.json), read once for the visit's GPU check and kept for a set restore's first save (phoneGpuFacts). */
const siteGpu = keptRead(() => readSavedGpu(savedGpuUrl(version)));
/**
 * The tab's phone (main's claim, tab-phone.ts; takeKey): its key, its saved phone (folder and lock: phone.withLock runs
 * at once while this tab holds the lock, tabHeld) and its own data disk (phoneDisk). Set before anything reads them.
 */
let tabKey!: PhoneKey;
let phone!: PhoneSlot;
let disk!: Disk;
let tabHeld: Held | null = null;
const holds = () => tabHeld !== null;
/** The tab's phone number (tabNumber), null before it is taken. */
let tabN: number | null = null;
/** The names of the version's saved phones at the claim: a new phone's made-up name is none of them. */
let knownNames: string[] = [];
/** An agent tab's open (agentClaim): the relay's facts, the link's secret, the phone's name, whether it continues, its key, the tab's agent lock. */
let agentRun: { facts: OpenFacts; secret: string; name: string; continued: boolean; key: PhoneKey; agentLock: Held } | null = null;
/** On an agent tab the phone is the AI's: a person's saved phone, a file or a share is refused, with a toast; true then. */
function agentTabRefuses(): boolean {
	if (!agentRun) return false;
	uiToast({ msg: OPEN_TEXT.yours, stay: true });
	return true;
}
/** The saved phone the welcome card, or the update or gone card, offers (Delete save's), else null. */
let cardKey: PhoneKey | null = null;
/** The one saved phone Settings' Delete everything question names (countDeletes), Download a copy first's; else null. */
let deleteKey: PhoneKey | null = null;
/** A machine of this tab runs (phoneRuns until its end): its phone and stored files stay held. */
let machineLive = false;
/** A file may load (loadSaveFile): main() has read the saved phone under the lock, and the visit goes on to Start. */
let loadOpen = false;
// Set up before the machine runs, so that an early drop gets a message instead of opening the file in the tab.
// While a Save runs (and after it ends the session), a dropped APK is refused: no new input reaches Android then.
// Install APK opens the file picker, and is disabled while an install runs (its label, "Installing…", and its green
// fill line: how much of the app was sent); each install is a row in the Transfers tab.
/** The latest stats of the data disk's overlay (at most about 500 ms old); zeroed blocks count too, so this errs on the early side. */
const filesDataBlocks = (v: KernelHandle) => (v as WorkerKernel).disks.find((d) => d.index === 0 && d.kind === "data")?.overlayBlocks;
const apkButton = $<HTMLButtonElement>("row-apk"), apkFile = $<HTMLInputElement>("apkfile");
apkButton.addEventListener("click", pageAction("apk", () => apkFile.click()));
const apk = apkInstall({
	zone: $("android"), input: apkFile, status, log: (m) => log(m), explain: () => uiApkPanel(true),
	setBusy: (busy, label, progress) => {
		apkButton.disabled = busy;
		uiApkBusy(busy, label, progress);
	},
	transfer: startTransfer,
	busy: () => {
		const save = saveState();
		return save === "saved" ? "this session ended with its Save; reload the page to install" : save === "running" ? SAVE_RUNS : undefined;
	},
	saveFile: (f) => void loadSaveFile(f),
	dataBlocks: filesDataBlocks,
	installed: (pkg) => debug.installed(pkg),
	// A drop on a stage target (DropTargets.tsx) goes where it says; one on Files' drop area goes to Download and lights
	// no target; any other file than an app goes to the files flow too (`files` below).
	targetAt: (t) => {
		if (!(t instanceof Element)) return null;
		if (t.closest("#files-drop")) return "files";
		const v = t.closest("[data-drop]")?.getAttribute("data-drop");
		return v === "install" || v === "download" ? v : null;
	},
	files: (fs, folders, onTarget) => files.take(fs, folders, onTarget ? "target" : "drop"),
	// The person's APK is their input: a driving AI pauses before it installs.
	onTake: () => agent.personInput("file"),
	// A file drag shows the stage's targets while the phone runs; they go when the drag leaves or ends.
	drag: uiDrop,
});
page.apk = apk.runs;
/**
 * The files portal's transfers (files-flow.ts): files into the phone's Download folder and the phone's files out. A
 * Save my phone or a snapshot save holds them back (SAVE_RUNS), and so does a session that ended (FILES_ENDED). A
 * Save's Blob URL is kept until the next Save starts (the flow revokes it then), not for a minute after each.
 */
const files = filesFlow({
	status, log: (m) => log(m), toast: uiToast,
	busy: () => (androidUi.get().ended || saveState() === "saved" ? FILES_ENDED : phoneSaving || saveState() === "running" ? SAVE_RUNS : undefined),
	dataBlocks: filesDataBlocks,
	download: (blob, name) => {
		const url = downloadBlob(blob, name, "file", true, false);
		return () => URL.revokeObjectURL(url);
	},
	reduced: reducedMotion,
});
setFilesApi(files);
page.files = files.runs;
// The root terminal (android-term.ts termSession): one session per page, the panel's pty on a wide page (its terminal,
// android-wterm.ts, loaded on the first wide open) or the line console on a stacked one. Its shell starts once the exec
// path serves (term.ready, where Install APK's does). What is typed and printed stays in the terminal: window.android
// gets its runs, the status line `term` its states.
const term = termSession({ ui: uiTerm, status: (v) => status("term", v), sink: async () => (await import("./android-wterm.ts")).mountTerm(document.getElementById("term-host")!) });
setTermApi(term);
page.term = term.runs;
// The Debug panel's session: its readers start with the phone and the panel; log text stays in the store and its files.
const debug = debugSession({ save: (blob, name) => void downloadBlob(blob, name, "log", false, false) });
setDebugApi(debug);
page.debug = debug.runs;
// The AI's session on the tab's phone (android-agent.ts): its waits sleep on a clock the link paces (agentClock.beat at
// each program message), its touches and keys go straight to the phone. window.android.agent holds its runs, no texts.
const agentClock = pacedClock(pageClock);
const agent = agentSession({
	draw: (force) => paintNow?.(force) ?? null,
	canvas: () => canvas,
	touch: () => touch.device,
	key: (code, down) => void inputVm?.evdev?.key(code, down),
	clock: agentClock,
	apps: (v, helper) => agentApps({ vm: () => v, helper, apk, debug, clock: agentClock }),
	linkOff: () => {
		const link = agentLinkApi();
		if (link) link.off("stop");
		else agent.letGo("link_ended");
	},
});
setAgentApi(agent);
page.agent = agent.runs;
// The running phone's AI link (agent-link.ts), made with its machine and ended with it, and its internet over the link
// (agent-net.ts: back to relayFor's servers of this load). The mode goes on only after the human check.
let humanChecked = false;
let agentNetNow: AgentNet | null = null;
let linkVm: WorkerKernel | null = null;
function startLink(vm: WorkerKernel) {
	endLink();
	linkVm = vm;
	const phone = androidUi.get().debug.phone;
	const net = (agentNetNow = agentNet({ vm: () => vm, servers: wispServers }));
	setAgentLinkApi(agentLink({
		env: browserEnv, page: new URL(location.href), human: () => humanChecked, session: agent, clock: agentClock,
		facts: () => ({ name: androidUi.get().tab?.name ?? "phone", android: version, lite: phoneKind === "lite", screen: { w: W, h: H, dpi: DPI } }),
		net, ui: (l) => uiAgentLink(phone, l, net.via), row: (r) => uiLinkRow(phone, r),
	}));
}
/** The machine's end turns the link off (bye "ended"): a new phone needs a new link. */
function endLink() {
	agentLinkApi()?.off("ended");
	// An agent tab's link outlives its machine while the tab closes: its pagehide still says bye.
	if (!agentRun) setAgentLinkApi(null);
	linkVm = null;
	agentNetNow = null;
}
/** An agent tab's machine runs: Off ends it (endMachine), and so does the program's close. */
let openedRan = false;
let endMachine: (() => void) | null = null;
/**
 * An agent tab's link (agent-link.ts opened), made once as its phone starts: the agent's secret and vouched program,
 * no card; its room opens only after the human check, and its internet stays on the relay of the tab's address.
 */
function startOpenedLink() {
	const run = agentRun;
	if (!run || agentLinkApi()) return;
	const phone = androidUi.get().debug.phone;
	const net = (agentNetNow = agentNet({ vm: () => { if (!linkVm) throw new Error("no phone runs"); return linkVm; }, servers: wispServers }));
	const link = agentLink({
		env: browserEnv, page: new URL(location.href), human: () => humanChecked, session: agent, clock: agentClock,
		facts: () => ({ name: androidUi.get().tab?.name ?? run.name, android: version, lite: phoneKind === "lite", screen: { w: W, h: H, dpi: DPI } }),
		net, ui: (l) => uiAgentLink(phone, l, net.via), row: (r) => uiLinkRow(phone, r),
		opened: {
			secret: run.secret, fp: run.facts.fp, starting: () => !openedRan,
			save: () => saveAgain(() => phoneSave?.("save") ?? Promise.resolve("refused")),
			end: () => endMachine?.(),
			close: () => window.close(),
			say: (text) => {
				uiAgent(phone, () => ({ note: text }));
				uiToast({ msg: text, stay: true });
			},
		},
	});
	setAgentLinkApi(link);
	link.on().catch((e: unknown) => status("ai link", `not on: ${firstLine(e)}`));
}
/** The agent tab's machine `vm` runs: its exit ends the link (bye "ended") unless the program closed it. */
function openedRuns(vm: WorkerKernel) {
	linkVm = vm;
}
/** The AI's session is ready on the machine: the program's list says the phone runs, no longer starting. */
function linkRan() {
	openedRan = true;
	agentLinkApi()?.ran();
}
// The agent's driver for local checks: in a dev server, or a build with KW_AGENT_HARNESS=1 (never the site's).
if (import.meta.env.DEV || __KW_AGENT_HARNESS__) {
	(window as unknown as { androidAgent: unknown }).androidAgent = {
		call: (tool: AgentTool, args: Record<string, unknown> = {}, signal: AbortSignal = new AbortController().signal) => agent.call(tool, args, signal),
		accept: () => agent.accept(), stop: () => agent.stop(), resume: () => agent.resume(), choose: (by: "person" | "ai") => agent.choose(by), handBack: () => agent.handBack(),
		link: {
			on: () => agentLinkApi()?.on(), off: (why: "off" | "stop" | "ended" = "off") => agentLinkApi()?.off(why),
			accept: () => agentLinkApi()?.accept(), refuse: () => agentLinkApi()?.refuse(), copy: () => agentLinkApi()?.copy(),
			ui: () => agentOf(androidUi.get()).link,
		},
		// The phone's internet through a Wisp server as the program carries it (a new socket at each net-open); null: back.
		netVia: async (url: string | null) => {
			const n = agentNetNow;
			if (!n) throw new Error("no phone runs");
			if (url === null) return n.back();
			const c = socketChannel(url, () => n.closed());
			await n.toProgram(c.ch, c.ctl);
		},
	};
}
// The Debug panel's network speed: the running machine's worker holds the shape; the tab's phone is the store's.
let netVm: WorkerKernel | null = null;
const netSession = netControl({ phone: () => androidUi.get().debug.phone, vm: () => netVm });
// A change in Debug > Device is the person's input: a driving AI pauses first.
setNetApi({
	...netSession,
	set: (p) => {
		agent.personInput("device");
		return netSession.set(p);
	},
});
// The phone's screen, language, time zone and location: set and read on the running machine; a new machine starts at Fast.
const deviceSession = deviceControl({ phone: () => androidUi.get().debug.phone, vm: () => netVm, version, res: () => phoneRes(androidUi.get()), pageZone: () => Intl.DateTimeFormat().resolvedOptions().timeZone });
setDeviceApi({
	...deviceSession,
	set: (w) => {
		agent.personInput("device");
		return deviceSession.set(w);
	},
	reset: () => {
		agent.personInput("device");
		return deviceSession.reset();
	},
});
// Download status: the phone's setup, this browser, the app under test, the crashes and its recent log as one file; the tab's phone is the store's.
const statusSession = statusDownload({ phone: () => androidUi.get().debug.phone,
	vm: () => netVm, facts: async () => reportFacts("status", await seenHeaders()), state: () => phoneDebugOf(androidUi.get()), agent: () => agentOf(androidUi.get(), androidUi.get().debug.phone),
	device: () => deviceSession.read(), res: () => phoneRes(androidUi.get()), phoneId: () => androidUi.get().tab?.id ?? null,
	recentLog: () => debug.recentLog(), save: (blob, name) => void downloadBlob(blob, name, "status", false, false), name: () => androidUi.get().tab?.name ?? null, lan: () => lanShown(androidUi.get()),
	kind: () => (phoneMiB === null ? null : { variant: phoneKind, memoryMiB: phoneMiB }),
});
setStatusApi(statusSession);
// adb through the person's relay: looked for only on Allow adb and Check again; the tab's phone is the store's.
const adb = adbBridge({ phone: () => androidUi.get().debug.phone, vm: () => netVm, relayUse: () => relay.use, status: (v) => status("adb", v) });
setAdbApi(adb);
// Load from file (the landing's save slot): its hidden file input; a .wasmdroid file dropped on the page goes the same way.
const loadInput = $<HTMLInputElement>("loadfile");
$<HTMLButtonElement>("load-file").addEventListener("click", () => loadInput.click());
loadInput.addEventListener("change", () => {
	const f = loadInput.files?.[0];
	loadInput.value = "";
	if (f) void loadSaveFile(f);
});
// The CPUs selector, wired before the machine runs and filled (cpusShown) as soon as the visit's counts are known: a
// fresh boot's before it boots, a restore's once its manifest is read (before the download), a fresh boot's again if
// the restore fails. A change reloads at the new count, ?restore= kept; not while a Save, a share or an APK install runs.
// The question is the page's dialog (askCpus), for the count the selector shows while it is open.
const cpusEl = $<HTMLSelectElement>("cpus");
const cpusFill = cpusSelect({
	select: cpusEl, status, busy: () => cpusBusy(phoneSaving ? "running" : saveState(), apk.installing(), shareRuns(), files.transferring()),
	saved: () => saveState() === "saved",
	confirm: (text) => askCpus(text, Number(cpusEl.value)), store: (n) => localStorage.setItem(CPUS_KEY, String(n)),
	href: () => location.href, go: (href) => {
		// A new phone at the new count at once (Next "start", also with a saved phone); without the flag the load waits.
		let ok = false;
		try {
			ok = reloadFor("start", sessionStorage, localStorage, tabMark(), () => location.assign(href));
		} catch {
			// no session storage: the plain load
		}
		if (!ok) location.assign(href);
	},
});
/** The session's CPU count and the counts the selector offers (facts.cpus): a fresh boot's, or the restored link's. */
function cpusShown(c: CpuCounts) {
	facts.cpus = c;
	uiCpus(c.cpus, c.offered);
	cpusFill(c.offered, c.cpus);
}

// The console: the last 400 lines, and the milestones from the guest's boot, home watcher and look lines.
const lines: string[] = [];
let partial = "";
const dec = new TextDecoder();
function onOutput(bytes: Uint8Array) {
	const parts = (partial + dec.decode(bytes, { stream: true })).split("\n");
	partial = parts.pop()!;
	for (const l of parts) {
		lines.push(l.replace(/\r$/, ""));
		milestone(l);
	}
	if (lines.length > 400) lines.splice(0, lines.length - 400);
	scheduleLog();
}
// A typed relay's address never reaches the log (the SDK's "[net] wisp connected: <url>" included).
const log = (raw: string) => {
	const m = hideRelay(raw, relay.use, location.host);
	const on = netOfLog(m);
	if (on !== undefined) {
		if (on === "on") mark("wisp_connected");
		setNet(on);
		netState.server = m.replace(/^.*\[net\] /, "");
		netStatus();
	}
	onOutput(new TextEncoder().encode(`${m}\n`));
};
let logQueued = false;
function scheduleLog() {
	if (logQueued) return;
	logQueued = true;
	requestAnimationFrame(() => {
		logQueued = false;
		const atEnd = logEl.scrollTop + logEl.clientHeight >= logEl.scrollHeight - 20;
		logEl.textContent = lines.join("\n");
		if (atEnd) logEl.scrollTop = logEl.scrollHeight;
	});
}

// The sound card's output, one for the page's life: soundOf gives it to each machine the page runs (a second try, a
// fresh boot instead). The first tap, click or key on the page starts it; holdSeconds 0 keeps nothing from before.
let audioWhy = "";
const audioOut: AudioOut | null = soundParam ? createAudioOut({
	holdSeconds: 0,
	log: (m) => {
		audioWhy = /^\[audio\] (.*): no sound$/.exec(m)?.[1] ?? audioWhy;
		log(m);
	},
	onChange: (s) => status("sound", soundText(s)),
}) : null;
if (audioOut) page.audio = { stats: () => audioOut.stats(), state: () => audioOut.state };
function soundText(s: AudioOutState): string {
	if (s === "waiting") return "tap the phone to hear it";
	if (s === "running") return "on";
	if (s === "unavailable") return `unavailable: ${audioWhy || "no Web Audio here"}`;
	// "idle" also comes back after sound has played: the guest plays nothing now, and the browser may suspend the output.
	return s === "closed" ? "off" : "idle: nothing playing";
}
// ?soundtap=1: what the card plays, kept for a check (page.soundTap.take()), in front of the AudioOut.
const TAP_KEEP_S = 60;
const soundSink: SoundSink | null = audioOut && soundTapParam ? soundTap(audioOut) : audioOut;
/**
 * A sink in front of `out` that keeps each state change and chunk with its time on the page's clock (when the main
 * thread got it; a chunk's `seg` counts the card's opens, so an xrun's prepare stays in its stream), and a copy of up
 * to TAP_KEEP_S of the PCM. take() returns them with the PCM's byte count and starts over; pcm(from, n) gives the
 * taken PCM in base64, a piece at a time (a DevTools client may refuse one large answer).
 */
function soundTap(out: AudioOut): SoundSink {
	let events: Array<{ t: number; event: SoundEvent; state: SoundState }> = [];
	let chunks: Array<{ t: number; seg: number; frames: number; rate: number; channels: number; format: number; kept: boolean }> = [];
	let pcm: Uint8Array[] = [];
	let keptS = 0, seg = 0;
	let taken = new Uint8Array(0);
	page.soundTap = {
		take() {
			taken = new Uint8Array(pcm.reduce((n, b) => n + b.length, 0));
			let o = 0;
			for (const b of pcm) {
				taken.set(b, o);
				o += b.length;
			}
			const t = { events, chunks, keptS, bytes: taken.length };
			events = [];
			chunks = [];
			pcm = [];
			keptS = 0;
			return t;
		},
		pcm(from: number, n: number) {
			const piece = taken.subarray(from, from + n);
			let bin = "";
			for (let i = 0; i < piece.length; i += 0x8000) bin += String.fromCharCode(...piece.subarray(i, i + 0x8000));
			return btoa(bin);
		},
	};
	return {
		rate: out.rate,
		onState(s, ev) {
			if (ev === "open") seg++;
			events.push({ t: performance.now(), event: ev, state: { ...s, format: s.format && { ...s.format } } });
			out.onState?.(s, ev);
		},
		onChunk(c) {
			const kept = keptS < TAP_KEEP_S;
			chunks.push({ t: performance.now(), seg, frames: c.frames, rate: c.format.rate, channels: c.format.channels, format: c.format.format, kept });
			if (kept) {
				pcm.push(c.data.slice());
				keptS += c.frames / c.format.rate;
			}
			return out.onChunk?.(c);
		},
	};
}
/** The status line `sound` for a machine given `sound` (soundOf), from `restore` or booted. */
function soundStatus(sound: SoundSink | boolean, restore: KernelSnapshot | undefined) {
	if (sound === true) status("sound", "off (?sound=0): the snapshot's sound card plays to nothing");
	else if (sound && audioOut) status("sound", soundText(audioOut.state));
	else status("sound", !soundParam ? "off (?sound=0)" : restore ? "none: this snapshot has no sound card" : "none");
}

// Android's night mode for the visitor (nightOf): ?dark=, else the theme the page shows (android-theme.ts: kw.theme,
// auto following this computer's colour scheme; a Look of Dark or Light is the reason then), followed while the page
// is open. Set once the machine answers commands (nightVm: after a boot completes, after a restore's wake), unless
// Android has it already (nightToSet: a restored snapshot whose manifest names the visitor's look), one command after
// another (NightMode). While a Save runs, a change waits for its end, so the look the save read from the guest is the
// snapshot's. The page always shows a theme (dark where a browser has no matchMedia), so this always names a mode:
// NightMode's "none" and setPicked's text for no scheme do not happen on this page.
const visitorNight = () => nightOf(darkParam, pageTheme.shown() === "dark", pageTheme.pref() !== "auto");
let nightVm: KernelHandle | null = null;
/**
 * Android's night mode as the page knows it, the look service's reports (milestone), and a Save's hold. Each mode set
 * wakes the look service's 20 s loop (lookWake), so the look follows at once.
 */
const night = new NightMode(nightThenWake((mode) => setNight(nightVm!, mode), () => lookWake(nightVm!)));
/**
 * The machine's wake tweaks (tweak), until they have all ended: a Save, a Download and a Share wait for them first
 * (waitForTweaks). A restore's wait begins before its wake (running), so a Save pressed before the wake's callback
 * waits too; WAKE_WAIT_CAP_MS bounds a wake that never calls back.
 */
const tweaks = new WakeWait();
const WAKE_WAIT_CAP_MS = 60000;
/** A save's wait for the wake's tweaks, its status line `save` saying so while it waits; then the IDs a restore still owes (renewOwed). */
async function waitForTweaks() {
	if (tweaks.waiting) status("save", `${SAVE_WAITS_WAKE} (${secs()} s)`);
	await tweaks.done;
	await renewOwed();
}
/** Once per wake (android-idle.ts wakeTweaks): the night mode and the animation scales. Outcomes in the host log. */
function tweak(vm: KernelHandle) {
	const say = (lines: string[]) => { for (const l of lines) log(`[host] android: the idle phone: ${l}`); };
	tweaks.run(wakeTweaks({
		night: () => applyNight(vm),
		scales: () => setScales(vm).then(say),
	}));
}
/** The look service's 20 s loop woken after a night mode the page set (wakeLookLoop): its outcome in the host log. */
async function lookWake(vm: KernelHandle) {
	log(`[host] android: the look service: ${(await wakeLookLoop(vm)).line}`);
}
/**
 * The running machine's look prefetch (LookPrefetch): each look's switch ranges, at the first switch to it (the page's
 * send that changes a mode it knew, or the look service's begin line), stopped once the look is in place, when the
 * machine ends or when another one runs; four lanes over HTTP/1.1, else eight. The status line `look prefetch`,
 * facts.lookPrefetch and facts.lookLanes.
 */
let lookPrefetch: { vm: KernelHandle; p: LookPrefetch; stop: AbortController } | null = null;
function prefetchFor(vm: WorkerKernel, s: Served) {
	lookPrefetch?.stop.abort();
	const stop = new AbortController();
	void vm.exited.then(() => stop.abort());
	const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
	const lanes = lanesFor(nav?.nextHopProtocol ?? "");
	facts.lookLanes = lanes;
	const p = new LookPrefetch({
		lists: lookRangesFor(s.distro.sha256), fetch: (start, end) => vm.fetchRange(start, end), signal: stop.signal,
		status: (line) => status("look prefetch", line), atOnce: lanes,
	});
	lookPrefetch = { vm, p, stop };
}
/** The night mode asked for, or the look service's report, changed: the Save button's state follows (saveButton). */
let lookChanged = () => {};
const lookOf = (n: Night) => (n.mode === "yes" ? "dark" : "light");
async function applyNight(vm: KernelHandle) {
	nightVm = vm;
	const want = visitorNight(), t = performance.now(), was = night.android;
	const a = night.ask(want);
	// A switch sent from a known mode: its look's image ranges come in before the look service reads them
	// (android-look-prefetch.ts).
	if (lookPrefetch?.vm === vm) void lookPrefetch.p.asked(a, was)?.then((o) => record("lookPrefetch", o));
	lookChanged();
	if (a.kind === "held") return status("look", "a change of the colour scheme waits for the save to end");
	if (a.kind === "none") return status("look", "Android's own (this browser names no colour scheme)");
	if (a.kind === "kept") {
		record("night", { mode: a.night.mode, why: a.night.why, at: Math.round(t), kept: true });
		return status("look", `${lookOf(a.night)} (${a.night.why}): Android's night mode is ${a.night.mode} already, so no switch`);
	}
	const n = a.night;
	status("look", `${lookOf(n)} (${n.why}): setting Android's night mode ${n.mode}`);
	const why = await a.done;
	record("night", { mode: n.mode, why: n.why, at: Math.round(t), ms: Math.round(performance.now() - t), ...(why ? { error: why } : {}) });
	lookChanged();
	if (!a.latest()) return; // a newer change has its own line
	if (why) return status("look", `${lookOf(n)} (${n.why}) not set: ${why}`);
	mark("night_set");
	status("look", `${lookOf(n)} (${n.why}): Android's night mode ${n.mode} at ${secs()} s; the image's look follows it`);
}
onTheme(() => {
	if (nightVm && darkParam !== "1" && darkParam !== "0") void applyNight(nightVm);
});
/**
 * A snapshot set's entry for this visit (restoreManifest, at `cpus` CPUs): facts.setEntry and the console; gives the
 * status line `look` until applyNight's, for once the restore's plan is made. `night` is the look the entry's manifest
 * names (null: none), which may not be its key's.
 */
function setPicked(set: NonNullable<Restore["set"]>, cpus: number, manifest: URL, night: Night["mode"] | null, want: Night | null): string {
	const { look, fallback, why } = set;
	const other = look === "dark" ? "light" : "dark";
	const saved = night === null ? null : night === "yes" ? "dark" : "light";
	facts.setEntry = { set: set.url.pathname, cpus, look, manifest: manifest.pathname, fallback, scheme: saved, ...(why ? { why } : {}) };
	const which = !fallback ? `the set's ${look} snapshot` : why ? `the set's ${other} snapshot could not be fetched (${why}), so its ${look} one` : `the set has no ${other} snapshot, so its ${look} one`;
	const holds = saved ? `, saved in the ${saved} look` : ", whose manifest names no look";
	log(`[host] android: the snapshot set ${set.url.pathname} gives its ${cpus}-CPU ${look} snapshot ${manifest.pathname}${fallback ? ` (${why ? `its ${other} one could not be fetched: ${why}` : `it has no ${other} one`})` : ""}` +
		`${saved && saved !== look ? `; its manifest says it was saved in the ${saved} look` : ""}`);
	return `${want ? lookOf(want) : look} (${want?.why ?? "this browser names no colour scheme"}): ${which}${holds}`;
}

let bootCompleted: (() => void) | null = null;
const onBoot: Array<() => void> = [];
const onHome: Array<() => void> = [];
const onTouchable: Array<() => void> = [];
function milestone(l: string) {
	const ev = /I (boot_progress_\w+)/.exec(l);
	if (ev) status("android", `${ev[1]} (${secs()} s)`);
	if (/processing action \(sys\.boot_completed=1/.test(l)) {
		status("boot completed", `${secs()} s`);
		for (const f of onBoot.splice(0)) f();
		const f = bootCompleted;
		bootCompleted = null;
		if (f) setTimeout(f, 20000);
	}
	if (/unkwatch: home screen/.test(l)) {
		status("home screen", `${secs()} s`);
		mark("home_screen_line");
		for (const f of onHome.splice(0)) f();
	}
	// The image's look service (provision.sh, look.sh; lookLine): the look in place at its start, a switch begun, and
	// `kwlook: dark set in 9 s` once a look is on (facts.looks).
	const seen = lookLine(l);
	if (seen) {
		night.seen(seen);
		// A switch's begin line (Android's own, or the page's just sent: started once): its look's image ranges come too.
		void lookPrefetch?.p.begun(seen)?.then((o) => record("lookPrefetch", o));
		// A look in place: the rest of its ranges are not needed.
		lookPrefetch?.p.placed(seen);
		const set = /kwlook: (\w+) set in (\d+) s/.exec(l);
		if (set) {
			mark("look_set");
			record("looks", { look: set[1], s: Number(set[2]), at: Math.round(performance.now()) });
			status("look applied", `${set[1]} in ${set[2]} s (at ${secs()} s)`);
		} else status("look applied", seen.applied ? `${seen.look}, in place at the look service's start (${secs()} s)` : `not yet: applying ${seen.look} (from ${secs()} s)`);
		lookChanged();
	}
	if (/Kernel panic/.test(l)) status("stage", "kernel panic (see the log)");
	// The kernel ran out of per-CPU memory (said once): Android lacks services until a reload.
	const percpu = marks.percpu_failed === undefined ? percpuStatus(l) : null;
	if (percpu) {
		mark("percpu_failed");
		status("kernel", percpu);
	}
}

// The network's status line: the Wisp server (a handshake from this page: its first CONTINUE packet; named by
// `label`, relayLabel's), the guest's DNS answers and TCP connections (stats, from the worker's NetStack), and once
// whether Android validated the network (dumpsys connectivity through vm.exec).
const netState = { server: "", android: "", traffic: "" };
function netStatus() {
	if (!net) return status("network", "none (no ?wisp=URL, or ?wisp=0)");
	status("network", [netState.server, netState.android, netState.traffic].filter(Boolean).join("; "));
}
function probeWisp(url: string, label: string) {
	const t = performance.now();
	netState.server = `Wisp ${label}: connecting`;
	netStatus();
	let ws: WebSocket;
	try {
		ws = new WebSocket(url);
	} catch (e) {
		netState.server = `Wisp ${label}: DOWN (${(e as Error).message})`;
		setNet("off");
		return netStatus();
	}
	ws.binaryType = "arraybuffer";
	const timer = setTimeout(() => ws.close(), 10000);
	ws.onmessage = () => {
		const handshakeMs = Math.round(performance.now() - t);
		netState.server = `Wisp ${label}: up (${handshakeMs} ms)`;
		facts.wisp = relay.use.kind === "own" && relay.use.typed ? { ...relayFact(relay.use), handshakeMs } : { url, handshakeMs };
		setNet("on");
		clearTimeout(timer);
		ws.close();
		netStatus();
	};
	ws.onclose = () => {
		if (netState.server.endsWith("connecting")) {
			netState.server = `Wisp ${label}: DOWN (no answer)`;
			setNet("off");
			netStatus();
		}
	};
}
// A snapshot is taken with Android's network probes refused (no session of a real site in it), so a restore starts
// unvalidated until Android probes again; the wake renews the network (wakeRestored), and Android validates in
// seconds: ask every 20 s, 3 minutes at most.
async function androidNet(vm: KernelHandle, tries = 10) {
	try {
		const r = await vm.exec("sh", ["-c", "dumpsys connectivity | grep -m1 -oE 'NetworkAgentInfo.*(VALIDATED|PARTIAL_CONNECTIVITY)' | grep -oE 'VALIDATED|PARTIAL_CONNECTIVITY' | head -n 1"]);
		const v = `${r.stdout}`.trim();
		const again = v !== "VALIDATED" && tries > 1;
		const last = v !== "VALIDATED" && !again ? " (the page asked for about 3 minutes and asks no more)" : "";
		netState.android = v === "VALIDATED" ? "Android: online (validated)" : `Android: ${v || "not validated"}${again ? " yet" : ""}${last}`;
		facts.androidNet = v || "none";
		if (again) setTimeout(() => void androidNet(vm, tries - 1), 20000);
	} catch (e) {
		netState.android = `Android: unknown (${(e as Error).message})`;
	}
	netStatus();
}

/** The visit's files in the browser's storage (the circle put them there), by key; and the store itself. */
const stored = new Map<string, StoreItem>();
let vstore: Store = memoryStore();
/** The image's front in OPFS (HttpDiskSpec.front), once the visit has stored it. */
let distroFront: { opfs: string; bytes: number } | undefined;
/** The image's pieces after the front that an earlier visit stored, in order (HttpDiskSpec.parts). */
let distroParts: Array<{ opfs: string; offset: number; bytes: number }> = [];
/** The pieces to download once the phone runs, in order (the ones after the stored run). */
let piecesToFetch: StoreItem[] = [];
/** A file of the visit, from the store; one the store lost (the browser evicted it) is fetched again. */
async function storedFile(key: string, url: URL, what: string, signal?: AbortSignal): Promise<Response> {
	const item = stored.get(key);
	const r = item ? await vstore.response(item).catch(() => null) : null;
	return r ?? fetchOk(url, what, signal);
}

/**
 * Puts `items` into the store (downloadItems, `progress` its bytes); a store that fails to write (a full disk) is
 * replaced by memory for this visit, and the next visit downloads again.
 */
async function storeItems(items: readonly StoreItem[], progress: (got: number) => void, signal: AbortSignal): Promise<void> {
	for (;;) {
		try {
			return await downloadItems(items, vstore, getItem, judgeOf, progress, signal);
		} catch (e) {
			if (e instanceof Refused || signal.aborted || !vstore.persistent) throw e;
			log(`[host] android: the browser's storage failed (${firstLine(e)}); keeping the files in memory for this visit`);
			status("storage", `the browser's storage failed (${firstLine(e)}): the files are kept in memory for this visit, and the next visit downloads again`);
			vstore = memoryStore();
			progress(0);
		}
	}
}

/** A release's set the visit restores: its sets index, target and plan. `signal`: the visit's, or `stop` (it failed). */
interface SetVisit {
	idx: SetsIndex;
	id: SetId;
	plan: SetPlan;
	stop: AbortController;
	signal: AbortSignal;
	rebuildMs?: number;
	/** Why the plan became the target's full set (the status line `set` said it). */
	fallback?: string;
	/** The first try's refusal of the set, which the second try answers with the full set. */
	retry?: SetDecodeError;
}

/** The set worker's page side (a switch's rebuild, every kwpset restore), its lines on the status line `set`. */
const restorer = new SetRestorer({ worker: spawnSetWorker, say: setLine, file: (i) => vstore.file(i), dir: VERSIONS[version].storeDir });

/** A line of a set's plan, rebuild or restore: the status line `set` and the host log. */
function setLine(line: string) {
	status("set", line);
	log(`[host] android: the set: ${line}`);
}

/** The id of the set whose full file is `full` (a switch's held set). */
const heldId = (idx: SetsIndex, full: StoreItem): SetId | undefined => [...idx.sets].find(([, e]) => e.full.sha256 === full.sha256)?.[0];

/** facts.set: the set, its plan's kind and file bytes, the rebuild's and restore's ms, why the full set came instead. */
function setFacts(v: SetVisit, restoreMs?: number) {
	const p = v.plan;
	facts.set = {
		id: v.id, kind: p.kind === "diff" ? "diff" : "full", ...(p.kind === "diff" ? { base: heldId(v.idx, p.base) } : {}), bytes: p.set.bytes,
		...(v.rebuildMs !== undefined ? { rebuildMs: v.rebuildMs } : {}), ...(restoreMs !== undefined ? { restoreMs } : {}), ...(v.fallback ? { fallback: v.fallback } : {}),
	};
}

/** The visit's plan becomes the target's full set (`why`: the line `set` says it, facts.set keeps it). */
function setFull(v: SetVisit, why: string) {
	const e = v.idx.sets.get(v.id)!;
	v.plan = { kind: "full", set: e.full, data: e.data };
	v.fallback = why;
	delete v.rebuildMs;
	stored.set("snapshot", e.full);
	setLine(`${why}: downloading the full set`);
	setFacts(v);
}

/** The visit's set of a kwpset manifest `r` (of the kind `variant`): its sets index's entry, which must be `r`'s files, and planSet's plan. */
async function setVisitFor(r: Restore, res: Res, variant: Variant, signal: AbortSignal): Promise<SetVisit> {
	const url = new URL(VERSIONS[version].sets, PAGE);
	status("snapshot", `fetching the sets index ${url.pathname} (${secs()} s)`);
	const got = await fetchManifest(url);
	signal.throwIfAborted();
	const idx = parseSets(got.m, got.url, PAGE);
	const id = setIdOf(res, r.cpus.cpus, variant), e = idx.sets.get(id);
	if (!e) throw new NotRestored("manifest", `the sets index ${url.pathname} has no set ${id}`);
	if (e.manifest.href !== r.url.href || e.full.sha256 !== r.m.snapshot.sha256 || e.data.sha256 !== r.m.data.sha256)
		throw new NotRestored("manifest", `the manifest ${r.url.pathname} is not set ${id} of the sets index ${url.pathname} (${e.manifest.pathname}, its files)`);
	const plan = await planSet(idx, id, vstore, storageRoom, tabN ?? undefined);
	signal.throwIfAborted();
	const stop = new AbortController();
	const v: SetVisit = { idx, id, plan, stop, signal: AbortSignal.any([signal, stop.signal]) };
	if (plan.kind === "diff") {
		const temp = fileNameOf(plan.temp);
		v.signal.addEventListener("abort", () => { tempDrop = restorer.drop(temp).catch(() => {}); }, { once: true });
	}
	setLine(plan.kind === "diff"
		? `${id}: a switch from the set ${heldId(idx, plan.base)} this browser holds: a diff of ${MiB(plan.set.bytes)} MiB, the held set rebuilt beside it`
		: `${id}: the full set (${MiB(plan.set.bytes)} MiB)`);
	setFacts(v);
	return v;
}

/**
 * A switch's rebuild of its held set (SetRestorer.rebuild, beside the visit's download): null once it is done, else why
 * the visit downloads the full set instead, and the held set to remove first (one the worker refused).
 */
async function rebuildHeld(v: SetVisit): Promise<{ why: string; remove?: StoreItem } | null> {
	const p = v.plan;
	if (p.kind !== "diff") return null;
	const held = heldId(v.idx, p.base) ?? fileNameOf(p.base);
	try {
		const base = await vstore.file(p.base).catch(() => null);
		if (!base) return { why: `switch: the held set ${held} is no longer stored` };
		v.rebuildMs = (await restorer.rebuild(base, fileNameOf(p.temp), v.signal)).ms;
		setFacts(v);
		return null;
	} catch (e) {
		const why = firstLine(e);
		if (e instanceof SetDecodeError && e.kind === "data") return { why: `switch: the held set ${held} was refused (${why}); it is removed`, remove: p.base };
		return { why: `switch: no room in this browser for the rebuild (${why})` };
	}
}

/** The visit's full set put into the store (its progress on `say`), as a Blob. */
async function fullSetStored(v: SetVisit, say: (s: string) => void, signal: AbortSignal): Promise<Blob> {
	const item = v.plan.set;
	let shown = 0;
	await storeItems([item], (got) => {
		const now = performance.now();
		if (got < item.bytes && now - shown < 250) return;
		shown = now;
		say(`downloading the full set ${v.id}: ${MiB(got)} of ${MiB(item.bytes)} MiB (${secs()} s)`);
	}, signal);
	const blob = await vstore.file(item);
	if (!blob) throw new Error(`the full set ${fileNameOf(item)} was stored, and the store does not give it back`);
	return blob;
}

/** The old-save hold (wasmdroid-visit.ts oldHoldAfter): the visit's prune keeps every file while a saved phone of another build holds. */
let oldHold: OldHold = "none";
/** The last visit's switch file removed (SetRestorer.drop), when that visit ended without its restore. */
let tempDrop: Promise<void> = Promise.resolve();

/** An event of the old-save hold (facts.oldHold). */
function oldSave(ev: OldHoldEvent) {
	oldHold = oldHoldAfter(oldHold, ev);
	facts.oldHold = oldHold;
}

// The data disk: the snapshot's, checked against the manifest's SHA-256, then seeded into the tab's phone's own store
// (never a name a manifest picks: planOf checks the manifest's against the version's) with the uid and generation the
// snapshot recorded.
async function seedData(p: Plan) {
	const { m } = p;
	const r = await storedFile("data", p.dataUrl, "data disk");
	const bytes = new Uint8Array(await r.arrayBuffer());
	mark("data_downloaded");
	const bad = shaMismatch("data disk", p.dataUrl, await sha256Hex(bytes), m.data.sha256);
	if (bad) throw bad;
	const res = await importDataDisk(bytes, { ...disk, size: m.data.diskSize, uid: m.data.uid, gen: m.data.gen, log });
	mark("data_seeded");
	facts.data = { bytes: bytes.length, blocks: res.blocks, uid: res.uid };
	status("data disk", `the phone's own store: ${res.blocks} blocks (${MiB(res.blocks * 4096)} MiB) from ${MiB(bytes.length)} MiB (${secs()} s)`);
}

// The kernel this page serves, checked against the SHA-256 the page was built with (a dev server's bundle rebuilt
// since the page loaded is another kernel), once: a restore's second try and a fresh boot instead reuse it
// (createKernel copies the bytes it is given).
let kernel: Promise<Uint8Array<ArrayBuffer>> | undefined;
function kernelBytes(s: Served): Promise<Uint8Array<ArrayBuffer>> {
	return kernel ??= (async () => {
		const url = new URL(s.kernel.url, PAGE);
		const bytes = new Uint8Array(await (await storedFile("kernel", url, "")).arrayBuffer());
		const got = await sha256Hex(bytes);
		if (got !== s.kernel.sha256) throw new Error(`the kernel this page serves (${url.pathname}) has sha256 ${got.slice(0, 12)}…, the page was made for ${s.kernel.sha256.slice(0, 12)}… (rebuilt since?): reload the page`);
		mark("kernel_downloaded");
		return bytes;
	})().catch((e: unknown) => {
		kernel = undefined;
		throw e;
	});
}

// The snapshot, decoded as it arrives (gzip through DecompressionStream); a release's set in the set worker
// (restoreSet). `say` puts its progress on the status line `snapshot`; `signal` stops the download.
async function loadSnapshot(p: Plan, set: SetVisit | undefined, say: (s: string) => void, signal: AbortSignal): Promise<KernelSnapshot> {
	const { m } = p;
	if (m.snapshot.encoding === "kwpset") return restoreSet(p, set, say, signal);
	const r = await storedFile("snapshot", p.snapshotUrl, "snapshot", signal);
	let got = 0;
	const counted = r.body!.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
		transform(c, ctl) {
			got += c.length;
			ctl.enqueue(c);
		},
	}));
	const body = m.snapshot.encoding === "gzip" ? counted.pipeThrough(new DecompressionStream("gzip") as unknown as TransformStream<Uint8Array, Uint8Array>) : counted;
	let shown = 0;
	// From 2 GiB the memory is shared (newSnapshotMemory): the worker gets it by reference.
	const snap = await decodeSnapshotStream(body, {
		onBytes: (n) => {
			if (n - shown < 32 << 20) return;
			shown = n;
			say(`${MiB(got)} of ${MiB(m.snapshot.size)} MiB downloaded, ${MiB(n)} MiB decoded (${secs()} s)`);
		},
	});
	mark("snapshot_decoded");
	facts.snapshot = { bytes: got, raw: m.snapshot.rawSize };
	say(`${MiB(got)} MiB downloaded, ${MiB(m.snapshot.rawSize)} MiB decoded: ${snap.memory.byteLength / 1048576} MiB, ${snap.cpus} CPUs (${secs()} s)`);
	return snap;
}

/** A release's set decoded in the set worker; a lost set file, or a set the first try refused, gets the full set. */
async function restoreSet(p: Plan, v: SetVisit | undefined, say: (s: string) => void, signal: AbortSignal): Promise<KernelSnapshot> {
	const { m } = p;
	if (!v) throw new NotRestored("manifest", "the manifest's snapshot is a release's set (kwpset), and this visit read no sets index");
	const stop = AbortSignal.any([v.signal, signal]);
	const refused = v.retry, was = v.plan;
	v.retry = undefined;
	let set = refused ? null : await vstore.file(was.set).catch(() => null);
	if (!set) {
		if (refused?.kind === "data") {
			const gone = (e: unknown) => log(`[host] android: a refused set file was not removed: ${firstLine(e)}`);
			await vstore.remove(was.set).catch(gone);
			if (was.kind === "diff") await vstore.remove(was.base).catch(gone);
		}
		if (was.kind === "diff") await restorer.drop(fileNameOf(was.temp)).catch(() => {});
		setFull(v, !refused ? `the ${was.kind === "diff" ? "switch diff" : "set"} ${fileNameOf(was.set)} is no longer stored`
			: refused.kind === "data" ? `the set's files were refused (${refused.message}); they are removed` : `the switch failed in this browser (${refused.message})`);
		set = await fullSetStored(v, say, stop);
	}
	const what = v.plan.kind === "diff" ? "switch diff" : "set";
	say(`decoding the ${what} ${v.id} (${MiB(set.size)} MiB) in the set worker (${secs()} s)`);
	const t = performance.now();
	const snap = await restorer.restore({ set, plan: v.plan, memoryBytes: m.memoryMiB * 1048576, signal: stop });
	setFacts(v, Math.round(performance.now() - t));
	mark("snapshot_decoded");
	facts.snapshot = { bytes: set.size, raw: m.snapshot.rawSize };
	say(`the ${what} decoded (${MiB(set.size)} MiB): ${snap.memory.byteLength / 1048576} MiB, ${snap.cpus} CPUs (${secs()} s)`);
	return snap;
}

// The guest's GLES line (dumpsys SurfaceFlinger, through the exec path), once at the home screen.
async function readGles(vm: KernelHandle, gpu: AndroidGpuFacts, tries = 6) {
	try {
		gpu.guestGles = await guestGles(vm);
		status("gles", gpu.guestGles || "dumpsys SurfaceFlinger has no GLES line");
	} catch (e) {
		if (tries > 1) setTimeout(() => void readGles(vm, gpu, tries - 1), 10000);
		else status("gles", `unknown (${(e as Error).message})`);
	}
}

/** The machines create() has started (each in a kernel worker of its own), for the pause before a second try. */
let started = 0;

/**
 * The machine, booted (no `restore`: bootCpus and phoneKind's memory, its lite switch for a lite phone) or restored from a snapshot (a set's or the saved
 * phone's: its CPUs and memory, which snapshotMismatch or savedSnapshotMismatch has checked against its manifest), in
 * worker mode in GPU mode, on the page's kernel, image and GL renderer, with the sound card when soundOf says so.
 */
async function create(s: Served, restore?: KernelSnapshot): Promise<WorkerKernel> {
	mark("create");
	// A restore is told the tab's phone's store: a set's record names the version's, a loaded file's another phone's.
	const onDisk = restore && { ...restore, disks: onStore(restore.disks, dataDiskAt(restore.disks), storeOf(disk)) };
	started++;
	const sound = soundOf(restore, soundSink);
	soundStatus(sound, restore);
	const kernelUrl = new URL(s.kernel.url, PAGE);
	// The CPUs and memory this phone uses stay held until its machine ends, so every tab can count the phones.
	const cpus = restore ? restore.cpus ?? 1 : bootCpus.cpus;
	const memoryMiB = machineMiB(restore, phoneKind, fullMiB);
	// Check the decoded memory too, so a restore cannot start a size this page does not run.
	if (restore) {
		const refused = memoryRefusal({ memoryMiB, variant: phoneKind });
		if (refused) throw refused;
	}
	const machineHeld = await holdMachine(navigator.locks, androidUi.get().debug.phone, cpus, memoryMiB);
	void phonesCheck();
	// worker: true makes a WorkerKernel (the overloads give KernelHandle once WorkerOption's transferRestore is passed).
	const vm = await createKernelOn(webPlatform(kernelUrl, { module: glUrl! }), {
		worker: true, cpus, kernel: await kernelBytes(s),
		// Never silently boot a larger Full phone with less memory than requested.
		...(memoryMiB > PHONE_KINDS.full ? { memoryFallbackMiB: [] } : {}),
		memoryMiB, vsock: true, cmdline: lineageCmdline(restore ? null : visitorNight(), DPI, !restore && phoneKind === "lite"), restore: onDisk, transferRestore: true, sound,
		distro: { kind: "http", url: new URL(s.distro.url, PAGE).href, readOnly: true, prefetch: false, httpCache: false, sha256: s.distro.imageSha256, remap: s.distro.remap ?? undefined, readAhead: s.distro.trace ? false : undefined, ...(distroFront ? { front: distroFront } : {}), ...(distroFront && distroParts.length ? { parts: distroParts } : {}) },
		disks: [{ kind: "data", template: "bundled", ...disk }],
		...(net ? { net: { ...net, guest: lanAddress(androidUi.get().debug.phone), lan: { channel: LAN_CHANNEL, n: androidUi.get().debug.phone } } } : {}),
		gpu: true, gl: gpuGl(glUrl!, restore ? true : gpuSnapshots),
		display: { width: W, height: H, dpi: DPI },
		onOutput, log: kernelLog, onRefused,
		onProgress: (pr) => {
			status("stage", `${pr.stage} (${secs()} s)`);
			mark(`p_${pr.stage}`);
		},
		onDisplay: (d) => status("display", d ? `${d.width}x${d.height} open` : "closed"),
		onInput: (st) => {
			status("input", `keyboard ${st.keyboard ? "open" : "-"}, touchscreen ${st.tablet ? "open" : "-"}, mouse ${st.mouse ? "open" : "-"}`);
			if (st.mouse) mark("mouse_open");
			if (st.tablet) mark("touch_open");
		},
	}).catch((e) => {
		machineHeld.release();
		if (!restore && memoryMiB > PHONE_KINDS.full && notRestored(e).kind === "allocation")
			throw new Error(memoryHint(memoryMiB), { cause: e });
		throw e;
	}) as WorkerKernel;
	// A later machine of this tab (a retry, a restart) keeps its own address when this one's end comes after its start.
	const run = started;
	phoneMiB = memoryMiB;
	uiLan(net ? lanAddress(androidUi.get().debug.phone) : null);
	void vm.exited.then(() => {
		machineHeld.release();
		if (run === started) uiLan(null);
		return phonesCheck();
	});
	return vm;
}

/** The page's warning from the CPU locks held in this browser profile: the running phones against this computer. */
async function phonesCheck() {
	const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
	await checkPhones({ locks: navigator.locks, cores: navigator.hardwareConcurrency, memGb: mem, show: uiPhonesWarn });
}
// Other tabs' phones start and end meanwhile: counted again whenever this tab is shown.
document.addEventListener("visibilitychange", () => { if (!document.hidden) void phonesCheck(); });

/** A fresh boot on a reset data disk: the plain link, or instead of a restore (`instead`: why). */
async function boot(s: Served, instead = ""): Promise<WorkerKernel> {
	const session = gpuSnapshots ? "" : ", no snapshot session";
	// A failed restore's line gives way to the boot's (or goes), and its counts to the boot's.
	status("cpus", bootCpus.why);
	cpusShown(bootCpus);
	uiWhat(`${LINEAGE} booting on a fresh data disk (the status line home screen shows when its home screen is up; ` +
		`Mesa's virgl driver on this browser's WebGL2, the screen drawn from the GPU's scanout${session})${instead ? `, instead of the restore: ${instead}` : ""}`);
	// The image is read lazily, so one served cut short would show only as the guest's read errors: its size first.
	const distroUrl = new URL(s.distro.url, PAGE);
	const head = await fetch(distroUrl, { method: "HEAD" }).catch(() => null);
	const length = head?.ok ? head.headers.get("content-length") : null;
	const cut = sizeMismatch("image", distroUrl, length === null ? null : Number(length), s.distro.size);
	if (cut) throw cut;
	await resetDataDisk(disk);
	status("stage", `booting: ${bootCpus.cpus} CPUs, ${machineMiB(undefined, phoneKind, fullMiB)} MiB${phoneKind === "lite" ? ", lite" : ""}, a fresh data disk (the phone's own store)`);
	return create(s);
}

/**
 * A restore of the plan's snapshot (planOf has refused a manifest of another build or network before this), or of the
 * visit's set (`set`: a release's, restoreSet). A failure leaves nothing that runs or that the page refers to: before
 * create() only unreferenced bytes (the snapshot's download cancelled), and createKernel ends a worker it started and
 * drops a renderer it made (dropGl). A second try (`again`: why the first failed, said before each of its status lines
 * `snapshot`) downloads the snapshot and the data disk again and seeds the data disk again, which replaces it whole.
 */
async function restoreFrom(s: Served, p: Plan, set: SetVisit | undefined, again = ""): Promise<WorkerKernel> {
	const { m } = p;
	const say = (x: string) => status("snapshot", again ? `${again}: ${x}` : x);
	uiWhat(`A pre-booted ${LINEAGE} at its home screen, restored with no boot (Mesa's virgl driver on this browser's WebGL2)`);
	say(`saved on ${m.gpu.renderer || "an unnamed WebGL2"}, of this page's kernel, image and renderer: ${set ? "restoring" : "downloading"} (${secs()} s)`);
	const what = set ? `set ${set.id} (${set.plan.kind === "diff" ? "a switch diff" : "full"}) ${MiB(set.plan.set.bytes)} MiB` : `snapshot ${MiB(m.snapshot.size)} MiB`;
	status("stage", `restoring${again ? ", second try" : ""}: ${m.cpus} CPUs, ${m.memoryMiB} MiB, ${what}, data ${MiB(m.data.size)} MiB`);
	// The kernel downloads while the snapshot and the data disk do. All settle before anything goes on: a fresh boot
	// after a failure resets the disk this seeds. A failed kernel or data disk stops the snapshot's download.
	const snap = await alongside([kernelBytes(s), seedData(p)], (signal) => loadSnapshot(p, set, say, signal));
	const mismatch = snapshotMismatch(m, snap, !!net);
	if (mismatch) throw mismatch;
	return create(s, snap);
}

/**
 * The saved phone's continue (continuePhone, under the phone's lock), as restoreFrom is a set's: the GPU check against
 * its own GPU facts (offeredGpu: checkGpuAgainst, started with the visit), its head, its memory from its pieces on the
 * pool, its data disk seeded with the uid and generation it recorded (importDataDisk, as seedData does), then the
 * machine (create). A failure leaves nothing that runs, as restoreFrom's; the saved phone is only read. `again`: why a
 * first try failed, said before each of a second try's status lines `snapshot`.
 */
async function continueSaved(s: Served, saved: Saved, again = ""): Promise<WorkerKernel> {
	const m = saved.manifest;
	const say = (x: string) => status("snapshot", again ? `${again}: ${x}` : x);
	uiWhat(`Your saved ${LINEAGE} phone, continued from this browser with no boot (Mesa's virgl driver on this browser's WebGL2)`);
	status("stage", `continuing the saved phone${again ? ", second try" : ""}: ${m.cpus} CPUs, ${m.memoryMiB} MiB in ${m.pieces.length} pieces, ${MiB(m.bytes)} MiB in this browser`);
	// The kernel is read and checked while the pieces unpack.
	void kernelBytes(s).catch(() => {});
	const vm = await phone.withLock(() => continuePhone(saved, {
		phone,
		net: !!net,
		gpu: () => gpuCheckOf(offeredGpu ??= checkGpuAgainst(glUrl!, m.gpuSaved).catch(() => null), "the saved phone"),
		seed: async (bytes, d) => {
			const res = await importDataDisk(bytes, { ...disk, size: d.diskSize, uid: d.uid, gen: d.gen, log });
			mark("data_seeded");
			facts.data = { bytes: bytes.length, blocks: res.blocks, uid: res.uid };
			status("data disk", `the phone's own store: ${res.blocks} blocks (${MiB(res.blocks * 4096)} MiB) from the saved phone's ${MiB(bytes.length)} MiB (${secs()} s)`);
		},
		start: (snap) => {
			mark("continue_unpacked");
			return create(s, snap);
		},
		stage: (x) => say(`${x} (${secs()} s)`),
	}), holds);
	if (vm === "other-tab") throw new NotRestored("manifest", OTHER_TAB_SAVED);
	return vm;
}

/**
 * The tab's phone number (takePhoneNumber: its last one first, as a reload asks it again), held for the page's life
 * and kept in sessionStorage for the reload; the store has it at once (the Debug state, the start mark). Null when
 * every number is taken.
 */
async function tabNumber(locks: LockManager): Promise<number | null> {
	const last = (() => {
		try {
			const raw = sessionStorage.getItem(PHONE_N_KEY);
			return raw !== null && /^\d$/.test(raw) ? Number(raw) : null;
		} catch {
			return null;
		}
	})();
	const got = await takePhoneNumber({ locks, last });
	if (!got) return null;
	tabN = got.n;
	try {
		sessionStorage.setItem(PHONE_N_KEY, String(got.n));
	} catch { /* no session storage: the reload takes the lowest free number */ }
	uiPhoneNumber(got.n);
	return got.n;
}

/** The tab's start mark (startMarkOf its number), which a reload it starts removes. */
const tabMark = () => startMarkOf(androidUi.get().debug.phone);

/** The tab's saved phone (sessionStorage TAB_PHONE_KEY), which its reload continues first; null: none. */
function keepTabPhone(id: string | null) {
	try {
		if (id) sessionStorage.setItem(TAB_PHONE_KEY, id);
		else sessionStorage.removeItem(TAB_PHONE_KEY);
	} catch { /* no session storage: a reload continues the newest free phone */ }
}
/** The phone the next page of this tab opens first (OPEN_KEY, as the drawer leaves it). */
function openNext(id: string) {
	try {
		sessionStorage.setItem(OPEN_KEY, id);
	} catch { /* no session storage: that page picks the newest free phone */ }
}
/**
 * The phone this load opens first: the one the drawer left (OPEN_KEY, taken; `drawer` true), else the tab's own from
 * before its reload.
 */
function openOf(): { id: string | null; drawer: boolean } {
	try {
		const open = sessionStorage.getItem(OPEN_KEY);
		sessionStorage.removeItem(OPEN_KEY);
		return open !== null ? { id: open, drawer: true } : { id: sessionStorage.getItem(TAB_PHONE_KEY), drawer: false };
	} catch {
		return { id: null, drawer: false };
	}
}

/** This page runs saved phone `e`: its build is this page's, its kind and memory a pair it runs (the claims' fits). */
const pageRuns = (e: PhoneEntry): boolean =>
	!!served && isSaved(e.saved) && !(saveBuildMismatch(e.saved.manifest, served) ?? memoryRefusal(e.saved.manifest));
/** Saved phone `e` is of this page's build, whatever its kind and memory (the claims' sameBuild: no update card then). */
const pageBuild = (e: PhoneEntry): boolean => !!served && isSaved(e.saved) && !saveBuildMismatch(e.saved.manifest, served);

/**
 * The tab runs phone `key` from now (`held`: its lock, taken), named `name`; `saved`: it has a save. Its saved phone and
 * data disk are the tab's; the lock of the phone it ran before goes, and that phone stays as it is.
 */
function takeKey(key: PhoneKey, held: Held, name: string, saved: boolean) {
	if (tabHeld && tabHeld !== held) tabHeld.release();
	tabKey = key;
	tabHeld = held;
	phone = phoneSlot(key);
	disk = phoneDisk(key);
	uiTab({ n: tabN ?? 0, v: key.v, id: key.id, name, saved });
	keepTabPhone(saved ? key.id : null);
	postRuns(key);
}

/** Start a new phone after a saved one was claimed: a new id and its lock first, so the saved phone stays as it is. */
async function newTabPhone() {
	const { key, held } = await newKey(version, navigator.locks);
	offered = null;
	cardKey = null;
	takeKey(key, held, madeUpName(knownNames), false);
}

/** Tabs tell each other of a save, a rename or a delete of a saved phone (PhonesMessage). */
const phonesChannel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(PHONES_CHANNEL);

/**
 * The tab's phone has a save now, named `name`: kept beside it at once (phone.json, its setup as it was until the
 * save's own is read: keepSetup) and told to the other tabs; the tab's reload continues it.
 */
async function tabSaved(name: string) {
	const tab = androidUi.get().tab;
	if (!tab) return;
	await writeInfo(tabKey, { name, setup: (await readInfo(tabKey).catch(() => null))?.setup ?? null, ...agentMark(tabKey, agentRun) }).catch((e: unknown) => log(`[host] android: the phone's name was not kept beside its save: ${firstLine(e)}`));
	uiTabName(name);
	if (!tab.saved) uiTab({ ...androidUi.get().tab!, saved: true });
	keepTabPhone(tabKey.id);
	phonesChannel?.postMessage({ kind: "saved", v: tabKey.v, id: tabKey.id, name } satisfies PhonesMessage);
	void refreshPhones();
}

/**
 * Another tab's word on the phones channel: a rename of this tab's phone (asked by that tab's drawer: this tab writes it
 * under its lock and answers "renamed"), this tab's phone's new name, and the drawer's rows listed again.
 */
phonesChannel?.addEventListener("message", (e: MessageEvent) => {
	const m = phonesMessage(e.data);
	if (!m) return;
	const mine = sameKey(tabKey, m);
	if (m.kind === "rename") {
		if (mine && tabHeld && androidUi.get().tab?.saved) {
			phonesChannel?.postMessage({ kind: "renaming", v: m.v, id: m.id, name: m.name } satisfies PhonesMessage);
			void renameOwn(m.name);
		}
		return;
	}
	if (m.kind === "renaming") return;
	if (m.kind === "renamed" && mine && m.name) uiTabName(m.name);
	// A tab that closes still holds its lock at its pagehide: listed again once it has gone.
	if (m.kind === "runs") setTimeout(() => void refreshPhones(), RUNS_SETTLE_MS);
	void refreshPhones();
});
/** How long after another tab's "runs" the drawer lists once more (its lock goes after its pagehide). */
const RUNS_SETTLE_MS = 1000;

/** Tells the other tabs that this tab took or let go phone `k`'s lock (its version and id only), and lists again here. */
function postRuns(k: PhoneKey | undefined) {
	if (!k) return;
	phonesChannel?.postMessage({ kind: "runs", v: k.v, id: k.id } satisfies PhonesMessage);
	void refreshPhones();
}

/** A phone this tab added to the browser (a loaded file, a received share): told to the other tabs, and listed again. */
function phoneSavedHere(k: PhoneKey, name?: string) {
	phonesChannel?.postMessage({ kind: "saved", v: k.v, id: k.id, ...(name ? { name } : {}) } satisfies PhonesMessage);
	void refreshPhones();
}

/** Which page runs saved phone `e`: this one (its build and memory this page's), another kept release's (its page, the phone in the fragment), or none. */
async function releaseOf(e: PhoneEntry): Promise<Pick<DrawerRow, "release" | "href">> {
	if (!isSaved(e.saved)) return { release: "gone", href: null };
	const m = e.saved.manifest;
	if (versionOfImage(builds, m.build) && runsHere(m)) return { release: "this", href: null };
	// The releases list is read once a phone runs or the human check has passed (the landing's drawer), never before it.
	if (androidUi.get().phase !== "phone" && !humanChecked) return { release: "gone", href: null };
	const c = await releases().then((list) => saveChoice(m, builds, list, PHONE_KINDS), () => null);
	if (c?.kind !== "update") return { release: "gone", href: null };
	return { release: "other", href: releaseHref(c.old.path, location.search, c.android, SWITCH_DROPS) + (e.key.id === LEGACY ? "" : `#open=${e.key.id}`) };
}

/** The drawer's rows: every served version's saved phones, where each runs (the held locks) and which page runs it; a later listing wins. */
let phonesListed = 0;
async function refreshPhones(): Promise<void> {
	const n = ++phonesListed;
	try {
		const entries = (await Promise.all(pageVersions.map((v) => listPhones(v, { locks: navigator.locks })))).flat();
		const held = await heldNames(navigator.locks).catch(() => [] as string[]);
		const pages = new Map(await Promise.all(entries.map(async (e) => [e, await releaseOf(e)] as const)));
		if (n === phonesListed) uiPhones(drawerGroups(entries, runsOf(held, tabHeld ? tabKey : null), (e) => pages.get(e)!));
	} catch (e) {
		status("saved phones", `not listed: ${firstLine(e)}`);
	}
}
// Back in this tab, an open drawer lists again: another tab may have closed since.
document.addEventListener("visibilitychange", () => { if (!document.hidden && phonesShown(androidUi.get())) void refreshPhones(); });

/** This tab's own saved phone renamed `name`, under the lock it holds, and said to the other tabs; a string: why not. */
async function renameOwn(name: string): Promise<string | null> {
	const why = await phone.withLock(() => renameInfo(tabKey, name), holds).then((r) => (r === "other-tab" ? OTHER_TAB_SAVED : null), (e: unknown) => firstLine(e));
	if (why) {
		status("saved phones", `not renamed: ${why}`);
		return why;
	}
	uiTabName(name);
	phonesChannel?.postMessage({ kind: "renamed", v: tabKey.v, id: tabKey.id, name } satisfies PhonesMessage);
	void refreshPhones();
	return null;
}

/**
 * The drawer's Rename of saved phone `k` (a name already checked): renamePhone, this tab's own by renameOwn; this
 * tab's phone whose lock went (Off) takes the new name too.
 */
async function renameSaved(k: PhoneKey, name: string): Promise<string | null> {
	const own = !!tabHeld && sameKey(tabKey, k);
	const why = await renamePhone(k, name, { mine: own ? tabKey : null, own: renameOwn, ask: (x, n) => (phonesChannel ? askRename(phonesChannel, x, n) : Promise.resolve(false)), locks: navigator.locks })
		.catch((e: unknown) => firstLine(e));
	if (why) return why;
	if (sameKey(tabKey, k)) uiTabName(name);
	if (!own) {
		phonesChannel?.postMessage({ kind: "renamed", v: k.v, id: k.id, name } satisfies PhonesMessage);
		void refreshPhones();
	}
	return null;
}

/**
 * The drawer's Delete: saved phone `k` removed under its lock (this tab's own under the lock it holds, the phone running
 * on unsaved; another while no tab runs it) and told to the other tabs; this tab's phone, its lock held or gone (Off),
 * is unsaved from then on. A string: why not.
 */
async function removeSaved(k: PhoneKey): Promise<string | null> {
	const own = !!tabHeld && sameKey(tabKey, k);
	const why = await (own ? phone.withLock(() => removePhone(k), holds) : whileFree(navigator.locks, [phoneLock(k)], () => removePhone(k)))
		.then((r) => (r === "other-tab" || r === "held" ? RUNS_OTHER_DELETE : null), (e: unknown) => deleteFailed(firstLine(e)));
	if (why) {
		status("saved phones", `not deleted: ${why}`);
		return why;
	}
	phonesChannel?.postMessage({ kind: "deleted", v: k.v, id: k.id } satisfies PhonesMessage);
	const tab = androidUi.get().tab;
	if (sameKey(tabKey, k) && tab) {
		uiTab({ ...tab, saved: false });
		keepTabPhone(null);
		uiSavedPhone(null);
		uiSavedCard(null);
		if (androidUi.get().phase === "landing") void cardAfterDelete();
	}
	void refreshPhones();
	void countDeletes();
	return null;
}

/**
 * The landing's Continue card after the drawer deleted its phone: it offers the newest other phone this tab can take
 * (claimPhone; the deleted one's lock goes), else it goes, as Delete save's does. It waits for the visitor.
 */
async function cardAfterDelete() {
	offered = null;
	cardKey = null;
	uiWelcome(null);
	// An agent tab runs only the phone it claimed: no other, which may be a person's, takes its place.
	if (agentRun) return;
	if (!tabHeld) return;
	const got = await claimPhone({ v: version, locks: navigator.locks, fits: pageRuns, sameBuild: pageBuild, open: null, list: () => listPhones(version, { locks: navigator.locks }) })
		.catch(() => null);
	if (!got) return;
	// Nothing else to offer, or the visit went on meanwhile: the claim's lock goes.
	if (got.pick.kind !== "continue" || !isSaved(got.pick.entry.saved) || androidUi.get().phase !== "landing" || !tabHeld || offered) return got.held.release();
	const saved = got.pick.entry.saved;
	takeKey(got.key, got.held, got.pick.entry.info.name, true);
	offerSaved(saved);
	facts.saved = { made: saved.manifest.made, bytes: saved.manifest.bytes, release: saved.manifest.release, offered: true };
}

/**
 * The landing drawer's Start this one: saved phone `k` becomes the tab's (claimOpened takes its lock, never another's;
 * the lock of the phone the card offered goes) and starts at once, as Continue my phone does. A landing stopped for
 * good holds no phone: its reload continues `k` (openHere). Not while a phone is added (a file, a share). A string: why not.
 */
async function startSaved(k: PhoneKey): Promise<string | null> {
	if (androidUi.get().phase !== "landing") return null;
	if (agentRun) return OPEN_TEXT.yours;
	// A file that loads or a share received becomes the tab's phone at its end.
	if (androidUi.get().loading || receiveRuns) return START_WAITS;
	if (!tabHeld) {
		openHere(k);
		return null;
	}
	if (!sameKey(tabKey, k)) {
		const phones = await listPhones(version, { locks: navigator.locks }).catch(() => [] as PhoneEntry[]);
		const e = phones.find((x) => sameKey(x.key, k));
		if (!e) return START_GONE;
		const no = isSaved(e.saved) ? (saveBuildMismatch(e.saved.manifest, served!) ?? memoryRefusal(e.saved.manifest)) : null;
		if (!isSaved(e.saved) || no) return no?.message ?? OPEN_UNREADABLE_TIP;
		const got = await claimOpened({ locks: navigator.locks, phones, fits: pageRuns, open: k.id, tries: 1 });
		if (!got) return RUNS_OTHER_OPEN;
		// A phone that started meanwhile keeps the tab.
		if (androidUi.get().phase !== "landing" || !tabHeld) {
			got.held.release();
			return null;
		}
		takeKey(got.entry.key, got.held, got.entry.info.name, true);
		const m = e.saved.manifest;
		offerSaved(e.saved);
		facts.saved = { made: m.made, bytes: m.bytes, release: m.release, offered: true, chosen: true };
	}
	uiPhonesOpen(false);
	status("saved phone", `another saved phone chosen, continuing it (${secs()} s)`);
	choose("continue");
	return null;
}

/**
 * The drawer's Open of saved phone `k` in this tab: while a save or a share holds a reload, reloadWith's toast; while
 * this tab runs a phone, Open here's question first (Save and open, Open, Cancel); else openHere.
 */
async function openSaved(k: PhoneKey): Promise<void> {
	if (writesSaved() || shareRuns()) return reloadWith("continue");
	const ui = androidUi.get(), tab = ui.tab;
	const to = ui.phones.groups.flatMap((g) => g.rows).find((r) => sameKey(r.key, k))?.name ?? "";
	let made: Date | null | "never" = null;
	if (tab) {
		const row = tab.saved ? ui.phones.groups.flatMap((g) => g.rows).find((r) => sameKey(r.key, { v: tab.v, id: tab.id })) : null;
		const at = row?.made ? new Date(row.made) : null;
		made = !tab.saved ? "never" : at && !Number.isNaN(at.getTime()) ? at : null;
	}
	if (machineLive && !androidUi.get().ended && tab) return uiOpenAsk({ key: k, title: openAskTitle(to), note: openAskNote(tab.name, made, new Date()) });
	openHere(k);
}
/** Open here's question answered: `save`, Save my phone first, and no reload unless it saved. */
async function openAnswer(k: PhoneKey, save: boolean): Promise<void> {
	if (save && (await (phoneSave?.("save") ?? Promise.resolve("refused"))) !== "saved") return uiPhonesToast(OPEN_NOT_SAVED);
	if (save) await setupKept;
	openHere(k);
}
/**
 * This tab reloads into saved phone `k` (its own stays saved), and the drawer opens again there with the toast that
 * says so; while a save or a share holds the reload, reloadWith's toast only.
 */
function openHere(k: PhoneKey) {
	if (writesSaved() || shareRuns()) return reloadWith("continue");
	openNext(k.id);
	drawerAtNext(sessionStorage, openedHere(androidUi.get().tab?.name ?? ""));
	reloadWith("continue");
}

setPhonesApi({
	refresh: refreshPhones,
	runs: async (k) => runsOf(await heldNames(navigator.locks).catch(() => [] as string[]), tabHeld ? tabKey : null)(k),
	open: openSaved,
	openHere: openAnswer,
	rename: renameSaved,
	download: async (k) => (await downloadSaved(undefined, k, false)) || null,
	remove: removeSaved,
	start: startSaved,
});

/** The tab's shared hold on the version's stored files (holdTheStore), from its first visit's prune until its machine ends. */
let storeHeld: Promise<Held> | null = null;
/**
 * The first visit's prune (`prune`) while no other tab runs the version, then the store held shared, once per page: a
 * later visit keeps the same hold. A failed prune is noted and the store held all the same; a wait for another tab's
 * prune or download of the version shows on the status line `stage`.
 */
function holdTheStore(prune: () => Promise<void>): Promise<Held> {
	return storeHeld ??= (async () => {
		const waits = setTimeout(() => status("stage", `waiting while another tab prunes or downloads Android ${version}'s files (${secs()} s)`), 500);
		try {
			const h = await holdStore({ locks: navigator.locks, v: version, prune });
			if (!h.pruned) log(`[host] android: another tab runs Android ${version}: its stored files are not pruned`);
			return h;
		} catch (e) {
			status("store", `not pruned: ${firstLine(e)}`);
			return holdLock(navigator.locks, storeLock(version), "shared");
		} finally {
			clearTimeout(waits);
		}
	})();
}

/** The machine ended: the tab's phone lock and its hold on the stored files go; its number stays with the page. */
function releaseTab() {
	const had = tabHeld !== null;
	tabHeld?.release();
	tabHeld = null;
	if (had) postRuns(tabKey);
	void storeHeld?.then((h) => h.release());
	storeHeld = null;
}
/**
 * The landing stopped for good with no machine (a failed human check, the daily limit, a GPU refusal, a stopped
 * download, a start that failed; Retry reloads): the tab's phone and stored files go to the other tabs.
 */
function letTabGo() {
	if (!machineLive) releaseTab();
	// The phone went to the other tabs: the welcome card offers it no more.
	if (!tabHeld) {
		offered = null;
		uiWelcome(null);
	}
}

/**
 * The pause before a restore's second try (retriesOf): a first try that failed in the kernel worker has it ended
 * (terminate()), which the browser does asynchronously, and the worker's memory is free only once it has gone. Chrome
 * 158 tore such a worker down 2 ms after terminate() (its Web Locks released, 2026-12-02); this is far more than that
 * and little against the second try's seconds.
 */
const RETRY_PAUSE_MS = 500;

/**
 * A visit that cannot run Android here (startOf: no WebGL2, or nothing served): the reason, on a card among the page's
 * notices, the buttons that need a machine disabled, and nothing started.
 */
function cannotRun(kind: "no-webgl2" | "unserved", text: string) {
	facts.start = kind;
	const why = kind === "no-webgl2" ? "this browser gives the page no WebGL2" : "this page serves no Android";
	status("stage", `not started: ${why} (the card on the page says more)`);
	apk.never(why);
	files.never(why);
	term.never(why);
	uiWhat(`${LINEAGE}, not started on this visit (the card on the page says why)`);
	uiError(kind === "no-webgl2" ? "This browser has no WebGL2" : "This page serves no Android", text);
	for (const id of NEEDS_MACHINE) $<HTMLButtonElement>(id).disabled = true;
}

/** The buttons that need a machine. */
const NEEDS_MACHINE = ["row-back", "row-home", "row-apps", "row-power", "row-apk", "row-off", "sync", "stop"];

/** The screen of the visit's size: the display the machine is made with, the painter's and the canvas's size. */
function useScreen(res: Res) {
	({ width: W, height: H, dpi: DPI } = RES[res]);
	canvas.width = W;
	canvas.height = H;
}

// The visitor's session with the Worker: the human check's token is posted to /session (a cookie the big files need),
// renewed before it ends and, in a request that meets its end, once more (fetchGated). A dev server has neither;
// a local run posts the local token (sessionTokens).
const SESSION = sessionTiming(Number(q.get("renew")));
/** When the cookie ends by the wall clock (ms; 0: no session yet). */
let expiresAt = 0;
let captcha: ReturnType<typeof sessionTokens> | undefined;
let renewing: Promise<Answer> | null = null;
let lastRenew: Answer = "ok";
/** A new session, one at a time (the downloads that meet the cookie's end share it). */
function renew(): Promise<Answer> {
	if (DEV || !captcha) return Promise.resolve("ok");
	return renewing ??= renewSession(() => captcha!.token()).catch((): Answer => "failed").then((a) => {
		lastRenew = a;
		if (a === "ok") expiresAt = Date.now() + SESSION.lifeMs;
		renewing = null;
		return a;
	});
}

/** Renews the session when the wall clock says it is near its end (a laptop that slept, a hidden tab: a timer alone would not know). */
function checkSession() {
	if (DEV || !captcha || !expiresAt || !renewalDue(expiresAt, Date.now(), SESSION.marginMs)) return;
	void renew().then((a) => { if (a !== "ok") status("session", `its renewal answered ${a}`); });
}

/** The kernel worker found the stored front is not this image's (HttpBase): the visit adds nothing more to it. */
let frontRefused = false;
/** The background pieces (the status bar's state) of a phone that reads the image from the server: none comes, and it is never fully ready. */
const FROM_SERVER: NonNullable<AndroidUi["pieces"]> = { got: 0, total: 0, done: true, network: true };
/** Sets the background pieces the status bar's state shows; after a refused front, FROM_SERVER whatever came before. */
const setPieces = (p: NonNullable<AndroidUi["pieces"]>) => uiPieces(frontRefused ? FROM_SERVER : p);
function kernelLog(m: string) {
	if (!frontRefused && m.includes("front refused: not this image")) {
		frontRefused = true;
		const v = facts.visit as { front?: boolean; pieces?: { refused?: boolean } };
		v.front = false;
		if (v.pieces) v.pieces.refused = true;
		if (androidUi.get().pieces) setPieces(FROM_SERVER);
		status("front", "the stored part of the image is not this image's: the phone reads the image from the server");
	}
	log(m);
}

/** The phone's reads of the image that the Worker refused (403: renew and ask again; 429: the daily limit, said once). */
let restingSaid = false;
const onRefused = refusalHandler({
	renew,
	resting: () => {
		if (restingSaid) return;
		restingSaid = true;
		status("resting", `wasmdroid is resting: new reads from the server stop until ${clock(restingUntil(new Date()))}`);
	},
});

/** What a visit's download of `item` answered: the Worker's marker only counts on the Worker's routes (the kernel is a static file). */
const judgeOf = (r: Response, item: StoreItem): Answer => (DEV || !isWorkerRoute(new URL(item.url), PAGE) ? (r.ok ? "ok" : "failed") : answerKind(r));
const getItem = (item: StoreItem, signal: AbortSignal, cache?: RequestCache) =>
	fetchGated(new URL(item.url), { signal, ...(cache ? { cache } : {}), ...(item.range ? { headers: { Range: `bytes=${item.range.start}-${item.range.end - 1}` } } : {}) }, renew);

/** The set this visit restores (for the report), once main() knows it. */
let reportSet: string | undefined;
/** What a report says about this visit: the page, the build, the relay (whose, never its address), the GPU check, the browser and the machine. */
function reportFacts(what: string, headers: string): ReportFacts {
	const gpu = facts.gpuCheck as GpuCheck | null | undefined;
	const mem = (navigator as { deviceMemory?: number }).deviceMemory;
	return {
		what: hideRelay(what, relay.use, location.host), page: PAGE.origin + PAGE.pathname,
		secure: isSecureContext, isolated: crossOriginIsolated, framed: inFrame(window), headers, kernel: served?.kernel.buildId, renderer: gpu?.build, set: reportSet,
		relay: relayReport(relay.use), gpu,
		ua: navigator.userAgent, cores: navigator.hardwareConcurrency, memory: mem,
		screen: `${innerWidth}x${innerHeight}@${devicePixelRatio}`, cpus: (facts.cpus as CpuCounts | undefined)?.cpus ?? bootCpus.cpus, time: new Date().toISOString(),
	};
}
/** The page's COOP and COEP headers, asked once per visit (one HEAD, at most 3 s) and reused; an unknown is asked again. */
const seenHeaders = memoHeaders(() => pageHeaders((u, i) => fetch(u, i), PAGE.origin + PAGE.pathname));
/** A visit that cannot run: the report to the site's contact as two links (the mail app, Gmail), `what` saying why. */
function report(what: string) {
	void seenHeaders().then((h) => {
		try {
			uiReport(reportLinks(reportFacts(what, h), SITE.contact));
		} catch (e) {
			status("stage", `the report links could not be made: ${firstLine(e)}`);
		}
	});
}
/**
 * The tab's mark of a start that has not finished (startMarkOf its number; `phone`: its phone's id): written at Start,
 * removed when the phone is touchable or the start fails. Storage that throws is ignored.
 */
function startMark(on: boolean) {
	if (tabN === null) return;
	try {
		if (on) localStorage.setItem(startMarkOf(tabN), JSON.stringify({ time: Date.now(), stage: "restore", phone: tabKey.id }));
		else localStorage.removeItem(startMarkOf(tabN));
	} catch { /* no storage: the visit goes on without the mark */ }
}

/** The circle for a download that stopped (Refused), in the words of its kind. */
function refuse(e: Refused) {
	letTabGo();
	const kind = e.kind === "forbidden" && lastRenew === "resting" ? "resting" : e.kind;
	status("stage", `download stopped: ${e.message}`);
	if (kind === "resting") return setCircle({ kind: "resting", until: restingUntil(new Date()) });
	const text = kind === "forbidden" ? "The human check has expired. Retry to check again." : `The download stopped (${e.message}). Check your connection, then retry.`;
	report(text);
	setCircle({ kind: "failed", text });
}

/**
 * What the visit holds once its files are stored: the plan of the snapshot it restores (none: a fresh boot, `fallback`
 * why not), a release's set it restores (`set`), the look it was saved in.
 */
interface Visit { res: Res; plan?: Plan; set?: SetVisit; saved: Restore["night"]; fallback?: NotRestored }
/** The downloading visit's controller (settleVisit's `running`); null once a visit stands at Start. */
let current: AbortController | null = null;
let resWake: (() => void) | null = null;
/** The switch under the circle: the choice is kept for the next visit; before Start it stops the download and starts the other size's. */
function onResChosen(res: Res) {
	try {
		localStorage.setItem(RES_KEY, res);
	} catch {
		// Not kept: the next visit asks again.
	}
	if (androidUi.get().phase === "phone") return status("resolution", `${RES[res].width}x${RES[res].height} for the next start: this phone keeps its size until it is restarted`);
	current?.abort(new ResSwitched());
	resWake?.();
}

/** Whether the site has the version's 1440p set (the screen switch shows then), asked once: at a load, a visit or a running phone. */
let probed1440 = false;
function probe1440(): void {
	const set1440 = VERSIONS[version].set["1440"];
	if (probed1440 || !set1440) return;
	probed1440 = true;
	void fetch(set1440).then((r) => r.ok && /json/.test(r.headers.get("content-type") ?? ""))
		.then(setHas1440, () => {});
}

/**
 * The visit's files at the screen size `res` for a phone of the kind `variant`: the set's manifest and plan (a link or set that is refused leaves a fresh
 * boot, with its reason), then what the circle downloads into the store (visitItems: the kernel, the snapshot, the data
 * disk, the image's front; a fresh boot needs the kernel only), at most three at a time, in one progress. A switch's
 * rebuild ends before the visit does. The tab's first visit prunes the store to its keep (unless an old save holds it:
 * pruneKeep), only while no other tab runs the version, and from then holds it shared (holdTheStore).
 */
async function visitFor(s: Served, res: Res, variant: Variant, signal: AbortSignal): Promise<Visit> {
	probe1440();
	setCircle({ kind: "downloading", got: 0, total: 0 });
	// A visit at another screen size fetches other files: the Download row is unknown again until this one knows.
	setKept(null);
	setDownloadTotal(null);
	status("set", null);
	delete facts.set;
	// The last visit's switch file goes before this visit prunes.
	await tempDrop;
	const site = siteStart(q, res, version, visitCounts.cpus, variant);
	const start = startOf(site.restore, "", s, "", PAGE);
	let items: StoreItem[] = [kernelItem(s, PAGE)];
	let plan: Plan | undefined, set: SetVisit | undefined, plain: SetPlan | undefined, saved: Restore["night"] = null, fallback: NotRestored | undefined;
	if (start.kind === "boot") fallback = start.instead;
	else if (start.kind === "restore") {
		try {
			// The link's manifest: http(s) on this site, never a redirect; its files are beside the URL it came from; of a
			// snapshot set, its entry of the visit's CPU count and the visitor's look, a snapshot of that count. Its
			// plan refuses another kernel build, image, renderer or network before anything is downloaded.
			const want = visitorNight();
			const r = await restoreManifest(start.manifest, PAGE, want, {
				cpus: cpuWish, fetching: (u) => status("snapshot", `fetching the manifest ${u.pathname} (${secs()} s)`),
			});
			signal.throwIfAborted();
			mark("manifest");
			// 15 and 16 offer a fresh boot's counts beside their own set's; a link's and 17's are the set's.
			const counts = version !== DEFAULT_ANDROID && q.get("restore") === null ? { ...r.cpus, offered: visitCounts.offered } : r.cpus;
			status("cpus", counts.why);
			cpusShown(counts);
			const picked = r.set ? setPicked(r.set, r.cpus.cpus, r.url, r.night, want) : "";
			const p = planOf(r.m, r.url, PAGE, s, !!net, versionDisk, RES[res]);
			// A plain snapshot's memory must be the visit's kind's; a set is held to its kind by its id.
			const kind = r.m.snapshot.encoding === "kwpset" ? null : memoryRefusal({ memoryMiB: r.m.memoryMiB, variant });
			if (kind) throw kind;
			// A release's set plans from its sets index; a gzip or none snapshot is the manifest's file beside it.
			const sv = r.m.snapshot.encoding === "kwpset" ? await setVisitFor(r, res, variant, signal) : undefined;
			const pp = sv ? undefined : plainPlan(r.m, r.url);
			items = visitItems(s, sv?.plan ?? pp!, PAGE);
			if (picked) status("look", picked);
			plan = p;
			set = sv;
			plain = pp;
			saved = r.night;
			mark("planned");
		} catch (e) {
			signal.throwIfAborted();
			fallback = notRestored(e);
		}
	}
	let total = totalBytes(items);
	setDownloadTotal(total);
	// The pieces, every file of the sets index and a switch's temporary file stay in the store; the pieces are not in
	// the circle's total.
	const allPieces = plan ? pieceItems(s, PAGE) : [];
	const keepOf = (): StoreItem[] => [...items, ...allPieces, ...(set ? setKeep(set.idx) : []), ...(set?.plan.kind === "diff" ? [set.plan.temp] : [])];
	const prune = async (keep: StoreItem[]) => {
		const k = pruneKeep(keep, oldHold);
		if (k) await vstore.prune(k);
		else log(`[host] android: a saved phone of another build holds the stored files (${oldHold}): nothing pruned`);
	};
	let shown = 0;
	const progress = (got: number) => {
		const now = performance.now();
		if (got < total && now - shown < 100) return;
		shown = now;
		setCircle({ kind: "downloading", got, total });
	};
	try {
		// A switch's rebuild runs beside the download; one that fails stops it and plans the full set instead.
		let rebuilt = set ? rebuildHeld(set) : Promise.resolve(null);
		// The visit's one prune, while no other tab runs the version; this tab then holds the store until its machine ends.
		await holdTheStore(plan ? () => prune(keepOf()) : async () => {});
		void askPersist().then((on) => (facts.persist = on));
		for (;;) {
			const round = new AbortController();
			void rebuilt.then((why) => { if (why) round.abort(); });
			try {
				await storeItems(items, progress, AbortSignal.any([signal, round.signal]));
			} catch (e) {
				if (!round.signal.aborted || signal.aborted) throw e;
			}
			const why = await rebuilt;
			signal.throwIfAborted();
			if (!why || !set) break;
			if (why.remove) await vstore.remove(why.remove).catch((e: unknown) => log(`[host] android: the refused held set was not removed: ${firstLine(e)}`));
			setFull(set, why.why);
			items = visitItems(s, set.plan, PAGE);
			total = totalBytes(items);
			setDownloadTotal(total);
			rebuilt = Promise.resolve(null);
		}
	} catch (e) {
		set?.stop.abort(e);
		throw e;
	}
	// The plan's files by their roles (storedFile's keys).
	const sp = set?.plan ?? plain;
	stored.clear();
	stored.set("kernel", items[0]!);
	if (sp) {
		stored.set("snapshot", sp.set);
		stored.set("data", sp.data);
	}
	const front = items.find((i) => i.key === "front");
	const opfs = front ? vstore.opfsPath(front) : null;
	distroFront = front && opfs ? { opfs, bytes: front.bytes } : undefined;
	const pieces = piecesFor(!!distroFront, allPieces);
	const run = await storedRun(pieces, (it) => vstore.has(it));
	distroParts = pieces.slice(0, run).map((it) => ({ opfs: vstore.opfsPath(it)!, offset: it.range!.start, bytes: it.bytes }));
	piecesToFetch = pieces.slice(run);
	setKept({ bytes: total, ...(vstore.persistent ? {} : { memory: true }) });
	facts.visit = { res, items: items.map((i) => i.key), bytes: total, persistent: vstore.persistent, front: !!distroFront, pieces: { total: pieces.length, stored: run, fetched: 0 } };
	return { res, ...(plan ? { plan } : {}), ...(set ? { set } : {}), saved, ...(fallback ? { fallback } : {}) };
}

let choose: (c: StartChoice) => void = () => {};
let startChoice: Promise<StartChoice> = Promise.resolve("new");
/** A new press to wait for: at the load, and after a Continue that failed. The first press after it counts. */
const armStart = () => {
	startChoice = new Promise((resolve) => { choose = resolve; });
};
armStart();
/** Start continues the saved phone while Recent offers it and no New phone pick took the stage. */
const ringContinues = () => !!androidUi.get().welcome && !!offered && !androidUi.get().newPick;
/** Start's press (#start, and Enter on the landing): it continues the saved phone Recent offers, else a new phone. */
const pressStart = pageAction("start", () => choose(ringContinues() ? "continue" : "new"));
// The start block's buttons (StartBlock.tsx renders them when they apply; Delete's Download a copy first), the welcome card's and
// the save cards' (SaveCards.tsx: the downloads), and the panel's Report a problem, whose links are made at the click
// (this moment's time and window), unless a failure's card already holds its own.
document.addEventListener("click", (e) => {
	const t = e.target instanceof Element ? e.target : null;
	if (t?.closest("#android-report-open")) { if (!androidUi.get().error) report("a problem with the running phone"); }
	else if (t?.closest("#start")) pressStart();
	else if (t?.closest("#continue-saved")) choose("continue");
	else if (t?.closest("#start-new")) choose("new");
	else if (t?.closest("#delete-saved") || t?.closest("#delete-gone") || t?.closest("#delete-unreadable")) void deleteSavePressed();
	else if (t?.closest("#continue-old")) continueOld();
	else if (t?.closest("#start-latest")) startLatest();
	else if (t?.closest("#saved-download")) void downloadSaved(androidUi.get().savedCard?.made);
	else if (t?.closest("#room-download")) void phoneSave?.("copy");
	else if (t?.closest("#download-first")) void downloadSaved(undefined, deleteKey);
	else if (t?.closest("#retry")) reloadKeepingShare();
	else if (t?.closest("#copy-link")) void copyLink(PAGE.href, navigator.clipboard).then((ok) => androidUi.set({ copyText: ok ? null : PAGE.href }));
	else if (t?.closest("#boot-fresh")) location.href = freshHref(PAGE);
	// The sender's card (ShareCards.tsx), the receiver's, and the question when a link comes to a running phone.
	else if (t?.closest("#share-send")) sending?.approve();
	else if (t?.closest("#share-cancel")) sending?.cancel();
	else if (t?.closest("#share-copy")) copyShareLink();
	else if (t?.closest("#share-download")) { const s = androidUi.get().share; if (s?.stage === "ended" && s.copy) void downloadSaved(s.copy); }
	else if (t?.closest("#share-close")) uiShare(null);
	else if (t?.closest("#receive-cancel")) receiving?.cancel();
	else if (t?.closest("#receive-download")) answerReceiveRunning("download");
	else if (t?.closest("#receive-nosave")) answerReceiveRunning("nosave");
	else if (t?.closest("#receive-cancel-ask")) answerReceiveRunning(null);
	// The version question's Save and switch (AndroidQuestion.tsx: its Switch and Cancel are the component's).
	else if (t?.closest("#android-ask-save")) void saveAndSwitch();
});
// A lite visit runs at LITE's screen; a new tab at the size its address names, else the stored one (none is stored here).
setRes(visitVariant === "lite" ? LITE.res : newTab?.res ?? storedRes());
let chosen = androidUi.get().res;
/** The screen size the visit's phone starts at: LITE's for a lite visit, else the chosen one. */
const visitRes = (): Res => (visitVariant === "lite" ? LITE.res : androidUi.get().res);
androidUi.subscribe(() => {
	const { res } = androidUi.get();
	if (res === chosen) return;
	chosen = res;
	onResChosen(res);
});

// The tab's title: its phone's name and Android version, "wasmdroid" before it has a phone; while a card of the AI is
// up, what it asks (agent-badge.ts agentTitle).
androidUi.subscribe(() => {
	const s = androidUi.get(), t = s.tab;
	const title = t ? agentTitle(t.name, version, agentOf(s)) : "wasmdroid";
	if (document.title !== title) document.title = title;
});

/** What Settings' Delete everything would remove (deletesOf: the tab's own phone with it), for its question; deleteKey: the one it names. */
async function countDeletes() {
	const d = await deletesOf(version, { locks: navigator.locks, mine: tabHeld ? tabKey : null }).catch(() => null);
	deleteKey = d?.count === 1 ? d.one!.key : null;
	uiDeletes(d && { count: d.count, bytes: d.bytes, made: d.one?.made ?? null, readable: d.one?.readable ?? false });
}
// Counted again when Delete asks: another tab may have started or ended a phone, or a file or share added one.
let asking = false;
androidUi.subscribe(() => {
	const ask = androidUi.get().confirmDelete === "everything";
	if (ask && !asking) void countDeletes();
	asking = ask;
});

/**
 * Delete save (the welcome card's, or the update or gone card's): after its question, the saved phone the card offers
 * (cardKey) removed under its lock: the tab's own phone under the lock it holds, one of another build while no tab runs
 * it (phoneLock; the pre-v11 one's is lockOf); the card and the ring's Continue go. Another tab's lock, a removal that
 * fails or a share that sends keeps it.
 */
async function deleteSavePressed() {
	const sends = shareRuns();
	if (!sends && !(await askDeleteSave())) return;
	const k = cardKey;
	const why = sends ? SHARE_RUNS : !k ? NO_SAVED_PHONE : await (k.id === tabKey.id ? phone.withLock(() => removePhone(k), holds) : whileFree(navigator.locks, [phoneLock(k)], () => removePhone(k)))
		.then((r) => (r === "other-tab" || r === "held" ? OTHER_TAB_SAVED : ""), (e: unknown) => deleteFailed(firstLine(e)));
	if (why) {
		status("saved phone", `not deleted: ${why}`);
		const old = androidUi.get().oldSave;
		return old ? uiOldSave({ ...old, note: why }) : uiWelcome({ note: why });
	}
	offered = null;
	cardKey = null;
	// The tab's own phone runs on unsaved: its next save makes it saved again.
	const tab = androidUi.get().tab;
	if (tab && k?.id === tab.id) {
		uiTab({ ...tab, saved: false });
		keepTabPhone(null);
	}
	oldSave("deleted");
	status("saved phone", `deleted at ${secs()} s`);
	uiWelcome(null);
	uiOldSave(null);
	uiSavedPhone(null);
	uiUnreadable(null);
}

/**
 * Goes to a release's page (`path`, on this site: another release's, or this one's for a phone of another version) on
 * Android `v`, whose load does `next` at once; without session storage it just goes there, where its card waits.
 */
function toRelease(next: "continue" | "start", path: string, v: AndroidVersion) {
	status("saved phone", `to ${path}, Android ${v} (${next})`);
	const go = () => location.assign(releaseHref(path, location.search, v));
	try {
		if (reloadFor(next, sessionStorage, localStorage, tabMark(), go)) return;
	} catch { /* no storage: the plain visit */ }
	go();
}
/** The update card's Continue on the save's release: that release's page continues it at once. */
function continueOld() {
	const c = androidUi.get().oldSave?.choice;
	if (c?.kind === "update") toRelease("continue", c.old.path, c.android);
}
/** The update card's Start a new phone on the latest release: here when this page is it (the save stays), else on its page. */
function startLatest() {
	const old = androidUi.get().oldSave;
	if (old?.choice.kind !== "update") return;
	if (old.here) choose("new");
	else toRelease("start", old.choice.latest.path, old.choice.android);
}

/** Visits until one stands at Start, and what Start does there (settleVisit), with this page's steps. */
function settle(s: Served, auto: StartChoice | null): Promise<{ visit: Visit; choice: StartChoice }> {
	return settleVisit<Visit, Res>({
		res: visitRes,
		visit: (res, signal) => visitFor(s, res, visitVariant, signal),
		running: (ac) => void (current = ac),
		ready: () => {
			setCircle({ kind: "ready" });
			mark("ready");
		},
		offered: () => !!offered,
		pressed: () => Promise.race([startChoice, new Promise<"res">((resolve) => { resWake = () => resolve("res"); })]),
		// A diff plan's signal drops its rebuilt switch file.
		left: (v) => v.set?.stop.abort(new ResSwitched()),
	}, auto);
}

/**
 * A GPU check (checkGpu's against the set's gpu.json, or checkGpuAgainst's against the saved phone's facts: `what` it
 * checks against), given at most 15 s: facts.gpuCheck and the status line `gpucheck`; null when it ran out of time or
 * had nothing to check against (gpuOk: the visit goes on).
 */
async function gpuCheckOf(check: Promise<GpuCheck | null>, what: string): Promise<GpuCheck | null> {
	const timedOut = Symbol("timeout");
	const raced = await Promise.race([check, new Promise<typeof timedOut>((r) => setTimeout(() => r(timedOut), 15000))]);
	const gpu = raced === timedOut ? null : raced;
	facts.gpuCheck = gpu;
	status("gpucheck", raced === timedOut ? "not checked: the check took over 15 s" : gpu === null ? "not checked: no saved GPU file" : gpuOk(gpu) ? `fits ${what} (${gpu.build ?? gpu.renderer})` : `cannot run ${what}: ${gpu.error ?? gpu.diffs?.join("; ") ?? "its capsets differ"} (${gpu.renderer})`);
	return gpu;
}

/**
 * The saved phone `m` of another build or memory than this page's: which kept release runs it (saveChoice against the
 * site's releases list), or null when the list cannot be read (no card then: the save stays, and the status line says
 * why).
 */
async function choiceOf(m: SaveManifest, s: Served): Promise<SaveChoice | null> {
	try {
		const c = saveChoice(m, { [version]: servedBuild(s) }, await releases(), PHONE_KINDS);
		status("saved phone", c.kind === "update" ? `of ${c.old.id}'s build: the update card offers it there (latest ${c.latest.id})` : c.kind === "gone" ? `of ${c.old}, which no kept release runs` : "of this page's build");
		return c;
	} catch (e) {
		status("saved phone", `of another build; the releases list was not read: ${firstLine(e)}`);
		return null;
	}
}

/**
 * An agent tab's check-in and claim (openTab: before the human check). The phone the agent asked for: claimAgentPhone's,
 * as main()'s claim; null when nothing starts (the circle says why, or the refused tab closes itself).
 */
async function agentClaim(n: number | null): Promise<{ pick: TabPick; key: PhoneKey; held: Held; phones: PhoneEntry[] } | null> {
	// The tab's phone is the AI's from here: its badge says what the tab waits for (the note), and the stage keeps its strip.
	if (n !== null) uiAgent(n, () => ({ by: "agent" }));
	let got: Awaited<ReturnType<typeof claimAgentPhone>> | null = null;
	const r = await openTab({
		took: agentTake, wisp: wispParam,
		claim: async (f) => {
			// The relay asks for this page's version (its ?android=): another is one this site does not serve.
			if (f.android !== version) throw new AgentError("bad_target", `this site does not serve Android ${f.android}`);
			got = await claimAgentPhone({ v: version, locks: navigator.locks, fits: pageRuns, name: f.name || null, fresh: f.fresh, n, list: () => listPhones(version, { locks: navigator.locks }) });
			return { name: got.name, continued: got.kind === "continue" };
		},
		stop: (text) => {
			status("stage", "not started: the AI's open ended");
			stopsLanding({ kind: "failed", text });
		},
		close: () => window.close(),
		// Chrome's question about the local network, while the check-in waits for it.
		note: (note) => { if (n !== null) uiAgent(n, () => ({ note })); },
	}).catch((e: unknown) => {
		status("stage", `not started: the AI's open failed: ${firstLine(e)}`);
		stopsLanding({ kind: "failed", text: OPEN_TEXT.refused });
		return null;
	});
	const g = got as Awaited<ReturnType<typeof claimAgentPhone>> | null;
	if (!r || !g) return null;
	agentRun = { facts: r.facts, secret: r.secret, name: r.name, continued: r.continued, key: g.key, agentLock: g.agent };
	// The phone's screen is the one the AI asked for.
	const res: Res = r.facts.screen;
	chosen = res;
	setRes(res);
	return { pick: g.kind === "continue" && g.entry ? { kind: "continue", entry: g.entry } : { kind: "new" }, key: g.key, held: g.held, phones: g.phones };
}

async function main() {
	if (FULL_MEMORY_MIB === null) return setCircle({ kind: "failed", text: BAD_MEMORY });
	// The Delete, Restart and CPU or screen change buttons reload the page with this one-shot flag; the load acts on it
	// before anything else (a delete), or at Start (autoStart).
	const next = (() => { try { const n = takeNext(sessionStorage); return newTab ? "start" : n; } catch { return newTab ? "start" : null; } })();
	if (next === "delete" || next === "delete-download") {
		// Settings' Delete everything removes the saved phones too; Advanced's Delete download keeps them.
		const all = next === "delete";
		const again = () => { try { sessionStorage.setItem(NEXT_KEY, next); } catch { /* the retry then loads normally */ } };
		// Delete runs before the phone and support checks, and no request goes to the Worker: it removes only what no tab
		// runs (each saved phone under its lock, the stored files under the store's and lockOf), and this tab's own mark.
		const locks: LockManager | undefined = navigator.locks;
		const n = locks ? await tabNumber(locks) : null;
		// Another version's saved phone keeps the visitor's choices (no other version's saved phone is touched).
		const othersSaved = await phonesKept(version).then((vs) => vs.length > 0, () => true);
		let out: { kind: "deleted" } | { kind: "failed"; why: string } = { kind: "deleted" };
		let stored: StoredLeft = { phones: [], files: false };
		try {
			stored = await deleteStored(localStorage, { saved: all, android: version, othersSaved, mark: n === null ? null : startMarkOf(n), locks });
		} catch (e) {
			out = { kind: "failed", why: firstLine(e) };
		}
		// The full Delete also removes the other served versions' downloads and data disks, each while no tab runs it;
		// their saved phones stay, and the circle says what stays.
		let others: OthersLeft = { stays: [], skipped: [] };
		if (all && out.kind === "deleted") {
			try {
				others = await deleteOthers(version, pageVersions, lockIfFree(locks));
			} catch (e) {
				out = { kind: "failed", why: firstLine(e) };
			}
		}
		// The data disks of saved phones no tab runs, of every version (a saved phone's is seeded again at its continue).
		if (locks) await sweepDisks({ locks });
		// Saved phones that stay (Delete download): the circle says so, and the page knows the newest.
		const kept = !all && out.kind === "deleted" ? await listPhones(version, { locks }).catch(() => []) : [];
		const stays = kept.length > 0, newest = kept[0];
		// No saved phone left of any version: nothing stays, so the picks go too (the circle says so).
		if (!all && out.kind === "deleted" && !stays && !othersSaved) forgetChoices(localStorage);
		if (newest && isSaved(newest.saved)) {
			// The deleted page offers no Continue (Download again reloads), so `mine` and `slower` are the next load's.
			const m = newest.saved.manifest;
			uiSavedPhone({ id: newest.key.id, made: m.made, bytes: m.bytes, cpus: m.cpus, memoryMiB: m.memoryMiB, width: m.display.width, height: m.display.height, android: version, mine: false, slower: null });
			facts.saved = { made: m.made, bytes: m.bytes, release: m.release, offered: false };
		}
		if (out.kind === "deleted") {
			setKept(null);
			// The circle names the phones another tab runs; the status line counts them.
			const skipped = [...(stored.files ? [version] : []), ...others.skipped].sort();
			const left = { ...others, skipped, phones: stored.phones };
			const leftWords = [...(stored.phones.length ? [savedStay(stored.phones.length)] : []), ...others.stays.map((v) => `Android ${v}'s saved phone stays`), ...skipped.map((v) => `Android ${v}'s files stay (another tab runs it)`)];
			// Delete download touches this version only: on a page of more than one, it says so when another version keeps
			// something (othersKeep); else, and on 17's page alone, nothing is kept, as before.
			const onlyThis = !all && !stays && !stored.files && pageVersions.length > 1 && (await othersKeep(version).catch(() => false));
			status("stage", all ? ["deleted what wasmdroid kept in this browser", ...leftWords].join("; ") : ["deleted the download", ...(stays ? ["the saved phone stays"] : []), ...leftWords, ...(onlyThis ? ["other versions' files stay"] : [])].join("; "));
			return setCircle({ kind: "deleted", ...(stays ? { saved: true } : {}), ...(leftWords.length ? { others: left } : {}), ...(onlyThis ? { download: version } : {}) });
		}
		again();
		status("stage", `delete failed: ${out.why}`);
		return setCircle({ kind: "failed", text: deleteFailed(out.why) });
	}
	// A real iPhone or iPad is refused before any request to the site's Worker (the test site's ?iphone=1 lets it through).
	if (phoneRefused(navigator.userAgent, navigator.maxTouchPoints, phoneDoor(TEST_SITE, q))) {
		status("stage", "not started: an iPhone or iPad");
		return setCircle({ kind: "phone" });
	}
	// An app's built-in browser is not cross-origin isolated: say to open the link in Chrome (not a site fault, so no report).
	if (inAppBrowser(navigator.userAgent) && !crossOriginIsolated) {
		status("stage", "not started: an in-app browser");
		return setCircle({ kind: "inapp" });
	}
	const unsupported = (why: string) => {
		status("stage", `not started: ${why}`);
		report(`not supported: ${why}`);
		setCircle({ kind: "unsupported", why });
	};
	const support = await checkSupport();
	if (!support.ok) return unsupported(support.problems.join("; "));
	const webgl2 = probeWebGl2();
	const first = startOf(null, webgl2, served, unserved, PAGE);
	facts.start = first.kind;
	if (first.kind === "no-webgl2") {
		status("stage", `not started: it gives pages no WebGL2: ${webgl2}`);
		report(`not supported: it gives pages no WebGL2: ${webgl2}`);
		return setCircle({ kind: "no-webgl2" });
	}
	if (first.kind === "unserved") {
		report(first.text);
		return cannotRun(first.kind, first.text);
	}
	const s = served!;
	// A restore's count is known only once its manifest is read.
	const blocker = webCpuBlocker({ worker: true });
	if (blocker) return unsupported(`${bootCpus.cpus} CPUs: ${blocker}`);
	const locks: LockManager | undefined = navigator.locks;
	if (!locks) return unsupported("it gives pages no Web Locks");
	// Each tab runs its own phone, under the lowest free phone number: taken before any request to the Worker, so a tab
	// beyond the last number stops here and writes nothing.
	const n = await tabNumber(locks);
	// An agent tab checks in with the relay and claims the agent's phone before anything else: no phone number refuses it.
	const agentGot = agentTab ? await agentClaim(n) : null;
	if (agentTab && !agentGot) return;
	if (n === null) {
		status("stage", `not started: ${PHONES_FULL}`);
		return setCircle({ kind: "failed", text: PHONES_FULL });
	}
	// A visit that restores a set checks the GPU against the one the set was saved on, while the human check runs; a
	// fresh boot saves nothing to compare, so it skips the check. A load with a share link asks nothing of the set:
	// the shared phone's own check decides.
	const shareAtLoad = !!shareSecret;
	reportSet = siteStart(q, visitRes(), version, visitCounts.cpus, visitVariant).restore ?? undefined;
	const gpuCheck = reportSet && !shareAtLoad ? siteGpu().then((g) => (g ? checkGpuAgainst(glUrl!, g) : null)).catch(() => null) : null;
	facts.served = { kernel: s.kernel.buildId, image: s.distro.imageId ?? s.distro.imageSha256 };
	status("android", `kernel #${s.kernel.buildId}, image ${s.distro.imageId ?? `sha256 ${s.distro.imageSha256.slice(0, 12)}…`}`);
	// The last start of this tab's number that never finished (a crashed tab): a notice with the report links, once.
	// Each number has its own mark, so a tab never sees another tab's live one.
	try {
		const last = staleStart(localStorage.getItem(startMarkOf(n)), Date.now());
		if (last) {
			startMark(false);
			const what = `last visit stopped while Android was starting (stage ${last.stage}, at ${new Date(last.time).toISOString()})`;
			uiLastStoppedPending(true);
			void seenHeaders().then((h) => {
				try {
					// A Start in the meantime has dismissed the notice for this visit.
					if (!phoneEntered) uiLastStopped(reportLinks(reportFacts(what, h), SITE.contact));
				} catch (e) {
					status("stage", `the report links could not be made: ${firstLine(e)}`);
				} finally {
					uiLastStoppedPending(false);
				}
			});
		}
	} catch { /* no storage: no notice */ }
	vstore = await openStore(version, undefined, { tag: n });
	// The tab's phone (tab-phone.ts), each with its own lock, id and data disk: the one a page left to open, else the
	// newest saved phone of this page's build and memory that no tab runs, offered on the welcome card (unless the load
	// starts a new phone by itself: autoStart; Next "continue" continues it at once), its GPU check run beside the
	// visit; else the newest free phone of another build (pre-v11 or not), whose update or gone card says which kept
	// release runs it (choiceOf); else a new phone.
	const open = openOf();
	const claim = agentGot ?? await claimPhone({
		v: version, locks, fits: pageRuns, sameBuild: pageBuild, open: open.id, start: next === "start",
		list: () => listPhones(version, { locks }).catch((e: unknown) => {
			status("saved phone", `not read: ${firstLine(e)}`);
			return [];
		}),
	});
	knownNames = claim.phones.map((e) => e.info.name);
	const entry = claim.pick.kind === "new" ? null : claim.pick.entry;
	takeKey(claim.key, claim.held, claim.pick.kind === "continue" ? claim.pick.entry.info.name : agentRun?.name ?? madeUpName(knownNames), claim.pick.kind === "continue");
	facts.tab = { n, pick: claim.pick.kind, phones: claim.phones.length };
	// The phone the drawer opened (OPEN_KEY) that this tab could not take: said so in the page (its name in the toast,
	// never on the status line), and no other phone continues by itself.
	const missed = open.drawer && claim.key.id !== open.id;
	if (missed) {
		const was = claim.phones.find((e) => e.key.id === open.id);
		const runsElsewhere = !!was && (await heldNames(locks).catch(() => [] as string[])).includes(phoneLock(was.key));
		status("saved phone", runsElsewhere ? "the phone you opened runs in another tab" : "the phone you opened is not saved in this browser now");
		const missedName = runsElsewhere ? was!.info.name : null;
		uiToast({ msg: openMissed(missedName), stay: true });
	}
	// The data disks of saved phones no tab runs, beside the load: the claimed phone's lock keeps its own, and a saved
	// phone's is seeded again at its continue.
	void sweepDisks({ locks }).then((swept) => {
		if (swept.length) log(`[host] android: the data disks of ${swept.length} saved phones no tab runs were removed`);
	}, () => {});
	// What Delete everything would remove, for its question (counted again when it asks).
	void countDeletes();
	// Another served version's saved phone, pre-v11 or not: the landing says where it is (a page of 17 alone has none).
	void phonesKept(version, undefined, { readable: true, among: pageVersions }).then(uiOtherSaves, () => {});
	const saved = entry && isSaved(entry.saved) ? entry.saved : null;
	// Another build or memory than this page's: another release's phone (saveChoice).
	const other = saved && (saveBuildMismatch(saved.manifest, s) ?? memoryRefusal(saved.manifest));
	// An agent tab continues the agent's phone, or starts its new one, at once.
	const how0 = agentRun ? (agentRun.continued ? "continue" : "new") : autoStart(next, q, !!saved && !other);
	const how = missed && how0 === "continue" ? "card" : how0;
	if (saved) {
		const m = saved.manifest, offers = !other && (how === "card" || how === "continue");
		cardKey = entry!.key;
		uiSavedPhone({ id: entry!.key.id, made: m.made, bytes: m.bytes, cpus: m.cpus, memoryMiB: m.memoryMiB, width: m.display.width, height: m.display.height, android: version, mine: !other, slower: coresNote(m.cpus, cpuWish.cores) });
		const savedRecord: Record<string, unknown> = { made: m.made, bytes: m.bytes, release: m.release, offered: offers, ...(other ? { other: other.message } : {}) };
		facts.saved = savedRecord;
		// Its release may run it: the store keeps its set until the card is answered (a new phone here ends that too).
		if (other) oldSave("found-other");
		if (offers) {
			offered = saved;
			offeredGpu = checkGpuAgainst(glUrl!, m.gpuSaved).catch(() => null);
			uiWelcome({ note: null });
		} else if (other && how !== "new") {
			// The site's releases list is read beside the human check, not before it: the card comes when the list does.
			void choiceOf(m, s).then((c) => {
				if (oldHold === "pending") oldSave(!c ? "list-failed" : c.kind === "update" ? "choice-update" : c.kind === "gone" ? "choice-gone" : "choice-continue");
				if (!c || c.kind === "continue" || facts.saved !== savedRecord || androidUi.get().phase !== "landing") return;
				Object.assign(savedRecord, { choice: c.kind, old: c.kind === "update" ? c.old.id : c.old, ...(c.kind === "update" ? { latest: c.latest.id } : {}) });
				const card = { choice: c, here: c.kind === "update" && c.latest.id === RELEASE, note: null };
				// While a share is received the card waits with the others (heldCards).
				if (heldCards) heldCards.oldSave = card;
				else uiOldSave(card);
			});
		}
	}
	// From here a saved phone's file may load, and its Continue waits for Start as the welcome card's does.
	loadOpen = true;
	uiLoad({ canLoad: true });
	if (!shareAtLoad) probe1440();
	// The human check, then the session; a dev server fetches directly.
	if (!DEV) {
		setCircle({ kind: "checking" });
		captcha = sessionTokens(LOCAL_RUN, () => captchaIn($("ts"), SITE.turnstileKey, uiHumanAsks));
		let answer: Answer;
		if (agentRun) uiAgent(n, () => ({ note: OPEN_TEXT.human }));
		try {
			answer = await startSession(await captcha.token().finally(() => { if (agentRun) uiAgent(n, () => ({ note: null })); }));
		} catch (e) {
			status("stage", `the human check failed: ${firstLine(e)}`);
			report(`the human check failed: ${firstLine(e)}`);
			return stopsLanding({ kind: "captcha-failed" });
		}
		if (answer === "resting") return stopsLanding({ kind: "resting", until: restingUntil(new Date()) });
		if (answer === "network" || answer === "failed") {
			const text = answer === "network" ? "Could not reach wasmdroid. Check your connection, then retry." : "wasmdroid's server answered with an error. Try again in a few minutes.";
			report(text);
			return stopsLanding({ kind: "failed", text });
		}
		if (answer !== "ok") {
			report(`the human check answered ${answer}`);
			return stopsLanding({ kind: "captcha-failed" });
		}
		expiresAt = Date.now() + SESSION.lifeMs;
		humanChecked = true;
		uiAgentHuman();
		void refreshPhones();
		for (const ev of ["focus", "online"]) addEventListener(ev, checkSession);
		document.addEventListener("visibilitychange", () => { if (!document.hidden) checkSession(); });
		setInterval(checkSession, Math.min(60000, Math.max(1000, SESSION.marginMs / 2)));
	}
	sessionOk();
	// A share link's phone is received first, with no visit (startPhone awaits its end), so nothing presses Start by
	// itself then.
	const receives = startReceive();
	// A new phone at once ("start", or ?start=1 / Restart without a save; a dev server unless ?start=0); with a saved
	// phone to offer, the welcome card waits for the visitor, unless Next "continue" pressed Continue already.
	const auto: StartChoice | null = receives ? null : how === "new" || (how === "none" && DEV && q.get("start") !== "0") ? "new" : how === "continue" ? "continue" : null;
	if (gpuCheck) {
		const gpu = await gpuCheckOf(gpuCheck, "the set");
		// A saved phone whose own GPU facts this device covers still continues (a new phone falls back to a fresh boot);
		// with a share to receive, the shared phone's own check decides.
		if (!gpuOk(gpu) && !receives && !(offered && offeredGpu && gpuOk(await gpuCheckOf(offeredGpu, "the saved phone")))) {
			report("gpu check");
			return stopsLanding({ kind: "gpu", ...(isBrave(navigator as { brave?: unknown }, gpu?.renderer) ? { brave: true } : {}) });
		}
	}
	// Start (startPhone); a refused download of the visit stops the landing.
	try {
		await startPhone({
			receipt: () => shareEnd,
			settle: (a) => settle(s, a),
			continues: async () => (offered ? continueTo(s, offered, releaseTab) : false),
			rearm: armStart,
			fresh: (v) => newPhone(s, v, releaseTab),
		}, auto);
	} catch (e) {
		if (e instanceof Refused) {
			closeLoad();
			return refuse(e);
		}
		throw e;
	}
}

/** Load from file is offered no more: the visit has stopped before Start (a refused or failed check, the daily limit). */
function closeLoad() {
	loadOpen = false;
	uiLoad({ canLoad: false });
}
/** The visit stops at the circle `c`, and no file loads after it; an agent tab's agent lock goes too. */
function stopsLanding(c: Parameters<typeof setCircle>[0]) {
	closeLoad();
	letTabGo();
	agentRun?.agentLock.release();
	setCircle(c);
}

/** The network's first status (probeWisp), at the first Start. */
let netProbed = false;
/**
 * Start: the circle goes and the phone's screen, of size `res` (with a saved phone's own density, `dpi`), takes the
 * stage; the start's mark is set. The tab's phone is of kind `variant` from here (the link is told it).
 */
let phoneEntered = false;
function enterPhone(res: Res, variant: Variant, dpi?: number) {
	phoneEntered = true;
	setCircle({ kind: "starting" });
	uiLastStopped(null);
	startMark(true);
	setPhase("phone");
	setRan(res);
	useScreen(res);
	if (dpi) DPI = dpi;
	phoneKind = variant;
	// The page's cards and the settings' new-tab link show the running phone's kind; the stored choice stays the person's.
	uiKind(variant);
	// An agent tab's link opens as its phone starts: the program hears "starting" until the machine runs.
	if (agentRun) startOpenedLink();
	if (netProbed) return;
	netProbed = true;
	if (net) probeWisp(wispServers[0]!, relayLabel(relay.use, wispServers[0]!));
	else netStatus();
}

/**
 * A new phone (Start, or Start a new phone): the visit's set restored, or LineageOS booted fresh, as a phone of the
 * tab's own (a saved phone the tab claimed stays as it is: newTabPhone), and an old saved phone's hold on the store ends.
 */
async function newPhone(s: Served, visit: Visit, releaseLock: () => void) {
	oldSave("start-new");
	if (androidUi.get().tab?.saved) await newTabPhone();
	enterPhone(visit.res, visitVariant);
	let vm: WorkerKernel, plan = visit.plan, tries = 1;
	// A restore that failed (`tries` times), or a link that was refused, boots LineageOS fresh instead, with the
	// reason on the status line `snapshot`.
	const fallBack = async (why: NotRestored): Promise<WorkerKernel> => {
		// A set's look line named a snapshot that is not restored.
		status("look", null);
		mark("fallback");
		const twice = tries > 1 ? " after two tries" : "";
		facts.restore = { outcome: "fallback", kind: why.kind, why: why.message, ...(tries > 1 ? { tries } : {}) };
		status("snapshot", withLimitHint(`not restored${twice}: ${why.message}; booting LineageOS fresh instead (the status line home screen shows when it is up)`));
		log(`[host] android: the snapshot was not restored (${why.kind}): ${why.message}; booting fresh`);
		try {
			return await boot(s, "the snapshot could not be restored here (the status line snapshot says why)");
		} catch (e) {
			throw new Error(`the snapshot was not restored${twice} (${why.message}), and the fresh boot failed too: ${firstLine(e)}`, { cause: e });
		}
	};
	if (!plan) vm = visit.fallback ? await fallBack(visit.fallback) : await boot(s);
	else {
		const p = plan;
		// A failure that may pass a second time (retriesOf) is tried once more, from nothing the first try left
		// (restoreFrom): RETRY_PAUSE_MS later if the first try started a kernel worker, else at once.
		const r = await restoreTwice((again) => restoreFrom(s, p, visit.set, again), {
			started: () => started, pauseMs: RETRY_PAUSE_MS,
			again: (why, pause) => {
				// A set the worker refused (or a switch that failed) is answered with the target's full set.
				const e = why.cause;
				if (visit.set && e instanceof SetDecodeError && (e.kind === "data" || (e.kind === "storage" && visit.set.plan.kind === "diff"))) visit.set.retry = e;
				// The first try's end. A mark keeps its first time, so the stages both tries pass keep the first try's.
				mark("retry");
				const again = `not restored: ${why.message}; trying the restore once more`;
				status("snapshot", pause ? `${again} in ${pause / 1000} s` : again);
				log(`[host] android: the snapshot was not restored (${why.kind}): ${why.message}; trying the restore once more${pause ? ` in ${pause} ms` : ""}`);
				return again;
			},
		});
		tries = r.tries;
		if ("vm" in r) vm = r.vm;
		else {
			// Every failure boots fresh, with its reason. The failed restore's renderer is gone already: createKernel
			// drops it (dropGl) on any failure after it made one, and none is made before.
			plan = undefined;
			vm = await fallBack(r.why);
		}
	}
	// A new phone (a fresh boot, or a set's restore): its saves carry a new id.
	phoneRuns(vm, s, plan ? { m: plan.m, night: visit.saved, tries, renew: renewFor("set") } : undefined, crypto.randomUUID(), releaseLock);
}

/** The screen size a saved phone runs at (its own), refused when this page does not run it. */
function savedRes(m: SaveManifest): Res {
	const r = resOfDisplay(m.display);
	if (!r) throw new NotRestored("manifest", `the saved phone's screen is ${m.display.width}x${m.display.height}, which this page does not run`);
	return r;
}

/**
 * Continue my phone (the welcome card's, or Start while the card offers the save): the saved phone's machine
 * as it was saved (its CPUs, savedCpus, and its screen, savedRes: the page's CPUs and screen show them, and a
 * change of either starts a new phone), continued (continueSaved), tried as a set's restore is (restoreTwice). It then
 * runs as that phone: its id and its GPU facts, which its next saves name. A failure keeps the saved phone as it is and
 * brings the landing back, the welcome card saying why (continue again, start a new phone or delete it); false then.
 */
async function continueTo(s: Served, saved: Saved, releaseLock: () => void): Promise<boolean> {
	const m = saved.manifest;
	mark("continue");
	let cpus: CpuCounts, res: Res;
	try {
		cpus = savedCpus(m, kindCpus(variantOf(m), bootOffered), cpuWish.cores);
		res = savedRes(m);
		const refused = memoryRefusal(m) ?? liteRefusal(m, version);
		if (refused) throw refused;
	} catch (e) {
		notContinued(notRestored(e), 1);
		if (agentRun) return agentNotContinued();
		return false;
	}
	enterPhone(res, variantOf(m), m.display.dpi);
	status("cpus", cpus.why);
	cpusShown(cpus);
	const r = await restoreTwice((again) => continueSaved(s, saved, again), {
		started: () => started, pauseMs: RETRY_PAUSE_MS,
		again: (why, pause) => {
			mark("continue_retry");
			const again = `not continued: ${why.message}; trying once more`;
			status("snapshot", pause ? `${again} in ${pause / 1000} s` : again);
			log(`[host] android: the saved phone was not continued (${why.kind}): ${why.message}; trying once more${pause ? ` in ${pause} ms` : ""}`);
			return again;
		},
	});
	if ("why" in r) {
		notContinued(r.why, r.tries, m.memoryMiB);
		startMark(false);
		setPhase("landing");
		setRan(null);
		useScreen(androidUi.get().res);
		if (agentRun) return agentNotContinued();
		return false;
	}
	mark("continued");
	facts.continue = { outcome: "continued", ...(r.tries > 1 ? { tries: r.tries } : {}) };
	sessionGpu = m.gpuSaved;
	phoneRuns(r.vm, s, { m, night: schemeNight(m.scheme), tries: r.tries, renew: renewFor("saved") }, m.phoneId, releaseLock);
	return true;
}

/**
 * An agent tab's Continue that failed: the AI hears its phone ended (its calls in flight no_phone, then bye ended) and
 * the tab closes; still there a second later, it says why. It never settles: no landing waits for a press in this tab.
 */
function agentNotContinued(): Promise<boolean> {
	endLink();
	window.close();
	setTimeout(() => stopsLanding({ kind: "failed", text: OPEN_TEXT.notContinued }), 1_000);
	return new Promise<boolean>(() => {});
}

/** A Continue that failed (`why`, after `tries`): the status line `snapshot` and the welcome card say why; the saved phone stays. */
function notContinued(why: NotRestored, tries: number, memoryMiB?: number) {
	facts.continue = { outcome: "failed", kind: why.kind, why: why.message, ...(tries > 1 ? { tries } : {}) };
	status("snapshot", `not continued${tries > 1 ? " after two tries" : ""}: ${why.message}; the saved phone stays in this browser`);
	log(`[host] android: the saved phone was not continued (${why.kind}): ${why.message}`);
	const note = why.kind === "allocation" && memoryMiB && memoryMiB > PHONE_KINDS.full
		? memoryHint(memoryMiB, true) : continueFailed(why.message);
	uiWelcome({ note });
}

/**
 * What a running phone was restored from: a set's snapshot or the saved phone (its manifest's gpu part), the look it
 * holds, the restore's tries, and whether it gets IDs of its own (renew: a set's only).
 */
interface Restored { m: { gpu: GpuManifestPart }; night: Night["mode"] | null; tries: number; renew: boolean }

/**
 * The phone runs (a new one, or the continued saved phone; `from`: what it was restored from, none for a fresh boot):
 * Android's night mode as its snapshot holds it, the tab's phone lock and store hold released when the machine ends
 * (releaseLock), the phone's id (`id`: a new one for a new phone, the save's for a continued one), then running().
 */
function phoneRuns(vm: WorkerKernel, s: Served, from: Restored | undefined, id: string, releaseLock: () => void) {
	// A restored snapshot is in the look its manifest names (null: none named, or a fresh boot).
	night.android = from ? from.night : null;
	// The machine ended (a save stops it): its phone and the stored files are free for another tab once no save still
	// writes the phone's save and no share still sends it (savedIdle: the saved-phone tasks).
	machineLive = true;
	void releaseAfter(vm.exited, savedIdle, () => {
		machineLive = false;
		releaseLock();
		log("[host] android: the machine has ended; another tab may run its phone now");
	});
	phoneId = id;
	running(vm, s, from);
}

/**
 * After the restore's wake and screen check: the pieces of the image after its front come in one at a time, each once
 * the disk is idle, stored (the same store, SHA-256 check and cookie renewal as the visit's files) and given to the
 * running disk. Any failure (the daily limit, a full disk, a refused piece) leaves the phone reading the rest on
 * demand; there is no retry. The status bar's state (uiPieces) counts their bytes, and is done once all are in.
 */
async function fetchPieces(vm: WorkerKernel) {
	if (frontRefused || !piecesToFetch.length) return;
	const stop = new AbortController();
	void vm.exited.then(() => stop.abort());
	const visit = facts.visit as { pieces: { total: number; stored: number; fetched: number; stopped?: string } };
	const plan = piecesPlanned();
	let got = plan.got, shown = 0;
	setPieces(plan);
	mark("pieces_start");
	// A piece's bytes at most every 250 ms, and its end at once.
	const show = (n: number, force: boolean) => {
		const t = performance.now();
		if (!force && t - shown < 250) return;
		shown = t;
		setPieces({ got: n, total: plan.total, done: false });
	};
	const r = await runPieces(piecesToFetch, {
		waitIdle: () => waitIdle(() => vm.stats().block.async),
		download: async (it) => {
			const had = await vstore.has(it);
			await downloadItems([it], vstore, (i, s) => getItem(i, s, "no-store"), judgeOf, (n) => show(got + n, false), stop.signal);
			got += it.bytes;
			show(got, true);
			if (!had) visit.pieces.fetched++;
		},
		extend: async (it) => {
			const opfs = vstore.opfsPath(it);
			return !!opfs && (await vm.extendFront(opfs, it.range!.start, it.bytes));
		},
	});
	// A stop keeps the ring where the pieces in left it, without a failed piece's part.
	setPieces(r.stopped ? { got, total: plan.total, done: false } : { got: plan.total, total: plan.total, done: true });
	if (r.stopped) visit.pieces.stopped = r.stopped;
	if (r.stopped) log(`[host] android: the image's pieces stopped after ${r.stored} (${r.stopped}); the phone reads the rest on demand`);
	else mark("pieces_stored");
}

/**
 * The background pieces as planned: the stored run counted as in; none to get is done at once. Without a stored front
 * (a memory store, no OPFS, a fresh boot's visit) or with a refused one, the phone reads the image from the server.
 */
function piecesPlanned(): NonNullable<AndroidUi["pieces"]> {
	if (!distroFront || frontRefused) return FROM_SERVER;
	if (!piecesToFetch.length) return { got: 0, total: 0, done: true };
	const had = distroParts.reduce((n, p) => n + p.bytes, 0);
	return { got: had, total: had + totalBytes(piecesToFetch), done: false };
}

/**
 * The machine runs: the screen, the inputs, the status lines; a restore's wake and screen check (`from`: what it
 * restored, a set's snapshot or the saved phone; its `tries` 2 after a second try); a fresh boot's Save button.
 */
function running(vm: WorkerKernel, s: Served, from: Restored | undefined) {
	// A received phone's panel needs it for its Screen switch.
	probe1440();
	const booted = !from;
	// A fresh boot gets no pieces (fetchPieces follows a restore): with some left, it reads them from the server.
	if (booted) setPieces(piecesToFetch.length ? FROM_SERVER : piecesPlanned());
	mark("running");
	setCircle({ kind: "running" });
	status("stage", `${booted ? "booting" : "restored"}, running (${vm.stats().cpus} CPUs, ${vm.transport}) at ${secs()} s`);
	(globalThis as { vm?: KernelHandle }).vm = vm;
	netVm = vm;
	netSession.ready();
	prefetchFor(vm, s);
	facts.display = "scanout";
	// APK installs, the files portal, the terminal's shell and the night mode need the exec path, which the guest serves
	// once Android's boot completed (at once after a restore).
	if (booted) onBoot.push(() => apk.ready(vm), () => files.ready(vm), () => term.ready(vm), () => debug.ready(vm, androidUi.get().debug.phone), () => deviceSession.ready(vm), () => tweak(vm));
	else {
		apk.ready(vm);
		files.ready(vm);
		term.ready(vm);
		debug.ready(vm, androidUi.get().debug.phone);
		deviceSession.ready(vm);
	}
	// The AI's session reads the screen by a guest command, so it starts with the exec path too; an agent tab's phone is the agent's.
	const ready = () => {
		agent.ready(vm, androidUi.get().debug.phone, agentRun ? "agent" : "person");
		linkRan();
	};
	if (booted) onBoot.push(ready);
	else ready();
	if (agentRun) openedRuns(vm);
	else startLink(vm);
	// A fresh boot has LineageOS's stats on (the saved phones have them off).
	if (booted) onBoot.push(() => void statsOffNow(vm));
	void vm.exited.then((r) => {
		status("stage", `exited: ${r.reason} (code ${r.code})`);
		// The panel's state line says Ended; Back, Home, Apps, Install APK and Terminal dim, as after a Save; the
		// terminal's session ended with the machine.
		setRunningSince(null);
		uiEnded();
		term.machineEnded();
		debug.machineEnded();
		adb.machineEnded();
		agent.machineEnded();
		if (linkVm === vm) endLink();
		if (netVm === vm) netVm = null;
	});
	paint(vm);
	inputs(vm);
	// The host renderer (WebGL2's implementation, once loaded), the capset profile, and the guest's GLES line at the
	// home screen (at once after a restore).
	const gpu: AndroidGpuFacts = { renderer: "", guestGles: "", profile: vm.gl?.gpu?.snapshots ? 1 : 0 };
	facts.gpu = gpu;
	void vm.gl?.loaded.then(() => { gpu.renderer = vm.gl?.status.webgl ?? ""; }, () => {});
	status("gpu", gpuStatus(vm, gpu));
	if (!booted || marks.home_screen_line !== undefined) void readGles(vm, gpu);
	else onHome.push(() => void readGles(vm, gpu));
	if (from) {
		// A phone saved asleep restores asleep, and a touch does not wake it: once touchable (never before it), Android's
		// wake key on the page's keyboard, no command.
		onTouchable.push(() => {
			mark("wake_key");
			keyTap(KEY_WAKEUP);
		});
		const start = screenSample(vm);
		// A Save waits from now on, until the wake's tweaks have ended (or the wake ends without them).
		tweaks.begin(WAKE_WAIT_CAP_MS);
		void wakeRestored(vm, from).finally(() => tweaks.end()).then(() => checkScreen(vm, start)).then(() => fetchPieces(vm))
			.catch((e) => log(`[host] android: the start-up chain failed: ${(e as Error)?.message ?? e}`));
	}
	// A snapshot session saves from its home screen on: a restored phone is there already, and the look its manifest
	// names counts as in place (a restored guest prints no look-service line).
	if (gpu.profile) {
		if (!booted) {
			facts.lookAtRestore = night.look ? { ...night.look } : null;
			if (!night.look && night.android) night.look = { look: night.android === "yes" ? "dark" : "light", applied: true };
		}
		const home = new Promise<void>((resolve) => (!booted || marks.home_screen_line !== undefined ? resolve() : onHome.push(resolve)));
		saveButton(vm, s, gpu, home);
		phoneSaves(vm, s, gpu, home, !booted);
	}
	let losses = 0;
	setInterval(() => {
		const st = vm.stats();
		status("disk", `${st.block.reads} reads (${MiB(st.block.bytesRead)} MiB), ${st.block.writes} writes (${MiB(st.block.bytesWritten)} MiB)`);
		status("uptime", `${(st.uptimeMs / 1000).toFixed(0)} s`);
		status("gpu", gpuStatus(vm, gpu));
		// A lost WebGL2 context takes every GPU object of the guest's with it (GpuRenderer's #loseContext).
		const g = vm.gl?.stats.gpu;
		if (g && g.losses > losses) {
			losses = g.losses;
			mark("context_lost");
			facts.contextLost = { at: Math.round(performance.now()), losses: g.losses };
			status("context", `the WebGL2 context was lost at ${secs()} s (the browser dropped it): Android's GPU objects went with it, so its screen and apps fail until they restart; reload the page to start again`);
		}
		facts.block = st.block;
		if (st.net) {
			netState.traffic = `guest: ${st.net.dns} DNS answers, ${st.net.tcpOpened} TCP connections`;
			facts.net = st.net;
			netStatus();
		}
	}, 2000);
	// Whether Android sees the network as up: from 8 s after a restore, after a boot once it is completed (the exec
	// path serves from then on), until validated (androidNet).
	if (net) {
		const check = () => void androidNet(vm);
		if (!booted) setTimeout(check, 8000);
		else bootCompleted = check;
	}
}

/**
 * After a restore (a set's, or the saved phone's continue: `from`): a set's phone first gets IDs of its own
 * (restoreWake's ID step: facts.renew holds only whether it ran and its ms, the status line `snapshot` says "IDs
 * renewed" or why not); then the quiet's undo, as after a refused save:
 * SurfaceFlinger composites once, so a still screen presents a new picture (marks.woke); then the wake's tweaks
 * (tweak: Android's night mode for the visitor, applyNight: none when the snapshot's manifest names their look; and
 * the scales); and, with a network, the network's renewal
 * (wakeAfterRestore: NETWORK_RENEW, marks.network_renewed), whether the IDs and the wake ran or not. The wake is tried three times;
 * a renewal that fails or does not answer is not tried again (facts.networkError): the status line `network` says
 * whether Android validates. A restore on its second try (`tries` 2) says so, and facts.restore records `tries`.
 */
async function wakeRestored(vm: WorkerKernel, from: Restored) {
	const { tries } = from;
	const restored = `restored${tries > 1 ? " on its second try" : ""} at ${secs()} s (saved on ${from.m.gpu.renderer || "an unnamed WebGL2"}); the page draws the GPU's scanout`;
	facts.restore = { outcome: "restored", ...(tries > 1 ? { tries } : {}) };
	status("snapshot", `${restored}; ${from.renew ? "renewing its IDs" : "waking it"}`);
	// The phone's new IDs, made once: each try, and a save's run if every try fails, sets the same ones.
	const step = from.renew ? idStep() : undefined;
	idsOwed = null;
	let base = restored, woke = restored;
	const r = await restoreWake(vm, {
		renew: from.renew, network: !!net,
		step,
		renewed: (why, ms, tries) => {
			facts.renew = { ok: !why, ms, tries } satisfies RenewFacts;
			const said = why ? `${why} after ${tries} ${tries > 1 ? "tries" : "try"}; the next save sets them first` : `IDs renewed${tries > 1 ? ` on try ${tries}` : ""}`;
			if (why) log(`[host] android: ${said}`);
			else mark("ids_renewed");
			if (why && step) idsOwed = { vm, step };
			base = `${restored}; ${said}`;
			status("snapshot", `${base}; waking it`);
		},
		woke: (why) => {
			if (why) {
				facts.wakeError = why;
				woke = `${base}, but its wake failed, so a still screen shows no new picture: ${why}`;
			} else {
				mark("woke");
				woke = `${base}, woken at ${secs()} s`;
			}
			status("snapshot", net ? `${woke}; renewing the network` : woke);
			tweak(vm);
		},
	});
	if (!net) return;
	if (r.network) {
		facts.networkError = r.network;
		status("snapshot", `${woke}; ${r.network}; the status line network says whether Android validates it`);
	} else {
		mark("network_renewed");
		status("snapshot", `${woke}; network renewed at ${secs()} s`);
	}
}

/** facts.renew: whether the phone has IDs of its own, the restore's step (its ms and tries), and each save's run. */
interface RenewFacts { ok: boolean; ms: number; tries: number; atSave?: Array<{ ok: boolean; ms: number }> }
/** The running phone's ID step while no run has set its IDs: each save runs it first (renewOwed). */
let idsOwed: { vm: KernelHandle; step: IdStep } | null = null;
/** What a save's run adds to the status line `snapshot` (a later run replaces it). */
const BEFORE_SAVE = "; before a save, ";

/**
 * Before a save: the IDs the restore could not set, set now with the same values (one try, no network renewal: the
 * next renewal makes the address from the new secret); facts.renew and the status line `snapshot` say how it went.
 */
async function renewOwed() {
	const owed = idsOwed;
	if (!owed) return;
	const t0 = performance.now();
	const why = await owed.step.run(owed.vm);
	const f = facts.renew as RenewFacts;
	f.ok = !why;
	(f.atSave ??= []).push({ ok: !why, ms: Math.round(performance.now() - t0) });
	const line = (state.snapshot ?? "restored").split(BEFORE_SAVE)[0];
	if (why) {
		log(`[host] android: before a save, ${why}; the next save tries again`);
		status("snapshot", `${line}${BEFORE_SAVE}${why}; the next save tries again`);
	} else {
		idsOwed = null;
		mark("ids_renewed");
		status("snapshot", `${line}${BEFORE_SAVE}IDs renewed at ${secs()} s`);
	}
}

/** A fresh boot's LineageOS stats off (statsOff), once its boot completed: facts.statsOff, ok and ms. */
async function statsOffNow(vm: KernelHandle) {
	const t0 = performance.now();
	const why = await statsOff(vm);
	facts.statsOff = { ok: !why, ms: Math.round(performance.now() - t0) };
	if (why) log(`[host] android: ${why}`);
}

/**
 * The check after a restore resumes (screenCheck), SCREEN_CHECK_MS of a visible page after its wake: on a failure the
 * status line `snapshot` adds why to what it said, and a link boots LineageOS fresh.
 */
async function checkScreen(vm: WorkerKernel, start: ScreenSample) {
	await visibleFor(SCREEN_CHECK_MS, () => document.hidden);
	const end = screenSample(vm);
	const why = screenCheck(start, end);
	facts.screenCheck = { pass: !why, why, start, end };
	mark("screen_checked");
	if (!why) return;
	status("snapshot", screenFailStatus(state.snapshot ?? "restored", `${why} (${secs()} s)`));
	log(`[host] android: the restored screen failed its check: ${why}`);
	uiFresh(why, freshHref(PAGE));
}

/** The files of a save, downloaded (with links to them on the page, should the browser hold the later downloads back). */
function offerFiles(files: Array<{ name: string; blob: Blob }>) {
	const links = files.map((f) => ({ name: f.name, url: URL.createObjectURL(f.blob), mib: f.blob.size / 1048576 }));
	uiSaved(links);
	for (const [i, f] of links.entries()) {
		setTimeout(() => {
			const a = document.createElement("a");
			a.href = f.url;
			a.download = f.name;
			a.click();
		}, i * 500);
	}
}

/** What both saves name besides the machine: the page's kernel, image and renderer, the screen, the time to the home screen, the look; their stages go on the status line `save`. */
const saveContext = (s: Served): GpuSaveContext => ({
	kernel: { file: "unkernel.wasm", size: s.kernel.size, sha256: s.kernel.sha256 },
	distro: { file: "android.erofs", size: s.distro.size, sha256: s.distro.imageSha256 },
	gl: s.gl, disk: versionDisk, store: disk, screen: { width: W, height: H, dpi: DPI }, homeMs: marks.home_screen_line ?? 0, look: () => night.look,
	wakeLook: () => (nightVm ? lookWake(nightVm) : Promise.resolve()),
	stage: (w) => status("save", `${w} (${secs()} s)`),
});

/** A snapshot session's Save snapshot button (Advanced): from the home screen (`home`) on, saveGpuSnapshot() and the downloads; the session ends. */
function saveButton(vm: WorkerKernel, s: Served, gpu: AndroidGpuFacts, home: Promise<void>) {
	const button = $<HTMLButtonElement>("save");
	button.hidden = false;
	button.disabled = true;
	let ended = false, atHome = false, shown: string | null = null;
	void vm.exited.then(() => {
		ended = true;
		button.disabled = true;
	});
	// From the home screen on, once the image's look service has the look of Android's night mode in place
	// (NightMode.saveWaits): the snapshot then holds the look its manifest names. The status line changes with that.
	const ready = () => {
		if (ended || !atHome || touch.saving) return;
		const waits = night.saveWaits();
		button.disabled = !!waits;
		if (waits === shown) return;
		shown = waits;
		status("save", waits ? `waits: ${waits} (the status line look applied says when it is)` : "ready: Save snapshot saves this machine as three files and ends the session");
	};
	lookChanged = ready;
	void home.then(() => {
		atHome = true;
		ready();
	});
	button.onclick = async () => {
		// A finger held on the screen would be in the snapshot (InputSnapshot), and its release would reach the restored
		// Android as a tap: no save then, and no new press while one runs (Save my phone's too). A wheel step's swipe ends here.
		touch.end();
		const why = saveBlocker({ home: true, fingerDown: touch.fingerDown, saving: touch.saving || phoneSaving, transfer: files.transferring() ?? files.indexing() });
		if (why) {
			facts.save = { outcome: "refused", error: why };
			status("save", `refused: ${why}; the session goes on (${secs()} s)`);
			return;
		}
		touch.saving = true;
		button.disabled = true;
		const f: GpuSaveFacts = {};
		const save: Record<string, unknown> = (facts.save = { outcome: "saving", facts: f });
		mark("save_click");
		try {
			// A screen Lock screen turned off is woken first: the snapshot keeps the screen as it is.
			await display.awake();
			// The wake's tweaks end first (a snapshot never catches one halfway). The save reads the look from the guest
			// for its manifest: a scheme change waits for its end, and every night mode command asked for ends first.
			await waitForTweaks();
			await night.hold();
			// The terminal's shell and the Debug panel's readers end before the snapshot, which ends the session (its note:
			// Off's); from the hook's start neither has a machine (machineEnded, while END_SH runs), so nothing starts again.
			const beforeSnapshot = () => {
				const done = Promise.all([term.end("off"), debug.beforeSnapshot(), netSession.beforeSnapshot(), deviceSession.settled(), statusSession.settled(), adb.beforeSnapshot("save"), agent.beforeSnapshot()]).then(() => {});
				term.machineEnded();
				debug.machineEnded();
				return done;
			};
			const r = await saveGpuSnapshot(vm, gpu, { ...saveContext(s), variant: phoneKind, beforeSnapshot }, f);
			mark("saved");
			const manifest = new Blob([`${JSON.stringify(r.manifest, null, "\t")}\n`], { type: "application/json" });
			Object.assign(save, { outcome: "saved", manifest: r.manifest });
			status("save", `saved in ${((f.totalMs ?? 0) / 1000).toFixed(1)} s: home.kwsnap.gz ${MiB(r.snapshot.size)} MiB (${MiB(r.manifest.snapshot.rawSize)} MiB raw), data.kwsparse.gz ${MiB(r.data.size)} MiB, manifest.json (${r.manifest.scheme ? `the ${r.manifest.scheme} look` : `no look: ${f.scheme}`}); this session has ended (stopped at the snapshot), downloading the three files`);
			offerFiles([{ name: "home.kwsnap.gz", blob: r.snapshot }, { name: "data.kwsparse.gz", blob: r.data }, { name: "manifest.json", blob: manifest }]);
			uiEnded();
		} catch (e) {
			// The status line in plain words where there are some; the console and facts.save keep the reason as it was.
			const why = (e as Error)?.message ?? String(e);
			Object.assign(save, { outcome: "refused", error: why });
			log(`[host] android: the save was refused: ${why}`);
			status("save", `refused: ${saveRefusalText(why)}; ${ended ? "the session has ended" : "the session goes on"} (${secs()} s)`);
			touch.saving = false;
			// The phone runs on: New shell starts a shell again.
			if (!ended) {
				term.ready(vm);
				debug.ready(vm, androidUi.get().debug.phone);
			}
			// A refusal after the hook: Offline's eth0 goes down again, adb's link and the AI come back (nothing to do without a machine).
			netSession.afterSnapshot();
			adb.afterSnapshot("save");
			agent.afterSnapshot();
			const late = night.release();
			// The refusal stays on the status line until the save's state changes.
			button.disabled = ended || !!night.saveWaits();
			if (late && !ended) void applyNight(vm);
		}
	};
}

/** Save my phone's presses in this session (marks phone_save_N and phone_saved_N; facts.phoneSaves). */
let phoneSaveCount = 0;
/** Persistent storage is asked for once, at the first save. */
let persistAsked = false;
const sec = (ms: number | undefined) => ((ms ?? 0) / 1000).toFixed(1);

/** A press of a save: Save my phone, the Download tile (then its download), the room line's copy (a file only), Share (then the share). */
type SaveKind = "save" | "download" | "copy" | "share";
/** The running phone's save (phoneSaves), resolving to its outcome ("saved" when saved; `onProgress` too gets its share made); null while no phone can save. */
let phoneSave: ((kind: SaveKind, onProgress?: (fraction: number | null) => void, name?: string) => Promise<string>) | null = null;

/**
 * `blob` downloaded as `name` (a Blob URL clicked as an <a download>, revoked a minute later unless `keep`: the caller
 * revokes it); the status line `download` says its size and the version, unless `line` is false. The facts keep its
 * `kind` and size, never `name`, which may hold the phone's name. Gives the URL.
 */
function downloadBlob(blob: Blob, name: string, kind: "phone" | "status" | "log" | "file", keep = false, line = true, v: AndroidVersion = version): string {
	const url = URL.createObjectURL(blob);
	const a = document.createElement("a");
	a.href = url;
	a.download = name;
	a.click();
	if (!keep) setTimeout(() => URL.revokeObjectURL(url), 60000);
	record("downloads", { kind, bytes: blob.size, at: Math.round(performance.now()) });
	// The files portal's downloads give no line: the COPY_PRIVATE toast is about a saved phone.
	if (line) status("download", `downloading a copy of the phone (Android ${v}), ${sizeText(blob.size)} (${secs()} s)`);
	return url;
}

/**
 * The room line's copy as a link too (SaveCards.tsx: #copy-file), until the next save: a download that starts seconds
 * after its press may be held back by the browser, and the copy is nowhere else.
 */
function keepCopy(link: { name: string; url: string; bytes: number } | null) {
	const was = androidUi.get().copyFile;
	if (was && was.url !== link?.url) URL.revokeObjectURL(was.url);
	uiCopyFile(link);
}

/**
 * A saved phone (`saved`, in `slot`, default the tab's, of version `v`) as one .wasmdroid file named `name` (null: as
 * saved), downloaded; its parts are the stored files, not read into memory.
 */
async function downloadOf(saved: Saved, slot: PhoneSlot = phone, name: string | null = null, v: AndroidVersion = version) {
	const m = { ...saved.manifest, ...(name ? { name } : {}) };
	downloadBlob(await fileOfSave(m, (part) => slot.file(saved.slot, part)), fileName(m), "phone", false, true, v);
}

/**
 * Download a copy (the saved card's: only the save `made` then, which the card shows), and Delete's Download a copy
 * first (`key`: the one phone its question names, of any build, the pre-v11 one too): that phone's save, read under its
 * lock (the tab's own under the lock it holds; another's while no tab runs it), downloaded as one file; and the drawer's
 * Download (`toast` false: the drawer shows why). Why there is none goes on the status line `download`, in a toast, and
 * is the answer ("" once downloaded).
 */
async function downloadSaved(made?: string, key?: PhoneKey | null, toast = true): Promise<string> {
	const k = key ?? tabKey;
	const read = async (slot: PhoneSlot) => {
		const saved = await slot.read();
		if (!saved) return NO_SAVED_PHONE;
		if (!isSaved(saved)) return SAVED_UNREADABLE;
		if (made !== undefined && saved.manifest.made !== made) return SAVED_CHANGED;
		await downloadOf(saved, slot, k.id === tabKey.id ? androidUi.get().tab?.name ?? null : (await readInfo(k).catch(() => null))?.name ?? null, k.v);
		return "";
	};
	const why = await (k.id === tabKey.id ? phone.withLock(() => read(phone), holds) : freePhone(navigator.locks, k, read))
		.then((r) => (r === "other-tab" || r === "held" ? OTHER_TAB_SAVED : r), (e: unknown) => firstLine(e));
	if (why) {
		log(`[host] android: the saved phone was not downloaded: ${why}`);
		status("download", `not downloaded: ${why} (${secs()} s)`);
		if (toast) uiToast({ msg: why });
	}
	return why;
}

/** What a save's setup (setupOf) reads of the running phone: its status (no app's keys) and the Device tab's values, read first while unread. */
async function setupInputs(vm: WorkerKernel): Promise<Pick<Parameters<typeof setupOf>[0], "device" | "pairs" | "apps">> {
	const device = phoneDebugOf(androidUi.get()).device;
	const [pairs] = await Promise.all([readPhoneStatus(vm, { pkg: null }), device.read ? null : deviceSession.read().catch(() => {})]);
	const now = phoneDebugOf(androidUi.get());
	return { device: now.device, pairs, apps: now.apps };
}
/** The newest save into the browser (phoneSaves' count): keepSetup writes its setup only. */
let setupSave = 0;
/** The last save's keepSetup: a reload that follows a save (Save and open, Save and switch) waits for it. */
let setupKept: Promise<void> = Promise.resolve();
/**
 * Save `n`'s setup beside it (phone `k`, in `slot`) once the read begun as the phone ran on has ended: after the save
 * (which never waits for it), under the phone's lock, with the name phone.json has then; only the newest save's, and
 * never for a phone deleted meanwhile (no phone.json). The other tabs list it again.
 */
async function keepSetup(read: ReturnType<typeof setupInputs>, m: SaveManifest, n: number, k: PhoneKey, slot: PhoneSlot): Promise<void> {
	const setup = await setupOfSave(read, m);
	if (!setup || n !== setupSave) return;
	const done = await slot.withLock(async () => {
		const info = await readInfo(k).catch(() => null);
		if (info && n === setupSave) await writeInfo(k, { name: info.name, setup });
		return !!info;
	}, holds).catch((e: unknown) => {
		log(`[host] android: the phone's setup was not kept beside its save: ${firstLine(e)}`);
		return false;
	});
	if (done === true) phoneSavedHere(k);
}
/** The setup kept beside save `m`: setupOf of what `read` read (null when nothing was). */
async function setupOfSave(read: ReturnType<typeof setupInputs> | null, m: SaveManifest): Promise<PhoneSetup | null> {
	const got = await read?.catch(() => null);
	if (!got) return null;
	const ui = androidUi.get();
	return setupOf({ v: version, res: ui.ran ?? ui.res, cpus: m.cpus, memoryMiB: m.memoryMiB, variant: variantOf(m), ...got, pageZone: Intl.DateTimeFormat().resolvedOptions().timeZone });
}

/**
 * The running phone's saves: Save my phone (#row-save), the Download tile (#row-download), Share (#row-share) and the
 * room line's Download a copy (phoneSave "copy"). savePhone() saves the phone while it runs on: into this browser, or
 * for "copy" into Blobs (blobSave), which only the download gets. A press is refused (saveBlocker, nothing written)
 * while a save runs, while a share sends, before the home screen (`home`), while an APK install runs, while the look of
 * Android's night mode is not in place, or with a finger down. A save into the browser writes the tab's own phone's save
 * (its folder, phoneSlot), never another phone's, with its name beside it (tabSaved). No input reaches Android from the
 * press until the phone goes on. Its end: the card after the save (its size and time), or for want of room the room
 * line; the Download tile then downloads that save, a copy downloads its file, and Share sends that save (sendSaved).
 * A save names the GPU facts the guest saw (phoneGpuFacts: a continued save's, a `restored`
 * set's gpu.json, or this fresh boot's renderer's), read at the first save, and again after a read that gave none.
 */
function phoneSaves(vm: WorkerKernel, s: Served, gpu: AndroidGpuFacts, home: Promise<void>, restored: boolean) {
	let gpuFacts: Promise<SavedGpu | null> | undefined;
	const bootGpu = async () => (vm.gl?.gpu ? savedGpuOf(await vm.gl.gpu.init) : null);
	const savedGpu = async () => {
		const g = await (gpuFacts ??= phoneGpuFacts({ continued: sessionGpu, restored, set: siteGpu, boot: bootGpu }).catch(() => null));
		if (g) return g;
		gpuFacts = undefined;
		throw new Error(`the page could not read the GPU facts a save names (${restored ? "the set's gpu.json" : "the renderer's capsets"}); try again`);
	};
	let atHome = false;
	void home.then(() => { atHome = true; });
	uiCanSave(true);
	// Why a save cannot run now (saveBlocker), else undefined: at the press, at the Save card's opening and at its Save.
	const blockedNow = () => saveBlocker({ home: atHome, installing: apk.installing(), fingerDown: touch.fingerDown, saving: phoneSaving || touch.saving, sharing: shareRuns(), lookWaits: night.saveWaits(), transfer: files.transferring() ?? files.indexing() });
	// A save refused before the card opens: the status line and a toast say why.
	const refused = (why: string) => {
		status("save", `refused: ${why} (${secs()} s)`);
		uiToast({ msg: why });
	};
	const run = async (kind: SaveKind, onProgress?: (fraction: number | null) => void, name?: string): Promise<string> => {
		// The name the save carries: the card's, else the tab's own (Download, Share, a copy).
		const named = name ?? androidUi.get().tab!.name;
		const progress = onProgress ? (x: number | null) => { uiSaveProgress(x); onProgress(x); } : uiSaveProgress;
		// A wheel step's swipe ends here; a finger still down refuses the save.
		touch.end();
		const blocked = blockedNow();
		if (blocked) {
			record("phoneSaves", { kind, outcome: "refused", error: blocked });
			status("save", `refused: ${blocked} (${secs()} s)`);
			return "refused";
		}
		// A Download, a Share or a copy closes the Save card (its own Save closed it already).
		if (androidUi.get().saveName) answerSaveName(false);
		const n = ++phoneSaveCount, f: GpuSaveFacts = {};
		// A save into the browser: its setup is written after it (keepSetup), for the phone it saves.
		const k0 = tabKey, slot0 = phone;
		let keptM: SaveManifest | null = null;
		if (kind !== "copy") setupSave = n;
		keepCopy(null);
		const save: Record<string, unknown> = { n, kind, outcome: "saving", facts: f };
		record("phoneSaves", save);
		mark(`phone_save_${n}`);
		phoneSaving = touch.saving = true;
		uiSaving(true);
		// The room line stays through a copy (it offers the copy again should this one fail).
		if (kind !== "copy") uiSaveRoom(null);
		uiSavedCard(null);
		// Share's card from here, after the refusal above: a share that runs keeps its own card.
		const sf = kind === "share" ? shareFacts("send") : null;
		if (sf) {
			sharedState(sf, { stage: "saving" });
			uiShare({ stage: "saving" });
		}
		const snap = kind === "share" ? "share" : "save";
		const goesOn = () => {
			touch.saving = false;
			debug.afterSnapshot();
			netSession.afterSnapshot();
			adb.afterSnapshot(snap);
			agent.afterSnapshot();
		};
		// A save into the browser reads the phone's setup once the phone runs on (beside the data disk's compression).
		let setupRead: ReturnType<typeof setupInputs> | null = null;
		const goesOnSaved = () => {
			goesOn();
			setupRead = setupInputs(vm);
		};
		// The terminal's shell, the Debug panel's readers and adb end before the snapshot (after the look check): a share's
		// note says so, else a save's; a share leaves Allow adb off.
		// The AI's action in flight ends first, and its ui helper stops (accessibility off) before the quiet.
		const beforeSnapshot = () => Promise.all([term.end(snap), debug.beforeSnapshot(), netSession.beforeSnapshot(), deviceSession.settled(), statusSession.settled(), adb.beforeSnapshot(snap), agent.beforeSnapshot()]).then(() => {});
		const said = (m: SaveManifest) => `${sec(f.totalMs)} s (the phone waited ${sec(f.pausedMs)} s, then ran on): ${MiB(m.bytes)} MiB in ${m.pieces.length} pieces, the data disk and its head (${m.scheme ? `the ${m.scheme} look` : `no look: ${f.scheme}`})`;
		let download: (() => Promise<void>) | undefined;
		let share: (() => Promise<void | "other-tab">) | undefined;
		try {
			// A screen Lock screen turned off is woken first: a save keeps the screen as it is.
			await display.awake();
			if (kind === "copy") {
				// The browser keeps too little: the save goes into Blobs and only the download gets it.
				const copy = blobSave();
				const gpuSaved = await savedGpu();
				// The wake's tweaks end first (a snapshot never catches one halfway), then the night chain.
				await waitForTweaks();
				await night.hold();
				const m = await savePhone(vm, gpu, { ...saveContext(s), release: RELEASE, phoneId, gpuSaved, name: named, phone, variant: phoneKind, into: async () => copy, goesOn, beforeSnapshot }, f, { onProgress: progress });
				mark(`phone_saved_${n}`);
				Object.assign(save, { outcome: "copied", bytes: m.bytes, pieces: m.pieces.length });
				status("save", `a copy made in ${said(m)}`);
				uiSaveRoom(null);
				download = async () => {
					const file = await copy.file(), name = fileName(m);
					keepCopy({ name, url: downloadBlob(file, name, "phone", true), bytes: file.size });
				};
			} else {
				// The tab's phone's save is read and written under its lock (this tab's while its phone runs).
				const done = await phone.withLock(async () => {
					const saved = await phone.read();
					const previousBytes = isSaved(saved) ? saved.manifest.bytes : saved?.bytes;
					if (!persistAsked) {
						persistAsked = true;
						void askPersist().then((on) => (facts.persist = on));
					}
					const gpuSaved = await savedGpu();
					// The wake's tweaks end first (a snapshot never catches one halfway). The save reads the look from the
					// guest for its manifest: a scheme change waits for its end.
					await waitForTweaks();
					await night.hold();
					const m = await savePhone(vm, gpu, {
						...saveContext(s), release: RELEASE, phoneId, gpuSaved, name: named, phone, variant: phoneKind, ...(previousBytes !== undefined ? { previousBytes } : {}), goesOn: goesOnSaved, beforeSnapshot,
					}, f, { onProgress: progress });
					mark(`phone_saved_${n}`);
					await tabSaved(named);
					keptM = m;
					Object.assign(save, { outcome: "saved", bytes: m.bytes, pieces: m.pieces.length });
					status("save", `saved in this browser in ${said(m)}`);
					uiSavedCard({ bytes: m.bytes, made: m.made });
					// The browser's saved phone is this one now (Restart's note and Delete name it).
					uiSavedPhone({ id: tabKey.id, made: m.made, bytes: m.bytes, cpus: m.cpus, memoryMiB: m.memoryMiB, width: m.display.width, height: m.display.height, android: version, mine: true, slower: null });
					uiUnreadable(null);
					if (kind === "download") download = async () => { await downloadSaved(m.made); };
					if (sf) share = () => phone.withLock(() => sendSaved(m.made, sf), holds);
				}, holds);
				if (done === "other-tab") throw new Error(OTHER_TAB_SAVED);
			}
		} catch (e) {
			// The status line in plain words where there are some (the room line as it is); the console and facts keep the reason.
			const why = (e as Error)?.message ?? String(e);
			Object.assign(save, { outcome: "refused", error: why });
			log(`[host] android: Save my phone was refused: ${why}`);
			if (e instanceof NoRoom) uiSaveRoom({ free: e.free, need: e.need });
			status("save", `refused: ${saveRefusalText(why)} (${secs()} s)`);
		} finally {
			phoneSaving = touch.saving = false;
			uiSaving(false);
			// A save that failed after its hook and before the phone went on: the readers start again.
			debug.afterSnapshot();
			netSession.afterSnapshot();
			adb.afterSnapshot(snap);
			agent.afterSnapshot();
			const late = night.release();
			if (late && !androidUi.get().ended) void applyNight(vm);
		}
		// The save has ended: its setup is written once its read ends.
		if (setupRead && keptM) setupKept = keepSetup(setupRead, keptM, n, k0, slot0);
		// The save is made and the phone runs; a download that fails leaves it.
		await download?.().catch((e: unknown) => status("download", `not downloaded: ${firstLine(e)} (${secs()} s)`));
		// Share's save that did not end saved: the card goes, and its refusal shows as Save's (the status line, the room line).
		if (sf && !share) {
			sharedEnd(sf, { kind: "ended", why: "not saved" });
			uiShare(null);
		}
		// The share runs as the saved phone's next task, queued after the save's own: never one inside the other.
		const shared = await share?.().catch((e: unknown) => `failed: ${firstLine(e)}`);
		if (sf && shared) {
			sharedEnd(sf, { kind: "ended", why: shared });
			uiShare({ stage: "ended", text: shared === "other-tab" ? SHARE_SAVED_CHANGED : shareEndText("send", "broken") });
		}
		return String(save.outcome);
	};
	// aria-disabled while a save runs: a click then does nothing. The status bar's save, ⌘S and the command list press it.
	$<HTMLButtonElement>("row-save").onclick = pageAction("save", () => {
		const tab = androidUi.get().tab;
		if (androidUi.get().saving || !tab) return;
		if (androidUi.get().saveName) return answerSaveName(false);
		// A save that cannot run now is said before a name is typed.
		const why = blockedNow();
		if (why) return refused(why);
		// The card takes the place of the saved card, the room line and the copy link.
		keepCopy(null);
		uiSaveRoom(null);
		uiSavedCard(null);
		// The version's other saved phones' names, read now: the card checks each keystroke against them.
		void listPhones(version, { locks: navigator.locks }).then((all) => all.filter((e) => e.key.id !== tabKey.id).map((e) => e.info.name), () => [] as string[]).then((taken) => {
			openSaveName({
				name: tab.name, v: version, taken,
				blocked: blockedNow,
				answer: (name) => { if (name !== null) void run("save", undefined, name); },
			});
		});
	});
	$<HTMLButtonElement>("row-download").onclick = () => void run("download");
	// The warning (ShareQuestion) is answered before anything is saved: No saves nothing.
	if (!LOCAL_RUN) $<HTMLButtonElement>("row-share").onclick = async () => {
		if (await askShare()) void run("share");
	};
	phoneSave = run;
}

/**
 * Load from file (the landing's #load-file, or a .wasmdroid file dropped on the page): the file is added as a new saved
 * phone of its version (loadFile: its header, manifest and build, whether this page and device run it (its CPUs, its
 * screen, this device's GPU against its GPU facts) and every part's SHA-256 checked first; then written under a new
 * id's lock, newKey; no saved phone is replaced) and continued as Continue my phone continues (the welcome card's
 * choice, at Start), as the tab's phone from then on (the phone it had stays as it is); a file of another version than
 * the visit's is continued on its own version's load (?android=, Next "continue", OPEN_KEY its id). Only on the landing,
 * once main() has claimed the tab's phone; a refusal leaves the saved phones as they were, the save slot and the status
 * line `load` saying why. A file of another kept release's build is that release's page's to load: the save slot links
 * to it (#load-release). Refused while a share sends or is received.
 */
async function loadSaveFile(f: File) {
	const say = (x: string) => status("load", `${x} (${secs()} s)`);
	if (agentTabRefuses()) return say(`refused: ${OPEN_TEXT.yours}`);
	if (shareRuns()) return say(`refused: ${SHARE_RUNS}`);
	if (androidUi.get().phase !== "landing") return say(`refused: ${LOAD_NOT_NOW}`);
	if (!loadOpen || !served || receiveRuns) return say(`refused: ${LOAD_NOT_READY}`);
	if (androidUi.get().loading) return say(`refused: ${LOAD_RUNS}`);
	const t0 = performance.now();
	mark("load");
	uiLoad({ loading: true, loadNote: null, loadRelease: null });
	let gpu: Promise<GpuCheck | null> | undefined;
	const fits = (m: SaveManifest) => fitsHere(m, say, (g) => { gpu = g; });
	// The added phone's lock, held from before its first byte until it is the tab's; else let go at the end.
	const added = phoneClaim();
	try {
		const ctx: LoadContext = {
			builds, kinds: PHONE_KINDS, releases, fits, stage: say,
			add: async (v, m, put) => {
				const k = await newKey(v, navigator.locks);
				try {
					const r = await addPhone(v, m, put, { id: k.key.id });
					added.keep(k.held);
					return r;
				} catch (e) {
					k.held.release();
					throw e;
				}
			},
		};
		const r = await loadFile(f, ctx);
		phoneSavedHere(r.key, r.name);
		const m = r.saved.manifest;
		mark("loaded");
		facts.load = { outcome: "loaded", bytes: f.size, ms: Math.round(performance.now() - t0), android: r.android };
		facts.saved = { made: m.made, bytes: m.bytes, release: m.release, offered: true, loaded: true };
		// The file's name may hold the phone's: only its size and version.
		const loaded = `loaded a file of ${sizeText(f.size)} (Android ${r.android}), in ${sec(performance.now() - t0)} s`;
		// A phone that started meanwhile runs on as it is, and is never reloaded away: the loaded one stays saved.
		const landing = androidUi.get().phase === "landing";
		if (r.android !== version || !landing) {
			if (r.android !== version && landing) {
				say(`${loaded}; continuing it on Android ${r.android}`);
				openNext(r.key.id);
				toRelease("continue", location.pathname, r.android);
			} else say(`${loaded}; it is saved in this browser`);
			return;
		}
		takeKey(r.key, added.take(), r.name, true);
		offerLoaded(r.saved, gpu);
		say(`${loaded}; continuing it`);
	} catch (e) {
		const why = firstLine(e);
		facts.load = { outcome: "refused", bytes: f.size, why };
		log(`[host] android: a file of ${sizeText(f.size)} was not loaded: ${why}`);
		say(`refused: ${why}`);
		uiLoad({ loadNote: fileRefused(why), loadRelease: e instanceof OnRelease ? { id: e.release.id, path: e.release.path } : null });
	} finally {
		added.drop();
		uiLoad({ loading: false });
	}
}

/** Throws unless this page runs `m`'s phone (CPUs, screen, memory, this GPU); the GPU check goes to `keep` before it is awaited. */
async function fitsHere(m: SaveManifest, say: (x: string) => void, keep: (gpu: Promise<GpuCheck | null>) => void): Promise<void> {
	savedCpus(m, bootOffered, cpuWish.cores);
	savedRes(m);
	const memory = memoryRefusal(m);
	if (memory) throw memory;
	say("checking this device's GPU against the file's");
	const gpu = checkGpuAgainst(glUrl!, m.gpuSaved).catch(() => null);
	keep(gpu);
	const refused = gpuRefusal(await gpuCheckOf(gpu, "the file's phone"));
	if (refused) throw refused;
}

/** Saved phone `r` (the tab's now) on the welcome card, its GPU check begun (`gpu`: a load's own, else here). */
function offerSaved(r: Saved, gpu?: Promise<GpuCheck | null>) {
	const m = r.manifest;
	offered = r;
	cardKey = tabKey;
	uiOldSave(null);
	uiUnreadable(null);
	offeredGpu = gpu ?? checkGpuAgainst(glUrl!, m.gpuSaved).catch(() => null);
	uiSavedPhone({ id: tabKey.id, made: m.made, bytes: m.bytes, cpus: m.cpus, memoryMiB: m.memoryMiB, width: m.display.width, height: m.display.height, android: version, mine: true, slower: coresNote(m.cpus, cpuWish.cores) });
	uiWelcome({ note: null });
}
/** A loaded or received phone (`r`, the tab's now) offered on the welcome card with its GPU check, and on the landing continued at once (true). */
function offerLoaded(r: Saved, gpu: Promise<GpuCheck | null> | undefined): boolean {
	offerSaved(r, gpu);
	const landing = androidUi.get().phase === "landing";
	if (landing) choose("continue");
	return landing;
}

/** The share this tab sends and the one it receives, while they run (their buttons, and page.share.drop() for a check). */
let sending: ReturnType<typeof shareSend> | null = null;
let receiving: ReturnType<typeof shareReceive> | null = null;
page.share = { drop: () => (sending ?? receiving)?.drop() };

/** facts.share: the last share's side and the stage it shows, its words, path, bytes moved, time, resumes and outcome; never its link or secret. */
interface ShareFacts {
	side: "send" | "get"; stage: string; words: [string, string] | null; via: Via | null; bytes: number; ms: number | null; resumes: number[] | null;
	outcome: "sent" | "received" | "ended" | null; why: string | null;
}
/** A new share's facts, which facts.share holds and its ui states and outcome rewrite in place. */
function shareFacts(side: ShareFacts["side"]): ShareFacts {
	const f: ShareFacts = { side, stage: "", words: null, via: null, bytes: 0, ms: null, resumes: null, outcome: null, why: null };
	facts.share = f;
	return f;
}
/** A ui state a share shows, into its facts: its stage, words, bytes so far and path. */
function sharedState(f: ShareFacts, st: SendState | GetState | { stage: "saving" }) {
	f.stage = st.stage;
	if (st.stage === "words") f.words = [st.words[0], st.words[1]];
	if (st.stage === "sending" || st.stage === "receiving") Object.assign(f, { bytes: st.n, via: st.via });
}
/** A share's outcome (or the page's own end of it, `why`), into its facts and the status line `share`. */
function sharedEnd(f: ShareFacts, r: SendOutcome | GetOutcome | { kind: "ended"; why: string }) {
	f.outcome = f.stage = r.kind;
	if (r.kind === "ended") f.why = r.why;
	else Object.assign(f, { bytes: r.kind === "sent" ? r.bytes : r.manifest.bytes, ms: r.ms, via: r.via, resumes: [...r.resumes] });
	status("share", r.kind === "ended" ? `${f.side === "send" ? "the share" : "the receive"} ended: ${r.why} (${secs()} s)` : `${r.kind} ${sizeText(f.bytes)} in ${sec(r.ms)} s (${r.via}${r.resumes.length ? `, resumed at ${r.resumes.join(", ")}` : ""}; ${secs()} s)`);
}

/** Share sends the saved phone its save made (`made`), as a saved-phone task: the tab keeps the lock until the share ends, machine or not. */
async function sendSaved(made: string, f: ShareFacts): Promise<void> {
	const saved = await phone.read();
	if (!isSaved(saved) || saved.manifest.made !== made) {
		sharedEnd(f, { kind: "ended", why: "saved-changed" });
		return uiShare({ stage: "ended", text: SHARE_SAVED_CHANGED });
	}
	// Someone opened the link: an expiry after that is Send not pressed.
	let joined = false;
	const s = shareSend({
		env: browserEnv, page: PAGE, base: PAGE_BASE, android: version, manifest: { ...saved.manifest, name: androidUi.get().tab!.name }, part: (n) => phone.file(saved.slot, n),
		ui: (st) => {
			if (st.stage !== "waiting") joined = true;
			// Someone opened the link: a toast that stays, and the card in view (This phone).
			if (st.stage === "joined" && androidUi.get().share?.stage !== "joined") {
				uiToast({ msg: SHARE_JOINED, stay: true });
				uiPhonesOpen(true);
			}
			sharedState(f, st);
			uiShare(st);
		},
	});
	sending = s;
	const r = await s.done.finally(() => { sending = null; });
	sharedEnd(f, r);
	if (r.kind === "sent") uiShare({ stage: "sent", bytes: r.bytes, ms: r.ms });
	// This side's own Cancel: the card goes.
	else if (r.mine) uiShare(null);
	else uiShare({ stage: "ended", text: shareEndText("send", r.why, r.note, joined), ...(r.why === "no-path" ? { copy: made } : {}) });
}

/** Copy link (#share-copy): the waiting card's link to the clipboard, else selected in its field to copy by hand. */
function copyShareLink() {
	const st = androidUi.get().share;
	if (st?.stage !== "waiting") return;
	void copyLink(st.link, navigator.clipboard).then((ok) => {
		if (ok) return uiToast({ msg: LINK_COPIED });
		const field = document.querySelector<HTMLInputElement>("#share-link");
		field?.focus();
		field?.select();
	});
}

/** Settles once main() has the visit's session (a dev server's at once): a share link's receive starts after it. */
let sessionOk: () => void = () => {};
const sessionReady = new Promise<void>((resolve) => { sessionOk = resolve; });
/** A receive runs (startReceive, until its end). */
let receiveRuns = false;
/** The running receive's end (true: it wrote and offered a phone); null when none runs. */
let shareEnd: Promise<boolean> | null = null;
/** The landing's saved-phone cards as the visit set them, hidden while a receive runs and back after one that brought no phone. */
let heldCards: Pick<AndroidUi, "welcome" | "oldSave" | "unreadableSave"> | null = null;

/**
 * The link's phone received in one saved-phone task, checked and written as a loaded file is (a new phone under a new
 * id's lock, replacing none), its end in shareEnd; false when none starts.
 */
function startReceive(): boolean {
	const secret = shareSecret;
	if (!secret || receiveRuns || !served || !loadOpen || androidUi.get().phase !== "landing") return false;
	if (agentTabRefuses()) return ((shareSecret = null), false);
	receiveRuns = true;
	const f = shareFacts("get");
	const say = (x: string) => status("share", `${x} (${secs()} s)`);
	const ui = androidUi.get();
	heldCards = { welcome: ui.welcome, oldSave: ui.oldSave, unreadableSave: ui.unreadableSave };
	uiWelcome(null);
	uiOldSave(null);
	uiUnreadable(null);
	uiLoad({ canLoad: false });
	let gpu: Promise<GpuCheck | null> | undefined;
	// The checked manifest, the new phone's id and its writer; its lock (`claim`) from its writer on, until it is the tab's.
	const into: { m?: SaveManifest; k?: { key: PhoneKey }; w?: SaveWriter & { readonly name: string | null } } = {};
	const claim = phoneClaim();
	const got = phone.withLock(async () => {
		const r = shareReceive({
			env: browserEnv, page: PAGE, secret,
			check: async (m) => {
				// Another version's phone or data disk is refused first: the link opened this visit on its own version.
				const e = receivedRefusal(m, version, builds) ?? saveBuildMismatch(m, served!);
				if (e) throw e;
				await fitsHere(m, say, (g) => { gpu = g; });
				into.m = m;
			},
			// A received phone is added beside the others: nothing to ask.
			replace: async () => true,
			writer: async () => {
				const k = await newKey(version, navigator.locks);
				claim.keep(k.held);
				into.k = { key: k.key };
				return (into.w = await newPhoneWriter(version, k.key.id, into.m ?? {}));
			},
			// A link works once in this browser: the room ids of links it opened, a day each.
			used: usedRooms({ getItem: (k) => localStorage.getItem(k), setItem: (k, v) => localStorage.setItem(k, v) }),
			ui: (st) => {
				// The room answered: the link is used, so the secret goes.
				if (st.stage !== "joining") shareSecret = null;
				sharedState(f, st);
				uiReceive(st);
			},
		});
		receiving = r;
		const out = await r.done.finally(() => { receiving = null; });
		return { out, saved: out.kind === "received" && into.k ? await phoneSlot(into.k.key).read() : null };
	}, holds);
	// The receive's end, which startPhone awaits before any visit: true once its phone is offered (and Continue pressed).
	// It always settles: a throw in its last step (store writes) still gives what it brought.
	let brought = false;
	shareEnd = got.then((g) => {
		// Cleared before the offer presses Continue: a Continue that then fails visits, with no second Continue of it.
		shareEnd = null;
		if (g === "other-tab") {
			sharedEnd(f, { kind: "ended", why: "other-tab" });
			return { stage: "ended", text: RECEIVE_OTHER_TAB } as const;
		}
		const { out, saved } = g;
		sharedEnd(f, out);
		if (out.kind === "received" && isSaved(saved) && into.k) phoneSavedHere(into.k.key, into.w?.name ?? undefined);
		if (out.kind === "received" && isSaved(saved) && into.k && androidUi.get().phase === "landing") {
			facts.saved = { made: saved.manifest.made, bytes: saved.manifest.bytes, release: saved.manifest.release, offered: true, received: true };
			heldCards = null;
			brought = true;
			// The browser is asked to keep its storage for the received phone, as a visit asks (a share load runs none).
			void askPersist().then((on) => (facts.persist = on));
			// The tab's phone is the received one now; the phone it had stays as it is.
			takeKey(into.k.key, claim.take(), into.w?.name ?? madeUpName(knownNames), true);
			offerLoaded(saved, gpu);
			return null;
		}
		// A phone that started meanwhile runs on; the received one stays saved, and no card says broken.
		if (out.kind === "received" && isSaved(saved)) return null;
		if (out.kind === "ended" && (out.why === "gone" || out.why === "taken" || out.why === "used")) shareSecret = null;
		// This side's Cancel: the card goes.
		if (out.kind === "ended" && out.mine) return null;
		return { stage: "ended", text: out.kind === "ended" ? shareEndText("get", out.why, out.note) : shareEndText("get", "broken") } as const;
	}).catch((e: unknown) => {
		sharedEnd(f, { kind: "ended", why: `failed: ${firstLine(e)}` });
		return { stage: "ended", text: shareEndText("get", "broken") } as const;
	}).then((card) => {
		// A receive that brought no phone to this tab: the new id it took goes (a phone it wrote stays saved).
		claim.drop();
		receiveRuns = false;
		shareEnd = null;
		uiReceive(card);
		uiLoad({ canLoad: loadOpen });
		if (heldCards) {
			uiWelcome(heldCards.welcome);
			uiOldSave(heldCards.oldSave);
			uiUnreadable(heldCards.unreadableSave);
			heldCards = null;
		}
		return brought;
	}).catch(() => brought);
	return true;
}

/** Reloads, a link's secret kept for the next load's first script only; held as Restart is (SAVE_HOLDS, SHARE_HOLDS). */
function reloadKeepingShare() {
	if (writesSaved() || shareRuns()) return uiToast({ msg: writesSaved() ? SAVE_HOLDS : SHARE_HOLDS, stay: true });
	try { if (shareSecret) keepForReload(sessionStorage, shareSecret); } catch { /* no session storage: the reload loses the link, not itself */ }
	location.reload();
}

/**
 * A link opened where a phone runs: the question first; a copy saved and downloaded (or not), then the reload; Cancel
 * drops it. A refused save says why (its status line's toast) and the question comes again, the link kept.
 */
async function receiveWhileRunning(secret: string) {
	for (;;) {
		const a = await askReceiveRunning();
		// Another link came meanwhile: the question is its own now.
		if (shareSecret !== secret) return;
		if (a === null) return void (shareSecret = null);
		if (a === "nosave") return reloadKeepingShare();
		// No phone can save yet (it still starts): Android is not at its home screen.
		if (!phoneSave) status("save", `refused: ${SAVE_NOT_HOME} (${secs()} s)`);
		else if ((await phoneSave("download")) === "saved") {
			await setupKept;
			return reloadKeepingShare();
		}
	}
}

/**
 * The version question's Save and switch: the question closes and its dialog shows Save my phone and, beside it, the
 * download of the picked version's files into its store (switchFlow, prefetchVersion; skipped without room for the save
 * and it both); once saved and that download ended, or at Switch now, the page reloads on that version (switchAndroid).
 * A refused save shows why (its status line's toast) and the phone runs on; so does Cancel.
 */
async function saveAndSwitch() {
	const v = androidUi.get().androidAsk;
	androidUi.set({ androidAsk: null });
	if (!v) return;
	const save = phoneSave;
	if (!save) return status("save", `refused: ${SAVE_NOT_HOME} (${secs()} s)`);
	const locks = navigator.locks, page = android;
	const set = switchSet(v, { res: storedRes(), cpus: storedCpus(() => localStorage.getItem(CPUS_KEY)) }, cpuWish.cores, VERSIONS, storedKindChoice, fullMiB);
	// The save's own room check (roomFor adds 10 %); with no saved phone, a third of all the memory at most.
	const saveNeed = Math.ceil(saveGuess(androidUi.get().savedPhone?.bytes, (phoneMiB ?? machineMiB(undefined, phoneKind, fullMiB)) * 1048576) * 1.1);
	await switchFlow(version, v, {
		// The reload waits for the save's setup to be written beside it (keepSetup).
		save: async (onProgress) => {
			const r = await save("save", onProgress);
			await setupKept;
			return r;
		},
		// Without Web Locks another tab's download could not be told apart: the next page fetches its own.
		prefetch: async (signal, onProgress) => (page && locks
			? prefetchVersion(v, { page: PAGE, signal, locks, onProgress, served: servedFor(page, v), set, get: getItem, judge: judgeOf, saveNeed })
			: "skipped"),
		go: () => switchAndroid(v),
	});
}

// A share link opened in this tab after its load (the hash changed: no load, so no first script): its secret out of
// the address bar at once; refused on an agent tab and while a phone loads into the browser, received on the landing, a
// reload with it after the phone ended, or asked about where a phone runs.
addEventListener("hashchange", () => {
	const secret = secretOf(location.hash);
	if (!secret) return;
	try {
		history.replaceState(history.state, "", location.pathname + location.search);
	} catch { /* a browser that refuses a burst of history calls: the address keeps it for now, the page still takes it */ }
	// An agent tab takes no share in any phase, its check-in too (no reload ends the AI's phone): it opens in another tab.
	if (agentTab) return void uiToast({ msg: OPEN_TEXT.yours, stay: true });
	const ui = androidUi.get();
	if (ui.phase === "landing" && (receiveRuns || ui.loading)) return uiToast({ msg: RECEIVE_WAITS, stay: true });
	shareSecret = secret;
	// A link of another version than this visit's (one without ?android= is 17's: versionOf) opens on a reload into it.
	const linkVersion = versionOf({ param: new URLSearchParams(location.search).get("android"), stored: null, share: true, served: pageVersions }).v;
	if (ui.phase === "landing" && linkVersion !== version) return reloadKeepingShare();
	// On the landing a receive that starts stops the running visit (a download of the set; at Start, nothing to stop).
	if (ui.phase === "landing") return void sessionReady.then(() => { if (startReceive()) current?.abort(new ShareCame()); });
	if (ui.ended) return reloadKeepingShare();
	void receiveWhileRunning(secret);
});

// One paint per animation frame: the renderer's new present first (scanoutPainter), kwfb's frames until Android's
// first page flip. A press or a right click on the screen starts a probe: the time until the screen changes (>5% of
// samples) is recorded.
let probe: { ref: Uint8ClampedArray; t: number; n: number } | null = null;
let lastImage: ImageData | null = null;
// Once a present is on the canvas, the probe compares the canvas's pixels (read only while a probe runs).
let scanoutShown = false;
function changed(a: Uint8ClampedArray, b: Uint8ClampedArray) {
	let n = 0, total = 0;
	for (let i = 0; i < a.length; i += 4 * 97) {
		total++;
		if (Math.abs(a[i]! - b[i]!) + Math.abs(a[i + 1]! - b[i + 1]!) + Math.abs(a[i + 2]! - b[i + 2]!) > 48) n++;
	}
	return n / total;
}
function startProbe() {
	if (scanoutShown) probe = { ref: canvas.getContext("2d")!.getImageData(0, 0, W, H).data, t: performance.now(), n: 0 };
	else if (lastImage) probe = { ref: new Uint8ClampedArray(lastImage.data), t: performance.now(), n: 0 };
}
// The AI's look: the newest present drawn now, also in a hidden tab (force: also when not new).
// true for a new picture since the last look, null before any scanout.
let paintNow: ((force: boolean) => boolean | null) | null = null;
function paint(vm: WorkerKernel) {
	const ctx = canvas.getContext("2d")!;
	// kwfb may give a smaller mode than asked: such frames are drawn scaled up.
	const small = document.createElement("canvas");
	let image = new ImageData(W, H);
	let shown = -1, frames = 0, pictures = 0, window0 = performance.now(), inWindow = 0;
	facts.pictures = 0;
	const drawScanout = scanoutPainter(ctx);
	const first = (what: string) => {
		if (frames++) return;
		mark("first_frame");
		status("screen", `first frame at ${secs()} s (${what})`);
	};
	const touchable = () => {
		if (marks.touchable === undefined && vm.evdev?.tabletOpen) {
			mark("touchable");
			// The background pieces, unless already set (fetchPieces, a fresh boot): a visit with none left is fully ready now.
			if (androidUi.get().pieces === null) setPieces(piecesPlanned());
			setRunningSince(performance.now());
			startMark(false);
			status("touchable", `${secs()} s after the link was opened`);
			for (const f of onTouchable.splice(0)) f();
		}
	};
	const probed = (now: Uint8ClampedArray, what: string) => {
		if (!probe || probe.ref.length !== now.length) return;
		probe.n++;
		const c = changed(probe.ref, now);
		if (c <= 0.05) return;
		const dt = performance.now() - probe.t;
		taps.push(Math.round(dt));
		status("tap", `screen changed ${(dt / 1000).toFixed(2)} s after the click (${(100 * c).toFixed(0)}% of samples, ${probe.n} ${what})`);
		probe = null;
	};
	const newPicture = () => {
		scanoutShown = true;
		facts.pictures = ++pictures;
		inWindow++;
		first("scanout");
		if (marks.first_scanout === undefined) {
			mark("first_scanout");
			status("scanout", `first present drawn at ${secs()} s`);
		}
		touchable();
		if (probe) probed(ctx.getImageData(0, 0, W, H).data, "presents");
	};
	let seen = -1;
	paintNow = (force) => {
		const gpu = vm.gl?.gpu;
		const drew = drawScanout(gpu);
		if (drew === null) return null;
		if (drew) newPicture();
		else if (force) gpu?.drawFrame(ctx, true);
		const fresh = pictures !== seen;
		seen = pictures;
		return fresh;
	};
	const step = () => {
		// Each present drawn is a new picture; null while no 3D resource is on the scanout.
		const drew = drawScanout(vm.gl?.gpu);
		if (drew !== null) {
			if (drew) newPicture();
		} else if (vm.frameSeq !== shown) {
			const f = vm.frame(image.data);
			// Another size (kwfb's mode): an ImageData of its own, which takes no view of a shared buffer.
			if (f && (f.width !== image.width || f.height !== image.height)) image = new ImageData(new Uint8ClampedArray(f.data), f.width, f.height);
			if (f) {
				if (f.width === W && f.height === H) ctx.putImageData(image, 0, 0);
				else {
					small.width = f.width;
					small.height = f.height;
					small.getContext("2d")!.putImageData(image, 0, 0);
					ctx.drawImage(small, 0, 0, W, H);
				}
				shown = vm.frameSeq;
				lastImage = image;
				first("kwfb");
				touchable();
				probed(image.data, "frames");
			}
		} else vm.requestFrame();
		const now = performance.now();
		if (frames && now - window0 >= 2000) {
			const rate = inWindow * 1000 / (now - window0);
			facts.picturesPerSecond = +rate.toFixed(1);
			status("pictures", `${rate.toFixed(1)} new a second (last 2 s; the GPU's scanout)`);
			window0 = now;
			inWindow = 0;
		}
		requestAnimationFrame(step);
	};
	requestAnimationFrame(step);
}

/** The machine the screen's input goes to (inputs()). */
let inputVm: KernelHandle | null = null;
const keyTap = (code: number) => {
	inputVm?.evdev?.key(code, true);
	setTimeout(() => inputVm?.evdev?.key(code, false), 60);
};
/** Android's touchscreen: the screen's one finger and the wheel's swipes (android-input.ts); `saving` while a Save runs. */
const touch = new TouchScreen({
	tablet: (x, y) => inputVm?.evdev?.moveTo(x, y),
	finger: (down) => inputVm?.evdev?.tabletButton(BTN_LEFT, down),
	back: () => keyTap(KEY_BACK),
});
/** Lock screen's state (screenLock): its keys go to the machine the screen's input goes to; a save wakes the screen first. */
const display = screenLock((k) => inputVm && execWithin(inputVm, SCREEN_KEY_MS, "input", ["keyevent", k]));

// The page's keys from the load on (commands.ts pageKey): Enter presses Start on the landing, and ⌘S, ⌘K and ⌘/ (Ctrl
// too) are the page's from anywhere but a dialog, also on the phone's screen: onKey below leaves them out of Android's.
// In a dialog they do nothing (dialogKeyDown, before the dialog's own listener).
document.addEventListener("keydown", pageKeyDown);
document.addEventListener("keydown", dialogKeyDown, true);

// Touch: Pointer Events on the screen go to `touch` (TouchScreen, android-input.ts). A press of the mouse's main
// button, a finger or a pen captures its pointer, so a drag that leaves the screen goes on and its release lifts the
// finger; a pointercancel, a lost capture, the window's blur and a hidden tab lift it too. Only the pointer that
// pressed last moves the finger. A right click of the mouse is Back (a long press of a finger stays a long press). A
// wheel's steps are a short swipe at the pointer (wheelSwipe), as Android would show its mouse pointer for REL_WHEEL;
// Ctrl and the wheel, and a trackpad's pinch, stay the browser's zoom. While a Save runs, no press, right click, wheel
// step, key or Back and Home button reaches Android. No pointer lock: the visitor's pointer stays theirs.
// Keyboard: while the canvas has focus (a press on the screen gives it), but the page's own keys (below). Whatever is
// held is released when the window loses focus or the tab is hidden. After Lock screen, a press or a key on the screen
// wakes it first.
function inputs(vm: KernelHandle) {
	inputVm = vm;
	/** The pointer whose press holds the finger. */
	let active: number | null = null;
	// 0..1 across the canvas's picture at the size it is drawn (its content box: the border left out).
	const point = (e: MouseEvent) => {
		const r = canvas.getBoundingClientRect();
		return screenPoint(e, { left: r.left, top: r.top, clientLeft: canvas.clientLeft, clientTop: canvas.clientTop, clientWidth: canvas.clientWidth, clientHeight: canvas.clientHeight });
	};
	const lift = (e?: PointerEvent) => {
		if (e && e.pointerId !== active) return;
		active = null;
		touch.input({ kind: "cancel", x: 0, y: 0 });
	};
	canvas.addEventListener("contextmenu", (e) => e.preventDefault());
	// The person's input pauses a driving AI before it reaches the phone (android-agent.ts personInput).
	canvas.addEventListener("pointerdown", (e) => {
		canvas.focus();
		if (touch.saving) return;
		display.wake();
		if (e.pointerType === "mouse" && e.button === 2) {
			agent.personInput("nav");
			startProbe();
			touch.input({ kind: "context", ...point(e) });
			return;
		}
		if (e.button !== 0) return;
		agent.personInput("touch");
		active = e.pointerId;
		canvas.setPointerCapture(e.pointerId);
		startProbe();
		touch.input({ kind: "down", ...point(e) });
	});
	canvas.addEventListener("pointermove", (e) => { if (e.pointerId === active) touch.input({ kind: "move", ...point(e) }); });
	canvas.addEventListener("pointerup", (e) => {
		if (e.pointerId !== active) return;
		active = null;
		touch.input({ kind: "up", ...point(e) });
	});
	canvas.addEventListener("pointercancel", lift);
	canvas.addEventListener("lostpointercapture", lift);
	// A drag that starts on the screen selects no text beside it.
	document.addEventListener("selectstart", (e) => { if (active !== null) e.preventDefault(); });
	canvas.addEventListener("wheel", (e) => {
		if (e.ctrlKey) return;
		e.preventDefault();
		// In pixels: a line (Firefox's mouse wheel, 3 a notch) is a third of a notch, a page the screen's height.
		const px = e.deltaMode === 1 ? (e.deltaY * WHEEL_PIXELS) / 3 : e.deltaMode === 2 ? e.deltaY * canvas.clientHeight : e.deltaY;
		if (!touch.saving && px !== 0) agent.personInput("touch");
		touch.input({ kind: "wheel", ...point(e), deltaY: px });
	}, { passive: false });
	const keys = { guestCaps: false }; // Android's Caps Lock as the page set it: off in every saved set
	const held = new ScreenKeys((c, d) => void vm.evdev?.key(c, d));
	const onKey = (down: boolean) => (e: KeyboardEvent) => {
		if (document.activeElement !== canvas) return;
		const code = domCodeToLinux(e.code);
		// ⌘S, ⌘K and ⌘/ are the page's; the release of a key Android has down still goes (S, then ⌘, then S up).
		if (code === undefined || held.kept(code, down, !!pageKeyOf(e))) return;
		e.preventDefault();
		// A key's release still goes while a Save runs: one held at the click is not kept down.
		if (touch.saving) {
			if (!down && code !== KEY_CAPSLOCK) held.release(code);
			return;
		}
		if (down) {
			agent.personInput("key");
			display.wake();
		}
		for (const [c, d] of keyEvents(code, down, e.getModifierState("CapsLock"), keys)) held.key(c, d);
	};
	document.addEventListener("keydown", onKey(true));
	document.addEventListener("keyup", onKey(false));
	// A key held as the screen loses the focus (a card takes it) has its keyup elsewhere: it goes up now; the finger stays.
	canvas.addEventListener("blur", () => held.blur());
	// A key or button held when the window loses focus (another app, a screenshot shortcut) gets no keyup here:
	// release everything held, else Android keeps Meta or Shift down and later letters become shortcuts.
	const releaseAll = () => {
		lift();
		vm.evdev?.releaseAll();
	};
	window.addEventListener("blur", releaseAll);
	document.addEventListener("visibilitychange", () => {
		if (document.visibilityState === "hidden") releaseAll();
	});
	const nav = (press: () => void) => () => {
		if (touch.saving) return;
		agent.personInput("nav");
		press();
	};
	$("row-back").onclick = nav(() => keyTap(KEY_BACK));
	$("row-home").onclick = nav(() => keyTap(KEY_HOMEPAGE));
	$("row-apps").onclick = nav(() => void vm.exec("input", ["keyevent", "KEYCODE_ALL_APPS"]).catch(() => {}));
	// Power wakes a screen Lock screen turned off, else opens or closes its menu (PowerKey.tsx). Where Turn on shows,
	// the key is Turn on, ahead of nav, which a finished Save keeps closed.
	const power = nav(() => {
		if (!display.wake()) uiPower(!androidUi.get().bench.power);
	});
	$("row-power").onclick = () => (turnOnShown(androidUi.get()) ? turnOn() : power());
	$("power-lock").onclick = nav(display.lock);
	// Off and Stop wait for a save that runs: the machine's end would cut the save short. The terminal's session ends
	// with the machine at once (machineEnded: no END_SH to wait for), so Off is never held by it.
	const stop = () => {
		if (!writesSaved()) {
			void vm.stop({ reason: "stopped from the page" });
			term.machineEnded();
			debug.machineEnded();
			adb.machineEnded();
			agent.machineEnded();
			endLink();
			return;
		}
		log(`[host] android: Off or Stop refused: ${SAVE_HOLDS}`);
		uiToast({ msg: SAVE_HOLDS, stay: true });
	};
	$("row-off").onclick = stop;
	endMachine = stop;
	$("sync").onclick = () => void vm.sync({ timeout: 10000 }).then((ok) => status("sync", ok ? `flushed (${secs()} s)` : "no flush within 10 s"));
	$("stop").onclick = stop;
}

// A save, a loaded file or a received share that still writes the browser's saved phone, or a share that sends it: the
// browser asks before the tab goes. A phone that only runs ends without a question, as on any navigation.
addEventListener("beforeunload", (e) => {
	if (!writesSaved() && !shareRuns()) return;
	e.preventDefault();
	e.returnValue = "";
});

// A reload or a closed tab during Start is not a stop for memory (each tab owns its number's mark); a kill or crash fires no pagehide.
addEventListener("pagehide", () => startMark(false));
// A tab that goes tells the others its phone runs no more (they list again once its lock has gone).
addEventListener("pagehide", () => { if (tabHeld) postRuns(tabKey); });
// A linked AI hears the tab go (bye), when the page can still say it.
addEventListener("pagehide", () => agentLinkApi()?.pagehide());

uiMachineRan();
main().catch((e: unknown) => {
	letTabGo();
	status("stage", `failed: ${(e as Error).message}`);
	page.error = hideRelay(String((e as Error)?.stack ?? e), relay.use, location.host);
	startMark(false);
	// The panel's state line says Ended, not Starting, beside the card.
	setRunningSince(null);
	uiEnded();
	report(`Android did not start: ${(e as Error)?.message ?? String(e)}`);
	uiError("Android did not start", withLimitHint((e as Error)?.message ?? String(e)));
	// No machine: the buttons that need one do nothing, and a dropped APK says why.
	apk.never("Android did not start");
	files.never("Android did not start");
	term.never("Android did not start");
	agent.machineEnded();
	endLink();
	for (const id of NEEDS_MACHINE) $<HTMLButtonElement>(id).disabled = true;
	console.error(e);
});
