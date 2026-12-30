// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The AI's strip over the stage (.ai-top in #left, so Full screen shows it too), in the stage's top edge beside the
// phone's name on a stage of 928 px or more, else under it (Phone.tsx sets the band). While the AI is linked it is a
// pill (agent-badge.ts badgeOf): the state's LED, what the AI does now, and its buttons, Stop always the last, at the
// same place. A question is a card of its own in the pill's place: the hand-over card (AgentAsk.tsx) and the accept
// card (AgentAccept.tsx), which start outside the phone's screen, take the focus (not a button: Enter on the card
// chooses nothing) and give it to the phone after a choice. The pill's words open the AI panel, except in full screen
// and before the phone runs. The steps are read politely, a card at once. On a stacked page whose stage scrolled away
// it floats at the window's top (.ai-float in #android), so Stop never scrolls away. In the phone layout the accept
// card is a sheet (.ai-sheet in #android, the page's grid: Sheet.tsx) over the tab bar. TapMark marks each tap of the
// AI on the screen.
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { createPortal, flushSync } from "react-dom";
import { onTap } from "../../agent-act.ts";
import {
	badgeFloats, badgeOf, badgeStrip, cardDescribedBy, cardKey, cardLeaves, cardTakesFocus, focusAfter, leaveFull, panelFocus, tapMarker, type Badge, type BadgeButton,
	type TapMarkAt,
} from "../../agent-badge.ts";
import { FLOAT_TOP } from "../../android-layout.ts";
import { agentApi, agentLinkApi, agentOf, agentStop, shareArrives, uiAgentPanel, useAndroidUi } from "../../android-ui.ts";
import { AI_GO_ON, BADGE_BACK, BADGE_DISMISS, BADGE_LABEL, BADGE_RESUME, BADGE_SHOW_SWITCH, BADGE_STOP, BADGE_TIP } from "../../wasmdroid-text.ts";
import { CloseIcon, EyeOffIcon, StopFillIcon } from "../icons.tsx";
import { AgentAccept } from "./AgentAccept.tsx";
import { AgentAsk } from "./AgentAsk.tsx";
import { SheetGrab } from "./Sheet.tsx";

/** The badge for the tab's phone, and whether the stage keeps its strip (Phone.tsx). */
export function useBadge(): { b: Badge | null; strip: boolean } {
	const a = useAndroidUi((s) => agentOf(s));
	const name = useAndroidUi((s) => s.tab?.name ?? "");
	const hidden = useAndroidUi((s) => s.ended);
	const viewer = useAndroidUi(shareArrives);
	return { b: badgeOf(a, { name, hidden, viewer }), strip: badgeStrip(a, { hidden, viewer }) };
}

/** Full screen is on (#left fills the screen). */
function useFull(): boolean {
	const [full, setFull] = useState(() => !!document.fullscreenElement);
	useEffect(() => {
		const f = () => setFull(!!document.fullscreenElement);
		document.addEventListener("fullscreenchange", f);
		return () => document.removeEventListener("fullscreenchange", f);
	}, []);
	return full;
}

/** Opens the AI panel, its switch (or on a phone the AI opened, its Close) taking the focus once full screen has ended. */
function openPanel() {
	const left = leaveFull(document);
	flushSync(() => uiAgentPanel(true));
	void left.then(() => panelFocus<HTMLElement>(document.getElementById("ai-panel"))?.focus({ preventScroll: true }));
}

/** Where the focus is in the badge `el`: -1 on the card itself, else its button's place; null outside it. */
function focusAt(el: HTMLElement | null): number | null {
	const a = document.activeElement;
	if (!el || !a || !el.contains(a)) return null;
	return a === el ? -1 : [...el.querySelectorAll("button")].indexOf(a as HTMLButtonElement);
}

