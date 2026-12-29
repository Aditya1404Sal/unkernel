// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// "Will my app work?" (#apk-panel): what an app needs to run on this phone. It opens from Settings' "Will my app
// work?" (SettingsPanel.tsx), the top bar's "?" (TopBar.tsx) and a failed install (uiApkPanel(true)): a popover under
// the top bar, which takes the focus on a stacked page unless the screen has it.
import { useEffect, useRef } from "react";
import { uiApkPanel, useAndroidUi } from "../../android-ui.ts";
import { APK_WORKS, apkDoesNot } from "../../wasmdroid-text.ts";
import { LOCAL_RUN } from "../../wasmdroid.ts";

export function ApkPanel() {
	const open = useAndroidUi((s) => s.apkPanel);
	const wide = useAndroidUi((s) => s.layout === "wide");
	const box = useRef<HTMLDivElement>(null);
	useEffect(() => {
		if (!open) return;
		if (wide) box.current?.scrollIntoView({ block: "nearest" });
		else if (document.activeElement?.id !== "fb") box.current?.focus({ preventScroll: true });
	}, [open, wide]);
	return (
		<div ref={box} id="apk-panel" role="dialog" aria-label="Will my app work?" hidden={!open} tabIndex={-1} className="popover android-apk-panel">
			<h2 className="android-note-title">Will my app work?</h2>
			<h3>Works</h3>
			<ul>{APK_WORKS.map((t) => <li key={t}>{t}</li>)}</ul>
			<h3>Does not work</h3>
			<ul>{apkDoesNot(LOCAL_RUN).map((t) => <li key={t}>{t}</li>)}</ul>
			<button type="button" className="btn btn-sm" onClick={() => uiApkPanel(false)}>Close</button>
		</div>
	);
}
