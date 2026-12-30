// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Settings: a search over its rows (settings-search.ts), then Phone (Android, CPUs, Screen, Kind, the restart line,
// Theme: the store's choice, which the command list sets too), This browser (each version's download, the saved
// phones, Delete everything), Help (Keyboard shortcuts first, with its key) and the report's box (#android-report). A
// search hides rows and never unmounts them: android.ts wires #cpus.
import { useEffect, useState, type ChangeEvent, type KeyboardEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import type { ThemePref } from "../../android-theme.ts";
import { androidUi, openNews, panelShown, pageTheme, phonesApi, reloadWith, uiDownloads, uiPalette, uiPanel, useAndroidUi, type AndroidUi } from "../../android-ui.ts";
import type { AndroidVersion } from "../../android-versions.ts";
import { modKey } from "../../commands.ts";
import { settingsMatch } from "../../settings-search.ts";
import { sharedCircle } from "../../shared-circle.ts";
import { hasPhoneRow } from "../../wasmdroid-kind.ts";
import { storedBytes } from "../../wasmdroid-store.ts";
import {
	APP_WORKS_LABEL, CANCEL_LABEL, CPUS_LABEL, DELETE_DOWNLOAD_LABEL, DELETE_EVERYTHING_LABEL, DELETE_LABEL, DETAILS_LABEL, DOWNLOAD_FIRST, KEYS_LABEL, KIND_FULL, KIND_LABEL, KIND_LITE, LEGAL_LINK,
	LICENCES_LINK, NEWS_LABEL, NO_STORAGE, PHONE_LABEL, PHONE_RESTART_NOTE, REPORT_PROBLEM_LABEL, SAVED_PHONES_ROW, SETTINGS_SEARCH_LABEL, SETTINGS_WORDS, THEME_LABEL,
	THIS_BROWSER_LABEL, canDelete, deleteAsk, deleteSavesLine, downloadName, savedTotal, settingsNone, sizeText,
} from "../../wasmdroid-text.ts";
import type { Variant } from "../../wasmdroid-visit.ts";
import { SITE } from "../../wasmdroid.ts";
import { ChevronIcon, SearchIcon, TrashIcon } from "../icons.tsx";
import { AndroidSwitch } from "./AndroidSwitch.tsx";
import { CpuSeg } from "./CpuSeg.tsx";
import { ReportLinks } from "./ReportLinks.tsx";
import { ResSwitch } from "./ResSwitch.tsx";
import { openedBy } from "./sheet-focus.ts";

const LOOKS: Array<[ThemePref, string]> = [["auto", "Auto"], ["dark", "Dark"], ["light", "Light"]];
const KINDS: Array<[Variant, string]> = [["full", KIND_FULL], ["lite", KIND_LITE]];
/** In the phone layout the panel is a sheet: a part of it that opens over the page closes it first. */
const sheetClosed = (s: AndroidUi): Partial<AndroidUi> => (s.layout === "stack" ? { bench: { ...s.bench, panel: null } } : {});
/** Delete everything: before Start, while the download is kept in storage. */
const canDeleteAll = (s: AndroidUi) => s.circle.kind === "ready" && !sharedCircle(s.receive) && canDelete(s.kept);

/** Esc in the search field clears its text; with none it is left to the panel, which keeps open for a field's. */
export function searchKey(e: Pick<KeyboardEvent, "key" | "preventDefault">, q: string, clear: () => void) {
	if (e.key !== "Escape" || !q) return;
	e.preventDefault();
	clear();
}

/** Delete download for the running phone: This phone's Advanced opens and its #delete-download asks, its Cancel focused. */
function deleteDownload() {
	flushSync(() => { uiPanel("phones"); androidUi.set({ advanced: true }); });
	flushSync(() => document.getElementById("delete-download")?.click());
	document.getElementById("delete-download-no")?.focus();
}

/** Each version's download kept here, the running one's as Delete download counts it; read while Settings shows. */
function useDownloads(): Array<{ v: AndroidVersion; bytes: number; here: boolean }> {
	const shown = useAndroidUi((s) => panelShown(s) === "settings");
	const versions = useAndroidUi((s) => s.versions);
	const circle = useAndroidUi((s) => s.circle.kind);
	const stored = useAndroidUi((s) => s.downloads);
	const running = useAndroidUi((s) => (s.phase === "phone" ? s.android : null));
	const kept = useAndroidUi((s) => s.kept);
	useEffect(() => {
		if (!shown) return;
		void phonesApi()?.refresh();
		void Promise.all(versions.map(async (v) => [v, await storedBytes(v)] as const)).then((all) => uiDownloads(Object.fromEntries(all)));
	}, [shown, versions, circle]);
	return versions.map((v) => {
		const here = v === running && canDelete(kept);
		return { v, bytes: here ? kept!.bytes : stored[v] ?? 0, here };
	}).filter((d) => d.bytes > 0);
}

/** A group of rows under its title, hidden while the search leaves it none. */
function Group({ title, hidden, children }: { title: string; hidden: boolean; children: ReactNode }) {
	return (
		<div className="cc-settings" hidden={hidden}>
			<h3 className="cc-group">{title}</h3>
			{children}
		</div>
	);
}

export function SettingsPanel({ query = "" }: { query?: string }) {
	const [q, setQ] = useState(query);
	// The store's choice (android-main.tsx's watchTheme): a pick here, the command list's, or another tab's.
	const look = useAndroidUi((s) => s.look);
	const [reporting, setReporting] = useState(false);
	const pick = (e: ChangeEvent<HTMLInputElement>) => pageTheme.set(e.currentTarget.value as ThemePref);
	const phase = useAndroidUi((s) => s.phase);
	const has1440 = useAndroidUi((s) => s.has1440);
	const screen = phase === "phone" && has1440;
	const versionRow = useAndroidUi((s) => s.phase === "phone" && s.versions.length > 1);
	const kind = useAndroidUi((s) => s.kind);
	const kindRow = useAndroidUi((s) => s.phase === "phone" && hasPhoneRow(s.android));
	const apkPanel = useAndroidUi((s) => s.apkPanel);
	const report = useAndroidUi((s) => s.report);
	const phones = useAndroidUi((s) => s.phones.groups);
	const saved = phones.flatMap((g) => g.rows);
	const deletable = useAndroidUi(canDeleteAll);
	const downloads = useDownloads();
	// In the phone layout More carries What's new and the legal line, so Help leaves them out.
	const more = useAndroidUi((s) => s.layout === "stack");

	const found = (words: string) => settingsMatch(q, words);
	const show = {
		keys: found(SETTINGS_WORDS.keys),
		android: versionRow && found(SETTINGS_WORDS.android),
		cpus: found(SETTINGS_WORDS.cpus),
		screen: screen && found(SETTINGS_WORDS.screen),
		kind: kindRow && found(SETTINGS_WORDS.kind),
		theme: found(SETTINGS_WORDS.theme),
		saved: found(SETTINGS_WORDS.saved),
		everything: deletable && found(SETTINGS_WORDS.everything),
		news: !more && found(SETTINGS_WORDS.news),
		app: found(SETTINGS_WORDS.app),
		report: found(SETTINGS_WORDS.report),
		details: found(SETTINGS_WORDS.details),
		legal: !more && found(SETTINGS_WORDS.legal),
	};
	const download = (d: { v: AndroidVersion; here: boolean }) => found(`${downloadName(d.v)} ${SETTINGS_WORDS.download}${d.here ? ` ${SETTINGS_WORDS.delete}` : ""}`);
	const phoneGroup = show.android || show.cpus || show.screen || show.kind || show.theme;
	const browserGroup = downloads.some(download) || show.saved || show.everything;
	const helpGroup = show.keys || show.news || show.app || show.report || show.details || show.legal;
	const nothing = !phoneGroup && !browserGroup && !helpGroup;
	return (
		<>
			<span className="b-search-box"><SearchIcon size={13} />
				<input type="search" className="field b-search" aria-label={SETTINGS_SEARCH_LABEL} placeholder={SETTINGS_SEARCH_LABEL} value={q}
					onChange={(e) => setQ(e.currentTarget.value)} onKeyDown={(e) => searchKey(e, q, () => setQ(""))} /></span>
			<p className="android-pop-note" role="status" hidden={!nothing}>{nothing && settingsNone(q)}</p>
			<Group title={PHONE_LABEL} hidden={!phoneGroup}>
				<div className="cc-card">
					{versionRow && <div className="cc-card-row" data-row="android" hidden={!show.android}><span>Android</span><AndroidSwitch running /></div>}
					<div className="cc-card-row" data-row="cpus" hidden={!show.cpus}>
						<span>{CPUS_LABEL}</span>
						<CpuSeg />
						{/* What android.ts fills and wires: CpuSeg shows it and picks through it. */}
						<select id="cpus" className="field h-7 px-2" hidden disabled />
					</div>
					{/* The New phone group has its own switch: one mounted at a time, so its ids stay unique. */}
					{screen && <div className="cc-card-row" data-row="screen" hidden={!show.screen}><span>Screen</span><ResSwitch running /></div>}
					{kindRow && (
						<div className="cc-card-row" data-row="kind" hidden={!show.kind}>
							<span>{KIND_LABEL}</span>
							<div role="radiogroup" aria-label={KIND_LABEL} className="b-seg">
								{KINDS.map(([value, label]) => (
									<button key={value} type="button" role="radio" aria-checked={kind === value}
										onClick={() => { if (value !== kind) androidUi.set({ restartAsk: { kind: value } }); }}>{label}</button>
								))}
							</div>
						</div>
					)}
					{/* Only while a phone runs: before Start nothing restarts. */}
					<p className="b-warn-line" hidden={phase !== "phone" || !(show.cpus || show.screen || show.kind)}>{PHONE_RESTART_NOTE}</p>
					<div role="radiogroup" aria-labelledby="look-label" className="cc-card-row" data-row="theme" hidden={!show.theme}>
						<span id="look-label">{THEME_LABEL}</span>
						<span className="b-seg">
							{LOOKS.map(([value, label]) => (
								<label key={value}>
									<input id={`look-${value}`} name="look" type="radio" value={value} checked={look === value} onChange={pick} className="sr-only" />
									{label}
								</label>
							))}
						</span>
					</div>
				</div>
			</Group>
			<Group title={THIS_BROWSER_LABEL} hidden={!browserGroup}>
				<div className="cc-card">
					{downloads.map((d) => (
						<div key={d.v} className="cc-card-row" data-row={`download-${d.v}`} hidden={!download(d)}>
							<span>{downloadName(d.v)}</span>
							<span className="b-mono">{sizeText(d.bytes)}</span>
							{d.here && <button id="settings-delete-download" type="button" className="b-btn small b-set-trash" aria-label={DELETE_DOWNLOAD_LABEL} title={DELETE_DOWNLOAD_LABEL}
								onClick={deleteDownload}><TrashIcon size={13} /></button>}
						</div>
					))}
					<div className="cc-card-row" data-row="saved" hidden={!show.saved}><span>{SAVED_PHONES_ROW}</span><span className="b-mono">{savedTotal(saved.length, saved.reduce((n, r) => n + (r.bytes ?? 0), 0))}</span></div>
				</div>
				{deletable && <div className="b-delete-all" data-row="everything" hidden={!show.everything}><DeleteAll /></div>}
			</Group>
			<Group title="Help" hidden={!helpGroup}>
				<nav className="b-set-list" aria-label="Help">
					<button type="button" className="b-set-row" data-row="keys" hidden={!show.keys} onClick={(e) => { openedBy(e.currentTarget); androidUi.set(sheetClosed); uiPalette("keys"); }}>
						<span>{KEYS_LABEL}</span><kbd className="b-kbd">{modKey("/")}</kbd></button>
					<button type="button" className="b-set-row" data-row="news" hidden={!show.news} onClick={(e) => { openedBy(e.currentTarget); openNews(sheetClosed); }}>
						<span>{NEWS_LABEL}</span><ChevronIcon size={11} /></button>
					<button type="button" className="b-set-row" data-row="app" hidden={!show.app} aria-expanded={apkPanel} aria-controls="apk-panel"
						onClick={() => androidUi.set((s) => ({ ...sheetClosed(s), apkPanel: !s.apkPanel }))}><span>{APP_WORKS_LABEL}</span><ChevronIcon size={11} /></button>
					<button id="android-report-open" type="button" className="b-set-row" data-row="report" hidden={!show.report} aria-expanded={reporting} aria-controls="android-report" onClick={() => setReporting(!reporting)}>
						<span>{REPORT_PROBLEM_LABEL}</span><ChevronIcon size={11} /></button>
					<div id="android-report" className="cc-report" hidden={!reporting || !show.report}>{report && <ReportLinks links={report} />}</div>
					<button id="settings-details" type="button" className="b-set-row" data-row="details" hidden={!show.details} onClick={(e) => { openedBy(e.currentTarget); androidUi.set((s) => ({ ...sheetClosed(s), sheet: "details" })); }}>
						<span>{DETAILS_LABEL}</span><ChevronIcon size={11} /></button>
					<div className="b-set-row" data-row="legal" hidden={!show.legal}>
						<a href={SITE.legal} target="_blank" rel="noopener">{LEGAL_LINK}</a>
						<a href={SITE.licenses} target="_blank" rel="noopener">{LICENCES_LINK}</a>
					</div>
				</nav>
			</Group>
		</>
	);
}

/** Delete everything's button, or its question in its place. */
function DeleteAll() {
	const kept = useAndroidUi((s) => s.kept);
	const confirm = useAndroidUi((s) => s.confirmDelete === "everything");
	const noStorage = useAndroidUi((s) => s.noStorage);
	const deletes = useAndroidUi((s) => s.deletes);
	const android = useAndroidUi((s) => s.android);
	return confirm ? (
		<span className="android-delete">
			<span role="status">{noStorage ? NO_STORAGE : deleteAsk(kept!.bytes)}{!noStorage && deletes && deletes.count > 0 && ` ${deleteSavesLine(deletes, android, new Date())}`}</span>
			{!noStorage && deletes?.count === 1 && deletes.readable && <button id="download-first" type="button" className="btn btn-sm">{DOWNLOAD_FIRST}</button>}
			{!noStorage && <button id="delete-yes" type="button" className="btn btn-sm" onClick={() => reloadWith("delete")}>{DELETE_LABEL}</button>}
			<button id="delete-no" type="button" className="btn btn-sm" onClick={() => androidUi.set({ confirmDelete: null, noStorage: false })}>{CANCEL_LABEL}</button>
		</span>
	) : (
		<button id="delete" type="button" className="android-textbtn" onClick={() => androidUi.set({ confirmDelete: "everything", noStorage: false })}>{DELETE_EVERYTHING_LABEL}</button>
	);
}
