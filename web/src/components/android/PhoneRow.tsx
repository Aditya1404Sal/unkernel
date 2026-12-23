// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Android's keys and the page's quick actions once the phone runs (#android-row, in the panel: ControlPanel.tsx): first
// the phone's state dot (StageDot.tsx; shown only while a narrow phone runs edge to edge, in the stage corner's place), Back,
// Home, Apps, Install APK (#apkfile is its hidden file input; its title says what files work: .apk, and the bundles .apks, .xapk and .apkm; a starfield while it installs) with "?" (Will my app work?, on a stacked page only: the
// wide panel has the link), Files (#row-files: the Files sheet; the wide panel has the tiles Add files and Get files instead, with #filesinput the portal's picker; below 640 px its icon only), Terminal (#row-term: the root terminal, the panel over the column on a wide page, the line
// console's sheet on a stacked one; off until a shell can start: termOff; below 640 px its icon only), Debug (#row-debug: the Debug panel in
// the side column, Page.tsx; its badge counts the crashes not seen yet; off while debugOff; below 640 px its icon only), AI (#row-ai: the AI
// panel in the side column, AgentPanel.tsx; its mark says what the AI does, a dot on the slim row; not there while agentOff; below 640 px its
// icon only), Theme (a moon on the dark theme, a sun on the light; below 640 px its icon only), Full screen (below 640 px its icon only), Off
// (below 640 px its icon only), and More (#settings), which opens the
// rest of the panel as a sheet on a stacked page. android.ts wires #row-back, #row-home, #row-apps, #row-apk
// and #row-off and alone sets their .disabled; Terminal, Debug, Theme and Full screen are the page's own. android.css lays these same
// buttons out: on a wide page in the panel's grid (Install APK, Full screen and Theme as tiles, Terminal, Debug and AI the tile
// row under them, Back, Home and Apps as rows, Off at its foot, More not shown), on a stacked one as the slim row
// under the phone. One sheet at a time on a stacked page: opening More's popover closes Files and hides the terminal's
// sheet, and Files and Terminal close the popover and each other (uiFiles, showTerm). A click on Back, Home or Apps leaves the focus
// where it was, so a focused screen keeps Esc (Back) and typing.
import type { ChangeEvent, MouseEvent } from "react";
import { flushSync } from "react-dom";
import {
	agentOf, agentOff, agentShown, agentTile, androidUi, apkLabel, closePortal, debugOff, debugShown, filesApi, filesOff, filesPicked, hideTerm, openMore, openPortal, pageTheme,
	phoneDebugOf, showTerm, termApi, termOff, termShapeFor, termStartNeeded, uiAgentPanel, uiApkPanel, uiDebugOpen, uiFiles, useAndroidUi,
} from "../../android-ui.ts";
import {
	ADD_FILES_LABEL, ADD_FILES_TIP, AI_LABEL, AI_MARKS, DEBUG_LABEL, DEBUG_TIP, FILES_LABEL, FULL_SCREEN_LABEL, GET_FILES_LABEL, GET_FILES_TIP, INSTALL_APK_TIP, OFF_LABEL,
	TERM_LABEL, TERM_TIP, THEME_LABEL, agentTileLabel, debugTileLabel,
} from "../../wasmdroid-text.ts";
import {
	BackIcon, BotIcon, BugIcon, FullscreenIcon, GridIcon, HomeIcon, PlusIcon, MoonIcon, PortalIcon, PowerIcon, PromptIcon, SettingsIcon, SunIcon, UploadIcon,
} from "../icons.tsx";
import { StageDot } from "./StageDot.tsx";
import { StarLabel, Starfield } from "./Starfield.tsx";

/** Theme: the other of dark and light (the panel's Theme row has Auto too). */
const look = () => pageTheme.set(androidUi.get().theme === "dark" ? "light" : "dark");
const full = () => void (document.fullscreenElement ? document.exitFullscreen() : document.getElementById("left")?.requestFullscreen())?.catch(() => {});
/**
 * Terminal: hides it when it shows. Else, on a wide page, the column scrolls to its top first (the panel covers the
 * column's box, which does not scroll while it shows); then it shows, and a shell of the layout's shape starts when none
 * ran yet (termStartNeeded); after an end it shows that end's line and New shell. Both in one flushSync, so the sheet's
 * input takes the focus in the tap (a phone raises its keyboard).
 */
