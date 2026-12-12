// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// About (#about, opened from the brand row's About): the android page's text for visitors, in a sheet (Dialog size
// "sheet"; a bottom sheet below 640 px, android.css): what runs here (the visit's Android version), how to use the phone, its six apps and microG with their licences
// and their F-Droid pages (f-droid.org/packages/<package>, which link their source), installing an APK, and what it
// needs (WebGL2, the cores for 8 CPUs), the phone's internet (internetLines: the relay in use, and the line that opens the relay guide, RelaySheet.tsx), and the credit, source links, where
// LineageOS's source is, the licences page and contact (wasmdroid.ts SITE). Short plain sentences: the URL options and the measurements are in Details'
// "For developers" (DetailsSheet.tsx) and in .agents/web.md (The android page). Closed, it gives the focus back to
// More on a stacked page (the button that opened it went with the sheet).
import { useEffect, useRef } from "react";
import { androidUi, openRelayGuide, relayUseOf, useAndroidUi } from "../../android-ui.ts";
import { VERSIONS } from "../../android-versions.ts";
import { LOCAL_RUN, SITE } from "../../wasmdroid.ts";
import { FILES_ABOUT, LEGAL_LINK, RELAY_CAUTIOUS, RELAY_HOWTO_LINK, SHARE_ABOUT, aboutText, internetLines } from "../../wasmdroid-text.ts";
import { AlertButton, AlertContent, Dialog } from "../Dialog.tsx";

/** The image's apps (guest/distro/android/pins.sh): name, package, licence, and what else to say. */
const APPS: Array<[name: string, pkg: string, licence: string, note?: string]> = [
	["Calculator (Fossify)", "org.fossify.math", "GPL-3.0 or later"],
	["Notes (Fossify)", "org.fossify.notes", "GPL-3.0 or later"],
	["File Manager (Fossify)", "org.fossify.filemanager", "GPL-3.0 or later"],
	["Etar, a calendar", "ws.xsoh.etar", "GPL-3.0 or later"],
	["Fennec F-Droid (Firefox)", "org.mozilla.fennec_fdroid", "MPL-2.0", "the default browser, the browser icon on the home screen"],
	["Aurora Store", "com.aurora.store", "GPL-3.0 or later", "an unofficial Google Play client, not made or endorsed by Google; using it may break Google Play's terms (see Legal)"],
];

