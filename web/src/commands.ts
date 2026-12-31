// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The page's keys and its list of actions. pageKey: ⌘S/Ctrl+S, ⌘K/Ctrl+K and ⌘//Ctrl+/ are the page's wherever the
// focus is but a dialog (there they do nothing: dialogKeyDown), on the phone's screen too (android.ts sends them to
// Android no more); Enter presses Start only before Android runs, with the focus on the body, the stage or the Phones
// panel. commandsOf: the page's own actions, each with whether it takes a press now and, if not, why (the page's words
// for that state where it has them); matchCommands finds them by Settings' search rule; runCommand runs one through
// the function its own control calls, never a click on that control. android.ts gives the actions it keeps
// (pageAction: Start's, Save my phone's, Install APK's); the rest are the store's openers, and those more than one
// control runs are here (a bottom tab, Files, Add files, Full screen).
import { flushSync } from "react-dom";
import type { ThemePref } from "./android-theme.ts";
import {
	agentOff, androidUi, answerSaveName, askRestart, debugOff, filesApi, filesOff, hideTerm, openNews, pageTheme, resetPanelSizes, shareArrives, showTerm, stageContinues,
	termApi, termOff, termShapeFor, termShown, termStartNeeded, uiAgentPanel, uiBottom, uiDebugOpen, uiFiles, uiPalette, uiPanel, type AndroidUi,
	type BenchPanel, type BottomTab,
} from "./android-ui.ts";
import { isApple } from "./core/commands.ts";
import { inTerminal, isField } from "./focus.ts";
import { settingsMatch } from "./settings-search.ts";
import { sharedCircle } from "./shared-circle.ts";
import {
	ABOUT_LABEL, ADD_FILES_LABEL, APK_RUNS, BOTTOM_TABS, FULL_SCREEN_LABEL, INSTALL_APK_LABEL, KEYS_LABEL, KEYS_ROWS, NEWS_LABEL, NOT_RUNNING, RAIL_NAMES,
	RESET_SIZES_LABEL, RESTART_LABEL, SAVE_PHONE_LABEL, SAVE_RUNNING, SESSION_ENDED, START_WAITS, STILL_STARTING, THEME_CHOICES, circleWords, gettingReady, sharedCircleWords,
	startLabel, themeCommand,
} from "./wasmdroid-text.ts";

/** macOS, iPadOS and iOS name the keys with ⌘, other computers with Ctrl (core/commands.ts isApple). */
export const APPLE = isApple();
/** A key with the platform's modifier, as the page writes it: ⌘S, or Ctrl+S. */
export const modKey = (key: string, apple = APPLE) => `${apple ? "⌘" : "Ctrl+"}${key}`;

/**
 * Where a key is typed: the phone's screen (#fb), a dialog (or the power key's menu), the page (the body, or the stage
 * or the Phones panel off any control), or "field": a field, a control or any other part, whose own key Enter is.
 */
export type KeyFocus = "fb" | "field" | "dialog" | "page";
export type PageKey = "start" | "save" | "commands" | "keys";
type Key = { key: string; meta: boolean; ctrl: boolean };

/** The page's shortcut a key with ⌘ or Ctrl is (either one, on every computer), else null. */
export function shortcutOf(e: Key): Exclude<PageKey, "start"> | null {
	if (!e.meta && !e.ctrl) return null;
	const k = e.key.toLowerCase();
	return k === "s" ? "save" : k === "k" ? "commands" : k === "/" ? "keys" : null;
}

/** What key `e` is to the page, typed at `focus` in `phase`; null: not the page's, it goes on (to a field, a dialog, Android). */
export function pageKey(e: Key, focus: KeyFocus, phase: AndroidUi["phase"]): PageKey | null {
	// A dialog's keys are its own (Dialog.tsx keeps them from the page too).
	if (focus === "dialog") return null;
	const short = shortcutOf(e);
	if (short) return short;
	return e.key === "Enter" && !e.meta && !e.ctrl && focus === "page" && phase === "landing" ? "start" : null;
}