function toggleTerm() {
	const { term, layout } = androidUi.get();
	if (term.shown) return hideTerm();
	if (layout === "wide") document.getElementById("android-column")?.scrollTo(0, 0);
	flushSync(() => {
		showTerm();
		if (termStartNeeded(term, layout)) void termApi()?.open(termShapeFor(layout));
	});
}
/** Debug: opens the panel (on Crashes) or closes it; the focus stays on the tile. */
const toggleDebug = () => uiDebugOpen(!debugShown(androidUi.get()));
/** AI: opens its panel or closes it; the focus stays on the tile. */
const toggleAgent = () => uiAgentPanel(!agentShown(androidUi.get()));
/** More: opens or closes its popover; opening it closes Files and hides the terminal's sheet (openMore). */
const more = () => (androidUi.get().popover ? androidUi.set({ popover: false }) : openMore());

const B = "btn btn-sm android-key";
/** Opens or closes Files; opening reads the open tab. On a wide page the column scrolls to its top first, as for Terminal. */
const toggleFiles = () => {
	const s = androidUi.get();
	if (!s.filesOpen && s.layout === "wide") document.getElementById("android-column")?.scrollTo(0, 0);
	uiFiles({ filesOpen: !s.filesOpen });
	if (!s.filesOpen) filesApi()?.list(s.filesTab);
};
/** Add files: opens the portal and focuses it, or closes the one this tile opened; a transfer's portal is left alone. */
const toggleAdd = () => {
	const p = androidUi.get().portal;
	if (p.kind === "closed" || (p.kind === "open" && p.by === "drag")) {
		flushSync(() => openPortal("tile"));
		document.getElementById("files-portal")?.focus();
	} else if (p.kind === "open") closePortal();
};
/** Files chosen with the portal's picker go in (filesPicked); the input is emptied so the same file can be chosen again. */
const picked = (e: ChangeEvent<HTMLInputElement>) => {
	const input = e.currentTarget, files = [...(input.files ?? [])];
	input.value = "";
	filesPicked(files);
};

/** Android's keys take no focus from a click (keys still reach them). */
const keepFocus = (e: MouseEvent) => e.preventDefault();

