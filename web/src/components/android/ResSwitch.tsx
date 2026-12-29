// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The screen size switch (#res-480 to #res-1440, the store's `sizes`): New phone's, segmented with the sizes' numbers and
// one note (the version's, else the size's); Settings' while a phone runs (`running`), whose change asks Restart first.
import { androidUi, setRes, useAndroidUi } from "../../android-ui.ts";
import { resPress, sizeOff } from "../../wasmdroid-kind.ts";
import { LITE_SCREEN_NOTE } from "../../wasmdroid-text.ts";
import { LITE } from "../../wasmdroid-visit.ts";

export function ResSwitch({ running }: { running?: boolean }) {
	// Once Android runs, the size it runs at (a continued phone's is its save's).
	const kind = useAndroidUi((s) => s.kind);
	// Lite fixes the screen at 480p: the other sizes stay in view, off.
	const res = useAndroidUi((s) => (kind === "lite" ? LITE.res : running ? s.ran ?? s.res : s.res));
	const has1440 = useAndroidUi((s) => s.has1440);
	const sizes = useAndroidUi((s) => s.sizes);
	const own = useAndroidUi((s) => s.freshNote ?? s.sizes.find((c) => c.res === s.res)?.note ?? null);
	const note = kind === "lite" ? LITE_SCREEN_NOTE : own;
	if (!has1440) return null;
	return (
		<div className={running ? "android-res" : "b-res"}>
			<div role="radiogroup" aria-label="Screen size" className={running ? "android-seg" : "b-seg"}>
				{sizes.map(({ res: value, label }) => (
					<button key={value} id={`res-${value}`} type="button" role="radio" aria-checked={res === value} className={running ? "android-seg-item" : undefined} disabled={sizeOff(kind, value)}
						aria-label={running ? undefined : label} onClick={() => { const pick = resPress(kind, value); if (pick) (!running ? setRes(pick) : pick !== res && androidUi.set({ restartAsk: { res: pick } })); }}>
						{running ? label : value}
					</button>
				))}
			</div>
			{!running && note && <span className="android-res-note">{note}</span>}
		</div>
	);
}
