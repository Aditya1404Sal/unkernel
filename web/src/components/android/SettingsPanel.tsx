// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The Settings panel (SidePanel.tsx; More in the phone layout). The group Phone, a card of rows, a label and its control
// at the end each: on a page that serves more than one version and while the phone runs, Android (AndroidSwitch.tsx: a
// pick asks first, AndroidQuestion.tsx, then reloads the page on that version); CPUs, #cpus, a native select that
// android-cpus.ts fills and listens to (its options, value and disabled are android.ts's: React renders it once,
// disabled, and never writes it again); while the phone runs, Screen (ResSwitch.tsx: a change restarts Android at once,
// after its question); Theme, Auto, Dark or Light, the page's theme (android-theme.ts), which Android's night mode
// follows: three radio inputs drawn as a segmented control (android.css .android-seg); under the card the note that CPUs
// and Screen restart Android. This browser, before Start while the download is kept: Delete everything (#delete; asks
// #delete-yes or #delete-no first, its question naming the saved phones it deletes too, every one of the version no
// other tab runs, deleteSavesLine, and offering #download-first, the copy as a file of the one it names when this page
// reads it, which android.ts wires). Help: Will my app work? (ApkPanel.tsx), Report a problem (#android-report-open:
// the report's two links, which android.ts makes at each click) and Details (#settings-details: the sheet, whose Close
// gives the focus back here).
import { useEffect, useState, type ChangeEvent } from "react";
import { THEME_KEY, type ThemePref } from "../../android-theme.ts";
import { androidUi, pageTheme, reloadWith, useAndroidUi, type AndroidUi } from "../../android-ui.ts";
import { sharedCircle } from "../../shared-circle.ts";
import { CANCEL_LABEL, DELETE_LABEL, DOWNLOAD_FIRST, NO_STORAGE, PHONE_LABEL, REPORT_PROBLEM_LABEL, THEME_LABEL, canDelete, deleteAsk, deleteSavesLine, phoneRestartNote } from "../../wasmdroid-text.ts";
import { FlagIcon, HelpIcon, ListIcon } from "../icons.tsx";
import { AndroidSwitch } from "./AndroidSwitch.tsx";
import { ReportLinks } from "./ReportLinks.tsx";
import { ResSwitch } from "./ResSwitch.tsx";
import { openedBy } from "./sheet-focus.ts";

const LOOKS: Array<[ThemePref, string]> = [["auto", "Auto"], ["dark", "Dark"], ["light", "Light"]];
/** In the phone layout the panel is a sheet: a part of it that opens over the page closes it first. */
const sheetClosed = (s: AndroidUi): Partial<AndroidUi> => (s.layout === "stack" ? { bench: { ...s.bench, panel: null } } : {});

export function SettingsPanel() {
	const [look, setLook] = useState<ThemePref>(() => pageTheme.pref());
	const [reporting, setReporting] = useState(false);
	// The choice made in another tab (unkernel.dev's Settings).
	useEffect(() => {
		const f = (e: StorageEvent) => { if (e.key === THEME_KEY || e.key === null) setLook(pageTheme.pref()); };
		addEventListener("storage", f);
		return () => removeEventListener("storage", f);
	}, []);
	const pick = (e: ChangeEvent<HTMLInputElement>) => {
		pageTheme.set(e.currentTarget.value as ThemePref);
		setLook(pageTheme.pref());
	};
	const phase = useAndroidUi((s) => s.phase);
	const has1440 = useAndroidUi((s) => s.has1440);
	const screen = phase === "phone" && has1440;
	const versionRow = useAndroidUi((s) => s.phase === "phone" && s.versions.length > 1);
	const apkPanel = useAndroidUi((s) => s.apkPanel);
	const report = useAndroidUi((s) => s.report);
	return (
		<>
			<div className="cc-settings">
				<h3 className="cc-group">{PHONE_LABEL}</h3>
				<div className="cc-card">
					{versionRow && <div className="cc-card-row"><span>Android</span><AndroidSwitch running /></div>}
					<div className="cc-card-row">
						<label htmlFor="cpus">CPUs</label>
						<select id="cpus" className="field h-7 px-2" disabled />
					</div>
					{/* The New phone group has its own switch: one mounted at a time, so its ids stay unique. */}
					{screen && <div className="cc-card-row"><span>Screen</span><ResSwitch running /></div>}
					<div role="radiogroup" aria-labelledby="look-label" className="cc-card-row">
						<span id="look-label">{THEME_LABEL}</span>
						<span className="android-seg">
							{LOOKS.map(([value, label]) => (
								<label key={value} className="android-seg-item">
									<input id={`look-${value}`} name="look" type="radio" value={value} checked={look === value} onChange={pick} className="sr-only" />
									{label}
								</label>
							))}
						</span>
					</div>
				</div>
				<p className="android-pop-note cc-card-note">{phoneRestartNote(screen)}</p>
			</div>
			<DeleteAll />
			<nav className="cc-links" aria-label="Help">
				<button type="button" className="cc-link-tile" aria-expanded={apkPanel} aria-controls="apk-panel"
					onClick={() => androidUi.set((s) => ({ ...sheetClosed(s), apkPanel: !s.apkPanel }))}><HelpIcon size={16} /><span>Will my app work?</span></button>
				<button id="android-report-open" type="button" className="cc-link-tile" aria-expanded={reporting} aria-controls="android-report" onClick={() => setReporting(!reporting)}>
					<FlagIcon size={16} /><span>{REPORT_PROBLEM_LABEL}</span></button>
				<button id="settings-details" type="button" className="cc-link-tile" onClick={(e) => { openedBy(e.currentTarget); androidUi.set((s) => ({ ...sheetClosed(s), sheet: "details" })); }}>
					<ListIcon size={16} /><span>Details</span></button>
			</nav>
			<div id="android-report" className="cc-report" hidden={!reporting}>{report && <ReportLinks links={report} />}</div>
		</>
	);
}

/** Delete everything: shown before Start while the download is kept in storage; its question in its place. */
function DeleteAll() {
	const ready = useAndroidUi((s) => s.circle.kind === "ready" && !sharedCircle(s.receive));
	const kept = useAndroidUi((s) => s.kept);
	const confirm = useAndroidUi((s) => s.confirmDelete === "circle");
	const noStorage = useAndroidUi((s) => s.noStorage);
	const deletes = useAndroidUi((s) => s.deletes);
	const android = useAndroidUi((s) => s.android);
	if (!ready || !canDelete(kept)) return null;
	return (
		<div className="cc-settings b-delete-all">
			<h3 className="cc-group">This browser</h3>
			{confirm ? (
				<span className="android-delete">
					<span role="status">{noStorage ? NO_STORAGE : deleteAsk(kept!.bytes)}{!noStorage && deletes && deletes.count > 0 && ` ${deleteSavesLine(deletes, android, new Date())}`}</span>
					{!noStorage && deletes?.count === 1 && deletes.readable && <button id="download-first" type="button" className="btn btn-sm">{DOWNLOAD_FIRST}</button>}
					{!noStorage && <button id="delete-yes" type="button" className="btn btn-sm" onClick={() => reloadWith("delete")}>{DELETE_LABEL}</button>}
					<button id="delete-no" type="button" className="btn btn-sm" onClick={() => androidUi.set({ confirmDelete: null, noStorage: false })}>{CANCEL_LABEL}</button>
				</span>
			) : (
				<button id="delete" type="button" className="android-textbtn" onClick={() => androidUi.set({ confirmDelete: "circle", noStorage: false })}>{DELETE_LABEL}</button>
			)}
		</div>
	);
}
