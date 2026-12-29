// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The Android version switch: New phone's list before Start (each version, then 17 L; a pick sets the stage's Start),
// and "15 | 16 | 17" in Settings while a phone runs (chooseAndroid's question). One mounted at a time: ids stay unique.
import { PHONE_KINDS } from "../../android-manifest.ts";
import { chooseAndroid, pickNewPhone, stageContinues, switchOff, useAndroidUi } from "../../android-ui.ts";
import { VERSIONS, type AndroidVersion } from "../../android-versions.ts";
import { hasPhoneRow } from "../../wasmdroid-kind.ts";
import { KIND_NOTE_FULL, KIND_NOTE_LITE, phoneItem, versionNote } from "../../wasmdroid-text.ts";
import type { Variant } from "../../wasmdroid-visit.ts";
import { FULL_MEMORY_MIB } from "../../wasmdroid.ts";

export function AndroidSwitch({ running }: { running?: boolean }) {
	const android = useAndroidUi((s) => s.android);
	const kind = useAndroidUi((s) => s.kind);
	const versions = useAndroidUi((s) => s.versions);
	const here = useAndroidUi((s) => (s.phase === "phone") === !!running);
	const off = useAndroidUi(switchOff);
	if (!here || (running && versions.length < 2)) return null;
	// Each id written out: a template would make "android-" a prefix that every android-* id passes (android-ids.test.ts).
	return (
		<>
			<div role="radiogroup" aria-label="Android version" className={running ? "android-seg" : "b-vlist"}>
				{versions.includes("15") && <Item id="android-15" v="15" kind="full" running={running} off={off} />}
				{versions.includes("16") && <Item id="android-16" v="16" kind="full" running={running} off={off} />}
				{versions.includes("17") && <Item id="android-17" v="17" kind="full" running={running} off={off} />}
				{!running && versions.includes("17") && <Item id="kind-lite" v="17" kind="lite" off={off} />}
			</div>
			{!running && (
				<p className="b-note">{versionNote(VERSIONS[android])}{hasPhoneRow(android) && <><br />{kind === "lite" ? KIND_NOTE_LITE : KIND_NOTE_FULL}</>}</p>
			)}
		</>
	);
}

/** One phone of the list (its number, its words, its memory), or one version of the running switch. */
function Item({ id, v, kind, running, off }: { id: string; v: AndroidVersion; kind: Variant; running?: boolean; off: boolean }) {
	// Before Start the stage's phone: none while the stage continues the saved one.
	const picked = useAndroidUi((s) => (running ? s.android === v : s.android === v && s.kind === kind && !stageContinues(s)));
	const item = phoneItem(v, kind, kind === "lite" ? PHONE_KINDS.lite : FULL_MEMORY_MIB ?? PHONE_KINDS.full);
	return (
		<button id={id} type="button" role="radio" aria-checked={picked} className={running ? "android-seg-item" : "b-vitem"} disabled={off}
			aria-label={running ? undefined : `Android ${v}, ${item.words}, ${item.size}`} onClick={() => (running ? chooseAndroid(v) : pickNewPhone(v, kind))}>
			{running ? v : <><span className="b-vitem-n">{item.n}</span><span className="b-vitem-w">{item.words}</span><span className="b-vitem-t">{item.size}</span></>}
		</button>
	);
}