const DIALOGS = "dialog, [role=dialog], [role=alertdialog], [role=menu]";
/** A control whose own key Enter is (the browser presses it); a field is focus.ts isField's. */
const CONTROLS = "button, a[href], summary, [role=button], [role=link], [role=tab], [role=radio], [role=checkbox], [role=switch], [role=menuitem], [role=option]";
/** Where Enter presses Start, besides the body. */
const START_AREAS = "#android-stage, #phones-panel";

/** Where a key event's target is, as pageKey reads it (KeyFocus). */
export function keyFocus(t: EventTarget | null | undefined): KeyFocus {
	const el = t && typeof (t as Element).closest === "function" ? (t as Element) : null;
	if (!el || el.tagName === "BODY" || el.tagName === "HTML") return "page";
	if (el.closest("#fb")) return "fb";
	if (el.closest(DIALOGS)) return "dialog";
	if (isField(el) || inTerminal(el) || el.closest(CONTROLS)) return "field";
	return el.closest(START_AREAS) ? "page" : "field";
}

type KeyEventLike = { key: string; metaKey: boolean; ctrlKey: boolean; isComposing?: boolean; target: EventTarget | null };
/** The page key a key event is now (pageKey at its target, in the page's phase); a key an IME composes is the IME's. */
export const pageKeyOf = (e: KeyEventLike): PageKey | null =>
	e.isComposing ? null : pageKey({ key: e.key, meta: e.metaKey, ctrl: e.ctrlKey }, keyFocus(e.target), androidUi.get().phase);

const PAGE_KEYS: Record<PageKey, () => void> = {
	start: () => runCommand("start"),
	save: () => runCommand("save"),
	commands: () => uiPalette("commands"),
	keys: () => uiPalette("keys"),
};
/** The document's keydown (android.ts): a page key is the page's alone (no Save Page As), and a held one runs once. */
export function pageKeyDown(e: KeyEventLike & { repeat: boolean; preventDefault(): void }): void {
	const k = pageKeyOf(e);
	if (!k) return;
	e.preventDefault();
	if (!e.repeat) PAGE_KEYS[k]();
}
/**
 * The document's keydown in its capture phase (android.ts), before a dialog's own listener stops it: in a dialog, the
 * AI's cards or the power key's menu the page's three shortcuts do nothing, and the browser's (Save Page As) neither.
 * The dialog's own keys go on, the two lists' shortcuts too (listKey).
 */
export function dialogKeyDown(e: KeyEventLike & { preventDefault(): void }): void {
	if (!e.isComposing && keyFocus(e.target) === "dialog" && shortcutOf({ key: e.key, meta: e.metaKey, ctrl: e.ctrlKey })) e.preventDefault();
}
/**
 * A key in one of the two lists (`own`: the list's own shortcut), which keep their keys from the document as every
 * dialog does: a page shortcut closes the list (the focus back where it was), then runs unless it is the list's own.
 * True when it was one.
 */
export function listKey(e: { key: string; metaKey: boolean; ctrlKey: boolean; repeat: boolean; preventDefault(): void }, own: "commands" | "keys", close: () => void): boolean {
	const k = shortcutOf({ key: e.key, meta: e.metaKey, ctrl: e.ctrlKey });
	if (!k) return false;
	e.preventDefault();
	if (e.repeat) return true;
	flushSync(close);
	if (k !== own) PAGE_KEYS[k]();
	return true;
}

/** The actions android.ts keeps: Start's press (#start), Save my phone's (#row-save), Install APK's (#row-apk). */
export type PageAction = "start" | "save" | "apk";
const kept: Partial<Record<PageAction, () => void>> = {};
/** Keeps android.ts's handler of action `a`'s button and gives it back: the button and its command run one function. */
export function pageAction<F extends () => void>(a: PageAction, run: F): F {
	kept[a] = run;
	return run;
}

/**
 * Save my phone from the status bar, ⌘S or the list: Phones opens first, so its name card is in a shown panel. With
 * that card open, the card's own Save (the typed name, as Enter in its field), never a cancel.
 */
