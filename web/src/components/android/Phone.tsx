// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The phone (#left): Android's screen, the 720x1280 canvas #fb that android.ts paints and takes input on, in a frame
// with round corners, unkernel.dev's line colour and a window's shadow, as tall as the page leaves it (android.css).
// #left is where an APK is dropped (android-apk.ts toggles its `drop` class, so React gives it none). The canvas has
// no border or padding (a check maps taps by its content box) and stays the page's first canvas. A visit that cannot
// run Android shows a card with why in the frame instead; the canvas stays, hidden. A press on the phone takes a toast
// away (uiPhonePress; in narrow windows a toast covers the phone's top).
import { uiPhonePress, useAndroidUi } from "../../android-ui.ts";
import { ErrorCard } from "../Dialog.tsx";

export function Phone() {
	const error = useAndroidUi((s) => s.error);
	return (
		<main id="left" aria-label="Android">
			<div className="android-frame" onPointerDown={uiPhonePress}>
				<canvas id="fb" width={720} height={1280} tabIndex={0} hidden={!!error}
					aria-label="Android's screen: press and drag to touch, right click for Back, keys type once it has the focus" />
				{error && <ErrorCard id="android-error" title={error.title} msg={error.msg} />}
			</div>
		</main>
	);
}