export function AboutSheet() {
	const open = useAndroidUi((s) => s.sheet === "about");
	const at = useAndroidUi((s) => s.aboutAt);
	const use = useAndroidUi(relayUseOf);
	const android = useAndroidUi((s) => s.android);
	const close = () => androidUi.set({ sheet: null, aboutAt: null });
	const was = useRef(open);
	// After the dialog's own effect (it is a child), which opened or closed it: an opened sheet starts at its top, not at
	// Close, or at the element it was opened at (openAboutAt).
	useEffect(() => {
		if (open) {
			const el = at ? document.getElementById(at) : null;
			if (el) el.scrollIntoView({ block: "start" });
			else document.getElementById("about")!.scrollTop = 0;
		}
		if (was.current && !open) document.getElementById("settings")?.focus();
		was.current = open;
	}, [open, at]);
	return (
		<Dialog id="about" open={open} onCancel={close} size="sheet" labelledBy="about-title" className="android-sheet">
			<AlertContent id="about" icon="mark" title="About wasmdroid"
				msg={aboutText(android)}
				actions={<AlertButton kind="primary" onClick={close}>Close</AlertButton>}>
				<div className="android-sheet-body">
					<h3>Using the phone</h3>
					<ul>
						<li>The screen works as a touchscreen: press, drag and release with the mouse, a finger or a pen to tap, swipe and long press.</li>
						<li>A right click is Back. The mouse wheel scrolls.</li>
						<li>Keys type once you have pressed the screen.</li>
						<li>Back, Home, Apps, Install APK and the settings sit beside the phone. On a narrow window they sit under it, and More holds the settings.</li>
						<li>Sound plays once you tap, click or press a key on the page.</li>
						<li>Theme switches between dark and light; the settings also have Auto, which follows your computer. Android takes the same theme.</li>
					</ul>
					<h3>Its apps</h3>
					<p>Six open-source apps from F-Droid come with it, and microG, which stands in for Google Play services. Each app's name links to its F-Droid page, which links its source; microG's line links its source.</p>
					<ul>
						{APPS.map(([name, pkg, licence, note]) => (
							<li key={pkg}>
								<a href={`https://f-droid.org/packages/${pkg}`} target="_blank" rel="noopener">{name}</a>
								{`: ${licence}${note ? `; ${note}` : ""}`}
							</li>
						))}
						<li>microG 0.3.18 (GmsCore and its Companion), Apache-2.0: <a href="https://github.com/microg/GmsCore" target="_blank" rel="noopener">github.com/microg/GmsCore</a></li>
					</ul>
					<h3>Your own apps</h3>
					<ul>
						<li>Drop an app file (.apk, .apks, .xapk or .apkm) on the phone, or pick one with Install APK. Android installs it and opens it.</li>
						<li>An app you install stays only if you save your phone (Save my phone); otherwise it is gone when you reload the page.</li>
					</ul>
					<h3>Your files</h3>
					{FILES_ABOUT.map((t) => <p key={t}>{t}</p>)}
					<h3>Internet</h3>
					{internetLines(use).map((line) => <p key={line}>{line}</p>)}
					{!LOCAL_RUN && (
						<p id="about-relay">
							<button type="button" className="android-sheet-link" onClick={openRelayGuide}>{use.kind === "own" ? RELAY_HOWTO_LINK : RELAY_CAUTIOUS}</button>
						</p>
					)}
					{!LOCAL_RUN && <p>{SHARE_ABOUT}</p>}
					<h3>What it needs</h3>
					<ul>
						<li>A browser with WebGL2: Android draws with your computer's graphics chip through it. Without WebGL2 the page says so and starts nothing.</li>
						<li>Android runs on 4 CPUs, or on 8 if your computer has at least 8 cores. Pick the count under CPUs in the settings; Android then restarts from its home screen.</li>
					</ul>
					<h3>Credits, source and licences</h3>
					<ul>
						<li>wasmdroid is built on <a href={SITE.unkernel} target="_blank" rel="noopener">unkernel</a> (<a href={SITE.repo} target="_blank" rel="noopener">github.com/pithings/unkernel</a>), which compiles the Linux kernel to WebAssembly.</li>
						{SITE.source.map((l) => (
							<li key={l.href}>Source: <a href={l.href} target="_blank" rel="noopener">{l.label}</a>.</li>
						))}
						<li>Android is LineageOS {VERSIONS[android].lineage}, from <a href={VERSIONS[android].build} target="_blank" rel="noopener">jqssun's build for QEMU</a>. LineageOS's source: <a href={SITE.lineage.source} target="_blank" rel="noopener">github.com/LineageOS</a>. The Android image recipe says what wasmdroid changes in it.</li>
						<li>Licences: <a href={SITE.licenses} target="_blank" rel="noopener">the open-source code in this page and its notices</a>, and where the Android image's source is. Android's own parts keep their own licences.</li>
						<li>Legal: <a href={SITE.legal} target="_blank" rel="noopener">{LEGAL_LINK}</a>, with the disclaimers, the notice address and what the page does with your data.</li>
						<li>Contact: <a href={`mailto:${SITE.contact}`} target="_blank" rel="noopener">{SITE.contact}</a>.</li>
					</ul>
					<p className="android-sheet-end">Details, beside the phone's settings, shows what runs, its status and its log.</p>
				</div>
			</AlertContent>
		</Dialog>
	);
}
