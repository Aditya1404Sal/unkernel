// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The Phone row, "Full | Lite" (#kind-full, #kind-lite) in the Screen switch's look (ResSwitch.tsx): Android 17's choice
// between the full phone and the lite one, with the chosen one's note under it. A pick stores the choice and reloads
// (chooseKind, android-ui.ts). On the landing only, and only for a version with the row (wasmdroid-kind.ts).
import { chooseKind, switchOff, useAndroidUi } from "../../android-ui.ts";
import { hasPhoneRow } from "../../wasmdroid-kind.ts";
import { KIND_FULL, KIND_LITE, KIND_NOTE_FULL, KIND_NOTE_LITE } from "../../wasmdroid-text.ts";

export function KindSwitch() {
	const android = useAndroidUi((s) => s.android);
	const kind = useAndroidUi((s) => s.kind);
	const off = useAndroidUi(switchOff);
	if (!hasPhoneRow(android)) return null;
	return (
		<div className="android-res">
			<div role="radiogroup" aria-label="Phone" className="android-seg">
				<button id="kind-full" type="button" role="radio" aria-checked={kind === "full"} className="android-seg-item" disabled={off} onClick={() => chooseKind("full")}>{KIND_FULL}</button>
				<button id="kind-lite" type="button" role="radio" aria-checked={kind === "lite"} className="android-seg-item" disabled={off} onClick={() => chooseKind("lite")}>{KIND_LITE}</button>
			</div>
			<span className="android-res-note">{kind === "lite" ? KIND_NOTE_LITE : KIND_NOTE_FULL}</span>
		</div>
	);
}
