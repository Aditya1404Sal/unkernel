// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The top bar (bench.css .b-top): the brand row (BrandRow.tsx: the wordmark, Source, About, What's new) and at its right
// end, once Android runs, "?" (Will my app work?, ApkPanel.tsx, under it) and Install APK (#row-apk, android.ts's at its
// load with its hidden file input #apkfile: both rendered from the first paint; its title says what files work: .apk,
// and the bundles .apks, .xapk and .apkm; a starfield while it installs).
import { apkLabel, uiApkPanel, useAndroidUi } from "../../android-ui.ts";
import { INSTALL_APK_TIP } from "../../wasmdroid-text.ts";
import { PlusIcon } from "../icons.tsx";
import { ApkPanel } from "./ApkPanel.tsx";
import { BrandRow } from "./BrandRow.tsx";
import { StarLabel, Starfield } from "./Starfield.tsx";

export function TopBar() {
	const apkBusy = useAndroidUi((s) => s.apkBusy);
	const apk = apkLabel(apkBusy);
	const apkPanel = useAndroidUi((s) => s.apkPanel);
	const running = useAndroidUi((s) => s.phase === "phone");
	return (
		<header className="b-top">
			<BrandRow />
			<div className="b-top-end">
				<button type="button" className="b-btn small cc-apk-q" aria-label="Will my app work?" title="Will my app work?" aria-expanded={apkPanel} aria-controls="apk-panel"
					hidden={!running} onClick={() => uiApkPanel(!apkPanel)}>?</button>
				<button id="row-apk" type="button" className="b-btn small primary" data-help={INSTALL_APK_TIP} aria-busy={apkBusy ? true : undefined} hidden={!running}>
					{apkBusy && <Starfield value={apkBusy.progress} />}<PlusIcon size={14} stroke={1.8} />{apk ? <StarLabel label={apk} /> : "Install APK"}</button>
				<input id="apkfile" type="file" accept=".apk,.apks,.xapk,.apkm,application/vnd.android.package-archive,application/zip,application/octet-stream" hidden />
				<ApkPanel />
			</div>
		</header>
	);
}
