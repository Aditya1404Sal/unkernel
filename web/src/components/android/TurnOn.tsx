// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Turn on, in the phone's place (Phone.tsx) once the session ended: the button and the note Restart shows.
import { turnOn, turnOnShown, useAndroidUi } from "../../android-ui.ts";
import { TURN_ON_LABEL, restartNote } from "../../wasmdroid-text.ts";
import { PowerIcon } from "../icons.tsx";

export function TurnOn() {
	const shown = useAndroidUi(turnOnShown);
	const hasSave = useAndroidUi((s) => !!s.savedPhone || !!s.unreadableSave);
	if (!shown) return null;
	return (
		<div className="android-circle turn-on">
			<button type="button" className="btn" onClick={turnOn}><PowerIcon size={14} stroke={1.8} />{TURN_ON_LABEL}</button>
			<p className="android-circle-words">{restartNote(hasSave)}</p>
		</div>
	);
}
