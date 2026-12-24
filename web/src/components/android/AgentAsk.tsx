// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The hand-over card (AgentBadge.tsx grows into it while the AI asks for the person, ask_person): the phone it is
// about, the AI's reason in quotes as its own words (plain text), and the two choices: I'll do it (the person's turn,
// the main one) or Let the AI type it / do it, each with what it means. Stop stays on the badge's row above it; a press
// on the phone under it is I'll do it (android.ts gives it to the session's personInput).
import type { Badge, BadgeButton } from "../../agent-badge.ts";
import { useAndroidUi } from "../../android-ui.ts";
import { ASK_MINE, ASK_MINE_NOTE, askLet, askLetNote, cardAndroid } from "../../wasmdroid-text.ts";
import { BotIcon, PersonIcon, PhoneIcon } from "../icons.tsx";

export function AgentAsk({ b, press }: { b: Badge; press: (x: BadgeButton) => void }) {
	const android = useAndroidUi((s) => s.android);
	const lite = useAndroidUi((s) => s.kind === "lite");
	const kind = b.kind ?? "other";
	return (
		<div className="ai-ask">
			<p className="ai-which"><PhoneIcon size={15} /><b>{b.which}</b><span>{cardAndroid(android, lite)}</span></p>
			<p className="ai-reason" id="ai-ask-reason"><bdi>{b.quote}</bdi></p>
			<div className="ai-choices">
				<button type="button" className="ai-choice" data-main onClick={() => press("mine")}><b><PersonIcon size={16} />{ASK_MINE}</b><span>{ASK_MINE_NOTE}</span></button>
				<button type="button" className="ai-choice" onClick={() => press("ai")}><b><BotIcon size={16} />{askLet(kind)}</b><span>{askLetNote(kind)}</span></button>
			</div>
		</div>
	);
}
