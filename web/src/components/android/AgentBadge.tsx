// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The badge over the stage (.ai-top in #left, so Full screen shows it too): what the AI does now (agent-badge.ts
// badgeOf), in the stage's top edge beside the phone's name on a stage of 928 px or more, else under it (Phone.tsx sets
// the band); Stop is always its last button, at the same place. It grows into the hand-over card (AgentAsk.tsx) and
// the accept card (AgentAccept.tsx), which start outside the phone's screen, take the focus (not a button: Enter on the
// card chooses nothing) and give it to the phone after a choice. Its words open the AI panel, except on a card, in
// full screen and before the phone runs. The steps are read politely, a card at once. On a stacked page whose stage
// scrolled away it floats at the window's top (.ai-float in #android), so Stop never scrolls away.
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { createPortal, flushSync } from "react-dom";
import {
	badgeFloats, badgeOf, badgeStrip, cardDescribedBy, cardKey, cardLeaves, cardTakesFocus, focusAfter, leaveFull, panelFocus, type Badge, type BadgeButton,
	type BadgeRow,
} from "../../agent-badge.ts";
import { FLOAT_TOP } from "../../android-layout.ts";
import { agentApi, agentLinkApi, agentOf, agentStop, shareArrives, uiAgentPanel, useAndroidUi } from "../../android-ui.ts";
import {
	AI_GO_ON, ASK_KINDS, BADGE_BACK, BADGE_DISMISS, BADGE_LABEL, BADGE_RESUME, BADGE_SHOW_SWITCH, BADGE_STOP, BADGE_TIP,
} from "../../wasmdroid-text.ts";
import {
	BotIcon, CaptchaIcon, CardIcon, CheckIcon, ClockIcon, CloseIcon, DiskIcon, DotsIcon, EyeOffIcon, HandIcon, HashIcon, LinkIcon, LockIcon, PauseIcon, PersonIcon,
	StopFillIcon, SwapIcon, UnlinkIcon,
} from "../icons.tsx";
import { AgentAccept } from "./AgentAccept.tsx";
import { AgentAsk } from "./AgentAsk.tsx";

/** The badge for the tab's phone, and whether the stage keeps its strip (Phone.tsx). */
export function useBadge(): { b: Badge | null; strip: boolean } {
	const a = useAndroidUi((s) => agentOf(s));
	const name = useAndroidUi((s) => s.tab?.name ?? "");
	const hidden = useAndroidUi((s) => s.ended);
	const viewer = useAndroidUi(shareArrives);
	return { b: badgeOf(a, { name, hidden, viewer }), strip: badgeStrip(a, { hidden, viewer }) };
}

/** Each row's icon: its shape says the state, its tone only repeats it. */
const ROW_ICON: Record<BadgeRow, typeof BotIcon> = {
	linkon: LinkIcon, accept: LinkIcon, connecting: SwapIcon, lost: UnlinkIcon, driving: BotIcon, connected: BotIcon, paused: PauseIcon, asks: HandIcon,
	turn: PersonIcon, stopped: StopFillIcon, saving: DiskIcon, tabwait: ClockIcon,
};
export const KIND_ICON = { password: LockIcon, code: HashIcon, payment: CardIcon, captcha: CaptchaIcon, confirm: CheckIcon, other: DotsIcon } as const;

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
	}, [floatIn]);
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
	const Icon = ROW_ICON[b.row];
	const Kind = b.kind ? KIND_ICON[b.kind] : null;
	const line = <><b>{b.head}</b>{b.text.slice(b.head.length)}</>;
	const words = (
		<>
			<span className="ai-ico"><Icon size={16} /></span>
			<span className="ai-text" aria-live={b.card ? undefined : "polite"}>
				{b.row === "turn" ? <span className="ai-turn">{line}</span> : line}
				{b.note && <small><EyeOffIcon size={12} />{b.note}</small>}
			</span>
			{Kind && b.kind && <span className="ai-kind"><Kind size={12} />{ASK_KINDS[b.kind]}</span>}
		</>
	);
	const titleId = b.card === "ask" ? "ai-ask-title" : b.card === "accept" ? "ai-acc-title" : undefined;
	const say = b.card || full || !running
		? <span className="ai-say" id={titleId}>{words}</span>
		: <button type="button" className="ai-say" title={BADGE_TIP} onClick={openPanel}>{words}</button>;
	const acts = b.buttons.filter((x) => x !== "mine" && x !== "ai" && x !== "accept" && x !== "refuse");
	const section = (
		<section ref={bar} className="ai-bar" data-state={b.row} role={b.card ? "alertdialog" : undefined} aria-label={b.card ? undefined : BADGE_LABEL}
			aria-labelledby={titleId} aria-describedby={cardDescribedBy(b)} aria-live={b.card ? "assertive" : undefined} tabIndex={b.card ? -1 : undefined} onKeyDown={key}
			onFocus={() => void (inCard.current = !!b.card)} onBlur={(e) => void (inCard.current = !!b.card && !!bar.current?.contains(e.relatedTarget as Node | null))}>
			<div className="ai-row">
				{say}
				{acts.length > 0 && (
					<span className="ai-acts">
						{acts.map((x) => <Act key={x} x={x} press={press} />)}
					</span>
				)}
			</div>
			{b.card === "ask" && <AgentAsk b={b} press={press} />}
			{b.card === "accept" && <AgentAccept b={b} press={press} />}
		</section>
	);
	return (
		<>
			<div className="ai-top"><i className="ai-mark" ref={mark} aria-hidden="true" />{!floatIn && section}</div>
			{floatIn && createPortal(<div className="ai-float">{section}</div>, floatIn)}
		</>
	);
}

/** One of the row's buttons: Stop in the warning's red, the next step (Resume AI, Hand back, Let the AI go on) filled, the cross quiet. */
function Act({ x, press }: { x: BadgeButton; press: (x: BadgeButton) => void }) {
	const go = () => press(x);
	switch (x) {
		case "stop": return <button type="button" className="ai-act ai-stop" onClick={go}><StopFillIcon size={14} />{BADGE_STOP}</button>;
		case "resume": return <button type="button" className="ai-act ai-go" onClick={go}>{BADGE_RESUME}</button>;
		case "back": return <button type="button" className="ai-act ai-go" onClick={go}>{BADGE_BACK}</button>;
		case "go_on": return <button type="button" className="ai-act ai-go" onClick={go}>{AI_GO_ON}</button>;
		case "show_switch": return <button type="button" className="ai-act" onClick={go}>{BADGE_SHOW_SWITCH}</button>;
		case "dismiss": return <button type="button" className="ai-act ai-x" aria-label={BADGE_DISMISS} onClick={go}><CloseIcon size={15} /></button>;
		default: return null;
	}
}
