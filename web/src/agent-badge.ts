// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// What the badge over the stage shows (AgentBadge.tsx) for a phone's AI state: its row, its LED, its buttons (Stop
// always the last), the hand-over card or the accept card, the ring and the dim; whether the stage keeps the badge's
// strip; whether the accept card is the phone layout's sheet; the status bar's AI part; the tab's title; where a card's
// keys and the focus go; and how long a tap's mark shows. Pure, no DOM.
import { whoOf } from "./agent-wire.ts";
import { plain } from "./android-agent.ts";
import { REASON_CHARS, STEP_CHARS, agentDot, agentOf, agentTile, shareArrives, type AgentUi, type AndroidUi, type AskKind } from "./android-ui.ts";
import type { AndroidVersion } from "./android-versions.ts";
import { BADGE_AI, BADGE_ROWS, BADGE_TURN_NOTE, badgeStep, tabTitle } from "./wasmdroid-text.ts";

export type BadgeButton = "stop" | "resume" | "mine" | "ai" | "back" | "go_on" | "show_switch" | "dismiss" | "accept" | "refuse";
/** The row's look (its icon and tone): one per state of the badge. */
export type BadgeRow = "linkon" | "accept" | "connecting" | "lost" | "driving" | "connected" | "paused" | "asks" | "turn" | "stopped" | "saving" | "tabwait";
export interface Badge {
	row: BadgeRow;
	/** The bold start of `text`. */
	head: string;
	/** The whole row, one line of plain text. */
	text: string;
	/** The AI's own words, shown in quotes as plain text: the ask's reason, or the AI's name on the accept card. */
	quote: string | null;
	/** The accept card's two check words. */
	words: readonly [string, string] | null;
	/** The ask's kind (the hand-over card). */
	kind: AskKind | null;
	/** A second line under the row. */
	note: string | null;
	/** The phone's name on a card's first line. */
	which: string | null;
	buttons: readonly BadgeButton[];
	card: "ask" | "accept" | null;
	ring: boolean;
	dim: boolean;
	/** The state's LED, the rail's dot's (agentDot): blue while the AI acts, amber while it needs you or lost its link. */
	led: "ai" | "warn" | null;
}
export interface BadgeOpts {
	/** The tab's phone's name. */
	name: string;
	/** No phone shows on the stage: its session ended. */
	hidden: boolean;
	/** A shared phone arrives in this tab. */
	viewer: boolean;
}

/** The states in which an accepted AI holds the phone. */
const HOLDS: ReadonlySet<AgentUi["state"]> = new Set(["accepted", "driving", "paused", "asking", "person"]);
/** The AI's name on the accept card: at most this many characters. */
export const NAME_CHARS = 40;

const row = (r: BadgeRow, [head, rest]: readonly [string, string], buttons: readonly BadgeButton[], more: Partial<Badge> = {}): Badge => ({
	row: r, head, text: `${head}${rest}`.trim(), quote: null, words: null, kind: null, note: null, which: null, buttons, card: null, ring: false, dim: false, led: null, ...more,
});

/**
 * The badge for AI state `a`, or null when nothing shows (the mode off and no AI on a person's phone, the session
 * ended, a share arriving). The person's part comes first (an ask, the person's turn, a pause), then a save, Stop,
 * the AI's hold (a lost connection, driving) and on a person's phone the link's own states; a phone the AI opened says
 * what its tab waits for (AgentUi.note) until its AI connects.
 */
export function badgeOf(a: AgentUi, o: BadgeOpts): Badge | null {
	const b = rowOf(a, o);
	return b && { ...b, led: agentDot(agentTile(a)) };
}

