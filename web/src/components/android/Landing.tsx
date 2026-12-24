// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The landing's words (wasmdroid-text.ts) in the column (Column.tsx), left-aligned, top to bottom: the brand row
// (BrandRow.tsx: the wordmark; How it works, Source, About, What's new), the headline and the lead; the save slot: Load from file
// (#load-file and its hidden file input #loadfile, both android.ts's; enabled once the visit waits for Start: a button
// with a hint beside it when the browser holds no saved phone and the page can load a file, else a quiet link) and why
// the last file was not loaded, with a link to its release's page (#load-release) when another kept release runs it;
// a hairline; the rows of what Start runs (Screen: the size switch and its one note, ResSwitch.tsx: what boots fresh
// on a version with a size that has no set, else the chosen size's; Phone: Full or Lite on Android 17 (KindSwitch.tsx; Lite fixes Screen at 480p); Android: the version switch and its note, AndroidSwitch.tsx, with a line
// when another served version keeps a saved phone, or 17's text on a page that serves 17 alone, where it comes after
// Screen; Download: what Start fetches, or that it is kept); the line of how it works (#how,
// which "How it works" scrolls to); a hairline; the requirements and the credits. The lead and the line of how it
// works name the visit's version. Shown only in the landing phase (android.css).
import { useAndroidUi } from "../../android-ui.ts";
import { hasPhoneRow } from "../../wasmdroid-kind.ts";
import { FOOT, HEADLINE, KIND_LABEL, LOAD_FILE_HINT, LOAD_FILE_LABEL, REQS, downloadRow, howSteps, leadText, openRelease, otherSavesText } from "../../wasmdroid-text.ts";
import { UploadIcon } from "../icons.tsx";
import { loadHref } from "../../releases.ts";
import { FILE_EXT } from "../../wasmdroid-file.ts";
import { AndroidSwitch } from "./AndroidSwitch.tsx";
import { BrandRow } from "./BrandRow.tsx";
import { KindSwitch } from "./KindSwitch.tsx";
import { ResSwitch } from "./ResSwitch.tsx";

export function Landing() {
	const phase = useAndroidUi((s) => s.phase);
	const has1440 = useAndroidUi((s) => s.has1440);
	const download = useAndroidUi((s) => downloadRow(s.downloadTotal, s.kept));
	const canLoad = useAndroidUi((s) => s.canLoad && !s.loading);
	const loading = useAndroidUi((s) => s.loading);
	const loadNote = useAndroidUi((s) => s.loadNote);
	const asButton = useAndroidUi((s) => s.savedPhone === null && s.unreadableSave === null && (s.canLoad || s.loading));
	const loadRelease = useAndroidUi((s) => s.loadRelease);
	const android = useAndroidUi((s) => s.android);
	const versions = useAndroidUi((s) => s.versions);
	const otherSaves = useAndroidUi((s) => s.otherSaves);
	const screenRow = phase === "landing" && has1440 && (
		<div className="cc-set"><span className="cc-label">Screen</span><ResSwitch /></div>
	);
	const kindRow = phase === "landing" && hasPhoneRow(android) && (
		<div className="cc-set"><span className="cc-label">{KIND_LABEL}</span><KindSwitch /></div>
	);
	const androidRow = (
		<div className="cc-set"><span className="cc-label">Android</span><AndroidSwitch />{otherSaves.length > 0 && <p className="android-pop-note">{otherSavesText(otherSaves)}</p>}</div>
	);
	return (
		<>
			<header className="android-landing-head">
				<BrandRow how />
				<h1 className="android-headline">{HEADLINE}</h1>
				<p className="android-lead">{leadText(android)}</p>
				<div className="android-save-slot">
					<div className="android-load-row">
						<button id="load-file" type="button" className={asButton ? "btn btn-sm" : "cc-link"} disabled={!canLoad} aria-busy={loading || undefined} aria-describedby={asButton ? "load-file-hint" : undefined}>
							{asButton && <UploadIcon size={16} />}{LOAD_FILE_LABEL}
						</button>
						{asButton && <p id="load-file-hint" className="android-load-hint">{LOAD_FILE_HINT}</p>}
					</div>
					<input id="loadfile" type="file" accept={FILE_EXT} hidden />
					{loadNote && <p role="alert" className="android-welcome-note">{loadNote}</p>}
					{loadRelease && <a id="load-release" className="cc-link" href={loadHref(loadRelease.path)}>{openRelease(loadRelease.id)}</a>}
				</div>
			</header>
			<hr className="android-col-rule" />
			{/* The running phone's switches are in the panel's Phone card: one of each mounted at a time, so their ids stay unique. */}
			<div className="android-col-rows">
				{/* With more than one version the version comes first: it decides which screens have a set. */}
				{versions.length > 1 ? <>{androidRow}{kindRow}{screenRow}</> : <>{kindRow}{screenRow}{androidRow}</>}
				{download && <div className="cc-set"><span className="cc-label">Download</span><span className="android-row-value">{download}</span></div>}
			</div>
			<p id="how" className="android-how">
				{howSteps(android).map((step, i) => <span key={step}>{i > 0 && <i aria-hidden="true">→ </i>}{step}</span>)}
			</p>
			<hr className="android-col-rule" />
			<footer className="android-foot"><span>{REQS}</span><span>{FOOT}</span></footer>
		</>
	);
}
