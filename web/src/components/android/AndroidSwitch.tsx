// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The Android version switch, "15 | 16 | 17" (the served versions only, ascending): #android-15, #android-16 and
// #android-17 in the Screen switch's look (ResSwitch.tsx, android.css .android-res). A pick goes through chooseAndroid
// (android-ui.ts): the version question first while a phone runs (AndroidQuestion.tsx), else a reload on that version.
// On the landing it has the version's note under it; in the running phone's settings (`running`) it has none. Off while
// a share is pending or arriving. A page that serves 17 alone shows the row's text (ANDROID_VERSION) on the landing and
// nothing in the settings. One switch is mounted at a time (the landing's, or the running phone's), so its ids stay unique.
import { chooseAndroid, switchOff, useAndroidUi } from "../../android-ui.ts";
import { VERSIONS, type AndroidVersion } from "../../android-versions.ts";
import { ANDROID_VERSION, versionNote } from "../../wasmdroid-text.ts";

export function AndroidSwitch({ running }: { running?: boolean }) {
	const android = useAndroidUi((s) => s.android);
	const versions = useAndroidUi((s) => s.versions);
	const here = useAndroidUi((s) => (s.phase === "phone") === !!running);
	const off = useAndroidUi(switchOff);
	if (versions.length < 2) return running ? null : <span className="android-row-value">{ANDROID_VERSION}</span>;
	if (!here) return null;
	// Each id written out: a template would make "android-" a prefix that every android-* id passes (android-ids.test.ts).
	return (
		<div className="android-res">
			<div role="radiogroup" aria-label="Android version" className="android-seg">
				{versions.includes("15") && <Item id="android-15" v="15" android={android} off={off} />}
				{versions.includes("16") && <Item id="android-16" v="16" android={android} off={off} />}
				{versions.includes("17") && <Item id="android-17" v="17" android={android} off={off} />}
			</div>
			{!running && <span className="android-res-note">{versionNote(VERSIONS[android])}</span>}
		</div>
	);
}

function Item({ id, v, android, off }: { id: string; v: AndroidVersion; android: AndroidVersion; off: boolean }) {
	return (
		<button id={id} type="button" role="radio" aria-checked={android === v} className="android-seg-item" disabled={off}
			onClick={() => chooseAndroid(v)}>{v}</button>
	);
}
