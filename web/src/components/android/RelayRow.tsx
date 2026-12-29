// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The Internet panel's relay group (NetPanel.tsx): which Wisp relay the phone's internet goes through, as three cards
// (#relay, a radiogroup of role="radio" buttons: arrows move, Space or Enter choose; a press anywhere on a card is its
// radio's). wasmdroid's (#relay-tile-ours) stores that at once; Your relay (#relay-tile-own) shows the relay guide's
// steps under it (RelaySheet.tsx), whose Use my relay stores the script's address; Your server (#relay-tile-server)
// shows the address field (#relay-url) and stores nothing until Use (#relay-use) or Enter, when chooseOwnRelay checks it
// (a refusal shows in #relay-refusal). The cards show what a restart runs (relayRow, cardOf: a link's relay by its
// address, else the stored choice), or the card picked and not stored yet (relayPick). A choice made here takes ?wisp=
// off the address (uiRelayChosen) and applies when Android restarts, so while it is pending a banner says so: Restart
// Android (#relay-restart asks) and Later (#relay-later: RELAY_PENDING's line instead, until what the group shows
// changes). #relay-note names the relay in use now, or the AI's computer while its program carries the phone's internet.
// A local build has only the note, and the guide's steps once asked for (Debug's adb link, About's). This group and
// the guide's Use my relay are the only places that store a relay.
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { agentOf, androidUi, relayUseOf, uiRelayChosen, uiRelayPick, uiRelayStored, useAndroidUi } from "../../android-ui.ts";
import { OURS, RELAY_KEY, cardOf, checkOwnRelay, choiceRow, chooseOurRelay, chooseOwnRelay, readRelay, relayRow, type RelayCard, type RelayChoice } from "../../wasmdroid-relay.ts";
import {
	AI_NET_NOW, RELAY_ALLOW_LOCAL, RELAY_LABEL, RELAY_LATER, RELAY_LOCAL, RELAY_NOT_KEPT, RELAY_OURS, RELAY_OURS_LINE, RELAY_OURS_TAG, RELAY_OWN, RELAY_OWN_LINE,
	RELAY_OWN_TAG, RELAY_PENDING, RELAY_PLACEHOLDER, RELAY_SERVER_LINE, RELAY_SERVER_NAME, RELAY_URL_LABEL, RELAY_USE, RESTART_LABEL, relayNote, relaySwitchTitle,
} from "../../wasmdroid-text.ts";
import { LOCAL_RUN } from "../../wasmdroid.ts";
import { RelayGuide } from "./RelaySheet.tsx";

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

/** A card: its radio (stretched over it) with the dot, the name and the tag; its line, the radio's description; then `children`. */
function Choice({ id, lineId, on, name, tag, line, radio, onPick, children }: {
	id: string; lineId: string; on: boolean; name: string; tag?: string; line: string; radio: RefObject<HTMLButtonElement | null>; onPick: () => void; children?: ReactNode;
}) {
	return (
		<div className="cc-choice" data-on={on || undefined}>
			<button ref={radio} id={id} type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1} aria-describedby={lineId} className="cc-choice-radio"
				onClick={onPick} onKeyDown={arrows}>
				<span className="cc-choice-dot" aria-hidden="true" />{name}{tag && <span className="cc-choice-tag">{tag}</span>}
			</button>
			<span id={lineId} className="cc-choice-line">{line}</span>
			{children}
		</div>
	);
}

