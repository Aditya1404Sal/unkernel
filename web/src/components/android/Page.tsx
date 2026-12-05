// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The android page (android.html, rendered by android-main.tsx before android.ts runs), in unkernel.dev's look: in
// the landing ("center stage": Landing.tsx's words around the phone, with the circle, Circle.tsx, in its screen) and,
// once the phone starts, just the phone with one slim row under it (PhoneRow.tsx). Between them the page's cards over
// the phone (#fresh: a restore whose screen failed its check, with the link that boots fresh; #saved: a Save's three
// files and how to restore them); the toast; the CPU question; and the sheets, About (AboutSheet.tsx) and Details
// (DetailsSheet.tsx, which holds the console's log, #log: always mounted, as android.ts writes it from its load on).
import { useRef } from "react";
import { useAndroidUi } from "../../android-ui.ts";
import { ToastView } from "../ToastView.tsx";
import { AboutSheet } from "./AboutSheet.tsx";
import { CpuQuestion } from "./CpuQuestion.tsx";
import { DetailsSheet } from "./DetailsSheet.tsx";
import { Landing, LandingFoot } from "./Landing.tsx";
import { Phone } from "./Phone.tsx";
import { PhoneRow } from "./PhoneRow.tsx";

/** A file's size for #saved: MiB, or KiB under 0.1 MiB (the manifest). */
const size = (mib: number) => (mib < 0.1 ? `${Math.max(1, Math.round(mib * 1024))} KiB` : `${mib.toFixed(1)} MiB`);

export function Page() {
	const phase = useAndroidUi((s) => s.phase);
	return (
		<div id="android" data-phase={phase}>
			<Landing />
			<Notes />
			<Phone />
			<LandingFoot />
			<PhoneRow />
			<Toast />
			<CpuQuestion />
			<AboutSheet />
			<DetailsSheet />
		</div>
	);
}

/**
 * #fresh and #saved, cards over the phone, each hidden while it has nothing to say. #fresh's text and its link are
 * what a check reads ("This restore's screen failed its check (<why>): boot LineageOS fresh"). #saved's links are the
 * Save's files again, should the browser hold a download back.
 */
function Notes() {
	const fresh = useAndroidUi((s) => s.fresh);
	const saved = useAndroidUi((s) => s.saved);
	return (
		<div className="android-notes">
			<p id="fresh" role="alert" hidden={!fresh} className="android-note" data-tone="warn">
				{fresh && <>{`This restore's screen failed its check (${fresh.why}): `}<a href={fresh.href}>boot LineageOS fresh</a></>}
			</p>
			<section id="saved" hidden={!saved} aria-labelledby="saved-title" className="android-note">
				{saved && <>
					<h2 id="saved-title" className="android-note-title">Saved: this session has ended</h2>
					<p>Your browser downloads the three files. If it held one back, take it here:</p>
					<ul className="android-note-files">
						{saved.map((f) => (
							<li key={f.name}><a href={f.url} download={f.name}>{f.name}</a> <span>{size(f.mib)}</span></li>
						))}
					</ul>
					<p className="android-note-hint">To restore it, put the three files in one folder on a site that serves this page, then open this page with <span className="whitespace-nowrap">?restore=</span> and the URL of manifest.json.</p>
				</>}
			</section>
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
