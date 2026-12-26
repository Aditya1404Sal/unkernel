// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// What Save my phone (#row-save, android.ts) shows besides its status line and toasts. In the panel after the state line
// (SettingsPopover.tsx; on a wide page a row of the grid, on a stacked one in More's sheet): the card after a save
// (#saved-card: Saved in this browser, its size and time in mono, Download a copy? with Download a copy, #saved-download,
// primary, and Not now, and the line that a copy is private) or, for a save refused for want of room, the room line
// (#save-room) with Download a copy (#room-download: the same save made into a file, not into the browser), until the
// next save, and once that copy is made, its link (#copy-file), should the browser have held its download back;
// android.ts wires the downloads.
// Before Start, at the top of the column (Column.tsx), the welcome card of a visit that finds a saved phone this page
// continues (#welcome): its facts in mono (when, size, Android, CPUs, screen), the cores line when this computer has
// fewer cores than its CPUs, why the last Continue failed, the question, and Continue my phone (#continue-saved, primary,
// in starlight green) and Start a new phone (#start-new), which wait for the circle's Start as its ring does, and Delete save
// (#delete-saved, quiet), which asks first (#delete-save-ask, android-ui.ts askDeleteSave). android.ts wires the three.
// While its version has two or more saved phones, Choose another phone (#choose-phone) opens the saved-phones drawer
// beside the landing (PhonesDrawer.tsx), whose Start this one starts another phone than the newest.
// In its place, for a saved phone of another build, the update card (#update-card: the latest release's change lines
// and the save's release, or on an older page whose save is on the newest release that it is newer; Continue on it,
// #continue-old, primary, and Start a new phone on the latest, #start-latest, which on the latest's own page waits for
// the circle's Start) or, when no kept release runs it, the gone card (#gone-card) with Delete save (#delete-gone, which
// asks first); for a saved phone this page cannot read, the unreadable card (#unreadable-card) with Delete save
// (#delete-unreadable, which asks first) and, on a release's own page, the link to the latest page (#open-latest).
// android.ts wires their buttons. The welcome and update cards' Start buttons wait while a file loads.
import { useEffect, useRef } from "react";
import { answerDeleteSave, answerSaveName, newSaveName, phonesShown, saveNameOk, typeSaveName, uiPhonesOpen, uiSavedCard, useAndroidUi } from "../../android-ui.ts";
import { choosesAnother } from "../../phones-drawer.ts";
import {
	CANCEL_LABEL, CHOOSE_PHONE, CONTINUE_LABEL, COPY_FALLBACK, COPY_PRIVATE, DELETE_SAVE_ASK, DELETE_SAVE_LABEL, DELETE_SAVE_NOTE, DOWNLOAD_ASK, DOWNLOAD_COPY, NAME_LABEL, NAME_RULE_TEXT, NEW_NAME, NOT_NOW, OPEN_LATEST,
	SAVE_CARD_NOTE, SAVE_CARD_TITLE, SAVE_LABEL, SAVED_TITLE, START_NEW_LABEL, WELCOME_ASK, WELCOME_TITLE, continueOn, goneLine, newerLine, roomLine, savedAs, savedFacts, savedWhen, sizeText, startNewOn, unreadableLine,
	updateLine, welcomeFacts,
} from "../../wasmdroid-text.ts";
import { LOCAL_RUN } from "../../wasmdroid.ts";
import { Alert } from "../Dialog.tsx";
import { NewNameIcon } from "../icons.tsx";
import { StarSky } from "./Starfield.tsx";

/**
 * Save my phone's card (its own row of the wide grid, above the saved card's): the phone's name in a field, selected;
 * Save (Enter) saves under it, or says in the card why a save cannot run now; Cancel (Esc) closes. Closed, the focus
 * goes back to Save my phone.
 */