/** badgeOf's badge before its LED. */
function rowOf(a: AgentUi, o: BadgeOpts): Badge | null {
	if (o.hidden || o.viewer) return null;
	const l = a.link?.on ? a.link.state : null;
	const ask = a.ask;
	if (a.state === "asking" && ask) {
		return row("asks", BADGE_ROWS.asks, ["mine", "ai", "stop"], { quote: plain(ask.reason, REASON_CHARS), kind: ask.kind, which: o.name, card: "ask", dim: true });
	}
	if (a.state === "person" && ask) {
		const [head] = BADGE_ROWS.turn;
		return { ...row("turn", [head, ""], ["back"]), text: `${head} ${plain(ask.reason, REASON_CHARS)}`, note: BADGE_TURN_NOTE };
	}
	if (a.state === "paused") return row("paused", BADGE_ROWS.paused, ["resume", "stop"]);
	if (a.state === "saving") return row("saving", BADGE_ROWS.saving, ["stop"]);
	if (a.state === "stopped") {
		if (a.by === "agent") return row("stopped", BADGE_ROWS.stopped, ["go_on"]);
		// A person's Stop turned the link off; the row stays until the mode goes on again or its cross.
		if (!l) return row("stopped", BADGE_ROWS.stoppedOff, ["show_switch", "dismiss"]);
	}
	if (HOLDS.has(a.state)) {
		if (l === "lost") return row("lost", BADGE_ROWS.lost, ["stop"]);
		const step = a.state === "driving" && a.step ? plain(a.step, STEP_CHARS) : "";
		if (step) return { ...row("driving", [BADGE_AI, ""], ["stop"], { ring: true }), text: badgeStep(step) };
		return row("connected", BADGE_ROWS.connected, ["stop"], { ring: a.state === "driving" });
	}
	if (a.by === "agent") {
		if (a.note) return { ...row("tabwait", BADGE_ROWS.opened, []), text: `${BADGE_ROWS.opened[0]} ${plain(a.note, REASON_CHARS)}` };
		if (l === "lost") return row("lost", BADGE_ROWS.lost, ["stop"]);
		// Its AI connects by itself: nothing runs yet, so there is no Stop.
		if (l === "waiting" || l === "connecting" || l === "connected") return row("connecting", BADGE_ROWS.connecting, []);
		return null;
	}
	switch (l) {
		case "asking": {
			const w = a.link?.words ?? null;
			return row("accept", BADGE_ROWS.accept, ["accept", "refuse"], { quote: whoOf(a.link?.who ?? null), words: w, which: o.name, card: "accept" });
		}
		case "connecting":
			return row("connecting", BADGE_ROWS.connecting, ["stop"]);
		case "lost":
			return row("lost", BADGE_ROWS.lost, ["stop"]);
		case "connected":
			return row("connected", BADGE_ROWS.connected, ["stop"]);
		case "waiting": case "no_path": case "old": case "ended":
			// The link stays on: after no path, an older program, Refuse or the AI leaving, it waits for an AI again.
			return row("linkon", BADGE_ROWS.linkOn, []);
		default:
			return null;
	}
}

/**
 * The status bar's AI part: "driving" (on blue) while the AI acts, as long as the ring shows; "turn" (in grey) while it
 * waits for the person: paused by a touch, the hand-over card, the person's turn. Else none.
 */
export function statusAi(b: Badge | null): "driving" | "turn" | null {
	if (!b) return null;
	if (b.ring) return "driving";
	return b.row === "paused" || b.row === "asks" || b.row === "turn" ? "turn" : null;
}

/** A tap's mark on the phone shows this long (AgentBadge.tsx TapMark). */
export const TAP_MARK_MS = 600;
/** The mark that shows: the tap's place (agent-act.ts onTap) and its number, which a new tap's mark changes. */
export interface TapMarkAt { x: number; y: number; n: number }
/**
 * Each tap shows one mark: the newest tap's, from its press for TAP_MARK_MS (`show` gets it, then null). stop() ends
 * the one that shows without a call.
 */
export function tapMarker(show: (m: TapMarkAt | null) => void): { tap(p: { x: number; y: number }): void; stop(): void } {
	let n = 0, timer: ReturnType<typeof setTimeout> | undefined;
	return {
		tap(p) {
			clearTimeout(timer);
			show({ x: p.x, y: p.y, n: ++n });
			timer = setTimeout(() => show(null), TAP_MARK_MS);
		},
		stop: () => clearTimeout(timer),
	};
}

