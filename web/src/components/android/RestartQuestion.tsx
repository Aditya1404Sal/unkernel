// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The question Restart Android (#restart, SettingsPopover.tsx) asks first, in unkernel.dev's alert (Dialog.tsx Alert,
// #restart-ask: its buttons #restart-ask-ok and #restart-ask-cancel), as a change of the CPUs does: Restart reloads
// (reloadWith "restart": with a saved phone the welcome card, which never picks for the visitor; else a new phone from
// the saved home screen), Cancel or Esc keeps the phone. A change of the running phone's screen (ResSwitch.tsx) asks
// with its own words (the size, and whether a saved phone stays); its Restart keeps the new size and starts a new phone at it at once (reloadWith "start"). While a save runs
// either Restart reloads nothing (reloadWith says to wait).
import { androidUi, reloadWith, setRes, useAndroidUi, writesSaved } from "../../android-ui.ts";
import { RESTART_ASK, restartNote, screenAsk, screenNote } from "../../wasmdroid-text.ts";
import { Alert } from "../Dialog.tsx";

export function RestartQuestion() {
	const ask = useAndroidUi((s) => s.restartAsk);
	const hasSave = useAndroidUi((s) => !!s.savedPhone || !!s.unreadableSave);
	const size = ask?.res ? `${ask.res}p` : null;
	return (
		<Alert id="restart-ask" open={!!ask} title={size ? screenAsk(size) : RESTART_ASK} msg={size ? screenNote(size, hasSave) : restartNote(hasSave)} ok="Restart" cancel="Cancel"
			onAnswer={(ok) => {
				androidUi.set({ restartAsk: null });
				if (!ok) return;
				if (ask?.res) {
					// While a save runs the size stays as it is too (reloadWith refuses).
					if (!writesSaved()) setRes(ask.res);
					reloadWith("start");
				} else reloadWith("restart");
			}} />
	);
}
