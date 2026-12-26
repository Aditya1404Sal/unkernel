// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Details (#details, opened from the panel's Details), a sheet (Dialog size "sheet"; a bottom sheet below 640 px,
// android.css): what runs (android.ts's sentence), the status lines (statusLines, live while it is open) in the alert's
// detail look, "For developers" (closed at first: the URL options, Save and restore with the snapshot sets' formats,
// the CPUs, the measurements with their dates, the memory), and the console's log, #log. android.ts takes #log at its
// load and writes its textContent from then on, so the sheet stays mounted while closed (a closed <dialog>) and React
// renders #log once, with no children. Opened, the log shows its end; android.ts keeps it there while it is. Only an
// open sheet reads the status lines (StatusLines), so a closed one does not render again for each. Closed, it gives
// the focus back to More on a stacked page (the button that opened it went with the sheet).
import { useEffect, useRef, type ReactNode } from "react";
import { androidUi, useAndroidUi } from "../../android-ui.ts";
import { FULL_MEMORY_MIB, LOCAL_RUN } from "../../wasmdroid.ts";
import { statusLines } from "../../android-view.ts";
import { AlertButton, Dialog } from "../Dialog.tsx";

/** A URL option or a name, kept on one line; `wrap`: a manifest's JSON, which breaks where it must. */
const C = ({ wrap, children }: { wrap?: boolean; children: ReactNode }) => <code className={wrap ? "" : "whitespace-nowrap"}>{children}</code>;

export function DetailsSheet() {
	const open = useAndroidUi((s) => s.sheet === "details");
	const what = useAndroidUi((s) => s.what);
	const close = () => androidUi.set({ sheet: null });
	const was = useRef(open);
	// After the dialog's own effect (it is a child): the dialog is shown, so the log has its height; or it has closed
	// (and given the focus back to the hidden button that opened it).
	useEffect(() => {
		const log = document.getElementById("log");
		if (open && log) log.scrollTop = log.scrollHeight;
		if (was.current && !open) document.getElementById("settings")?.focus();
		was.current = open;
	}, [open]);
	return (
		<Dialog id="details" open={open} onCancel={close} size="sheet" labelledBy="details-title" className="android-sheet android-details">
			<h2 id="details-title" className="alert-title">Details</h2>
			{what && <p className="alert-msg">{what}</p>}
			<div className="android-sheet-body">
				<h3>Status</h3>
				{open && <StatusLines />}
				<details id="details-dev">
					<summary>For developers</summary>
					<Developers />
				</details>
				<h3>Console</h3>
			</div>
			<pre id="log" className="alert-detail" />
			<div className="alert-actions"><AlertButton kind="primary" onClick={close}>Close</AlertButton></div>
		</Dialog>
	);
}

/** The status lines, live (mounted only while the sheet is open). */
function StatusLines() {
	const status = useAndroidUi((s) => s.status);
	return <pre className="alert-detail android-status">{statusLines(status)}</pre>;
}

