// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The screen size switch, upwards: "480p · 720p · 1080p · 1440p" (the store's `sizes`, resChoices), #res-480 to
// #res-1440 set the store's `res` (android.ts reacts: it stops the download and starts the other). Before Start one
// note beside it: the version's (setNote: what is saved and what boots fresh, where a size never has a set), else the
// chosen size's own. Shown only where the site serves 1440p (has1440). Once Android runs, a change asks Restart
// Android's question (RestartQuestion.tsx), whose Restart starts a new phone at the new size; the settings' Phone card
// says so in its one note (SettingsPopover.tsx), so the switch has no note then.
import { androidUi, setRes, useAndroidUi } from "../../android-ui.ts";

export function ResSwitch({ running }: { running?: boolean }) {
	// Once Android runs, the size it runs at (a continued phone's is its save's).
	const res = useAndroidUi((s) => (running ? s.ran ?? s.res : s.res));
	const has1440 = useAndroidUi((s) => s.has1440);
	const sizes = useAndroidUi((s) => s.sizes);
	const note = useAndroidUi((s) => s.freshNote ?? s.sizes.find((c) => c.res === s.res)?.note ?? null);
	if (!has1440) return null;
	return (
		<div className="android-res">
			<div role="radiogroup" aria-label="Screen size" className="android-seg">
				{sizes.map(({ res: value, label }) => (
					<button key={value} id={`res-${value}`} type="button" role="radio" aria-checked={res === value} className="android-seg-item"
						onClick={() => (!running ? setRes(value) : value !== res && androidUi.set({ restartAsk: { res: value } }))}>{label}</button>
				))}
			</div>
			{!running && note && <span className="android-res-note">{note}</span>}
		</div>
	);
}
