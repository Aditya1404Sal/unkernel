// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The screen size switch, "1080p · 1440p (sharper, a little slower)": #res-1080 and #res-1440 set the store's `res`
// (android.ts reacts: it stops the download and starts the other). Shown only where the site serves 1440p (has1440).
// Once Android runs, a change asks Restart Android's question (RestartQuestion.tsx), whose Restart starts a new phone at
// the new size; the settings' Phone card says so in its one note (SettingsPopover.tsx), so the switch has no note then.
import { androidUi, setRes, useAndroidUi } from "../../android-ui.ts";
import type { Res } from "../../wasmdroid-visit.ts";

const SIZES: Array<[Res, string]> = [["1080", "1080p"], ["1440", "1440p"]];

export function ResSwitch({ running }: { running?: boolean }) {
	// Once Android runs, the size it runs at (a continued phone's is its save's).
	const res = useAndroidUi((s) => (running ? s.ran ?? s.res : s.res));
	const has1440 = useAndroidUi((s) => s.has1440);
	if (!has1440) return null;
	return (
		<div className="android-res">
			<div role="radiogroup" aria-label="Screen size" className="android-seg">
				{SIZES.map(([value, label]) => (
					<button key={value} id={`res-${value}`} type="button" role="radio" aria-checked={res === value} className="android-seg-item"
						onClick={() => (!running ? setRes(value) : value !== res && androidUi.set({ restartAsk: { res: value } }))}>{label}</button>
				))}
			</div>
			{!running && <span className="android-res-note">(sharper, a little slower)</span>}
		</div>
	);
}
