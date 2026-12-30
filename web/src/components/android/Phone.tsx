// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The phone (#left, on the stage's dot grid: Stage.tsx): Android's screen (.android-screen: the canvas #fb that android.ts
// paints and takes input on, and before Start the start block, StartBlock.tsx, over the chosen phone's hatched outline) in
// a bezel (.android-frame). In both phases the screen is as large as #left leaves it, at the chosen screen size's own
// ratio and drawn at most at its native size (android.css, from #left's --pw, --ph and --native), where 720p and 480p
// take 1080p's (scaled up smoothly, so every size fills the same space; nativeSize): nothing jumps at Start.
// #left is what Full screen shows, so the parts that show in it are its own: the files portal and its move
// (FilesPortal.tsx), the HUD after a Save (#files-hud-stage) and the HUD's live region (#files-live); on the screen, the
// HUD after files went in (#files-hud; FilesHud.tsx) and the AI's tap mark (TapMark); the AI's strip (AgentBadge.tsx):
// from the mode on until off (always on a phone the AI opened) the stage keeps its strip (data-band, android-layout.ts
// badgeBand); a 2 px ring round the phone while the AI drives (data-ring); the screen dimmed under the hand-over card
// (data-dim). When the AI closed the phone, or its program is gone, its words take the screen's place.
// The canvas has no border or padding (a check maps taps by its content box) and stays the page's first canvas. A
// visit that cannot run Android hides it (the card with why is a notice, Notices.tsx). A press on the phone takes a
// toast away (uiPhonePress).
import { useEffect, useState, type CSSProperties } from "react";
import { badgeBand, nativeSize } from "../../android-layout.ts";
import { agentOf, uiPhonePress, useAndroidUi } from "../../android-ui.ts";
import { useSize } from "../../hooks.ts";
import { RES } from "../../wasmdroid-visit.ts";
import { AgentBadge, TapMark, useBadge } from "./AgentBadge.tsx";
import { FilesHud, FilesLive } from "./FilesHud.tsx";
import { FilesPortal } from "./FilesPortal.tsx";
import { StartBlock } from "./StartBlock.tsx";

/** The badge's strip eases the stage's top this long as it comes or goes (android.css data-strip-moving). */
const MOVE_MS = 260;

export function Phone() {
	const error = useAndroidUi((s) => !!s.error);
	const res = useAndroidUi((s) => s.ran ?? s.res);
	const phase = useAndroidUi((s) => s.phase);
	const { width, height } = RES[res];
	const [left, setLeft] = useState<HTMLElement | null>(null);
	const stageW = useSize(left).w;
	const { b, strip } = useBadge();
	// The strip that comes or goes (the mode on or off) eases the stage's top on a wide page, not a resize or full screen.
	const [stripMoving, setStripMoving] = useState(false);
	const [wasStrip, setWasStrip] = useState(strip);
	if (wasStrip !== strip) {
		setWasStrip(strip);
		setStripMoving(true);
	}
	useEffect(() => {
		if (!stripMoving) return;
		const t = setTimeout(() => setStripMoving(false), MOVE_MS);
		return () => clearTimeout(t);
	}, [stripMoving, strip]);
	// A phone the AI opened that ended: what ended it (AgentUi.note), in the screen's place.
	const end = useAndroidUi((s) => (s.ended && agentOf(s).by === "agent" ? agentOf(s).note : null));
	// Device pixels are what "native" means: a 1080-wide phone is 540 CSS px wide on a 2x screen, and so is a 480-wide one.
	const size = { "--pw": width, "--ph": height, "--native": `${nativeSize({ w: width, h: height }, devicePixelRatio).w}px` } as CSSProperties;
	return (
		<main id="left" ref={setLeft} aria-label="Android" style={size} data-band={badgeBand(stageW, strip) ?? undefined} data-ring={b?.ring || undefined} data-dim={b?.dim || undefined}
			data-strip-moving={stripMoving || undefined}>
			<div className="android-frame" onPointerDown={uiPhonePress}>
				<div className="android-screen">
					<canvas id="fb" width={width} height={height} tabIndex={0} hidden={error}
						aria-label="Android's screen: press and drag to touch, right click for Back, keys type once it has the focus" />
					<StartBlock hide={phase !== "landing" || error} />
					<FilesHud where="phone" />
					<TapMark />
					{end && <div className="android-circle ai-end"><p className="android-circle-words">{end}</p></div>}
				</div>
			</div>
			<AgentBadge />
			<FilesPortal />
			<FilesHud where="stage" />
			<FilesLive />
		</main>
	);
}
