// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The settings' Internet group (SettingsPopover.tsx, after the Phone card): which Wisp relay the phone's internet goes
// through, as two choices drawn as tiles (#relay, a radiogroup of role="radio" buttons: arrows move, Space or Enter
// choose; a press anywhere on a tile is its radio's). wasmdroid's (#relay-tile-ours) stores that at once; Private relay
// (#relay-tile-own; its Set up button #relay-cautious opens the relay guide) shows the address field (#relay-url) and
// stores nothing until Use (#relay-use) or Enter, when chooseOwnRelay checks it (a refusal shows in #relay-refusal).
// While Private relay is picked or stored, wasmdroid's tile drops its line. The group shows what a restart runs (relayRow: a link's relay as Private relay
// with its address, else the stored choice); a choice made here takes ?wisp= off the address (uiRelayChosen) and
// applies when Android restarts, so while it is pending a banner says so: Restart Android (#relay-restart asks) and
// Later (#relay-later: RELAY_PENDING's line instead, until what the group shows changes). #relay-note names the relay
// in use now, or the AI's computer while its program carries the phone's internet. A local build has only the note. This group is the only place that stores a typed relay.
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { agentOf, androidUi, openRelayGuide, relayUseOf, uiRelayChosen, uiRelayStored, useAndroidUi } from "../../android-ui.ts";
import { OURS, RELAY_KEY, checkOwnRelay, choiceRow, chooseOurRelay, chooseOwnRelay, readRelay, relayRow, type RelayChoice } from "../../wasmdroid-relay.ts";
import {
	AI_NET_NOW, RELAY_ALLOW_LOCAL, RELAY_LABEL, RELAY_LATER, RELAY_LOCAL, RELAY_NOT_KEPT, RELAY_OURS, RELAY_OURS_LINE, RELAY_OURS_TAG,
	RELAY_OWN, RELAY_OWN_LINE, RELAY_OWN_TAG, RELAY_PENDING, RELAY_PLACEHOLDER, RELAY_SET_UP, RELAY_URL_LABEL, RELAY_USE, RESTART_LABEL, relayNote, relaySwitchTitle,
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

const STEPS: Record<string, number> = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };
/** Arrows move the focus between the group's radios, round; choosing is Space or Enter, a button's own. */
function arrows(e: KeyboardEvent<HTMLButtonElement>) {
	const step = STEPS[e.key];
	if (!step) return;
	e.preventDefault();
	const radios = [...(e.currentTarget.closest('[role="radiogroup"]')?.querySelectorAll<HTMLElement>('[role="radio"]') ?? [])];
	radios[(radios.indexOf(e.currentTarget) + step + radios.length) % radios.length]?.focus();
}

