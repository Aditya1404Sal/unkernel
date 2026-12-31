// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The Phones panel: before Start a share that arrives, Recent, New phone, Saved phones and Load from file; while Android
// runs This phone, its list of rows (Other phones last) and New phone in a new tab. Every part mounted from the first paint, hidden otherwise.
// In the phone layout New phone is the sheet's: the versions in a 2 x 2 grid and Start under them.
import { useAndroidUi } from "../../android-ui.ts";
import { runCommand } from "../../commands.ts";
import { loadHref } from "../../releases.ts";
import { FILE_EXT } from "../../wasmdroid-file.ts";
import { CPUS_LABEL, HUMAN_ON_PHONE, LOAD_FILE_HINT, LOAD_FILE_LABEL, LOAD_FILE_ONCE, NEW_PHONE_LABEL, SCREEN_LABEL, downloadRow, openRelease, otherSavesText } from "../../wasmdroid-text.ts";
import { PlayIcon, UploadIcon } from "../icons.tsx";
import { AndroidSwitch } from "./AndroidSwitch.tsx";
import { CpuSeg } from "./CpuSeg.tsx";
import { PhonesDrawer } from "./PhonesDrawer.tsx";
import { ResSwitch } from "./ResSwitch.tsx";
import { UnreadableCard, UpdateCard, WelcomeCard } from "./SaveCards.tsx";
import { ReceiveCard } from "./ShareCards.tsx";
import { useStart } from "./StartBlock.tsx";
import { NewTabFoot, ThisPhone, ThisPhoneRows } from "./ThisPhone.tsx";

export function PhonesPanel() {
	const landing = useAndroidUi((s) => s.phase === "landing");
	return (
		<>
			<div className="b-group b-landing-only" hidden={!landing}>
				<ReceiveCard /><WelcomeCard /><UpdateCard /><UnreadableCard />
				<NewPhone />
			</div>
			<div className="b-group b-phone-only" hidden={landing}><ThisPhone /></div>
			{/* While Android runs, one framed list: This phone's rows, then Other phones; before Start, no box of its own. */}
			<div className={landing ? "contents" : "b-list"}>
				<ThisPhoneRows hidden={landing} />
				<PhonesDrawer />
			</div>
			<NewTabFoot hidden={landing} />
			<LoadFile hidden={!landing} />
		</>
	);
}

/** What Start runs: the version list, then Screen and CPUs (the running phone's are in Settings), and its download. */
function NewPhone() {
	// Before Start only: Settings' Screen switch has the same ids while a phone runs.
	const screen = useAndroidUi((s) => s.phase === "landing" && s.has1440);
	const download = useAndroidUi((s) => downloadRow(s.downloadTotal, s.kept));
	const otherSaves = useAndroidUi((s) => s.otherSaves);
	return (
		<section className="b-sec b-newphone" aria-labelledby="new-phone-label">
			<h3 id="new-phone-label" className="b-label">{NEW_PHONE_LABEL}</h3>
			<AndroidSwitch />
			{otherSaves.length > 0 && <p className="b-note">{otherSavesText(otherSaves)}</p>}
			<div className="b-opts">
				{screen && <div className="b-opt"><span className="b-opt-k">{SCREEN_LABEL}</span><ResSwitch /></div>}
				<div className="b-opt"><span className="b-opt-k">{CPUS_LABEL}</span><CpuSeg /></div>
				{download && <div className="b-opt"><span className="b-opt-k">Download</span><span className="b-mono b-opt-v">{download}</span></div>}
			</div>
			<SheetStart />
		</section>
	);
}

/**
 * The sheet's Start (no id: the stage's #start is the one android.ts takes): its words and its press, which the stage's
 * own Start gives way to while the sheet is open, on a foot kept at the sheet's bottom. Not on a wide page, nor while
 * the stage continues the saved phone (Recent's Continue is the sheet's press then) or says a sentence in Start's place.
 */
function SheetStart() {
	const stack = useAndroidUi((s) => s.layout === "stack");
	const { loading, receiving, continues, shared, says, ready, label } = useStart();
	const asks = useAndroidUi((s) => s.humanAsks);
	return (
		<div className="b-sheet-foot" hidden={!stack || continues || shared !== null || says}>
			{asks && <p className="b-note b-sheet-ask" role="status">{HUMAN_ON_PHONE}</p>}
			<button type="button" className="b-start b-sheet-start" disabled={!ready || loading || receiving} onClick={() => runCommand("start")}>
				<span className="b-start-l"><PlayIcon size={12} /><span className="b-start-t">{label}</span></span>
			</button>
		</div>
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
				<span className="b-note b-load-once">· {LOAD_FILE_ONCE}</span>
				{asButton && <p id="load-file-hint" className="android-load-hint">{LOAD_FILE_HINT}</p>}
			</div>
			<input id="loadfile" type="file" accept={FILE_EXT} hidden />
			{loadNote && <p role="alert" className="android-welcome-note">{loadNote}</p>}
			{loadRelease && <a id="load-release" className="cc-link" href={loadHref(loadRelease.path)}>{openRelease(loadRelease.id)}</a>}
		</div>
	);
}