function saveMyPhone() {
	flushSync(() => uiPanel("phones"));
	if (androidUi.get().saveName) answerSaveName(true);
	else kept.save?.();
}
/** Files as the rail opens it: the panel, and a read of the six folders and the open one, as Refresh does. */
export function openFiles() {
	uiFiles({ filesOpen: true });
	filesApi()?.refresh();
}
/** Add files (Files' #files-add, its drop area's "choose files"): the picker at once. */
export const chooseFiles = () => document.getElementById("filesinput")?.click();
/** Full screen (This phone's #row-full): #left alone fills the screen, or the page comes back. */
export const toggleFullScreen = () => void (document.fullscreenElement ? document.exitFullscreen() : document.getElementById("left")?.requestFullscreen())?.catch(() => {});
/**
 * Terminal: hides it when it shows. Else it shows, and a shell of the layout's shape starts when none ran yet
 * (termStartNeeded); after an end it shows that end's line and New shell. Both in one flushSync, so the sheet's input
 * takes the focus in the tap (a phone raises its keyboard).
 */
export function toggleTerm() {
	const s = androidUi.get(), { term, layout } = s;
	if (termShown(s)) return hideTerm();
	flushSync(() => {
		showTerm();
		if (termStartNeeded(term, layout)) void termApi()?.open(termShapeFor(layout));
	});
}
/** Shows bottom tab `t`; Terminal as its own press does (a shell starts when none ran). */
export function showTab(t: BottomTab) {
	if (t !== "terminal") return uiBottom(t);
	if (!termShown(androidUi.get())) toggleTerm();
}

type SidePanel = Exclude<BenchPanel, "more">;
export type CommandId =
	| "start" | "save" | "apk" | "files-add" | `panel-${SidePanel}` | `tab-${BottomTab}` | `theme-${ThemePref}` | "reset-sizes" | "full" | "restart" | "keys" | "news"
	| "about";
/** An action of the command list: its name, its keys, whether it takes a press now, and if not, why. */
export type Command = { id: CommandId; label: string; keys?: string; enabled: boolean; why?: string };

/** Why a part that needs the running phone is off (filesOff, debugOff, agentOff, termOff): the first cause that holds. */
function offWhy(s: AndroidUi): string {
	if (s.ended) return SESSION_ENDED;
	if (s.saving) return SAVE_RUNNING;
	if (shareArrives(s)) return START_WAITS;
	return s.phase === "landing" ? NOT_RUNNING : STILL_STARTING;
}
/** Why Start takes no press now, in the words its block shows (StartBlock.tsx); null when it does. */
function startWhy(s: AndroidUi): string | null {
	const shared = sharedCircle(s.receive);
	if (shared) {
		const w = sharedCircleWords(shared);
		return w.sub || w.title;
	}
	if (s.loading || shareArrives(s)) return START_WAITS;
	const c = s.circle;
	if (c.kind === "ready") return null;
	if (c.kind === "downloading") return gettingReady(s.android, c.got, c.total);
	return circleWords(c, new Date()).title || STILL_STARTING;
}

const never = () => false;
/** The rail's panels and the bottom panel's tabs, in their order, each with what turns its control off. */
const SIDE: ReadonlyArray<[SidePanel, (s: AndroidUi) => boolean]> = [["phones", never], ["files", filesOff], ["debug", debugOff], ["ai", agentOff], ["net", never], ["settings", never]];
const TABS: ReadonlyArray<[BottomTab, (s: AndroidUi) => boolean]> = [["logcat", debugOff], ["crashes", debugOff], ["terminal", termOff], ["steps", agentOff], ["transfers", never]];

/**
 * The page's actions now, in order: Start before Android runs; Save my phone, Install APK and Add files once it runs;
 * each panel, each bottom tab and each Theme; Reset panel sizes on a wide page (the phone layout has no handles); Full
 * screen and Restart Android once it runs; the shortcuts list, What's new and About. An action whose control is on the
 * page but takes no press now is listed with why.
 */
