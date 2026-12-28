// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The running panel's part beyond the keys (#android-settings, ControlPanel.tsx): on a wide page part of the panel's
// grid (its box `display: contents`, android.css); on a stacked page the popover More (#settings) opens over the slim
// row (style.css .popover; in the light theme its tint opaque, android.css, as the phone under it is black), a bottom
// sheet below 640 px. It stays mounted while closed (hidden), so the controls android.ts takes by id at its load exist
// from the first paint. Top to bottom: the brand row and the state line (its children, ControlPanel.tsx);
// - the Save card (SaveCards.tsx SaveNameCard: the phone's name, opened by Save my phone, which says so: aria-expanded);
// - the card after a save, or the room line of one refused (SaveCards.tsx SaveCard);
// - Save my phone (#row-save, the primary tile on a wide page; shown in a session that can save, its click
//   android.ts's; a starfield and aria-disabled, keeping its focus, while a save runs), which saves the phone into this
//   browser while it runs on, and
//   Download (#row-download, beside it: the same save, then its download as one file); each tile's title says what it does;
// - Saved phones (#saved-phones, with how many): opens or closes the saved-phones drawer (PhonesDrawer.tsx) beside the
//   phone (stacked: under the slim row, More closing); Esc on it closes the drawer;
// - New phone in a new tab (#new-tab-phone): a link to this page's version that asks for a new phone of this tab's
//   screen size and kind (newTabHref),
//   opened with noopener, so the new tab is its own browsing context group (its own process and main thread);
// - Restart Android (#restart, a tile on a wide page), with what it does (with a saved phone: that the reload offers it
//   again); it asks first (RestartQuestion.tsx), and waits while a save runs (android-ui.ts reloadWith);
// - the settings (.cc-settings, one item of the wide grid): the group Phone, a card of rows, a label and its control at
//   the end each: on a page that serves more than one version, Android (AndroidSwitch.tsx: a pick asks first,
//   AndroidQuestion.tsx, then reloads the page on that version); CPUs, #cpus, a native select that android-cpus.ts fills and listens to (its options, value and
//   disabled are android.ts's: React renders it once, disabled, and never writes it again); while the phone runs,
//   Screen (ResSwitch.tsx: a change restarts Android at once, after its question); Theme, Auto, Dark or Light, the
//   page's theme (android-theme.ts, unkernel.dev's kw.theme), which Android's night mode follows: three radio inputs
//   drawn as a segmented control (android.css .android-seg); under the card one note, that CPUs and Screen restart
//   Android; then the group Internet (RelayRow.tsx): the Wisp relay the phone's internet goes through, wasmdroid's or
//   a private one, as two choices;
// - the links, as tiles (an icon over the label): Will my app work? (ApkPanel.tsx), Details (its sheet), Report a problem
//   (#android-report-open: the report's two links, which android.ts makes at each click), Advanced, and Close below
//   640 px (the sheet covers the slim row there);
// - Advanced, closed at first, its actions as rows (an icon, the name, what it does): Save snapshot (#save, which
//   android.ts shows once a snapshot session can save), Sync disk (#sync), Stop (#stop) and Delete download
//   (#delete-download; asks #delete-download-yes or -no first, only for a download kept in storage; the browser's saved
//   phone stays); Save's note says what a Save waits for, while it waits.
// On a stacked page it takes the focus when it opens (Tab goes on into it); Esc, or a press outside it (not on More, not
// in one of the page's dialogs), closes it; a press on the phone that closes it goes no further (Android gets no tap
// from it).
import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { THEME_KEY, type ThemePref } from "../../android-theme.ts";
import { androidUi, moreClosed, pageTheme, phonesShown, reloadWith, saveLabel, uiPhonesOpen, useAndroidUi } from "../../android-ui.ts";
import { useOutsidePress } from "../../hooks.ts";
import { newTabHref } from "../../tab-phone.ts";
import { LOCAL_RUN, MEMORY_OVERRIDE } from "../../wasmdroid.ts";
import { NEW_TAB_NOTE, NEW_TAB_PHONE, PHONE_LABEL, PHONES_LABEL, SHARE_BETA_HINT, SHARE_BETA_LABEL, SHARE_LABEL, SHARE_TIP, THEME_LABEL, phoneRestartNote } from "../../wasmdroid-text.ts";
import { CameraIcon, ChevronIcon, DiskIcon, DownloadIcon, FlagIcon, HelpIcon, ListIcon, PhonesIcon, RebootIcon, ShareIcon, SlidersIcon, StopIcon, TrashIcon } from "../icons.tsx";
import {
	CANCEL_LABEL, DELETE_DOWNLOAD_LABEL, DELETE_LABEL, DOWNLOAD_LABEL, NO_STORAGE, REPORT_PROBLEM_LABEL, RESTART_LABEL, SAVE_PHONE_LABEL, canDelete, deleteAsk, deleteDownloadNote,
	DOWNLOAD_TIP, SAVE_PHONE_TIP, restartNote,
} from "../../wasmdroid-text.ts";
import { AndroidSwitch } from "./AndroidSwitch.tsx";
import { ReportLinks } from "./ReportLinks.tsx";
import { RelayRow } from "./RelayRow.tsx";
import { ResSwitch } from "./ResSwitch.tsx";
import { SaveCard, SaveNameCard } from "./SaveCards.tsx";
import { ShareCard } from "./ShareCards.tsx";
import { StarLabel, Starfield } from "./Starfield.tsx";