/**
 * The stage keeps the badge's strip, so the phone does not move between the badge's states: on a person's phone from
 * the mode on until off and while its state is stopped, on a phone the AI opened always.
 */
export function badgeStrip(a: AgentUi, o: Pick<BadgeOpts, "hidden" | "viewer">): boolean {
	if (o.hidden || o.viewer) return false;
	return a.by === "agent" || !!a.link?.on || a.state === "stopped";
}

/** The accept card is the phone layout's one sheet (Page.tsx data-accept); the tab bar lights AI and ignores presses. */
export const acceptSheet = (s: AndroidUi): boolean =>
	s.layout === "stack" && badgeOf(agentOf(s), { name: s.tab?.name ?? "", hidden: s.ended, viewer: shareArrives(s) })?.card === "accept";

/**
 * The tab's title: "The AI needs you · <name>" while the hand-over card is up, "An AI wants to use this phone · <name>"
 * while the accept card is, else the phone's own, with " · AI" on a phone the AI opened.
 */
export function agentTitle(name: string, v: AndroidVersion, a: AgentUi): string {
	if (a.state === "asking" && a.ask) return `${BADGE_ROWS.asks[0]} · ${name}`;
	if (a.by === "person" && a.link?.on && a.link.state === "asking" && !HOLDS.has(a.state)) return `${BADGE_ROWS.accept[0]} · ${name}`;
	return a.by === "agent" ? `${tabTitle(name, v)} · AI` : tabTitle(name, v);
}

/** A key on a card: Enter or Space on the card itself chooses nothing (the card has the focus, not a choice); on a button it presses it. */
export function cardKey(key: string, onButton: boolean): "nothing" | "press" {
	return !onButton && (key === "Enter" || key === " ") ? "nothing" : "press";
}

/** A card that comes up takes the focus: only when it was not up before. */
export const cardTakesFocus = (was: Badge["card"], now: Badge["card"]): boolean => now !== null && now !== was;
/** A card that goes by itself (no choice: the AI left, its time passed, the ask's wait ended) with the focus in it: the phone takes it. */
export const cardLeaves = (was: Badge["card"], now: Badge["card"], focused: boolean): boolean => was !== null && now === null && focused;
/** A card's description: the parts it shows (the accept card's name only when the AI gave one). */
export function cardDescribedBy(b: Badge): string | undefined {
	if (b.card === "ask") return "ai-ask-reason";
	if (b.card !== "accept") return undefined;
	return [b.quote !== null && "ai-who", b.words !== null && "ai-words", "ai-words-note"].filter(Boolean).join(" ");
}

/**
 * Where the focus goes after a press: to the phone after a card's choice, Hand back or the cross (the badge goes); to
 * the panel's switch after Show the switch; else it stays in the badge.
 */
export function focusAfter(b: BadgeButton): "phone" | "switch" | "badge" {
	switch (b) {
		case "accept": case "refuse": case "mine": case "ai": case "back": case "dismiss":
			return "phone";
		case "show_switch":
			return "switch";
		default:
			return "badge";
	}
}

/** On a stacked page, outside full screen, the badge floats at the window's top while its place on the stage is above the view. */
export const badgeFloats = (o: { stack: boolean; full: boolean; above: boolean }): boolean => o.stack && !o.full && o.above;

/**
 * Show the switch in full screen: full screen ends first, as the panel is outside the stage (`d`: the document), which
 * is inert until then; settles once it has.
 */
export function leaveFull(d: { readonly fullscreenElement: unknown; exitFullscreen(): Promise<void> }): Promise<void> {
	return d.fullscreenElement ? d.exitFullscreen().catch(() => {}) : Promise.resolve();
}

/** What Show the switch focuses in the panel: its switch, else (off limits) its Close; Close comes first in the page. */
export function panelFocus<E>(panel: { querySelector(sel: string): E | null } | null): E | null {
	return panel?.querySelector(".ai-switch:not(:disabled)") ?? panel?.querySelector(".ai-close") ?? null;
}
