// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The hand-over card's body (AgentBadge.tsx draws the card while the AI asks for the person, ask_person): the phone it
// is about, the ask's kind, the AI's reason in quotes as its own words (plain text), and three buttons: I'll do it (the
// person's turn, the main one), Let the AI type it / do it, and Stop; what the first two mean under them. A press on
// the phone under it is I'll do it (android.ts gives it to the session's personInput).
import type { Badge, BadgeButton } from "../../agent-badge.ts";
import { useAndroidUi } from "../../android-ui.ts";
import { ASK_KINDS, ASK_MINE, ASK_MINE_NOTE, BADGE_STOP, askLet, askLetNote, cardAndroid } from "../../wasmdroid-text.ts";
import { CaptchaIcon, CardIcon, CheckIcon, DotsIcon, HashIcon, LockIcon, StopFillIcon } from "../icons.tsx";

const KIND_ICON = { password: LockIcon, code: HashIcon, payment: CardIcon, captcha: CaptchaIcon, confirm: CheckIcon, other: DotsIcon } as const;

export function AgentAsk({ b, press }: { b: Badge; press: (x: BadgeButton) => void }) {
	const android = useAndroidUi((s) => s.android);
	const lite = useAndroidUi((s) => s.kind === "lite");
	const kind = b.kind ?? "other";
	const Kind = KIND_ICON[kind];
	return (
		<>
			<p className="ai-which"><b>{b.which}</b><span>{cardAndroid(android, lite)}</span></p>
			<p className="ai-kind"><Kind size={11} />{ASK_KINDS[kind]}</p>
			<p className="ai-reason" id="ai-ask-reason"><bdi>{b.quote}</bdi></p>
			<div className="ai-btns ai-btns3">
				<button type="button" className="b-btn primary ai-choice" data-main onClick={() => press("mine")}>{ASK_MINE}</button>
				<button type="button" className="b-btn ai-choice" onClick={() => press("ai")}>{askLet(kind)}</button>
				<button type="button" className="b-btn ai-stop" onClick={() => press("stop")}><StopFillIcon size={11} />{BADGE_STOP}</button>
			</div>
			<p className="ai-note"><b>{ASK_MINE}:</b> {ASK_MINE_NOTE}</p>
			<p className="ai-note"><b>{askLet(kind)}:</b> {askLetNote(kind)}</p>
		</>
	);
}
