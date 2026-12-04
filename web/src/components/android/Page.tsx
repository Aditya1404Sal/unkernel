// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The android page (android.html, rendered by android-main.tsx before android.ts loads), in unkernel.dev's look: the
// top bar; the page's notes (#fresh: a restore whose screen failed its check, with the link that boots fresh;
// #saved: a Save's files); the phone; the dock with the settings popover; the toast; the CPU question; and the
// sheets, About and Details. Details holds the console's log (#log), which android.ts writes from its load on: it is
// rendered once, in a dialog that stays mounted while closed, and never again by React (no children).
import { Fragment, useRef } from "react";
import { androidUi, useAndroidUi } from "../../android-ui.ts";
import { statusLines } from "../../android-view.ts";
import { AlertButton, AlertContent, Dialog } from "../Dialog.tsx";
import { ToastView } from "../ToastView.tsx";
import { CpuQuestion } from "./CpuQuestion.tsx";
import { Dock } from "./Dock.tsx";
import { Phone } from "./Phone.tsx";
import { TopBar } from "./TopBar.tsx";

export function Page() {
	return (
		<div id="android">
			<TopBar />
			<Notes />
			<Phone />
			<Dock />
			<Toast />
			<CpuQuestion />
			<Sheets />
		</div>
	);
}

/** #fresh and #saved, each hidden while it has nothing to say. */
function Notes() {
	const fresh = useAndroidUi((s) => s.fresh);
	const saved = useAndroidUi((s) => s.saved);
	return (
		<div className="android-notes">
			<p id="fresh" role="alert" hidden={!fresh} className="android-note">
				{fresh && <>{`This restore's screen failed its check (${fresh.why}): `}<a href={fresh.href}>boot LineageOS fresh</a></>}
			</p>
			<p id="saved" hidden={!saved} className="android-note">
				{saved && <>
					{"Saved (put the three files in one folder on a site that serves this page, then ?restore=URL of manifest.json): "}
					{saved.map((f, i) => (
						<Fragment key={f.name}>{i ? ", " : ""}<a href={f.url} download={f.name}>{`${f.name} (${f.mib.toFixed(1)} MiB)`}</a></Fragment>
					))}
				</>}
			</p>
		</div>
	);
}

/** The toast (android-ui.ts uiToast); the last message stays while it fades out. */
function Toast() {
	const t = useAndroidUi((s) => s.toast);
	const last = useRef("");
	if (t) last.current = t.msg;
	return <ToastView msg={last.current} show={!!t} />;
}

/** About, and Details with the status lines and the log (#log, always mounted). */
function Sheets() {
	const sheet = useAndroidUi((s) => s.sheet);
	const what = useAndroidUi((s) => s.what);
	const status = useAndroidUi((s) => s.status);
	const close = () => androidUi.set({ sheet: null });
	return (
		<>
			<Dialog id="about" open={sheet === "about"} onCancel={close} size="sheet" labelledBy="about-title">
				{sheet === "about" && (
					<AlertContent id="about" icon="mark" title="Android on unkernel" msg={what || "LineageOS 24 (Android 17) on a Linux kernel compiled to WebAssembly, in this tab."}
						actions={<AlertButton kind="primary" onClick={close}>Close</AlertButton>} />
				)}
			</Dialog>
			<Dialog id="details" open={sheet === "details"} onCancel={close} size="sheet" labelledBy="details-title" className="android-details">
				<h2 id="details-title" className="alert-title">Details</h2>
				{sheet === "details" && <pre className="alert-detail android-status">{statusLines(status)}</pre>}
				<pre id="log" className="alert-detail" />
				<div className="alert-actions"><AlertButton kind="primary" onClick={close}>Close</AlertButton></div>
			</Dialog>
		</>
	);
}