/** A press of the badge's or a card's button: the session's or the link's, then the focus where focusAfter says. */
function pressOf(refocus: { current: boolean }) {
	return (x: BadgeButton) => {
		switch (x) {
			case "stop": agentStop(); break;
			case "resume": agentApi()?.resume(); break;
			case "mine": agentApi()?.choose("person"); break;
			case "ai": agentApi()?.choose("ai"); break;
			case "back": agentApi()?.handBack(); break;
			// After Stop: Let the AI go on while it still holds the phone; the cross takes the row away.
			case "go_on": case "dismiss": agentApi()?.goOn(); break;
			case "show_switch": openPanel(); break;
			case "accept": agentLinkApi()?.accept(); break;
			case "refuse": agentLinkApi()?.refuse(); break;
		}
		const to = focusAfter(x);
		if (to === "phone") document.getElementById("fb")?.focus({ preventScroll: true });
		else if (to === "badge") refocus.current = true;
	};
}

export function AgentBadge() {
	const { b } = useBadge();
	const running = useAndroidUi((s) => s.phase === "phone" && s.runningSince !== null);
	const full = useFull();
	const stack = useAndroidUi((s) => s.layout === "stack");
	const bar = useRef<HTMLElement>(null);
	const mark = useRef<HTMLElement>(null);
	const was = useRef<Badge["card"]>(null);
	// The float: #android while the badge's place on a stacked page's stage is above the view (a mark there, watched
	// against the window's top less FLOAT_TOP), else null; the focus in the badge goes with it (moved: where it was).
	const [floatIn, setFloatIn] = useState<HTMLElement | null>(null);
	const floatNow = useRef<HTMLElement | null>(null);
	const moved = useRef<number | null>(null);
	const shown = b !== null;
	// The phone layout's accept card is a sheet in #android, decided as it draws (no frame in two places at once).
	const sheet = stack && !full && b?.card === "accept";
	const sheetHost = sheet ? document.getElementById("android") : null;
	const where = sheetHost ? "sheet" : floatIn ? "float" : "top";
	const whereWas = useRef(where);
	if (whereWas.current !== where) {
		moved.current = focusAt(bar.current);
		whereWas.current = where;
	}
	useEffect(() => {
		const place = (to: HTMLElement | null) => {
			if (to === floatNow.current) return;
			moved.current = focusAt(bar.current);
			floatNow.current = to;
			setFloatIn(to);
		};
		const el = mark.current;
		if (!el || !stack || full) return place(null);
		const host = el.closest<HTMLElement>("#android");
		const io = new IntersectionObserver(([e]) => {
			if (e) place(badgeFloats({ stack, full, above: !e.isIntersecting && e.boundingClientRect.top < (e.rootBounds?.top ?? FLOAT_TOP) }) ? host : null);
		}, { rootMargin: `-${FLOAT_TOP}px 0px 0px 0px` });
		io.observe(el);
		return () => io.disconnect();
	}, [stack, full, shown]);
	useLayoutEffect(() => {
		const at = moved.current;
		moved.current = null;
		if (at === null || !bar.current) return;
		(at < 0 ? bar.current : bar.current.querySelectorAll<HTMLElement>("button")[at])?.focus({ preventScroll: true });
	}, [where]);
	// After a press that keeps the badge, the focus goes back into it (its first button, or the card).
	const refocus = useRef(false);
	// The focus is in a card (the card or a choice): a card that goes by itself gives it to the phone.
	const inCard = useRef(false);
	useEffect(() => {
		const card = b?.card ?? null;
		if (cardTakesFocus(was.current, card)) bar.current?.focus({ preventScroll: true });
		else if (!refocus.current && cardLeaves(was.current, card, inCard.current)) document.getElementById("fb")?.focus({ preventScroll: true });
		else if (refocus.current && bar.current && !bar.current.contains(document.activeElement)) {
			(b?.card ? bar.current : bar.current.querySelector<HTMLElement>(".ai-act") ?? bar.current.querySelector<HTMLElement>("button"))?.focus({ preventScroll: true });
		}
		refocus.current = false;
		if (!card) inCard.current = false;
		was.current = card;
	});
	if (!b) return null;
	const press = pressOf(refocus);
	const key = (e: KeyboardEvent<HTMLElement>) => {
		if (!b.card) return;
		const onButton = e.target !== e.currentTarget && !!(e.target as Element).closest("button");
		if (cardKey(e.key, onButton) === "nothing") e.preventDefault();
	};
	const led = b.led && <i className={`b-led ${b.led}`} aria-hidden="true" />;
	const line = <><b>{b.head}</b>{b.text.slice(b.head.length)}</>;
	const words = (
		<>
			{led}
			<span className="ai-text" aria-live="polite">
				{b.row === "turn" ? <span className="ai-turn">{line}</span> : line}
				{b.note && <small><EyeOffIcon size={11} />{b.note}</small>}
			</span>
		</>
	);
	const titleId = b.card === "ask" ? "ai-ask-title" : b.card === "accept" ? "ai-acc-title" : undefined;
	const say = full || !running
		? <span className="ai-say">{words}</span>
		: <button type="button" className="ai-say" title={BADGE_TIP} onClick={openPanel}>{words}</button>;
	const section = (
		<section ref={bar} className={b.card ? "ai-bar ai-card" : "ai-bar ai-pill"} data-state={b.row} role={b.card ? "alertdialog" : undefined} aria-label={b.card ? undefined : BADGE_LABEL}
			aria-labelledby={titleId} aria-describedby={cardDescribedBy(b)} aria-live={b.card ? "assertive" : undefined} tabIndex={b.card ? -1 : undefined} onKeyDown={key}
			onFocus={() => void (inCard.current = !!b.card)} onBlur={(e) => void (inCard.current = !!b.card && !!bar.current?.contains(e.relatedTarget as Node | null))}>
			{b.card ? (
				<>
					<h2 className="ai-card-head" id={titleId}>{led}{b.text}</h2>
					{b.card === "ask" && <AgentAsk b={b} press={press} />}
					{b.card === "accept" && <AgentAccept b={b} press={press} />}
				</>
			) : (
				<>
					{say}
					{b.buttons.length > 0 && <span className="ai-acts">{b.buttons.map((x) => <Act key={x} x={x} press={press} />)}</span>}
				</>
			)}
		</section>
	);
	return (
		<>
			<div className="ai-top"><i className="ai-mark" ref={mark} aria-hidden="true" />{where === "top" && section}</div>
			{floatIn && where === "float" && createPortal(<div className="ai-float">{section}</div>, floatIn)}
			{sheetHost && createPortal(<div className="ai-sheet b-sheet"><SheetGrab />{section}</div>, sheetHost)}
		</>
	);
}

