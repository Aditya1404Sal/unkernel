// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The question Restart Android (#restart, SettingsPopover.tsx) asks first, in unkernel.dev's alert (Dialog.tsx Alert,
// #restart-ask: its buttons #restart-ask-ok and #restart-ask-cancel), as a change of the CPUs does: Restart reloads
// Android from its saved home screen (reloadWith), Cancel or Esc keeps the phone.
import { androidUi, reloadWith, useAndroidUi } from "../../android-ui.ts";
import { RESTART_ASK, RESTART_NOTE } from "../../wasmdroid-text.ts";
import { Alert } from "../Dialog.tsx";

export function RestartQuestion() {
	const open = useAndroidUi((s) => s.restartAsk);
	return (
		<Alert id="restart-ask" open={open} title={RESTART_ASK} msg={RESTART_NOTE} ok="Restart" cancel="Cancel"
			onAnswer={(ok) => {
				androidUi.set({ restartAsk: false });
				if (ok) reloadWith("start");
			}} />
	);
}