export function commandsOf(s: AndroidUi, apple = APPLE): readonly Command[] {
	const phone = s.phase === "phone";
	const list: Command[] = [];
	const add = (id: CommandId, label: string, why: string | null, keys?: string) =>
		void list.push({ id, label, ...(keys ? { keys } : {}), enabled: why === null, ...(why === null ? {} : { why }) });
	const off = (is: boolean) => (is ? offWhy(s) : null);
	const held = s.ended ? SESSION_ENDED : s.saving ? SAVE_RUNNING : null;
	if (!phone) add("start", startLabel(s.android, stageContinues(s), s.tab?.name ?? ""), startWhy(s), "Enter");
	if (phone && s.canSave) add("save", SAVE_PHONE_LABEL, held, modKey("S", apple));
	if (phone) add("apk", INSTALL_APK_LABEL, held ?? (s.apkBusy ? APK_RUNS : null));
	if (phone) add("files-add", ADD_FILES_LABEL, off(filesOff(s)));
	for (const [p, is] of SIDE) add(`panel-${p}`, RAIL_NAMES[p], off(is(s)));
	for (const [t, is] of TABS) add(`tab-${t}`, BOTTOM_TABS[t], off(is(s)));
	for (const [p, name] of Object.entries(THEME_CHOICES) as Array<[ThemePref, string]>) add(`theme-${p}`, themeCommand(name), null);
	if (s.layout === "wide") add("reset-sizes", RESET_SIZES_LABEL, null);
	if (phone) {
		add("full", FULL_SCREEN_LABEL, null);
		add("restart", RESTART_LABEL, null);
	}
	add("keys", KEYS_LABEL, null, modKey("/", apple));
	add("news", NEWS_LABEL, null);
	add("about", ABOUT_LABEL, null);
	return list;
}

/** The actions whose names hold every word of `q` (Settings' search rule, settings-search.ts), in the list's order. */
export const matchCommands = (list: readonly Command[], q: string): readonly Command[] => list.filter((c) => settingsMatch(q, c.label));

/** Each action's run: the function its own control calls (the rail and the tabs open, as their first press does). */
const RUN: Record<CommandId, () => void> = {
	start: () => kept.start?.(),
	save: saveMyPhone,
	apk: () => kept.apk?.(),
	"files-add": chooseFiles,
	"panel-phones": () => uiPanel("phones"),
	"panel-files": openFiles,
	"panel-debug": () => uiDebugOpen(true),
	"panel-ai": () => uiAgentPanel(true),
	"panel-net": () => uiPanel("net"),
	"panel-settings": () => uiPanel("settings"),
	"tab-logcat": () => showTab("logcat"),
	"tab-crashes": () => showTab("crashes"),
	"tab-terminal": () => showTab("terminal"),
	"tab-steps": () => showTab("steps"),
	"tab-transfers": () => showTab("transfers"),
	"theme-auto": () => pageTheme.set("auto"),
	"theme-dark": () => pageTheme.set("dark"),
	"theme-light": () => pageTheme.set("light"),
	"reset-sizes": resetPanelSizes,
	full: toggleFullScreen,
	restart: askRestart,
	keys: () => uiPalette("keys"),
	news: () => openNews(),
	about: () => androidUi.set({ sheet: "about" }),
};

/** Runs action `id` if it takes a press now (commandsOf); one that does not, or no such action, runs nothing. */
export function runCommand(id: string): void {
	const c = commandsOf(androidUi.get()).find((x) => x.id === id);
	if (c?.enabled) RUN[c.id]();
}

/** The shortcuts list's rows: each key as the platform writes it, and what it does. */
export function shortcutRows(apple = APPLE): ReadonlyArray<{ keys: string; what: string }> {
	return [
		{ keys: "Esc", what: KEYS_ROWS.back },
		{ keys: "Enter", what: KEYS_ROWS.start },
		{ keys: modKey("S", apple), what: SAVE_PHONE_LABEL },
		{ keys: modKey("K", apple), what: KEYS_ROWS.commands },
		{ keys: modKey("/", apple), what: KEYS_LABEL },
	];
}
