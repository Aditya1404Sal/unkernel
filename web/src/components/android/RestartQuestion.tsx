// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The question Restart Android (#restart, SettingsPopover.tsx) asks first, in unkernel.dev's alert (Dialog.tsx Alert,
// #restart-ask: its buttons #restart-ask-ok and #restart-ask-cancel), as a change of the CPUs does: Restart reloads
// (reloadWith "restart": with a saved phone the welcome card, which never picks for the visitor; else a new phone from
// the saved home screen), Cancel or Esc keeps the phone. A change of the running phone's screen (ResSwitch.tsx) asks
// the same; its Restart keeps the new size and starts a new phone at it at once (reloadWith "start"). While a save runs
// either Restart reloads nothing (reloadWith says to wait).
import { androidUi, reloadWith, setRes, useAndroidUi, writesSaved } from "../../android-ui.ts";
import { RESTART_ASK, restartNote } from "../../wasmdroid-text.ts";
import { Alert } from "../Dialog.tsx";

export function RestartQuestion() {
	const ask = useAndroidUi((s) => s.restartAsk);
	const note = useAndroidUi((s) => restartNote(!!s.savedPhone || !!s.unreadableSave));
	return (
		<Alert id="restart-ask" open={!!ask} title={RESTART_ASK} msg={note} ok="Restart" cancel="Cancel"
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