export function PhoneRow() {
	const apkBusy = useAndroidUi((s) => s.apkBusy);
	const apk = apkLabel(apkBusy);
	const open = useAndroidUi((s) => s.popover && s.layout === "stack");
	const apkPanel = useAndroidUi((s) => s.apkPanel);
	const theme = useAndroidUi((s) => s.theme);
	const filesOpen = useAndroidUi((s) => s.filesOpen);
	const portal = useAndroidUi((s) => s.portal.kind);
	const filesTile = useAndroidUi((s) => s.filesTile);
	const off = useAndroidUi(filesOff);
	const sending = portal === "in" || portal === "out";
	const termShown = useAndroidUi((s) => s.term.shown);
	const termIsOff = useAndroidUi(termOff);
	const unseen = useAndroidUi((s) => phoneDebugOf(s).unseen);
	const debugIsShown = useAndroidUi(debugShown);
	const debugIsOff = useAndroidUi(debugOff);
	const agentIsShown = useAndroidUi(agentShown);
	const agentIsOff = useAndroidUi(agentOff);
	// The mark and its tone apart: a selector's answer must stay the same object while the store does.
	const mark = useAndroidUi((s) => agentTile(agentOf(s)).mark), tone = useAndroidUi((s) => agentTile(agentOf(s)).tone);
	const tile = { mark, tone };
	const stack = useAndroidUi((s) => s.layout === "stack");
	return (
		<nav id="android-row" aria-label="Android's buttons" className="android-cc-keys">
			<StageDot where="row" />
			<button id="row-back" type="button" className={`${B} cc-item`} title="Back (Esc on the focused screen, or a right click on it, is Back too)" aria-keyshortcuts="Escape"
				onMouseDown={keepFocus}><BackIcon size={16} />Back<kbd className="cc-kbd" aria-hidden="true">Esc</kbd></button>
			<button id="row-home" type="button" className={`${B} cc-item`} onMouseDown={keepFocus}><HomeIcon size={16} />Home</button>
			<button id="row-apps" type="button" className={`${B} cc-item`} onMouseDown={keepFocus}><GridIcon size={16} />Apps</button>
			<button id="row-apk" type="button" className={`${B} cc-tile`} data-help={INSTALL_APK_TIP} aria-busy={apkBusy ? true : undefined}>
				{apkBusy && <Starfield value={apkBusy.progress} />}<PlusIcon size={16} />{apk ? <StarLabel label={apk} /> : "Install APK"}</button>
			<button type="button" className={`${B} cc-apk-q`} aria-label="Will my app work?" title="Will my app work?" aria-expanded={apkPanel} aria-controls="apk-panel"
				onClick={() => uiApkPanel(!apkPanel)}>?</button>
			<button id="row-addfiles" type="button" className={`${B} cc-tile`} data-help={ADD_FILES_TIP} disabled={off} aria-busy={sending || undefined} data-on={portal !== "closed" || undefined}
				onClick={toggleAdd}><PortalIcon size={16} />{filesTile ?? ADD_FILES_LABEL}</button>
			<button id="row-getfiles" type="button" className={`${B} cc-tile`} data-help={GET_FILES_TIP} disabled={off} aria-expanded={filesOpen}
				onClick={toggleFiles}><UploadIcon size={16} />{GET_FILES_LABEL}</button>
			<button id="row-files" type="button" className={`${B} cc-files`} aria-label={FILES_LABEL} disabled={off} aria-expanded={filesOpen} aria-controls="files-sheet"
				onClick={toggleFiles}><PortalIcon size={16} /><span className="cc-files-name">{FILES_LABEL}</span></button>
			<input id="filesinput" type="file" multiple hidden onChange={picked} />
			<button id="row-term" type="button" className={`${B} cc-tile`} data-help={TERM_TIP} aria-label={TERM_LABEL} aria-expanded={termShown} disabled={termIsOff}
				onClick={toggleTerm}><PromptIcon size={16} /><span className="cc-term-name">{TERM_LABEL}</span></button>
			<button id="row-debug" type="button" className={`${B} cc-tile`} data-help={DEBUG_TIP} aria-label={debugTileLabel(unseen)} aria-expanded={debugIsShown} aria-controls="debug-panel"
				disabled={debugIsOff} onClick={toggleDebug}><BugIcon size={16} /><span className="cc-debug-name">{DEBUG_LABEL}</span>{unseen > 0 && <span className="dbg-count" aria-hidden="true">{unseen}</span>}</button>
			{!agentIsOff && <button id="row-ai" type="button" className={`${B} cc-tile`} aria-label={agentTileLabel(tile.mark)} aria-expanded={agentIsShown} aria-controls="ai-panel"
				onClick={toggleAgent}><BotIcon size={16} /><span className="ai-tile-name"><span className="cc-ai-name">{AI_LABEL}</span>{tile.mark && (
					<span className="ai-pip" data-state={tile.tone} aria-hidden="true">{stack ? (tile.mark === AI_MARKS.needs ? "!" : "") : tile.mark}</span>
				)}</span></button>}
			<input id="apkfile" type="file" accept=".apk,.apks,.xapk,.apkm,application/vnd.android.package-archive,application/zip,application/octet-stream" hidden />
			<button id="row-look" type="button" className={`${B} cc-tile`} aria-label={THEME_LABEL} onClick={look}>{theme === "dark" ? <MoonIcon size={16} /> : <SunIcon size={16} />}<span className="cc-look-name">{THEME_LABEL}</span></button>
			<button id="row-full" type="button" className={`${B} cc-tile`} aria-label={FULL_SCREEN_LABEL} onClick={full}><FullscreenIcon on={!!document.fullscreenElement} size={16} /><span className="cc-full-name">{FULL_SCREEN_LABEL}</span></button>
			<button id="row-off" type="button" className={`${B} cc-off`} aria-label={OFF_LABEL}><PowerIcon size={16} /><span className="cc-off-name">{OFF_LABEL}</span></button>
			<button id="settings" type="button" className={B} aria-label="More" title="More: the state, Save my phone, Download, Restart, CPUs, screen, theme, Details, Advanced" aria-haspopup="dialog"
				aria-expanded={open} aria-controls="android-settings" onClick={more}><SettingsIcon size={16} /></button>
		</nav>
	);
}
