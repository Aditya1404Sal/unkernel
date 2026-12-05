// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// "Will my app work?" (#apk-panel): what an app needs to run on this phone, a popover over the phone's row. It opens
// from the row's "?" next to Install APK, and from a failed install (uiApkPanel(true)).
import { uiApkPanel, useAndroidUi } from "../../android-ui.ts";
import { APK_DOES_NOT, APK_WORKS } from "../../wasmdroid-text.ts";

export function ApkPanel() {
	const open = useAndroidUi((s) => s.apkPanel);
	return (
		<div id="apk-panel" role="dialog" aria-label="Will my app work?" hidden={!open} className="popover android-apk-panel">
			<h2 className="android-note-title">Will my app work?</h2>
			<h3>Works</h3>
			<ul>{APK_WORKS.map((t) => <li key={t}>{t}</li>)}</ul>
			<h3>Does not work</h3>
			<ul>{APK_DOES_NOT.map((t) => <li key={t}>{t}</li>)}</ul>
			<button type="button" className="btn btn-sm" onClick={() => uiApkPanel(false)}>Close</button>
		</div>
	);
}
