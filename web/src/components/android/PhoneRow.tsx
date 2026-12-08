// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The slim row once the phone runs (under the stage; at the column's foot on a wide window): Back, Home, Apps,
// Install APK (#apkfile is its hidden file input) with "Will my app work?" beside it, Look, Full screen, Off, and More,
// which opens the settings popover (CPUs, Advanced, About, Details) over the row. android.ts wires #row-back,
// #row-home, #row-apps, #row-apk and #row-off and alone sets their .disabled; Look and Full screen are the page's own.
// Hidden in the landing, but mounted, so the ids exist.
import { androidUi, pageTheme, uiApkPanel, useAndroidUi } from "../../android-ui.ts";
import { BackIcon, FullscreenIcon, GridIcon, HomeIcon, PlusIcon, PowerIcon, SettingsIcon, WallpaperIcon } from "../icons.tsx";
import { ApkPanel } from "./ApkPanel.tsx";
import { SettingsPopover } from "./SettingsPopover.tsx";

/** Look: the other of dark and light (the popover's Look has Auto too). */
const look = () => pageTheme.set(androidUi.get().theme === "dark" ? "light" : "dark");
const full = () => void (document.fullscreenElement ? document.exitFullscreen() : document.getElementById("left")?.requestFullscreen())?.catch(() => {});

const B = "btn btn-sm android-row-btn";

export function PhoneRow() {
	const phase = useAndroidUi((s) => s.phase);
	const apkBusy = useAndroidUi((s) => s.apkBusy);
	const open = useAndroidUi((s) => s.popover);
	const ended = useAndroidUi((s) => s.ended);
	const apkPanel = useAndroidUi((s) => s.apkPanel);
	return (
		<footer id="android-row" hidden={phase !== "phone"} data-ended={ended || undefined}>
			<nav aria-label="Android's buttons" className="android-row-bar">
				<button id="row-back" type="button" className={B} title="Back (a right click on the screen is Back too)"><BackIcon size={16} />Back</button>
				<button id="row-home" type="button" className={B}><HomeIcon size={16} />Home</button>
				<button id="row-apps" type="button" className={B}><GridIcon size={16} />Apps</button>
				<button id="row-apk" type="button" className={`${B} android-row-green`} title="Install APK: pick an APK, or drop one anywhere on the page"><PlusIcon size={16} />{apkBusy ?? "Install APK"}</button>
				<button type="button" className={B} aria-label="Will my app work?" title="Will my app work?" aria-expanded={apkPanel} aria-controls="apk-panel"
					onClick={() => uiApkPanel(!apkPanel)}>?</button>
				<input id="apkfile" type="file" accept=".apk,application/vnd.android.package-archive" hidden />
				<button id="row-look" type="button" className={B} onClick={look}><WallpaperIcon size={16} />Look</button>
				<button id="row-full" type="button" className={B} onClick={full}><FullscreenIcon on={!!document.fullscreenElement} size={16} />Full screen</button>
				<button id="row-off" type="button" className={B}><PowerIcon size={16} />Off</button>
				<button id="settings" type="button" className={B} aria-label="More" title="More: CPUs, advanced, About, Details" aria-haspopup="dialog"
					aria-expanded={open} aria-controls="android-settings" onClick={() => androidUi.set((s) => ({ popover: !s.popover }))}><SettingsIcon size={16} /></button>
			</nav>
			<ApkPanel />
			<SettingsPopover />
		</footer>
	);
}