export function SaveNameCard() {
	const f = useAndroidUi((s) => s.saveName);
	const input = useRef<HTMLInputElement>(null);
	const open = f !== null;
	const was = useRef(false);
	useEffect(() => {
		const opened = was.current;
		was.current = open;
		if (open) {
			input.current?.focus();
			input.current?.select();
		} else if (opened && (document.activeElement === document.body || !document.activeElement)) {
			document.getElementById("row-save")?.focus({ preventScroll: true });
		}
	}, [open]);
	if (!f) return null;
	return (
		<section id="save-name" aria-labelledby="save-name-title" className="android-note cc-namecard ph-savecard">
			<h2 id="save-name-title" className="android-note-title">{SAVE_CARD_TITLE}</h2>
			<label className="ph-label" htmlFor="save-name-field">{NAME_LABEL}</label>
			<div className="ph-namefield">
				<input id="save-name-field" ref={input} className="field ph-input" type="text" value={f.value} autoComplete="off" spellCheck={false}
					aria-invalid={f.rule || f.taken !== null || undefined} aria-describedby="save-name-rule save-name-err"
					onChange={(e) => typeSaveName(e.target.value)}
					onKeyDown={(e) => {
						if (e.key === "Enter") answerSaveName(true);
						else if (e.key === "Escape") { e.stopPropagation(); answerSaveName(false); }
					}} />
				<button id="save-name-new" type="button" className="btn btn-sm" onClick={() => newSaveName()}><NewNameIcon size={14} />{NEW_NAME}</button>
			</div>
			<p id="save-name-rule" className="ph-rule" data-bad={f.rule || undefined}>{NAME_RULE_TEXT}</p>
			<p id="save-name-err" className="ph-err" aria-live="polite">{f.taken ?? f.refused}</p>
			<p className="android-pop-note">{SAVE_CARD_NOTE}</p>
			<span className="cc-savecard-actions">
				<button id="save-name-save" type="button" className="btn btn-sm btn-primary" disabled={!saveNameOk(f)} onClick={() => answerSaveName(true)}>{SAVE_LABEL}</button>
				<button id="save-name-cancel" type="button" className="btn btn-sm" onClick={() => answerSaveName(false)}>{CANCEL_LABEL}</button>
			</span>
		</section>
	);
}

export function SaveCard() {
	const name = useAndroidUi((s) => s.tab?.name ?? null);
	const card = useAndroidUi((s) => s.savedCard);
	const room = useAndroidUi((s) => s.saveRoom);
	const copy = useAndroidUi((s) => s.copyFile);
	const ended = useAndroidUi((s) => s.ended);
	const share = useAndroidUi((s) => s.share);
	if (share) return null;
	if (copy && !room) {
		return (
			<section id="copy-file" role="status" className="android-note cc-savecard">
				<p>{COPY_FALLBACK} <a href={copy.url} download={copy.name}>{copy.name}</a> ({sizeText(copy.bytes)})</p>
				<p className="android-pop-note">{COPY_PRIVATE}</p>
			</section>
		);
	}
	if (room) {
		return (
			<section id="save-room" role="status" className="android-note cc-savecard">
				<p>{roomLine(room.free, room.need)}</p>
				<span className="cc-savecard-actions"><button id="room-download" type="button" className="btn btn-sm btn-primary" disabled={ended}>{DOWNLOAD_COPY}</button></span>
				<p className="android-pop-note">{COPY_PRIVATE}</p>
			</section>
		);
	}
	if (!card) return null;
	return (
		<section id="saved-card" aria-labelledby="saved-card-title" className="android-note cc-savecard">
			<h2 id="saved-card-title" className="android-note-title">{SAVED_TITLE}</h2>
			{name !== null && <p className="cc-facts ph-saved">{savedAs(name)}</p>}
			<p className="cc-facts">{savedFacts(card.bytes, new Date(card.made))}</p>
			<p>{DOWNLOAD_ASK}</p>
			<span className="cc-savecard-actions">
				<button id="saved-download" type="button" className="btn btn-sm btn-primary">{DOWNLOAD_COPY}</button>
				<button type="button" className="btn btn-sm" onClick={() => uiSavedCard(null)}>{NOT_NOW}</button>
			</span>
			<p className="android-pop-note">{COPY_PRIVATE}</p>
		</section>
	);
}

