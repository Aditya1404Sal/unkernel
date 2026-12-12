// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The phone's state as one dot (android-view.ts stageDot) while the phone phase lasts: the state line's dot (.cc-dot and
// its tones) at 15 px, pulsing while Android starts, or, while the rest of Android comes in the background, a green ring
// that fills with its bytes. Its words are the page's hover box (data-help, HelpTip.tsx), on a mouse rest or Tab, and
// its aria-label (a filling ring's in steps of 10 %). It sits at the stage's top left corner on a small glass disc (Phone.tsx), or, while a narrow phone runs
// edge to edge, at the slim row's left end (PhoneRow.tsx); android.css shows the one of the layout.
import { useAndroidUi } from "../../android-ui.ts";
import { stageDot } from "../../android-view.ts";

/** The ring's length: r = 8 in its 20 by 20 box. */
const RING = 2 * Math.PI * 8;

export function StageDot({ where }: { where: "corner" | "row" }) {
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
		<span className={`stage-dot stage-dot-${where}`} data-state={dot.state} tabIndex={0} role="img" aria-label={dot.label ?? dot.text} data-help={dot.text}>
			<span aria-hidden="true" className="cc-dot" data-tone={dot.tone} />
			<svg className="stage-ring" viewBox="0 0 20 20" aria-hidden="true">
				<circle className="stage-ring-track" cx="10" cy="10" r="8" />
				<circle className="stage-ring-arc" cx="10" cy="10" r="8" strokeDasharray={`${arc.toFixed(2)} ${RING.toFixed(2)}`} />
			</svg>
		</span>
	);
}
