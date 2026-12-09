// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// What Save my phone (#row-save, android.ts) shows besides its status line and toasts. In the panel after the state line
// (SettingsPopover.tsx; on a wide page a row of the grid, on a stacked one in More's sheet): the card after a save
// (#saved-card: Saved in this browser, its size and time in mono, Not now) or, for a save refused for want of room, the
// room line (#save-room), until the next save. Over the page, as Restart's question: the question before a save that
// replaces another phone's save (#replace-ask, android-ui.ts askReplace).
// Before Start, at the top of the column (Column.tsx), the welcome card of a visit that finds a saved phone this page
// continues (#welcome): its facts in mono (when, size, Android, CPUs, screen), the cores line when this computer has
// fewer cores than its CPUs, why the last Continue failed, the question, and Continue my phone (#continue-saved, primary)
// and Start a new phone (#start-new), which wait for the circle's Start as its ring does, and Delete save
// (#delete-saved, quiet), which asks first (#delete-save-ask, android-ui.ts askDeleteSave). android.ts wires the three.
import { answerDeleteSave, answerReplace, uiSavedCard, useAndroidUi } from "../../android-ui.ts";
import {
	CANCEL_LABEL, CONTINUE_LABEL, DELETE_SAVE_ASK, DELETE_SAVE_LABEL, DELETE_SAVE_NOTE, NOT_NOW, REPLACE_ASK, REPLACE_LABEL, SAVED_TITLE, START_NEW_LABEL, WELCOME_ASK, WELCOME_TITLE,
	replaceNote, roomLine, savedFacts, savedWhen, welcomeFacts,
} from "../../wasmdroid-text.ts";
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

export function WelcomeCard() {
	const saved = useAndroidUi((s) => s.savedPhone);
	const welcome = useAndroidUi((s) => (s.phase === "landing" ? s.welcome : null));
	const ready = useAndroidUi((s) => s.circle.kind === "ready");
	if (!saved?.mine || !welcome) return null;
	return (
		<section id="welcome" aria-labelledby="welcome-title" className="android-note cc-savecard android-welcome">
			<h2 id="welcome-title" className="android-note-title">{WELCOME_TITLE}</h2>
			<p className="cc-facts">{welcomeFacts(savedWhen(new Date(saved.made), new Date()), saved.bytes, saved.cpus, saved.width, saved.height)}</p>
			{saved.slower && <p>{saved.slower}</p>}
			{welcome.note && <p role="alert" className="android-welcome-note">{welcome.note}</p>}
			<p>{WELCOME_ASK}</p>
			<span className="cc-savecard-actions">
				<button id="continue-saved" type="button" className="btn btn-sm btn-primary" disabled={!ready}>{CONTINUE_LABEL}</button>
				<button id="start-new" type="button" className="btn btn-sm" disabled={!ready}>{START_NEW_LABEL}</button>
				<button id="delete-saved" type="button" className="cc-link android-welcome-delete">{DELETE_SAVE_LABEL}</button>
			</span>
		</section>
	);
}

export function DeleteSaveQuestion() {
	const ask = useAndroidUi((s) => s.deleteSaveAsk);
	return (
		<Alert id="delete-save-ask" open={!!ask} title={DELETE_SAVE_ASK} msg={DELETE_SAVE_NOTE} ok={DELETE_SAVE_LABEL} cancel={CANCEL_LABEL} danger
			onAnswer={answerDeleteSave} />
	);
}
