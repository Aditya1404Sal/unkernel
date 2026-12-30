// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The top bar (bench.css .b-top): the brand row (BrandRow.tsx) at the left; "?" (ApkPanel.tsx) and Install APK
// (#row-apk, #apkfile) at the right, shown once Android runs and rendered from the first paint. While an install runs,
// Install APK shows its step and a green fill line of how much of the app was sent, full while Android installs it
// (FillLine.tsx). The phone layout has the chip there too, in place of the status bar: what runs ("no phone yet",
// "17 · saved", "AI link on"), a press saving it as Save my phone does, and beside it the notices' count, the bell.
import { agentDot, agentOf, agentTile, apkLabel, uiApkPanel, useAndroidUi } from "../../android-ui.ts";
import { runCommand } from "../../commands.ts";
import { heldOf, noticesOf, uiBell } from "../../notices.ts";
import { tabSavedAt } from "../../phones-drawer.ts";
import { INSTALL_APK_TIP, bellLabel, chipSaveLabel, chipText } from "../../wasmdroid-text.ts";
import { PlusIcon } from "../icons.tsx";
import { ApkPanel } from "./ApkPanel.tsx";
import { BrandRow } from "./BrandRow.tsx";
import { FillLine } from "./FillLine.tsx";
import { StarLabel } from "./Starfield.tsx";

/** The chip's press: Save my phone's command, as ⌘S and the status bar's save (commands.ts). */
const saveFromChip = () => runCommand("save");

export function TopBar() {
	const apkBusy = useAndroidUi((s) => s.apkBusy);
	const apk = apkLabel(apkBusy);
	const apkPanel = useAndroidUi((s) => s.apkPanel);
	const running = useAndroidUi((s) => s.phase === "phone");
	const android = useAndroidUi((s) => s.android), lite = useAndroidUi((s) => s.kind === "lite");
	const ended = useAndroidUi((s) => s.ended), saving = useAndroidUi((s) => s.saving), canSave = useAndroidUi((s) => s.canSave);
	const saved = useAndroidUi((s) => tabSavedAt(s) !== null);
	const mark = useAndroidUi((s) => agentTile(agentOf(s)).mark);
	const dot = useAndroidUi((s) => agentDot(agentTile(agentOf(s))));
	const notices = useAndroidUi((s) => noticesOf(s).length), held = useAndroidUi((s) => heldOf(s).length > 0);
	const text = chipText({ running, android, lite, saved, ai: running && mark !== null });
	const off = !running || !canSave || ended;
	// Blue only while an AI acts, amber while it needs the person or lost its link (agentDot); else the phone's light.
	const led = running ? (dot ?? (ended ? "" : "ok")) : "";
	return (
		<header className="b-top">
			<BrandRow />
			<div className="b-top-end">
				<span className="b-chip">
					<button id="chip-save" type="button" className="b-chip-save" aria-label={off ? undefined : chipSaveLabel(text)} disabled={off} aria-disabled={saving || undefined}
						onClick={saveFromChip}><i className={`b-led ${led}`} aria-hidden="true" />{text}</button>
					<button id="chip-bell" type="button" className="b-chip-n" aria-label={bellLabel(notices)} aria-pressed={!held} hidden={notices === 0} onClick={uiBell}>{notices}</button>
				</span>
				<button type="button" className="b-btn small cc-apk-q" aria-label="Will my app work?" title="Will my app work?" aria-expanded={apkPanel} aria-controls="apk-panel"
					hidden={!running} onClick={() => uiApkPanel(!apkPanel)}>?</button>
				<button id="row-apk" type="button" className="b-btn small primary" data-help={INSTALL_APK_TIP} aria-busy={apkBusy ? true : undefined} hidden={!running}>
					{apkBusy && <FillLine pct={apkBusy.sent * 100} />}<PlusIcon size={14} stroke={1.8} /><span className="b-apk-t">{apk ? <StarLabel label={apk} /> : "Install APK"}</span></button>
				<input id="apkfile" type="file" accept=".apk,.apks,.xapk,.apkm,application/vnd.android.package-archive,application/zip,application/octet-stream" hidden />
				<ApkPanel />
			</div>
		</header>
	);
}
