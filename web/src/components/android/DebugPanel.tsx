// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The Debug panel's body (#debug-panel, SidePanel.tsx): the app picker (the app Logcat and Crashes show), Device
// (DevicePane.tsx) and adb (AdbPane.tsx), then at its foot Download status and Details (#android-details, its sheet).
import { useId, useMemo, useState, type ReactNode } from "react";
import { androidUi, debugApi, debugOff, phoneDebugOf, statusApi, useAndroidUi, type AppRef } from "../../android-ui.ts";
import { DEBUG_PARTS, LOG_PICK_APP, PICK_LABEL, PICK_NONE, STATUS_BUSY, STATUS_LABEL, STATUS_TIP, logAppOption, pickNote } from "../../wasmdroid-text.ts";
import { DownloadIcon } from "../icons.tsx";
import { AdbPane } from "./AdbPane.tsx";
import { DevicePane } from "./DevicePane.tsx";
import { openedBy } from "./sheet-focus.ts";

/** A part of the panel under its label. */
function Part({ name, children }: { name: string; children: ReactNode }) {
	const id = useId();
	return <section className="b-sec dbg-part" aria-labelledby={id}><h3 id={id} className="b-label">{name}</h3>{children}</section>;
}

/** The picker: the app under test first, then the launcher apps (and the app followed, should no list have it). */
function AppPicker() {
	const app = useAndroidUi((s) => phoneDebugOf(s).app);
	const apps = useAndroidUi((s) => phoneDebugOf(s).apps);
	const picked = useAndroidUi((s) => phoneDebugOf(s).log.app);
	const options = useMemo(() => {
		const list: AppRef[] = [];
		for (const a of [app, ...apps, picked]) if (a && !list.some((x) => x.pkg === a.pkg)) list.push(a);
		return list;
	}, [app, apps, picked]);
	return <>
		<select className="field h-7 px-2 dbg-pick" aria-label={PICK_LABEL} value={picked?.pkg ?? ""} onChange={(e) => debugApi()?.pickApp(e.target.value)}>
			{!picked && <option value="">{LOG_PICK_APP}</option>}
			{options.map((a) => <option key={a.pkg} value={a.pkg}>{logAppOption(a)}</option>)}
		</select>
		<p className="b-note">{picked ? pickNote(picked.pkg === app?.pkg) : PICK_NONE}</p>
	</>;
}

export function DebugPanel() {
	const off = useAndroidUi((s) => debugOff(s) || s.saving);
	const [busy, setBusy] = useState(false);
	const download = () => {
		setBusy(true);
		void (statusApi()?.download() ?? Promise.resolve()).then(() => setBusy(false), () => setBusy(false));
	};
	return (
		<>
			<div className="dbg-body">
				<Part name={DEBUG_PARTS.app}><AppPicker /></Part>
				<Part name={DEBUG_PARTS.device}><div className="dbg-pane" data-pane="device"><DevicePane /></div></Part>
				<Part name={DEBUG_PARTS.adb}><div className="dbg-pane" data-pane="adb"><AdbPane /></div></Part>
			</div>
			<div className="b-panel-foot dbg-foot">
				<button type="button" className="b-btn small dbg-statusfile" title={STATUS_TIP} disabled={busy || off} onClick={download}><DownloadIcon size={13} stroke={1.8} />{busy ? STATUS_BUSY : STATUS_LABEL}</button>
				<button id="android-details" type="button" className="b-btn small" onClick={(e) => { openedBy(e.currentTarget); androidUi.set({ sheet: "details" }); }}>Details</button>
			</div>
		</>
	);
}
