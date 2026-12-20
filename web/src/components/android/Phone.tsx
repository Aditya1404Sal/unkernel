// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The phone on its stage (#left, the green area): Android's screen (.android-screen: the canvas #fb that
// android.ts paints and takes input on, and in the landing the circle, Circle.tsx) in a bezel (.android-frame; soft silver in the dark theme).
// In both phases the screen is as large as the stage leaves it, at the chosen screen size's own ratio and drawn at most
// at its native size (scaled down, never up, so it stays sharp; android.css, from #left's --pw, --ph and --native): on a
// wide page nothing jumps at Start; a stacked one draws the running phone larger (narrower edges, edge to edge below
// 640 px, and no room left under the stage for the headline).
// #left is the stage the APK drop outlines (android-apk.ts toggles #android's `drop` class) and what Full screen shows.
// On it the phone's state as a dot in its top left corner (StageDot.tsx), the phone's name centred in its top edge
// (PhoneName.tsx, which opens the saved-phones drawer), the files portal and its move
// (FilesPortal.tsx), the HUD after a Save (#files-hud-stage) and the HUD's live region (#files-live); on the screen, the
// HUD after files went in (#files-hud; FilesHud.tsx).
// The canvas has no border or padding (a check maps taps by its content box) and stays the page's first canvas. A
// visit that cannot run Android hides it (the card with why is a notice, Page.tsx). A press on the phone takes a
// toast away (uiPhonePress).
import type { CSSProperties } from "react";
import { nativeSize } from "../../android-layout.ts";
import { uiPhonePress, useAndroidUi } from "../../android-ui.ts";
import { RES } from "../../wasmdroid-visit.ts";
import { Circle } from "./Circle.tsx";
import { FilesHud, FilesLive } from "./FilesHud.tsx";
import { FilesPortal } from "./FilesPortal.tsx";
import { PhoneName } from "./PhoneName.tsx";
import { StageDot } from "./StageDot.tsx";

export function Phone() {
	const error = useAndroidUi((s) => !!s.error);
	const res = useAndroidUi((s) => s.ran ?? s.res);
	const phase = useAndroidUi((s) => s.phase);
	const { width, height } = RES[res];
	// Device pixels are what "native" means: a 1080-wide phone is 540 CSS px wide on a 2x screen.
	const size = { "--pw": width, "--ph": height, "--native": `${nativeSize({ w: width, h: height }, devicePixelRatio).w}px` } as CSSProperties;
	return (
		<main id="left" aria-label="Android" style={size}>
			<div className="android-frame" onPointerDown={uiPhonePress}>
				<div className="android-screen">
					<canvas id="fb" width={width} height={height} tabIndex={0} hidden={error}
						aria-label="Android's screen: press and drag to touch, right click for Back, keys type once it has the focus" />
					<Circle hide={phase !== "landing" || error} />
					<FilesHud where="phone" />
				</div>
			</div>
			<StageDot where="corner" />
			<PhoneName />
			<FilesPortal />
			<FilesHud where="stage" />
			<FilesLive />
		</main>
	);
}
