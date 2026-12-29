// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The accept card's body (AgentBadge.tsx draws the card when an AI joins the person's link): the phone, the AI's name
// as its client gives it (in quotes as its own words, plain text, isolated from the text around it), the two check
// words large with what to compare, what its computer sees while connected, and Accept (the main choice) or Refuse.
// The phone under it is not dimmed: no AI acts yet, and a press on it is the person's own.
import type { Badge, BadgeButton } from "../../agent-badge.ts";
import { useAndroidUi } from "../../android-ui.ts";
import {
	ACCEPT_ADDR, ACCEPT_CALLS, ACCEPT_LABEL, ACCEPT_NET, ACCEPT_REFUSE_NOTE, ACCEPT_WORDS_NOTE, ACCEPT_WORDS_SR, REFUSE_LABEL, cardAndroid,
} from "../../wasmdroid-text.ts";

export function AgentAccept({ b, press }: { b: Badge; press: (x: BadgeButton) => void }) {
	const android = useAndroidUi((s) => s.android);
	const lite = useAndroidUi((s) => s.kind === "lite");
	const w = b.words;
	return (
		<>
			<p className="ai-which"><b>{b.which}</b><span>{cardAndroid(android, lite)}</span></p>
			{b.quote && <p className="ai-who" id="ai-who">{ACCEPT_CALLS} <q className="ai-own"><bdi>{b.quote}</bdi></q></p>}
			{w && <p className="ai-words" id="ai-words"><span className="sr-only">{ACCEPT_WORDS_SR}</span><span>{w[0]}</span><i aria-hidden="true">·</i><span>{w[1]}</span></p>}
			<p className="ai-note" id="ai-words-note">{ACCEPT_WORDS_NOTE}</p>
			<p className="ai-note">{ACCEPT_NET} {ACCEPT_ADDR}</p>
			<div className="ai-btns">
				<button type="button" className="b-btn primary ai-choice" data-main onClick={() => press("accept")}>{ACCEPT_LABEL}</button>
				<button type="button" className="b-btn ai-choice" onClick={() => press("refuse")}>{REFUSE_LABEL}</button>
			</div>
			<p className="ai-note">{ACCEPT_REFUSE_NOTE}</p>
		</>
	);
}
