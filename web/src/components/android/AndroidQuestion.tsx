// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The question a pick of another Android version asks while a phone runs (#android-ask, the store's androidAsk), in
// the page's dialog: Save and switch (#android-ask-save, android.ts's: Save my phone, then the switch once saved),
// Switch (#android-ask-switch: the switch at once) and Cancel (#android-ask-cancel) or Esc, which keep the phone.
import { androidUi, switchAndroid, useAndroidUi } from "../../android-ui.ts";
import { CANCEL_LABEL, SAVE_AND_SWITCH, SWITCH_LABEL, SWITCH_NOTE, switchAsk } from "../../wasmdroid-text.ts";
import { AlertButton, AlertContent, Dialog } from "../Dialog.tsx";

export function AndroidQuestion() {
	const ask = useAndroidUi((s) => s.androidAsk);
	const close = () => androidUi.set({ androidAsk: null });
	return (
		<Dialog id="android-ask" open={!!ask} onCancel={close} labelledBy="android-ask-title" describedBy="android-ask-msg">
			{ask && (
				<AlertContent id="android-ask" icon="caution" title={switchAsk(ask)} msg={SWITCH_NOTE}
					actions={<>
						<AlertButton id="android-ask-cancel" title="Cancel (Esc)" onClick={close}>{CANCEL_LABEL}</AlertButton>
						<AlertButton id="android-ask-switch" onClick={() => { close(); switchAndroid(ask); }}>{SWITCH_LABEL}</AlertButton>
						<AlertButton id="android-ask-save" kind="primary" autoFocus>{SAVE_AND_SWITCH}</AlertButton>
					</>} />
			)}
		</Dialog>
	);
}
