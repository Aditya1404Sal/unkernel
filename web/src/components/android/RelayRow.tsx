// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The Internet row of the settings (SettingsPopover.tsx, after Theme): which Wisp relay the phone's internet goes
// through. A native select (#relay) of wasmdroid's relay or the person's own; choosing ours stores that at once, choosing
// own shows the address field (#relay-url) and stores nothing until Use (#relay-use) or Enter, when chooseOwnRelay
// checks it (a refusal shows in #relay-refusal). The row shows what a restart runs (relayRow: a link's relay as own with
// its address, else the stored choice); a choice made here takes ?wisp= off the address (uiRelayChosen) and applies when
// Android restarts (#relay-restart asks), so the row says so while it is pending. #relay-note names the relay in use
// now; #relay-cautious and #relay-howto open the relay guide (RelaySheet.tsx). A local build has only the note. This row is the only
// place that stores a typed relay.
import { useEffect, useState, type KeyboardEvent } from "react";
import { androidUi, openRelayGuide, relayUseOf, uiRelayChosen, uiRelayStored, useAndroidUi } from "../../android-ui.ts";
import { OURS, RELAY_KEY, choiceRow, chooseOurRelay, chooseOwnRelay, readRelay, relayRow, type RelayChoice } from "../../wasmdroid-relay.ts";
import {
	RELAY_CAUTIOUS, RELAY_HOWTO_LINK, RELAY_LABEL, RELAY_LOCAL, RELAY_NOT_KEPT, RELAY_OURS, RELAY_OWN, RELAY_PENDING, RELAY_PLACEHOLDER, RELAY_URL_LABEL, RELAY_USE,
	RESTART_LABEL, relayNote,
} from "../../wasmdroid-text.ts";
import { LOCAL_RUN } from "../../wasmdroid.ts";

/** The choice kept in this browser (the store's relay fields are android.ts's, and not there before it loads). */
function storedChoice(): RelayChoice {
	try {
		return readRelay(localStorage.getItem(RELAY_KEY));
	} catch {
		return OURS;
	}
}

export function RelayRow() {
	const use = useAndroidUi(relayUseOf);
	const relay = useAndroidUi((s) => s.relay);
	// The stored choice before android.ts read the relay.
	const [early, setEarly] = useState<RelayChoice>(storedChoice);
	const row = relay ? relayRow(relay.use, relay.stored, relay.at) : choiceRow(early);
	// Own picked in the select, not stored yet.
	const [picking, setPicking] = useState(false);
	const [text, setText] = useState(row.text);
	const [refusal, setRefusal] = useState<string | null>(null);
	const own = picking || row.value === "own";
	// What the row shows changed (a choice here or in another tab, the notice's button): the field follows it.
	useEffect(() => {
		setText(row.text);
		setPicking(false);
	}, [row.value, row.text]);
	// The choice made in another tab.
	useEffect(() => {
		const f = (e: StorageEvent) => {
			if (e.key !== RELAY_KEY && e.key !== null) return;
			const c = storedChoice();
			setEarly(c);
			setPicking(false);
			setRefusal(null);
			uiRelayStored(c);
		};
		addEventListener("storage", f);
		return () => removeEventListener("storage", f);
	}, []);
	const pick = (value: string) => {
		setRefusal(null);
		// Own starts with the local script's address filled in, unless the field holds one already.
		if (value === "own") {
			setText((t) => (t.trim() ? t : RELAY_LOCAL));
			return setPicking(true);
		}
		setPicking(false);
		let kept = false;
		try {
			kept = chooseOurRelay(localStorage);
		} catch {
			// a browser that refuses storage access says so below
		}
		if (!kept) return setRefusal(RELAY_NOT_KEPT);
		setEarly(OURS);
		uiRelayChosen(OURS);
	};
	const useOwn = () => {
		let r: ReturnType<typeof chooseOwnRelay>;
		try {
			r = chooseOwnRelay(text, localStorage);
		} catch {
			r = { refused: RELAY_NOT_KEPT };
		}
		if ("refused" in r) return setRefusal(r.refused);
		setRefusal(null);
		setPicking(false);
		setEarly(r.choice);
		if (r.choice.kind === "own") setText(r.choice.url);
		uiRelayChosen(r.choice);
	};
	const enter = (e: KeyboardEvent<HTMLInputElement>) => {
		if (e.key !== "Enter") return;
		e.preventDefault();
		useOwn();
	};
	return (
		<div className="cc-set cc-relay">
			<label htmlFor={LOCAL_RUN ? undefined : "relay"} className="cc-label">{RELAY_LABEL}</label>
			{!LOCAL_RUN && (
				<select id="relay" className="field h-7 px-2" value={own ? "own" : "ours"} onChange={(e) => pick(e.currentTarget.value)}>
					<option value="ours">{RELAY_OURS}</option>
					<option value="own">{RELAY_OWN}</option>
				</select>
			)}
			{!LOCAL_RUN && own && (
				<div className="cc-relay-own">
					<label htmlFor="relay-url" className="android-pop-note">{RELAY_URL_LABEL}</label>
					<input id="relay-url" type="text" className="field h-7 px-2" inputMode="url" autoCapitalize="none" spellCheck={false} autoComplete="off"
						placeholder={RELAY_PLACEHOLDER} value={text} onChange={(e) => { setText(e.currentTarget.value); setRefusal(null); }} onKeyDown={enter} />
					<button id="relay-use" type="button" className="btn btn-sm" onClick={useOwn}>{RELAY_USE}</button>
				</div>
			)}
			{refusal && <p id="relay-refusal" role="alert" className="android-pop-note">{refusal}</p>}
			<p id="relay-note" className="android-pop-note">{relayNote(use)}</p>
			{!LOCAL_RUN && use.kind !== "own" && (
				<p id="relay-cautious" className="android-pop-note">
					<button type="button" className="cc-link" onClick={openRelayGuide}>{RELAY_CAUTIOUS}</button>
				</p>
			)}
			{row.pending && (
				<div className="cc-relay-pending">
					<p className="android-pop-note">{RELAY_PENDING}</p>
					<button id="relay-restart" type="button" className="btn btn-primary btn-sm" onClick={() => androidUi.set({ restartAsk: {} })}>{RESTART_LABEL}</button>
				</div>
			)}
			{!LOCAL_RUN && <button id="relay-howto" type="button" className="cc-link cc-relay-howto" onClick={openRelayGuide}>{RELAY_HOWTO_LINK}</button>}
		</div>
	);
}
