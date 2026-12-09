// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Android's keys and the page's quick actions once the phone runs (#android-row, in the panel: ControlPanel.tsx): Back,
// Home, Apps, Install APK (#apkfile is its hidden file input; its title says what files work: .apk, and the bundles .apks, .xapk and .apkm) with "?" (Will my app work?, on a stacked page only: the
// wide panel has the link), Theme (a moon on the dark theme, a sun on the light), Full screen, Off, and More (#settings), which opens the rest of the panel as a sheet
// on a stacked page. android.ts wires #row-back, #row-home, #row-apps, #row-apk
// and #row-off and alone sets their .disabled; Theme and Full screen are the page's own. android.css lays these same
// buttons out: on a wide page in the panel's grid (Install APK, Full screen and Theme as tiles, Back, Home and Apps as
// rows, Off at its foot, More not shown), on a stacked one as the slim row under the phone. A click on Back, Home or
// Apps leaves the focus where it was, so a focused screen keeps Esc (Back) and typing.
import type { MouseEvent } from "react";
import { androidUi, pageTheme, uiApkPanel, useAndroidUi } from "../../android-ui.ts";
import { INSTALL_APK_TIP, THEME_LABEL } from "../../wasmdroid-text.ts";
import { BackIcon, FullscreenIcon, GridIcon, HomeIcon, PlusIcon, MoonIcon, PowerIcon, SettingsIcon, SunIcon } from "../icons.tsx";

/** Theme: the other of dark and light (the panel's Theme row has Auto too). */
const look = () => pageTheme.set(androidUi.get().theme === "dark" ? "light" : "dark");
const full = () => void (document.fullscreenElement ? document.exitFullscreen() : document.getElementById("left")?.requestFullscreen())?.catch(() => {});

const B = "btn btn-sm android-key";
/** Android's keys take no focus from a click (keys still reach them). */
const keepFocus = (e: MouseEvent) => e.preventDefault();

export function PhoneRow() {
	const apkBusy = useAndroidUi((s) => s.apkBusy);
	const open = useAndroidUi((s) => s.popover && s.layout === "stack");
	const apkPanel = useAndroidUi((s) => s.apkPanel);
	const theme = useAndroidUi((s) => s.theme);
	return (
		<nav id="android-row" aria-label="Android's buttons" className="android-cc-keys">
			<button id="row-back" type="button" className={`${B} cc-item`} title="Back (Esc on the focused screen, or a right click on it, is Back too)" aria-keyshortcuts="Escape"
				onMouseDown={keepFocus}><BackIcon size={16} />Back<kbd className="cc-kbd" aria-hidden="true">Esc</kbd></button>
			<button id="row-home" type="button" className={`${B} cc-item`} onMouseDown={keepFocus}><HomeIcon size={16} />Home</button>
			<button id="row-apps" type="button" className={`${B} cc-item`} onMouseDown={keepFocus}><GridIcon size={16} />Apps</button>
			<button id="row-apk" type="button" className={`${B} cc-tile`} data-help={INSTALL_APK_TIP}><PlusIcon size={16} />{apkBusy ?? "Install APK"}</button>
			<button type="button" className={`${B} cc-apk-q`} aria-label="Will my app work?" title="Will my app work?" aria-expanded={apkPanel} aria-controls="apk-panel"
				onClick={() => uiApkPanel(!apkPanel)}>?</button>
			<input id="apkfile" type="file" accept=".apk,.apks,.xapk,.apkm,application/vnd.android.package-archive,application/zip,application/octet-stream" hidden />
			<button id="row-look" type="button" className={`${B} cc-tile`} onClick={look}>{theme === "dark" ? <MoonIcon size={16} /> : <SunIcon size={16} />}{THEME_LABEL}</button>
			<button id="row-full" type="button" className={`${B} cc-tile`} onClick={full}><FullscreenIcon on={!!document.fullscreenElement} size={16} />Full screen</button>
			<button id="row-off" type="button" className={`${B} cc-off`}><PowerIcon size={16} />Off</button>
			<button id="settings" type="button" className={B} aria-label="More" title="More: the state, Save my phone, Download, Restart, CPUs, screen, theme, Details, Advanced" aria-haspopup="dialog"
				aria-expanded={open} aria-controls="android-settings" onClick={() => androidUi.set((s) => ({ popover: !s.popover }))}><SettingsIcon size={16} /></button>
		</nav>
	);
}