const LOOKS: Array<[ThemePref, string]> = [["auto", "Auto"], ["dark", "Dark"], ["light", "Light"]];
/** What a Save waits for (the status line save's "waits: <what> (...)"), else null. */
const saveWaits = (line: string | undefined) => /^waits: (.*?) \(the status line /.exec(line ?? "")?.[1] ?? null;

export function SettingsPopover({ children }: { children: ReactNode }) {
	const stack = useAndroidUi((s) => s.layout === "stack");
	// Only a stacked page has the popover: More's sheet (a page that turns wide has Settings in its place).
	const open = useAndroidUi((s) => s.bench.panel === "more" && s.layout === "stack");
	const advanced = useAndroidUi((s) => s.advanced);
	const box = useRef<HTMLDivElement>(null);
	const [look, setLook] = useState<ThemePref>(() => pageTheme.pref());
	const [reporting, setReporting] = useState(false);
	const close = (focus: boolean) => {
		androidUi.set(moreClosed);
		if (focus) document.getElementById("settings")?.focus();
	};
	const inside = (t: EventTarget | null) =>
		t instanceof Element && (!!box.current?.contains(t) || !!t.closest("#settings, dialog"));
	useOutsidePress(inside, (e) => {
		if (e.target instanceof Element && e.target.closest("#fb")) e.stopPropagation();
		close(false);
	}, open);
	useEffect(() => {
		if (open) box.current?.focus({ preventScroll: true });
	}, [open]);
	useEffect(() => {
		if (!open) return;
		// A dialog's own keys stop in it (Dialog.tsx), so its Esc does not get here.
		const key = (e: KeyboardEvent) => {
			if (e.key !== "Escape" || e.defaultPrevented) return;
			e.preventDefault();
			close(true);
		};
		document.addEventListener("keydown", key);
		return () => document.removeEventListener("keydown", key);
	}, [open]);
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
	const sheet = (s: "about" | "details") => androidUi.set((x) => ({ ...moreClosed(x), sheet: s }));
	const phase = useAndroidUi((s) => s.phase);
	const has1440 = useAndroidUi((s) => s.has1440);
	const screen = phase === "phone" && has1440;
	const versionRow = useAndroidUi((s) => s.phase === "phone" && s.versions.length > 1);
	const kept = useAndroidUi((s) => s.kept);
	const confirm = useAndroidUi((s) => s.confirmDelete === "settings");
	const noStorage = useAndroidUi((s) => s.noStorage);
	const waits = useAndroidUi((s) => saveWaits(s.status.save));
	const apkPanel = useAndroidUi((s) => s.apkPanel);
	const report = useAndroidUi((s) => s.report);
	const canSave = useAndroidUi((s) => s.canSave);
	const android = useAndroidUi((s) => s.android);
	// A new tab's phone is of this tab's chosen size and kind.
	const res = useAndroidUi((s) => s.res);
	const kind = useAndroidUi((s) => s.kind);
	const saving = useAndroidUi((s) => s.saving);
	const naming = useAndroidUi((s) => s.saveName !== null);
	const saveProgress = useAndroidUi((s) => s.saveProgress);
	const save = saveLabel(saving, saveProgress);
	const ended = useAndroidUi((s) => s.ended);
	const note = useAndroidUi((s) => restartNote(!!s.savedPhone || !!s.unreadableSave));
	return (
		<div ref={box} id="android-settings" role={stack ? "dialog" : undefined} aria-label={stack ? "Settings" : undefined} hidden={stack && !open} tabIndex={stack ? -1 : undefined}
			className="popover">
			{children}
			<SaveNameCard />
			<ShareCard />
			<SaveCard />
			<div className="cc-save" hidden={!canSave}>
				<button id="row-save" type="button" className="btn btn-sm btn-primary android-key cc-tile" data-help={SAVE_PHONE_TIP} disabled={ended} aria-disabled={saving || undefined} aria-busy={saving || undefined}
					aria-expanded={naming}>
					{saving && <Starfield value={saveProgress} />}<DiskIcon size={16} />{save ? <StarLabel label={save} /> : SAVE_PHONE_LABEL}</button>
				<button id="row-download" type="button" className="btn btn-sm android-key cc-tile" data-help={DOWNLOAD_TIP} disabled={ended} aria-busy={saving || undefined}><DownloadIcon size={16} />{DOWNLOAD_LABEL}</button>
				{!LOCAL_RUN && (
					<button id="row-share" type="button" className="btn btn-sm android-key cc-tile" data-help={`${SHARE_BETA_HINT} ${SHARE_TIP}`} aria-description={SHARE_BETA_HINT}
						disabled={ended}><ShareIcon size={16} /><span className="cc-tile-name">{SHARE_LABEL}<span className="cc-beta" aria-hidden="true">{SHARE_BETA_LABEL}</span></span></button>
				)}
			</div>
			<SavedPhones />
			<div className="cc-newtab">
				<a id="new-tab-phone" className="btn btn-sm android-key cc-tile" href={newTabHref(location.pathname, android, { res, variant: kind, memoryMiB: MEMORY_OVERRIDE })} target="_blank" rel="noopener">{NEW_TAB_PHONE}</a>
				<p className="android-pop-note">{NEW_TAB_NOTE}</p>
			</div>
			<hr className="cc-rule cc-rule-1" />
			<div className="cc-restart">
				<button id="restart" type="button" className="btn btn-sm android-key cc-tile" title={note} onClick={() => androidUi.set({ restartAsk: {} })}><RebootIcon size={16} />{RESTART_LABEL}</button>
				<p className="android-pop-note">{note}</p>
			</div>
			<p className="android-pop-note cc-nostore" role="status" hidden={!noStorage || confirm}>{NO_STORAGE}</p>
			<hr className="cc-rule cc-rule-2" />
			<div className="cc-settings">
				<h3 className="cc-group">{PHONE_LABEL}</h3>
				<div className="cc-card">
					{versionRow && <div className="cc-card-row"><span>Android</span><AndroidSwitch running /></div>}
					<div className="cc-card-row">
						<label htmlFor="cpus">CPUs</label>
						<select id="cpus" className="field h-7 px-2" disabled />
					</div>
					{/* The landing has its own switch: one mounted at a time, so its ids stay unique. */}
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
				<RelayRow />
			</div>
			<hr className="cc-rule cc-rule-3" />
			<nav className="cc-links" aria-label="Details and options">
				<button type="button" className="cc-link-tile" aria-expanded={apkPanel} aria-controls="apk-panel"
					onClick={() => androidUi.set((s) => ({ ...moreClosed(s), apkPanel: !s.apkPanel }))}><HelpIcon size={16} /><span>Will my app work?</span></button>
				<button id="android-details" type="button" className="cc-link-tile" onClick={() => sheet("details")}><ListIcon size={16} /><span>Details</span></button>
				<button id="android-report-open" type="button" className="cc-link-tile" aria-expanded={reporting} aria-controls="android-report" onClick={() => setReporting(!reporting)}>
					<FlagIcon size={16} /><span>{REPORT_PROBLEM_LABEL}</span></button>
				<button id="advanced" type="button" className="cc-link-tile" aria-expanded={advanced} aria-controls="android-advanced"
					onClick={() => androidUi.set((s) => ({ advanced: !s.advanced }))}>
					<SlidersIcon size={16} /><span>Advanced</span><ChevronIcon size={11} className="cc-link-chev" />
				</button>
				<button id="android-settings-close" type="button" className="cc-link android-pop-close" onClick={() => close(true)}>Close</button>
			</nav>
			<div id="android-report" className="cc-report" hidden={!reporting}>{report && <ReportLinks links={report} />}</div>
			{/* Advanced's actions as rows: an icon, the name (the button's) and what it does. */}
			<div id="android-advanced" hidden={!advanced} className="cc-advanced">
				<AdvancedRow id="save" icon={<CameraIcon size={16} />} name="Save snapshot" hidden
					note={waits ? `Waits until Android's look is in place: ${waits}` : "Downloads the machine as three files (about 300 MB) and ends this session"} />
				<AdvancedRow id="sync" icon={<DiskIcon size={16} />} name="Sync disk" note="Writes what Android changed to its disk in this browser now" />
				<AdvancedRow id="stop" icon={<StopIcon size={16} />} name="Stop" note="Stops Android at once; reload the page to start it again" />
				{canDelete(kept) && (confirm ? (
					<div className="cc-adv-ask">
						<p className="android-pop-note" role="status">{noStorage ? NO_STORAGE : deleteAsk(kept!.bytes)}</p>
						<span className="flex gap-2">
							{!noStorage && <button id="delete-download-yes" type="button" className="btn btn-sm" onClick={() => reloadWith("delete-download")}>{DELETE_LABEL}</button>}
							<button id="delete-download-no" type="button" className="btn btn-sm" onClick={() => androidUi.set({ confirmDelete: null, noStorage: false })}>{CANCEL_LABEL}</button>
						</span>
					</div>
				) : (
					<AdvancedRow id="delete-download" icon={<TrashIcon size={16} />} name={DELETE_DOWNLOAD_LABEL} note={deleteDownloadNote(kept!.bytes)} danger
						onClick={() => androidUi.set({ confirmDelete: "settings", noStorage: false })} />
				))}
			</div>
		</div>
	);
}

/** One of Advanced's actions: the button (its name `name`, what it does as its description) with its icon and note. */
function AdvancedRow({ id, icon, name, note, danger, hidden, onClick }: {
	id: string; icon: ReactNode; name: string; note: string; danger?: boolean; hidden?: boolean; onClick?: () => void;
}) {
	const noteId = id + "-note";
	return (
		<button id={id} type="button" className="cc-adv-row" data-danger={danger || undefined} hidden={hidden} aria-label={name} aria-describedby={noteId} onClick={onClick}>
			<span className="cc-adv-icon">{icon}</span>
			<span className="cc-adv-text"><span className="cc-adv-name">{name}</span><span id={noteId} className="cc-adv-note">{note}</span></span>
		</button>
	);
}

/** Saved phones: opens or closes the drawer, with how many phones it lists. */
function SavedPhones() {
	const open = useAndroidUi(phonesShown);
	const count = useAndroidUi((s) => s.phones.groups.reduce((n, g) => n + g.rows.length, 0));
	const key = (e: ReactKeyboardEvent) => {
		if (e.key !== "Escape" || !open) return;
		e.preventDefault();
		uiPhonesOpen(false);
	};
	return (
		<button id="saved-phones" type="button" className="cc-phones" onKeyDown={key} aria-expanded={open} aria-controls="phones-drawer" onClick={() => uiPhonesOpen(!open)}>
			<PhonesIcon size={16} />{PHONES_LABEL}<span className="cc-phones-n">{count}</span><ChevronIcon size={14} />
		</button>
	);
}