export function WelcomeCard() {
	const saved = useAndroidUi((s) => s.savedPhone);
	const welcome = useAndroidUi((s) => (s.phase === "landing" ? s.welcome : null));
	const ready = useAndroidUi((s) => s.circle.kind === "ready" && !s.loading);
	const name = useAndroidUi((s) => s.tab?.name ?? "");
	const choosing = useAndroidUi((s) => choosesAnother(s.phones.groups, s.savedPhone?.android ?? null));
	const open = useAndroidUi(phonesShown);
	if (!saved?.mine || !welcome) return null;
	return (
		<section id="welcome" aria-labelledby="welcome-title" className="android-note cc-savecard android-welcome">
			<h2 id="welcome-title" className="android-note-title">{WELCOME_TITLE}</h2>
			<p className="cc-facts">{welcomeFacts(name, savedWhen(new Date(saved.made), new Date()), saved.bytes, saved.cpus, saved.width, saved.height, saved.android, LOCAL_RUN ? saved.memoryMiB : undefined)}</p>
			{saved.slower && <p>{saved.slower}</p>}
			{welcome.note && <p role="alert" className="android-welcome-note">{welcome.note}</p>}
			<p>{WELCOME_ASK}</p>
			<span className="cc-savecard-actions">
				<button id="continue-saved" type="button" className="btn btn-sm btn-primary" disabled={!ready}><StarSky sky="button" /><span>{CONTINUE_LABEL}</span></button>
				<button id="start-new" type="button" className="btn btn-sm" disabled={!ready}>{START_NEW_LABEL}</button>
				<button id="delete-saved" type="button" className="cc-link android-welcome-delete">{DELETE_SAVE_LABEL}</button>
			</span>
			{choosing && <button id="choose-phone" type="button" className="cc-link android-welcome-choose" aria-expanded={open} aria-controls="phones-drawer"
				onClick={() => uiPhonesOpen(!open, true)}>{CHOOSE_PHONE}</button>}
		</section>
	);
}

export function UpdateCard() {
	const old = useAndroidUi((s) => (s.phase === "landing" ? s.oldSave : null));
	const ready = useAndroidUi((s) => s.circle.kind === "ready" && !s.loading);
	if (!old) return null;
	const c = old.choice;
	if (c.kind === "gone") {
		return (
			<section id="gone-card" role="status" className="android-note cc-savecard android-welcome">
				<p>{goneLine(c.old)}</p>
				{old.note && <p role="alert" className="android-welcome-note">{old.note}</p>}
				<span className="cc-savecard-actions"><button id="delete-gone" type="button" className="btn btn-sm">{DELETE_SAVE_LABEL}</button></span>
			</section>
		);
	}
	return (
		<section id="update-card" role="status" className="android-note cc-savecard android-welcome">
			<p>{c.old.id === c.latest.id ? newerLine(c.old.id) : updateLine(c.latest.id, c.latest.changes, c.old.id)}</p>
			<span className="cc-savecard-actions">
				<button id="continue-old" type="button" className="btn btn-sm btn-primary">{continueOn(c.old.id)}</button>
				<button id="start-latest" type="button" className="btn btn-sm" disabled={old.here && !ready}>{startNewOn(c.latest.id)}</button>
			</span>
		</section>
	);
}

export function UnreadableCard() {
	const u = useAndroidUi((s) => (s.phase === "landing" && !s.savedPhone ? s.unreadableSave : null));
	if (!u) return null;
	return (
		<section id="unreadable-card" role="status" className="android-note cc-savecard android-welcome">
			<p>{unreadableLine(u.release)}</p>
			<span className="cc-savecard-actions">
				{location.pathname !== "/" && <a id="open-latest" className="btn btn-sm" href="/">{OPEN_LATEST}</a>}
				<button id="delete-unreadable" type="button" className="btn btn-sm">{DELETE_SAVE_LABEL}</button>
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
