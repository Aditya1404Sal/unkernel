// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The Debug panel's body (#debug-panel, SidePanel.tsx): the phone's Device settings (DevicePane.tsx) and adb
// (AdbPane.tsx), then at its foot Download status (the status file) and Details (#android-details: the sheet, whose
// Close gives the focus back here). Crashes and the live log are the bottom panel's tabs (BottomPanel.tsx).
import { useState } from "react";
import { androidUi, debugOff, statusApi, useAndroidUi } from "../../android-ui.ts";
import { STATUS_BUSY, STATUS_LABEL, STATUS_TIP } from "../../wasmdroid-text.ts";
import { AdbPane } from "./AdbPane.tsx";
import { DevicePane } from "./DevicePane.tsx";
import { openedBy } from "./sheet-focus.ts";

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
				<div className="dbg-pane" data-pane="device"><DevicePane /></div>
				<div className="dbg-pane" data-pane="adb"><AdbPane /></div>
			</div>
			<div className="b-panel-foot dbg-foot">
				<button type="button" className="cc-link dbg-statusfile" title={STATUS_TIP} disabled={busy || off} onClick={download}>{busy ? STATUS_BUSY : STATUS_LABEL}</button>
				<button id="android-details" type="button" className="cc-link" onClick={(e) => { openedBy(e.currentTarget); androidUi.set({ sheet: "details" }); }}>Details</button>
			</div>
		</>
	);
}
