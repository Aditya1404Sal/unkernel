// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The Phones panel (SidePanel.tsx). Before Start: a shared phone's card (ShareCards.tsx ReceiveCard), the welcome card
// of a saved phone, the update or gone card of one of another build, or the card of one this page cannot read
// (SaveCards.tsx), then New phone: what Start runs (the version, Full or Lite on Android 17, the screen size, the
// download). While Android runs: This phone (ThisPhone.tsx). In both, the saved phones (PhonesDrawer.tsx), and before
// Start at the foot Load from file (#load-file and its hidden input #loadfile, android.ts's at its load: always
// rendered; enabled once the visit waits for Start: a button with a hint when the browser holds no saved phone and the
// page can load a file, else a quiet link) with why the last file was not loaded and its release's page (#load-release).
import { useAndroidUi } from "../../android-ui.ts";
import { loadHref } from "../../releases.ts";
import { FILE_EXT } from "../../wasmdroid-file.ts";
import { hasPhoneRow } from "../../wasmdroid-kind.ts";
import { KIND_LABEL, LOAD_FILE_HINT, LOAD_FILE_LABEL, downloadRow, openRelease, otherSavesText } from "../../wasmdroid-text.ts";
import { UploadIcon } from "../icons.tsx";
import { AndroidSwitch } from "./AndroidSwitch.tsx";
import { KindSwitch } from "./KindSwitch.tsx";
import { PhonesDrawer } from "./PhonesDrawer.tsx";
import { ResSwitch } from "./ResSwitch.tsx";
import { UnreadableCard, UpdateCard, WelcomeCard } from "./SaveCards.tsx";
import { ReceiveCard } from "./ShareCards.tsx";
import { ThisPhone } from "./ThisPhone.tsx";

export function PhonesPanel() {
	const landing = useAndroidUi((s) => s.phase === "landing");
	return (
		<>
			<div className="b-group b-landing-only" hidden={!landing}>
				<ReceiveCard /><WelcomeCard /><UpdateCard /><UnreadableCard />
				<NewPhone />
			</div>
			<div className="b-group b-phone-only" hidden={landing}><ThisPhone /></div>
			<PhonesDrawer />
			<LoadFile hidden={!landing} />
		</>
	);
}

/** What Start runs: one row each, a label and its switch (the running phone's are in Settings: one mounted at a time, so their ids stay unique). */
function NewPhone() {
	const landing = useAndroidUi((s) => s.phase === "landing");
	const has1440 = useAndroidUi((s) => s.has1440);
	const download = useAndroidUi((s) => downloadRow(s.downloadTotal, s.kept));
	const android = useAndroidUi((s) => s.android);
	const versions = useAndroidUi((s) => s.versions);
	const otherSaves = useAndroidUi((s) => s.otherSaves);
	const screenRow = landing && has1440 && <div className="cc-set"><span className="cc-label">Screen</span><ResSwitch /></div>;
	const kindRow = landing && hasPhoneRow(android) && <div className="cc-set"><span className="cc-label">{KIND_LABEL}</span><KindSwitch /></div>;
	const androidRow = (
		<div className="cc-set"><span className="cc-label">Android</span><AndroidSwitch />{otherSaves.length > 0 && <p className="android-pop-note">{otherSavesText(otherSaves)}</p>}</div>
	);
	return (
		<section className="b-newphone android-col-rows" aria-label="New phone">
			<h3 className="b-label">New phone</h3>
			{/* With more than one version the version comes first: it decides which screens have a set. */}
			{versions.length > 1 ? <>{androidRow}{kindRow}{screenRow}</> : <>{kindRow}{screenRow}{androidRow}</>}
			{download && <div className="cc-set"><span className="cc-label">Download</span><span className="android-row-value">{download}</span></div>}
		</section>
	);
}

function LoadFile({ hidden }: { hidden: boolean }) {
	const canLoad = useAndroidUi((s) => s.canLoad && !s.loading);
	const loading = useAndroidUi((s) => s.loading);
	const loadNote = useAndroidUi((s) => s.loadNote);
	const asButton = useAndroidUi((s) => s.savedPhone === null && s.unreadableSave === null && (s.canLoad || s.loading));
	const loadRelease = useAndroidUi((s) => s.loadRelease);
	return (
		<div className="b-panel-foot android-save-slot" hidden={hidden}>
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
	);
}