/** `local`: a local build's group (the build's own relay, no choices). */
export function RelayRow({ local = LOCAL_RUN }: { local?: boolean }) {
	const use = useAndroidUi(relayUseOf);
	const carried = useAndroidUi((s) => agentOf(s).net === "program");
	const relay = useAndroidUi((s) => s.relay);
	const picked = useAndroidUi((s) => s.relayPick);
	// The stored choice before android.ts read the relay.
	const [early, setEarly] = useState<RelayChoice>(storedChoice);
	const row = relay ? relayRow(relay.use, relay.stored, relay.at) : choiceRow(early);
	const card: RelayCard = picked ?? cardOf(row);
	const [text, setText] = useState(row.text);
	const [refusal, setRefusal] = useState<string | null>(null);
	// Later pressed on the pending banner.
	const [later, setLater] = useState(false);
	const radio = { ours: useRef<HTMLButtonElement>(null), relay: useRef<HTMLButtonElement>(null), server: useRef<HTMLButtonElement>(null) };
	// What the group shows changed (a choice here or in another tab, the notice's button): the field, the pick and Later
	// follow it. A local build has no cards: its pick is the guide asked for, which Use my relay must not close.
	useEffect(() => {
		setText(row.text);
		if (!local) uiRelayPick(null);
		setLater(false);
	}, [row.value, row.text]);
	// The choice made in another tab.
	useEffect(() => {
		const f = (e: StorageEvent) => {
			if (e.key !== RELAY_KEY && e.key !== null) return;
			const c = storedChoice();
			setEarly(c);
			uiRelayPick(null);
			setRefusal(null);
			uiRelayStored(c);
		};
		addEventListener("storage", f);
		return () => removeEventListener("storage", f);
	}, []);
	/** wasmdroid's relay, stored at once (its card); nothing to do while it is the card shown. */
	const chooseOurs = () => {
		if (card === "ours") return;
		setRefusal(null);
		uiRelayPick(null);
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
	/** Your relay (its steps) or Your server (its field, without the script's address); nothing is stored. */
	const pickCard = (c: "relay" | "server") => {
		if (card === c) return;
		setRefusal(null);
		if (c === "server") setText((t) => (t === RELAY_LOCAL ? "" : t));
		uiRelayPick(c);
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
		setEarly(r.choice);
		if (r.choice.kind === "own") setText(r.choice.url);
		uiRelayChosen(r.choice);
	};
	const enter = (e: KeyboardEvent<HTMLInputElement>) => {
		if (e.key !== "Enter") return;
		e.preventDefault();
		useOwn();
	};
	// The banner goes; the focus goes to the chosen card, not to the page's start.
	const putOff = () => {
		setLater(true);
		radio[card].current?.focus();
	};
	// The pending choice is a private relay on this computer: the browser asks to let the page reach it.
	const next = row.value === "own" ? checkOwnRelay(row.text) : null;
	const askLocal = !!next && !("refused" in next) && next.loopback;
	return (
		<div className="cc-relay">
			<h3 id="relay-label" className="sr-only">{RELAY_LABEL}</h3>
			{!local && (
				<div id="relay" role="radiogroup" aria-labelledby="relay-label" className="cc-choices">
					<Choice id="relay-tile-ours" lineId="relay-ours-line" on={card === "ours"} name={RELAY_OURS} tag={RELAY_OURS_TAG} line={RELAY_OURS_LINE} radio={radio.ours} onPick={chooseOurs} />
					<Choice id="relay-tile-own" lineId="relay-own-line" on={card === "relay"} name={RELAY_OWN} tag={RELAY_OWN_TAG} line={RELAY_OWN_LINE} radio={radio.relay} onPick={() => pickCard("relay")} />
					<RelayGuide shown={card === "relay"} local={false} />
					<Choice id="relay-tile-server" lineId="relay-server-line" on={card === "server"} name={RELAY_SERVER_NAME} line={RELAY_SERVER_LINE} radio={radio.server} onPick={() => pickCard("server")}>
						<div id="relay-server-more" className="cc-choice-more" hidden={card !== "server"}>
							<label htmlFor="relay-url" className="sr-only">{RELAY_URL_LABEL}</label>
							<input id="relay-url" type="text" className="field h-7 px-2" inputMode="url" autoCapitalize="none" spellCheck={false} autoComplete="off"
								placeholder={RELAY_PLACEHOLDER} value={text} onChange={(e) => { setText(e.currentTarget.value); setRefusal(null); }} onKeyDown={enter} />
							<button id="relay-use" type="button" className="b-btn small" onClick={useOwn}>{RELAY_USE}</button>
						</div>
					</Choice>
				</div>
			)}
			{local && <RelayGuide shown={picked === "relay"} local />}
			{refusal && <p id="relay-refusal" role="alert" className="android-pop-note">{refusal}</p>}
			{!local && row.pending && (later ? <p className="android-pop-note">{RELAY_PENDING}</p> : (
				<div className="cc-relay-banner">
					<p className="cc-relay-banner-title">{relaySwitchTitle(cardOf(row))}</p>
					{askLocal && <p className="cc-relay-banner-line">{RELAY_ALLOW_LOCAL}</p>}
					<div className="cc-relay-banner-actions">
						<button id="relay-restart" type="button" className="b-btn primary small" onClick={() => androidUi.set({ restartAsk: {} })}>{RESTART_LABEL}</button>
						<button id="relay-later" type="button" className="b-btn small" onClick={putOff}>{RELAY_LATER}</button>
					</div>
				</div>
			))}
			<p id="relay-note" className="android-pop-note">{carried ? AI_NET_NOW : relayNote(use)}</p>
		</div>
	);
}
