// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The accept card (AgentBadge.tsx grows into it when an AI joins the person's link): the phone, the AI's name as its
// client gives it (in quotes as its own words, plain text, isolated from the text around it), the two check words
// large with what to compare, what its computer sees while connected, and Accept (the main choice) or Refuse. The phone
// under it is not dimmed: no AI acts yet, and a press on it is the person's own.
import type { Badge, BadgeButton } from "../../agent-badge.ts";
import { useAndroidUi } from "../../android-ui.ts";
import {
	ACCEPT_ADDR, ACCEPT_CALLS, ACCEPT_LABEL, ACCEPT_NET, ACCEPT_REFUSE_NOTE, ACCEPT_WORDS_NOTE, ACCEPT_WORDS_SR, REFUSE_LABEL, cardAndroid,
} from "../../wasmdroid-text.ts";
import { CheckIcon, CloseIcon, GlobeIcon, PhoneIcon, PlaceIcon } from "../icons.tsx";

export function AgentAccept({ b, press }: { b: Badge; press: (x: BadgeButton) => void }) {
	const android = useAndroidUi((s) => s.android);
	const lite = useAndroidUi((s) => s.kind === "lite");
	const w = b.words;
	return (
		<div className="ai-ask ai-accept">
			<p className="ai-which"><PhoneIcon size={15} /><b>{b.which}</b><span>{cardAndroid(android, lite)}</span></p>
			{b.quote && <p className="ai-who" id="ai-who">{ACCEPT_CALLS} <q className="ai-own"><bdi>{b.quote}</bdi></q></p>}
			{w && <p className="ai-words" id="ai-words"><span className="sr-only">{ACCEPT_WORDS_SR}</span><span>{w[0]}</span><i aria-hidden="true">·</i><span>{w[1]}</span></p>}
			<p className="ai-words-note" id="ai-words-note">{ACCEPT_WORDS_NOTE}</p>
			<ul className="ai-notes">
				<li><GlobeIcon size={14} /><span>{ACCEPT_NET}</span></li>
				<li><PlaceIcon size={14} /><span>{ACCEPT_ADDR}</span></li>
			</ul>
			<div className="ai-choices ai-yesno">
				<button type="button" className="ai-choice" data-main onClick={() => press("accept")}><b><CheckIcon size={16} />{ACCEPT_LABEL}</b></button>
				<button type="button" className="ai-choice" onClick={() => press("refuse")}><b><CloseIcon size={16} />{REFUSE_LABEL}</b></button>
			</div>
			<p className="ai-refuse-note">{ACCEPT_REFUSE_NOTE}</p>
		</div>
	);
}