export function RelayRow() {
	const use = useAndroidUi(relayUseOf);
	const carried = useAndroidUi((s) => agentOf(s).net === "program");
	const relay = useAndroidUi((s) => s.relay);
	// The stored choice before android.ts read the relay.
	const [early, setEarly] = useState<RelayChoice>(storedChoice);
	const row = relay ? relayRow(relay.use, relay.stored, relay.at) : choiceRow(early);
	// Private relay picked, not stored yet.
	const [picking, setPicking] = useState(false);
	const [text, setText] = useState(row.text);
	const [refusal, setRefusal] = useState<string | null>(null);
	// Later pressed on the pending banner.
	const [later, setLater] = useState(false);
	const own = picking || row.value === "own";
	const oursRadio = useRef<HTMLButtonElement>(null);
	const ownRadio = useRef<HTMLButtonElement>(null);
	// What the group shows changed (a choice here or in another tab, the notice's button): the field and Later follow it.
	useEffect(() => {
		setText(row.text);
		setPicking(false);
		setLater(false);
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
	/** wasmdroid's relay, stored at once (its tile); nothing to do while it is the choice shown. */
	const chooseOurs = () => {
		if (!own) return;
		setRefusal(null);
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
	/** Private relay: the field, with the local script's address unless it holds one already; nothing is stored. */
	const pickOwn = () => {
		if (own) return;
		setRefusal(null);
		setText((t) => (t.trim() ? t : RELAY_LOCAL));
		setPicking(true);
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
	// The banner goes; the focus goes to the chosen tile, not to the page's start.
	const putOff = () => {
		setLater(true);
		(own ? ownRadio : oursRadio).current?.focus();
	};
	// The pending choice is a private relay on this computer: the browser asks to let the page reach it.
	const next = row.value === "own" ? checkOwnRelay(row.text) : null;
	const askLocal = !!next && !("refused" in next) && next.loopback;
	return (
		<div className="cc-relay">
			<h3 id="relay-label" className="cc-group">{RELAY_LABEL}</h3>
			{!LOCAL_RUN && (
				<div id="relay" role="radiogroup" aria-labelledby="relay-label" className="cc-choices">
					<div className="cc-choice" data-on={own ? undefined : ""}>
						<button ref={oursRadio} id="relay-tile-ours" type="button" role="radio" aria-checked={!own} tabIndex={own ? -1 : 0}
							aria-describedby={own ? "relay-ours-tag" : "relay-ours-tag relay-ours-line"} className="cc-choice-radio" onClick={chooseOurs} onKeyDown={arrows}>
							<span className="cc-choice-dot" aria-hidden="true" />{RELAY_OURS}
						</button>
						<span id="relay-ours-tag" className="cc-choice-tag">{RELAY_OURS_TAG}</span>
						{!own && <span id="relay-ours-line" className="cc-choice-line">{RELAY_OURS_LINE}</span>}
					</div>
					<div className="cc-choice" data-on={own ? "" : undefined}>
						<button ref={ownRadio} id="relay-tile-own" type="button" role="radio" aria-checked={own} tabIndex={own ? 0 : -1}
							aria-describedby="relay-own-tag relay-own-line" className="cc-choice-radio" onClick={pickOwn} onKeyDown={arrows}>
							<span className="cc-choice-dot" aria-hidden="true" />{RELAY_OWN}
						</button>
						<span id="relay-own-tag" className="cc-choice-tag cc-choice-tag-ok">{RELAY_OWN_TAG}</span>
						<span className="cc-choice-line cc-choice-setup">
							<span id="relay-own-line">{RELAY_OWN_LINE}</span>
							<button id="relay-cautious" type="button" className="btn btn-sm" onClick={openRelayGuide}>{RELAY_SET_UP}</button>
						</span>
						{own && (
							<div className="cc-choice-more">
								<label htmlFor="relay-url" className="sr-only">{RELAY_URL_LABEL}</label>
								<input id="relay-url" type="text" className="field h-7 px-2" inputMode="url" autoCapitalize="none" spellCheck={false} autoComplete="off"
									placeholder={RELAY_PLACEHOLDER} value={text} onChange={(e) => { setText(e.currentTarget.value); setRefusal(null); }} onKeyDown={enter} />
								<button id="relay-use" type="button" className="btn btn-sm" onClick={useOwn}>{RELAY_USE}</button>
							</div>
						)}
					</div>
				</div>
			)}
			{refusal && <p id="relay-refusal" role="alert" className="android-pop-note">{refusal}</p>}
			{!LOCAL_RUN && row.pending && (later ? <p className="android-pop-note">{RELAY_PENDING}</p> : (
				<div className="cc-relay-banner">
					<p className="cc-relay-banner-title">{relaySwitchTitle(row.value === "own")}</p>
					{askLocal && <p className="cc-relay-banner-line">{RELAY_ALLOW_LOCAL}</p>}
					<div className="cc-relay-banner-actions">
						<button id="relay-restart" type="button" className="btn btn-primary btn-sm" onClick={() => androidUi.set({ restartAsk: {} })}>{RESTART_LABEL}</button>
						<button id="relay-later" type="button" className="btn btn-sm" onClick={putOff}>{RELAY_LATER}</button>
					</div>
				</div>
			))}
			<p id="relay-note" className="android-pop-note">{carried ? AI_NET_NOW : relayNote(use)}</p>
		</div>
	);
}
