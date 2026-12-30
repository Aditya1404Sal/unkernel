// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// About (#about, opened from the brand row's About): the android page's text for visitors, in a sheet (Dialog size
// "sheet"; a bottom sheet below 640 px, android.css; its head and Close fixed, its body scrolling: jump links to the
// sections, ABOUT_SECTIONS, then the sections as cards with an icon, in two columns from 640 px): what runs here (the visit's Android version) and
// how it works (#how), how to use the phone, its six apps and microG with their licences
// and their F-Droid pages (f-droid.org/packages/<package>, which link their source), installing an APK, and what it
// needs (the browsers, WebGL2, the cores for 8 CPUs), the phone's internet (internetLines: the relay in use, and the line that opens the relay guide in Internet), and the credit, source links, where
// LineageOS's source is, the licences page and contact (wasmdroid.ts SITE). Short plain sentences: the URL options and the measurements are in Details'
// "For developers" (DetailsSheet.tsx) and in .agents/web.md (The android page). Closed, it gives the focus back to
// the button that opened it, or to the rail's Settings (sheet-focus.ts).
import { useEffect, useRef, type ReactNode } from "react";
import { androidUi, relayUseOf, useAndroidUi } from "../../android-ui.ts";
import { VERSIONS } from "../../android-versions.ts";
import { LOCAL_RUN, SITE } from "../../wasmdroid.ts";
import MASCOT_URL from "../../assets/wasmdroid-mascot.svg?url";
import { ABOUT_AI, ABOUT_JUMP_LABEL, ABOUT_SECTIONS, FILES_ABOUT, LEGAL_LINK, RELAY_CAUTIOUS, RELAY_HOWTO_LINK, REQS, SHARE_ABOUT, aboutText, howSteps, internetLines } from "../../wasmdroid-text.ts";
import { AlertButton, Dialog } from "../Dialog.tsx";
import { CpuIcon, FolderIcon, GlobeIcon, GridIcon, HeartIcon, PhoneIcon, PlusIcon } from "../icons.tsx";
import { openGuideFrom } from "./guide-focus.ts";
import { useFocusBack } from "./sheet-focus.ts";

/** The image's apps (guest/distro/android/pins.sh): name, package, licence, and what else to say. */
const APPS: Array<[name: string, pkg: string, licence: string, note?: string]> = [
	["Calculator (Fossify)", "org.fossify.math", "GPL-3.0 or later"],
	["Notes (Fossify)", "org.fossify.notes", "GPL-3.0 or later"],
	["File Manager (Fossify)", "org.fossify.filemanager", "GPL-3.0 or later"],
	["Etar, a calendar", "ws.xsoh.etar", "GPL-3.0 or later"],
	["Fennec F-Droid (Firefox)", "org.mozilla.fennec_fdroid", "MPL-2.0", "the default browser, the browser icon on the home screen"],
	["Aurora Store", "com.aurora.store", "GPL-3.0 or later", "an unofficial Google Play client, not made or endorsed by Google; using it may break Google Play's terms (see Legal)"],
];

/** Each section's icon, in ABOUT_SECTIONS's order. */
const ICONS: Record<(typeof ABOUT_SECTIONS)[number][0], ReactNode> = {
	use: <PhoneIcon size={16} />, apps: <GridIcon size={16} />, own: <PlusIcon size={16} />, files: <FolderIcon size={16} />,
	net: <GlobeIcon size={16} />, needs: <CpuIcon size={16} />, credits: <HeartIcon size={16} />,
};
const TITLE = Object.fromEntries(ABOUT_SECTIONS) as Record<(typeof ABOUT_SECTIONS)[number][0], string>;

/** A section's card (#about-<key>), its heading with the section's icon. */
function Section({ k, children }: { k: (typeof ABOUT_SECTIONS)[number][0]; children: ReactNode }) {
	const id = "about-" + k;
	return <section id={id} className="about-card" aria-labelledby={id + "-h"}><h3 id={id + "-h"}>{ICONS[k]}{TITLE[k]}</h3>{children}</section>;
}

