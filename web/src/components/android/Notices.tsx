// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The notices (bench.css .b-notices), stacked at the stage's bottom right (in the phone layout at its top): each a card with its icon, words, actions and
// Close (an error has none), always mounted and hidden while it is not open (notices.ts noticesOf) or the bell holds it (heldOf: the status
// bar's, or in the phone layout the top chip's count).
// #fresh's words and its link are what a check reads ("This restore's screen failed its check (<why>): boot LineageOS
// fresh"), so Close is an icon. #saved's links are the Save's files again, should the browser hold a download back.
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { androidUi, relayUseOf, uiNoticeClose, uiRelayChosen, uiToast, useAndroidUi, type NoticeId } from "../../android-ui.ts";
import { heldOf, lowMemoryNow, noticesOf, type Tone } from "../../notices.ts";
import { OURS, chooseOurRelay } from "../../wasmdroid-relay.ts";
import { CLOSE_LABEL, RELAY_NOT_KEPT, USE_OURS_LABEL, lastStoppedText, relayDownText } from "../../wasmdroid-text.ts";
import { isMobile } from "../../../../js/web/memory.ts";
import { CloseIcon, ErrIcon, ErrorIcon, InfoIcon } from "../icons.tsx";
import { ReportLinks } from "./ReportLinks.tsx";
import { shows } from "./sheet-focus.ts";

const MOBILE = isMobile();

/** A file's size for #saved: MiB, or KiB under 0.1 MiB (the manifest). */
const size = (mib: number) => (mib < 0.1 ? `${Math.max(1, Math.round(mib * 1024))} KiB` : `${mib.toFixed(1)} MiB`);

/**
 * Back to wasmdroid's relay from one that does not answer: forgets the saved choice, takes ?wisp= off the address
 * (uiRelayChosen: a link's relay has no saved choice, and Restart would come back to it), then asks Restart's question. A browser that
 * refuses to forget the choice says so and changes nothing.
 */
function useOurs() {
	let kept = false;
	try {
		kept = chooseOurRelay(localStorage);
	} catch {
		// said below
	}
	if (!kept) return uiToast({ msg: RELAY_NOT_KEPT });
	uiRelayChosen(OURS);
	androidUi.set({ restartAsk: {} });
}

/**
 * Closes the notice, then gives the focus to the next open notice's Close, else the bell that shows (the status bar's,
 * the chip's count), else the stage (flushSync: the card is hidden first).
 */
function close(id: NoticeId) {
	flushSync(() => uiNoticeClose(id));
	const next = document.querySelector(".b-notices > .b-notice:not([hidden]) > .b-notice-close");
	[next, document.getElementById("status-bell"), document.getElementById("chip-bell"), document.getElementById("android-stage")].find(shows)?.focus({ preventScroll: true });
}

const ICONS: Record<Tone, ReactNode> = { info: <InfoIcon size={15} />, warn: <ErrIcon size={15} />, error: <ErrorIcon size={15} /> };

function Notice({ id, tone, open, alert, labelledBy, describedBy, children }: {
	id: NoticeId; tone: Tone; open: boolean; alert?: boolean; labelledBy?: string; describedBy?: string; children: ReactNode;
}) {
	return (
		<section id={id} className="b-notice" data-tone={tone} hidden={!open} role={alert ? "alert" : undefined} aria-labelledby={labelledBy} aria-describedby={describedBy}>
			<span className="b-notice-icon" aria-hidden="true">{ICONS[tone]}</span>
			<div className="b-notice-body">{children}</div>
			{/* An error stays: the phone under it is empty, and nothing would bring the card back. */}
			{tone !== "error" && <button type="button" className="b-notice-close" aria-label={CLOSE_LABEL} title={CLOSE_LABEL} onClick={() => close(id)}><CloseIcon size={13} /></button>}
		</section>
	);
}

export function Notices() {
	const shown = useAndroidUi((s) => noticesOf(s).map((n) => n.id).join(" ")).split(" ");
	const held = useAndroidUi((s) => heldOf(s).join(" ")).split(" ");
	const open = (id: NoticeId) => shown.includes(id) && !held.includes(id);
	const use = useAndroidUi(relayUseOf);
	const error = useAndroidUi((s) => s.error);
	const report = useAndroidUi((s) => s.report);
	const fresh = useAndroidUi((s) => s.fresh);
	const saved = useAndroidUi((s) => s.saved);
	const lastStopped = useAndroidUi((s) => s.lastStopped);
	const phonesWarn = useAndroidUi((s) => s.phonesWarn);
	// Every open one behind the bell (the status bar's, or the chip's count in the phone layout): the stack hides.
	const behind = useAndroidUi((s) => heldOf(s).length > 0 && heldOf(s).length === noticesOf(s).length);
	const stack = useAndroidUi((s) => s.layout === "stack");
	const box = useRef<HTMLDivElement>(null);
	// In the phone layout the stack stands over the phone: its height leaves a sheet's room (bench.css --sheet-max).
	useLayoutEffect(() => {
		const el = box.current, page = el?.closest<HTMLElement>("#android");
		if (!el || !page || !stack) return;
		const measure = () => page.style.setProperty("--notes-h", `${el.offsetHeight}px`);
		measure();
		const ro = new ResizeObserver(measure);
		ro.observe(el);
		return () => { ro.disconnect(); page.style.removeProperty("--notes-h"); };
	}, [stack]);
	return (
		<div className="b-notices" ref={box} hidden={behind}>
			<Notice id="relay-down" tone="warn" open={open("relay-down")} alert>
				{open("relay-down") && use.kind === "own" && <>
					<p>{relayDownText(use.host, use.loopback)}</p>
					<button id="relay-ours" type="button" className="b-btn small" onClick={useOurs}>{USE_OURS_LABEL}</button>
				</>}
			</Notice>
			<Notice id="android-error" tone="error" open={open("android-error")} alert labelledBy="android-error-title" describedBy="android-error-msg">
				{error && <>
					<h2 id="android-error-title" className="android-note-title">{error.title}</h2>
					<p id="android-error-msg">{error.msg}</p>
					{report && <ReportLinks links={report} />}
				</>}
			</Notice>
			<Notice id="fresh" tone="error" open={open("fresh")} alert>
				{fresh && <p>{`This restore's screen failed its check (${fresh.why}): `}<a href={fresh.href}>boot LineageOS fresh</a></p>}
			</Notice>
			<Notice id="saved" tone="info" open={open("saved")} labelledBy="saved-title">
				{saved && <>
					<h2 id="saved-title" className="android-note-title">Saved: this session has ended</h2>
					<p>Your browser downloads the three files. If it held one back, take it here:</p>
					<ul className="android-note-files">
						{saved.map((f) => (
							<li key={f.name}><a href={f.url} download={f.name}>{f.name}</a> <span>{size(f.mib)}</span></li>
						))}
					</ul>
					<p className="android-note-hint">To restore it, put the three files in one folder on a site that serves this page, then open this page with <span className="whitespace-nowrap">?restore=</span> and the URL of manifest.json.</p>
				</>}
			</Notice>
			<Notice id="last-stopped" tone="info" open={open("last-stopped")}>
				{lastStopped && <><p>{lastStoppedText(MOBILE)}</p><ReportLinks links={lastStopped} /></>}
			</Notice>
			<Notice id="phones-warn" tone="warn" open={open("phones-warn")}>
				<p>{phonesWarn}</p>
			</Notice>
			<Notice id="low-memory" tone="warn" open={open("low-memory")}>
				<p>{lowMemoryNow()}</p>
			</Notice>
		</div>
	);
}
