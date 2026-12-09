// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// What Save my phone (#row-save, android.ts) shows besides its status line and toasts. In the panel after the state line
// (SettingsPopover.tsx; on a wide page a row of the grid, on a stacked one in More's sheet): the card after a save
// (#saved-card: Saved in this browser, its size and time in mono, Not now) or, for a save refused for want of room, the
// room line (#save-room), until the next save. Over the page, as Restart's question: the question before a save that
// replaces another phone's save (#replace-ask, android-ui.ts askReplace).
import { answerReplace, uiSavedCard, useAndroidUi } from "../../android-ui.ts";
import { CANCEL_LABEL, NOT_NOW, REPLACE_ASK, REPLACE_LABEL, SAVED_TITLE, replaceNote, roomLine, savedFacts } from "../../wasmdroid-text.ts";
import { Alert } from "../Dialog.tsx";

export function SaveCard() {
	const card = useAndroidUi((s) => s.savedCard);
	const room = useAndroidUi((s) => s.saveRoom);
	if (room) return <p id="save-room" role="status" className="android-note cc-savecard">{roomLine(room.free, room.need)}</p>;
	if (!card) return null;
	return (
		<section id="saved-card" aria-labelledby="saved-card-title" className="android-note cc-savecard">
			<h2 id="saved-card-title" className="android-note-title">{SAVED_TITLE}</h2>
			<p className="cc-facts">{savedFacts(card.bytes, new Date(card.made))}</p>
			<span className="cc-savecard-actions">
				<button type="button" className="btn btn-sm" onClick={() => uiSavedCard(null)}>{NOT_NOW}</button>
			</span>
		</section>
	);
}

export function ReplaceQuestion() {
	const ask = useAndroidUi((s) => s.replaceAsk);
	return (
		<Alert id="replace-ask" open={!!ask} title={REPLACE_ASK} msg={ask ? replaceNote(ask.when) : undefined} ok={REPLACE_LABEL} cancel={CANCEL_LABEL} danger
			onAnswer={answerReplace} />
	);
}