export function AboutSheet() {
	const open = useAndroidUi((s) => s.sheet === "about");
	const at = useAndroidUi((s) => s.aboutAt);
	const use = useAndroidUi(relayUseOf);
	const android = useAndroidUi((s) => s.android);
	const close = () => androidUi.set({ sheet: null, aboutAt: null });
	const body = useRef<HTMLDivElement>(null);
	useFocusBack(open);
	// After the dialog's own effect (it is a child), which opened it: an opened sheet starts at its top, not at the first
	// link, or at the element it was opened at (openAboutAt).
	useEffect(() => {
		if (!open) return;
		const el = at ? document.getElementById(at) : null;
		if (el) el.scrollIntoView({ block: "start" });
		else body.current!.scrollTop = 0;
	}, [open, at]);
	// The jump links scroll the body, not the address (the page reads its hash).
	const jump = (k: string) => document.getElementById("about-" + k)?.scrollIntoView({ block: "start" });
	return (
		<Dialog id="about" open={open} onCancel={close} size="sheet" labelledBy="about-title" describedBy="about-msg" className="android-sheet android-sheet-split">
			<header className="sheet-head">
				<img src={MASCOT_URL} width={56} height={56} alt="" />
				<div>
					<h2 id="about-title" className="sheet-title">About wasmdroid</h2><p id="about-msg" className="sheet-lead">{aboutText(android)}</p>
					<p id="how" className="android-how">{howSteps(android).map((step, i) => <span key={step}>{i > 0 && <i aria-hidden="true">→ </i>}{step}</span>)}</p>
				</div>
			</header>
			<div ref={body} className="sheet-body">
				<nav className="about-jump" aria-label={ABOUT_JUMP_LABEL}>
					{ABOUT_SECTIONS.map(([k, title]) => <button key={k} type="button" onClick={() => jump(k)}>{title}</button>)}
				</nav>
				<div className="about-cols">
					<Section k="use">
						<ul>
							<li>The screen works as a touchscreen: press, drag and release with the mouse, a finger or a pen to tap, swipe and long press.</li>
							<li>A right click is Back. The mouse wheel scrolls.</li>
							<li>Keys type once you have pressed the screen.</li>
							<li>Back, Home, Apps and the power key sit under the phone, Install APK in the top bar. The rail on the left opens Phones, Files, Debug, AI, Internet and Settings; on a narrow window a tab bar at the bottom takes its place, and More holds Internet, Terminal and the settings.</li>
							<li>Sound plays once you tap, click or press a key on the page.</li>
							<li>Theme, in the settings, is Auto, Dark or Light; Auto follows your computer. Android takes the same theme.</li>
						</ul>
					</Section>
					<Section k="apps">
						<p>Six open-source apps from F-Droid come with it, and microG, which stands in for Google Play services. Each app's name links to its F-Droid page, which links its source; microG's line links its source.</p>
						<ul className="about-apps">
							{APPS.map(([name, pkg, licence, note]) => (
								<li key={pkg}>
									<a href={`https://f-droid.org/packages/${pkg}`} target="_blank" rel="noopener">{name}</a>
									<span className="about-lic">{licence}</span>
									{note && <span className="about-note">{note}</span>}
								</li>
							))}
							<li>
								<span>microG 0.3.18 (GmsCore and its Companion)</span><span className="about-lic">Apache-2.0</span>
								<span className="about-note"><a href="https://github.com/microg/GmsCore" target="_blank" rel="noopener">github.com/microg/GmsCore</a></span>
							</li>
						</ul>
					</Section>
					<Section k="own">
						<ul>
							<li>Drop an app file (.apk, .apks, .xapk or .apkm) on the phone, or pick one with Install APK. Android installs it and opens it.</li>
							<li>An app you install stays only if you save your phone (Save my phone); otherwise it is gone when you reload the page.</li>
						</ul>
					</Section>
					<Section k="files">{FILES_ABOUT.map((t) => <p key={t}>{t}</p>)}</Section>
					<Section k="net">
						{internetLines(use).map((line) => <p key={line}>{line}</p>)}
						{!LOCAL_RUN && (
							<p id="about-relay">
								<button type="button" className="android-sheet-link" onClick={(e) => openGuideFrom(e.currentTarget)}>{use.kind === "own" ? RELAY_HOWTO_LINK : RELAY_CAUTIOUS}</button>
							</p>
						)}
						{!LOCAL_RUN && <p>{SHARE_ABOUT}</p>}
						{ABOUT_AI.map((l) => <p key={l}>{l}</p>)}
					</Section>
					<Section k="needs">
						<ul>
							<li>{REQS}.</li>
							<li>A browser with WebGL2: Android draws with your computer's graphics chip through it. Without WebGL2 the page says so and starts nothing.</li>
							<li>Android runs on 4 CPUs, or on 8 if your computer has at least 8 cores. Pick the count under CPUs before Start or in the settings; a running Android then restarts from its home screen.</li>
						</ul>
					</Section>
					<Section k="credits">
						<ul>
							<li>wasmdroid is built on <a href={SITE.unkernel} target="_blank" rel="noopener">unkernel</a> (<a href={SITE.repo} target="_blank" rel="noopener">github.com/pithings/unkernel</a>), which compiles the Linux kernel to WebAssembly.</li>
							{SITE.source.map((l) => (
								<li key={l.href}>Source: <a href={l.href} target="_blank" rel="noopener">{l.label}</a>.</li>
							))}
							<li>Android is LineageOS {VERSIONS[android].lineage}, from <a href={VERSIONS[android].build} target="_blank" rel="noopener">jqssun's build for QEMU</a>. LineageOS's source: <a href={SITE.lineage.source} target="_blank" rel="noopener">github.com/LineageOS</a>. The Android image recipe says what wasmdroid changes in it.</li>
							<li>Licences: <a className="about-legal" href={SITE.licenses} target="_blank" rel="noopener">the open-source code in this page and its notices</a>, and where the Android image's source is. Android's own parts keep their own licences.</li>
							<li>Legal: <a className="about-legal" href={SITE.legal} target="_blank" rel="noopener">{LEGAL_LINK}</a>, with the disclaimers, the notice address and what the page does with your data.</li>
							<li>Contact: <a href={`mailto:${SITE.contact}`} target="_blank" rel="noopener">{SITE.contact}</a>.</li>
						</ul>
					</Section>
				</div>
				<p className="about-end">Details, in the settings and in Debug, shows what runs, its status and its log.</p>
			</div>
			<div className="alert-actions sheet-foot"><AlertButton kind="primary" onClick={close}>Close</AlertButton></div>
		</Dialog>
	);
}