/** One of the pill's buttons, small pills: Stop the dark one, the next step (Resume AI, Hand back, Let the AI go on) and Show the switch light, the cross quiet. */
function Act({ x, press }: { x: BadgeButton; press: (x: BadgeButton) => void }) {
	const go = () => press(x);
	switch (x) {
		case "stop": return <button type="button" className="ai-act ai-stop" onClick={go}><StopFillIcon size={9} />{BADGE_STOP}</button>;
		case "resume": return <button type="button" className="ai-act ai-go" onClick={go}>{BADGE_RESUME}</button>;
		case "back": return <button type="button" className="ai-act ai-go" onClick={go}>{BADGE_BACK}</button>;
		case "go_on": return <button type="button" className="ai-act ai-go" onClick={go}>{AI_GO_ON}</button>;
		case "show_switch": return <button type="button" className="ai-act" onClick={go}>{BADGE_SHOW_SWITCH}</button>;
		case "dismiss": return <button type="button" className="ai-act ai-x" aria-label={BADGE_DISMISS} onClick={go}><CloseIcon size={12} /></button>;
		default: return null;
	}
}

/** The AI's tap on the screen (in .android-screen): one mark at its place (left and top as shares) for TAP_MARK_MS. */
export function TapMark() {
	const [m, setM] = useState<TapMarkAt | null>(null);
	useEffect(() => {
		const mark = tapMarker(setM);
		const off = onTap(mark.tap);
		return () => {
			off();
			mark.stop();
		};
	}, []);
	return m && <i key={m.n} className="ai-tap" style={{ left: `${m.x * 100}%`, top: `${m.y * 100}%` }} aria-hidden="true" />;
}
