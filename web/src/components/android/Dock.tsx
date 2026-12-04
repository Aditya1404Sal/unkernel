// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The android page's dock (#android-dock), under the phone, with the desktop Dock's look (style.css .dock-pill,
// .dock-tile, .dock-face): Back (#back), Home (#home), Install APK (#apk, which opens the hidden file input #apkfile;
// a bar runs on its tile while an install does), then Settings (#settings), which opens the settings popover.
// android.ts wires #back, #home, #apk and #apkfile by id and alone sets their .disabled, so React passes no `disabled`
// to them. Once a Save ended the session (`ended`) these, #sync and #stop dim (data-ended; all stay enabled: Install
// APK then says why it cannot). Settings is the page's own and always works.
import { androidUi, useAndroidUi } from "../../android-ui.ts";
import { BackIcon, HomeIcon, PlusIcon, SettingsIcon } from "../icons.tsx";
import { SettingsPopover } from "./SettingsPopover.tsx";

const TILE = "dock-tile relative flex-none";

export function Dock() {
	const apkBusy = useAndroidUi((s) => s.apkBusy);
	const open = useAndroidUi((s) => s.popover);
	const ended = useAndroidUi((s) => s.ended);
	const apkLabel = apkBusy ?? "Install APK";
	return (
		<footer id="android-dock" data-ended={ended || undefined}>
			<nav aria-label="Android's buttons" className="dock-pill">
				<button id="back" type="button" className={TILE} aria-label="Back" title="Back (a right click on the screen is Back too)">
					<span className="dock-face"><BackIcon size={20} /></span>
				</button>
				<button id="home" type="button" className={TILE} aria-label="Home" title="Home">
					<span className="dock-face"><HomeIcon size={20} /></span>
				</button>
				<button id="apk" type="button" className={TILE} aria-label={apkLabel} title={apkBusy ?? "Install APK: pick an APK, or drop one on the phone"}>
					<span className="dock-face"><PlusIcon size={20} /></span>
					{apkBusy && <span className="tile-progress" data-indeterminate=""><span /></span>}
				</button>
				<input id="apkfile" type="file" accept=".apk,application/vnd.android.package-archive" hidden />
				<span className="dock-sep" aria-hidden="true" />
				<button id="settings" type="button" className={TILE} aria-label="Settings" title="Settings" aria-haspopup="dialog"
					aria-expanded={open} aria-controls="android-settings" onClick={() => androidUi.set((s) => ({ popover: !s.popover }))}>
					<span className="dock-face"><SettingsIcon size={20} /></span>
				</button>
			</nav>
			<SettingsPopover />
		</footer>
	);
}
