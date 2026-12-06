// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The phone (#left): Android's screen, the canvas #fb that android.ts paints and takes input on, in a frame with round
// corners, unkernel.dev's line colour and a window's shadow. In the landing the circle (Circle.tsx) is in its screen.
// Once it runs the frame is as large as the page leaves it, at the chosen screen size's own ratio and drawn at most at
// its native size (scaled down, never up, so it stays sharp; android.css).
// #left is where an APK is dropped (android-apk.ts toggles its `drop` class, so React gives it none). The canvas has
// no border or padding (a check maps taps by its content box) and stays the page's first canvas. A visit that cannot
// run Android shows a card with why in the frame instead. A press on the phone takes a toast away (uiPhonePress).
import type { CSSProperties } from "react";
import { uiPhonePress, useAndroidUi } from "../../android-ui.ts";
import { RES } from "../../wasmdroid-visit.ts";
import { ErrorCard } from "../Dialog.tsx";
import { ReportLinks } from "./ReportLinks.tsx";
import { Circle } from "./Circle.tsx";

export function Phone() {
	const error = useAndroidUi((s) => s.error);
	const res = useAndroidUi((s) => s.ran ?? s.res);
	const phase = useAndroidUi((s) => s.phase);
	const report = useAndroidUi((s) => s.report);
	const { width, height } = RES[res];
	// Device pixels are what "native" means: a 1080-wide phone is 540 CSS px wide on a 2x screen.
	const dpr = typeof devicePixelRatio === "number" && devicePixelRatio > 0 ? devicePixelRatio : 1;
	const size = { "--pw": width, "--ph": height, "--native": `${width / dpr}px` } as CSSProperties;
	return (
		<main id="left" aria-label="Android">
			<div className="android-frame" style={size} onPointerDown={uiPhonePress}>
				<canvas id="fb" width={width} height={height} tabIndex={0} hidden={!!error}
					aria-label="Android's screen: press and drag to touch, right click for Back, keys type once it has the focus" />
				<Circle hide={phase !== "landing" || !!error} />
				{error && <ErrorCard id="android-error" title={error.title} msg={error.msg} actions={report ? <ReportLinks links={report} /> : undefined} />}
			</div>
		</main>
	);
}