/** The page's technical text: what .agents/web.md (The android page) says at length. */
function Developers() {
	return (
		<>
			<h4>URL options</h4>
			<ul>
				<li><C>?restore=URL</C> restores the snapshot a manifest.json on this site names, or one of a snapshot set (below).</li>
				<li><C>?cpus=4</C> or <C>?cpus=8</C> picks the CPU count; without it the page takes the last choice made in this browser, else 4.
					A count the page cannot offer gives the next one below, and the status line cpus says why.</li>
				{LOCAL_RUN && <li><C>?memory=2048</C>, <C>?memory=3072</C> or <C>?memory=4096</C> selects the memory for new Full phones.
					{FULL_MEMORY_MIB && <> The current choice is {FULL_MEMORY_MIB} MiB.</>} At 3072 or 4096 MiB a new phone boots from scratch.
					Lite uses 1536 MiB. Saved phones always resume with their original memory.</li>}
				<li><C>?dark=1</C> or <C>?dark=0</C> picks Android's dark or light look, whatever the page's Theme.</li>
				<li><C>?wisp=URL</C> picks the Wisp server that gives Android its network (without it, the servers this build was made
					with, if any); <C>?wisp=0</C>: no network. A link may name only this page's own server or one on this computer, and your private
					relay, chosen under Internet in the settings, wins over it. A link to a relay on this computer is the exception: it is used for that visit and not saved.</li>
				<li><C>?sound=0</C> boots without the sound card.</li>
				<li><C>?snapshots=0</C> boots without the snapshot session, for comparison (no Save snapshot then).</li>
			</ul>
			<h4>Save and restore</h4>
			<p>Save snapshot (Advanced, beside the phone or under More: a fresh boot's, once the home screen is up and Android's look is in place; the
				status line save says what it waits for) saves this machine and ends the session: the page downloads
				home.kwsnap.gz, data.kwsparse.gz and manifest.json, which names that look. Put the three files in one folder on a
				site that serves this page, and <C>?restore=</C> with the URL of that manifest.json restores it, in seconds, on a
				page that serves the same kernel, image and GL renderer. A manifest.json restores on its own CPU count, 4 or 8.</p>
			<p><C>?restore=</C> also takes a snapshot set, a manifest <C wrap>{`{"format": "unkernel-android-snapshot-set 2", "cpus": {"4": {"dark": URL, "light": URL}, "8": {"dark": URL, "light": URL}}}`}</C> that
				names, for each CPU count, the manifest.json of a snapshot saved in the dark look and of one saved in the light
				look (relative to the set, on this site): it restores the one of the chosen CPU count and of the page's Theme (or
				of <C>?dark=</C>), so the look needs no change after the restore; a count without that one, or whose one cannot be
				fetched, restores the other look of that count, and the look changes after it. A set of version
				1, <C wrap>{`{"format": "unkernel-android-snapshot-set 1", "dark": URL, "light": URL}`}</C>, is read as the 4-CPU pair.</p>
			<p>A manifest of another kernel build, image or renderer, of a CPU count other than 4 or 8, of another count than the
				one chosen from a set, or a snapshot with a network opened without <C>?wisp=</C> (or the reverse), is refused
				before anything is downloaded; a file that fails to download, a renderer that refuses the snapshot's GPU state or
				memory that cannot be allocated fails the restore (the page tries some of these once more). Each time the status
				line snapshot says why and the page boots LineageOS fresh instead. A manifest must be on this site (not
				redirected), its files beside it. Once restored, the page watches the screen for 5 s: if the renderer refuses
				Android's commands or no new picture arrives, the status line snapshot says so and a link boots it fresh.</p>
			<h4>CPUs</h4>
			<p>Android runs on 4 CPUs, or on 8 where this computer has at least 8 cores (and, for a snapshot set, where the set
				has an 8-CPU snapshot). The CPUs setting changes it as soon as the page knows which counts it offers, before a
				restore's download too: Android restarts from its home screen with that count (not while a Save or an APK
				install runs). The page offers at most 8 CPUs: at 16 CPUs the kernel often cannot find one free block large
				enough for new per-CPU memory, so services fail to start (5 of 5 boots, 2026-12-04). A fresh boot on 8 CPUs can
				come up with services that did not start (1 of 12 fresh 8-CPU boots, 2026-12-04): the status line kernel then
				says so; reload the page.</p>
			<h4>Measured</h4>
			<p>In a fresh boot on 4 CPUs the launcher starts at about 53 to 57 s (the status line home screen) and its icons show
				6 to 8 s later; on 8 CPUs it starts at about 43 to 47 s and its icons show 3 to 4 s later (measured 2026-12-04 on
				an 18-core M5 Pro Mac). On 8 CPUs some apps start up to 15 % sooner, and a restore takes the same time. A tap
				before the home screen's icons show opens nothing, and a Save then holds a machine that is not at its home screen
				yet. Android runs on a data disk of its own that each fresh boot starts again.</p>
			<h4>Memory</h4>
			<p>Chrome's peak, all its processes, in headless Chrome 158 on a Mac: 4744 to 4794 MiB in a fresh boot, 5866 to 6784
				MiB at a restore and 8806 to 8859 MiB at a Save, on 4 CPUs (2026-12-04). On 8 CPUs it needs about 700 to 800 MiB
				more at a restore, and up to 9030 MiB at a Save. With less memory free a restore can fail (the page tries it once
				more, then boots fresh) or the browser can end the tab.</p>
			<h4>Theme and sound</h4>
			<p>Android's night mode follows the page's Theme (Auto follows this computer's colour scheme): set once the boot
				completes or a restore wakes, unless the restored snapshot's manifest says it has that look already, and again
				when the Theme changes; <C>?dark=1</C> or <C>?dark=0</C> picks one. A fresh boot starts in the page's theme.</p>
			<p>Android's sound plays once the page is tapped, clicked or gets a key: the status line sound says "idle: nothing
				playing" while Android plays nothing, "tap the phone to hear it" when it plays before that, and "on" after; what it
				played before is not kept. A snapshot saved with sound restores with it.</p>
		</>
	);
}
