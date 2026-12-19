// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The Debug panel's adb tab: Allow adb, the relay's line with Check again, then the steps (the relay guide, adb connect
// on the tab's port with Copy, the install command), Android's question and the notes. The switch and Check again go
// through adb's session (adbApi); the port is the relay's once it listens, else the tab's phone's own.
import { useId } from "react";
import { adbPortShown, adbStatus } from "../../android-adb.ts";
import { adbApi, openRelayGuide, phoneDebugOf, useAndroidUi } from "../../android-ui.ts";
import {
	ADB_ALLOW, ADB_ASK, ADB_CHECK_AGAIN, ADB_IN_TERMINAL, ADB_INSTALL, ADB_INSTALL_COMMAND, ADB_OFF_NOTE, ADB_ONLY_HERE, ADB_RELAY_LINE, ADB_STEP_CONNECT,
	ADB_STEP_RELAY, adbConnectCommand,
} from "../../wasmdroid-text.ts";
import { Cmd } from "./RelaySheet.tsx";

export function AdbPane() {
	const adb = useAndroidUi((s) => phoneDebugOf(s).adb);
	const phone = useAndroidUi((s) => s.debug.phone);
	const cmdId = useId();
	const st = adbStatus(adb, phone);
	const [before, link, after] = ADB_RELAY_LINE;
	const [ask, question, tap] = ADB_ASK;
	return (
		<div className="dbg-adb relay-guide">
			<div className="dbg-adb-a">
				<div className="cc-card">
					<div className="cc-card-row dbg-switch-row">
						<span>{ADB_ALLOW}</span>
						<button type="button" role="switch" aria-checked={adb.allow} aria-label={ADB_ALLOW} className="dbg-switch" onClick={() => void adbApi()?.allow(!adb.allow)} />
					</div>
				</div>
				<p className="android-pop-note">{ADB_OFF_NOTE}</p>
				{st && (
					<p className="dbg-status" data-state={st.tone === "ok" ? "ok" : st.tone === "warn" ? "none" : undefined} role="status">
						<span className="cc-dot" data-tone={st.tone ?? undefined} aria-hidden="true" />
						<span className="dbg-status-text">{st.text}</span>
						{st.again && <button type="button" className="cc-link dbg-recheck" onClick={() => void adbApi()?.check()}>{ADB_CHECK_AGAIN}</button>}
					</p>
				)}
				{adb.note && <p className="android-pop-note dbg-adb-note">{adb.note}</p>}
			</div>
			<div className="dbg-adb-b">
				<ol className="relay-steps">
					<li>
						<h3>{ADB_STEP_RELAY}</h3>
						<p className="relay-small">{before}<button type="button" className="android-sheet-link" onClick={openRelayGuide}>{link}</button>{after}</p>
					</li>
					<li>
						<h3>{ADB_STEP_CONNECT}</h3>
						<p className="relay-small">{ADB_IN_TERMINAL}</p>
						<Cmd id={cmdId} text={adbConnectCommand(adbPortShown(adb, phone))} />
						<p className="relay-small">{ADB_INSTALL} <code>{ADB_INSTALL_COMMAND}</code></p>
					</li>
				</ol>
				<p className="dbg-adb-ask">{ask}<q>{question}</q>{tap}</p>
				<p className="android-pop-note">{ADB_ONLY_HERE}</p>
			</div>
		</div>
	);
}
