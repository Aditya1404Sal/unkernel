// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The status bar (bench.css .b-status), in mono: the phone's light and state, its facts, the relay, saved or not
// (#status-save opens Phones, then saves), the bell (hides the notices) and the command list's key.
import { useEffect, useReducer } from "react";
import { flushSync } from "react-dom";
import { relayUseOf, uiBell, uiPanel, useAndroidUi } from "../../android-ui.ts";
import { stageDot, stateLine } from "../../android-view.ts";
import { BELL_LABEL, NO_PHONE_YET, STATUS_SAVED, STATUS_UNSAVED, statusAndroid, statusRelay } from "../../wasmdroid-text.ts";
import { BellIcon } from "../icons.tsx";

/** Saved or not saved: Save my phone, with Phones open so its name card is in a shown panel. */
function saveFromStatus() {
	flushSync(() => uiPanel("phones"));
	document.getElementById("row-save")?.click();
}

/** Renders again each second while `on`. */
function useEachSecond(on: boolean) {
	const [, tick] = useReducer((n: number) => n + 1, 0);
	useEffect(() => {
		if (!on) return;
		const t = setInterval(tick, 1000);
		return () => clearInterval(t);
	}, [on]);
}

export function StatusBar() {
	const phone = useAndroidUi((s) => s.phase === "phone");
	const android = useAndroidUi((s) => s.android);
	const ended = useAndroidUi((s) => s.ended);
	const runningSince = useAndroidUi((s) => s.runningSince);
	const circle = useAndroidUi((s) => s.circle);
	const downloadTotal = useAndroidUi((s) => s.downloadTotal);
	const pieces = useAndroidUi((s) => s.pieces);
	const cpus = useAndroidUi((s) => s.cpus);
	const ran = useAndroidUi((s) => s.ran);
	const net = useAndroidUi((s) => s.net);
	const use = useAndroidUi(relayUseOf);
	const canSave = useAndroidUi((s) => s.canSave);
	const saved = useAndroidUi((s) => !!s.tab?.saved);
	const bell = useAndroidUi((s) => s.bench.bell);
	useEachSecond(phone && runningSince !== null && !ended);
	const dot = stageDot({ ended, runningSince, circle, downloadTotal, pieces });
	const facts = phone ? stateLine({ cpus, ran, ended, net, runningSince }, performance.now()) : [];
	return (
		<footer className="b-status b-mono" aria-label="Status">
			<button id="status-box" type="button" className="b-status-box" data-help={phone ? dot.text : undefined} onClick={() => uiPanel("phones")}>
				<i className={`b-led ${phone ? dot.tone : ""}`} aria-hidden="true" />{phone ? statusAndroid(android) : NO_PHONE_YET}
			</button>
			{facts.length > 0 && <span className="b-status-facts">{facts.join(" · ")}</span>}
			<button id="status-relay" type="button" className="b-status-item" onClick={() => uiPanel("net")}>{statusRelay(use)}</button>
			<span className="b-status-end">
				<button id="status-save" type="button" className="b-status-item" hidden={!phone || !canSave} disabled={ended}
					onClick={saveFromStatus}>{saved ? STATUS_SAVED : STATUS_UNSAVED}</button>
				<button id="status-bell" type="button" className="b-status-item" aria-label={BELL_LABEL} aria-pressed={!bell} onClick={uiBell}><BellIcon size={13} stroke={1.8} /></button>
				<span id="status-keys" className="b-status-item" hidden><kbd className="b-kbd">⌘K</kbd> every action</span>
			</span>
		</footer>
	);
}
