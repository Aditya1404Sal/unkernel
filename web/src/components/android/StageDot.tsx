// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The phone's state as one dot at the stage's top left corner (android-view.ts stageDot), on a small glass disc, while
// the phone phase lasts: the state line's dot (.cc-dot and its tones) at the corner's size, pulsing while Android
// starts, or, while the rest of Android comes in the background, a green ring that fills with its bytes. Its words are
// its aria-label and the page's hover box (data-help, HelpTip.tsx), on a mouse rest or Tab.
import { useAndroidUi } from "../../android-ui.ts";
import { stageDot } from "../../android-view.ts";

/** The ring's length: r = 8 in its 20 by 20 box. */
const RING = 2 * Math.PI * 8;

export function StageDot() {
	const phone = useAndroidUi((s) => s.phase === "phone");
	const ended = useAndroidUi((s) => s.ended);
	const runningSince = useAndroidUi((s) => s.runningSince);
	const circle = useAndroidUi((s) => s.circle);
	const downloadTotal = useAndroidUi((s) => s.downloadTotal);
	const pieces = useAndroidUi((s) => s.pieces);
	if (!phone) return null;
	const dot = stageDot({ ended, runningSince, circle, downloadTotal, pieces });
	// A ready ring stays full while it fades into the dot.
	const arc = (dot.state === "ready" ? 1 : dot.fill ?? 0) * RING;
	return (
		<span className="stage-dot" data-state={dot.state} tabIndex={0} role="img" aria-label={dot.text} data-help={dot.text}>
			<span aria-hidden="true" className="cc-dot" data-tone={dot.tone} />
			<svg className="stage-ring" viewBox="0 0 20 20" aria-hidden="true">
				<circle className="stage-ring-track" cx="10" cy="10" r="8" />
				<circle className="stage-ring-arc" cx="10" cy="10" r="8" strokeDasharray={`${arc.toFixed(2)} ${RING.toFixed(2)}`} />
			</svg>
		</span>
	);
}
