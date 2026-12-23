// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The android page (android.html, rendered by android-main.tsx before android.ts runs), in unkernel.dev's look: the
// phone on its green stage (Phone.tsx, the circle in its screen before Start), the side column (#side: the Debug panel,
// DebugPanel.tsx, the saved-phones drawer, PhonesDrawer.tsx, or the AI panel, AgentPanel.tsx, one at a time; #android's
// data-side while it is open, data-debug while it shows Debug, data-phones while it shows the drawer) and the column (Column.tsx:
// the landing's words, then the panel's slot), side by side on a wide window and stacked on a narrow one (#android's
// data-layout, setLayout, measured here), in one DOM tree that android.css lays out. Over the column (at the top of
// the stacked page) the notices: #fresh (a restore whose screen failed its check, with the link that boots fresh),
// #saved (a Save's three files and how to restore them), the notice that the relay of the person's own does not answer (#relay-down), the notice that the last visit stopped, the low-memory warning (#low-memory) and the card of a
// visit that cannot run Android. The toast and the drawer's; the questions of a CPU change, of Restart Android, of a switch of the
// Android version (AndroidQuestion.tsx), of the drawer's Open here (PhonesDrawer.tsx OpenQuestion) and of Delete save (SaveCards.tsx); and the sheets, About (AboutSheet.tsx), What's new (WhatsNewSheet.tsx), the relay guide (RelaySheet.tsx) and Details
// (DetailsSheet.tsx, which holds the console's log, #log: always mounted, as android.ts writes it from its load on).
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { nativeSize } from "../../android-layout.ts";
import { growSide, scrollToRow } from "../../android-side.ts";
import { agentShown, androidUi, debugShown, phonesShown, relayUseOf, setLayout, sideOpen, uiRelayChosen, uiToast, useAndroidUi } from "../../android-ui.ts";
import { reducedMotion } from "../../hooks.ts";
import { OURS, chooseOurRelay, relayDown } from "../../wasmdroid-relay.ts";
import { RES } from "../../wasmdroid-visit.ts";
import { isBrave } from "../../wasmdroid-report.ts";
import { isMobile } from "../../../../js/web/memory.ts";
import { RELAY_NOT_KEPT, USE_OURS_LABEL, lastStoppedText, lowMemoryText, relayDownText } from "../../wasmdroid-text.ts";
import { ErrorCard } from "../Dialog.tsx";
import { ToastView } from "../ToastView.tsx";
import { AboutSheet } from "./AboutSheet.tsx";
import { AgentPanel } from "./AgentPanel.tsx";
import { AndroidQuestion } from "./AndroidQuestion.tsx";
import { WhatsNewSheet } from "./WhatsNewSheet.tsx";
import { Column } from "./Column.tsx";
import { CpuQuestion } from "./CpuQuestion.tsx";
import { DebugPanel } from "./DebugPanel.tsx";
import { DetailsSheet } from "./DetailsSheet.tsx";
import { HelpTip } from "./HelpTip.tsx";
import { Phone } from "./Phone.tsx";
import { OpenQuestion, PhonesDrawer, PhonesToast } from "./PhonesDrawer.tsx";
import { RelaySheet } from "./RelaySheet.tsx";
import { ReportLinks } from "./ReportLinks.tsx";
import { RestartQuestion } from "./RestartQuestion.tsx";
import { DeleteSaveQuestion } from "./SaveCards.tsx";
import { ReceiveRunningQuestion, ShareQuestion } from "./ShareCards.tsx";

const MOBILE = isMobile();

/** The side column's 240 ms move and a margin: the wide grid's transitions run only this long after it opens or closes. */
const MOVE_MS = 260;

/** A file's size for #saved: MiB, or KiB under 0.1 MiB (the manifest). */
const size = (mib: number) => (mib < 0.1 ? `${Math.max(1, Math.round(mib * 1024))} KiB` : `${mib.toFixed(1)} MiB`);

export function Page() {
	const phase = useAndroidUi((s) => s.phase);
	const layout = useAndroidUi((s) => s.layout);
	const column = useAndroidUi((s) => s.column);
	const res = useAndroidUi((s) => s.ran ?? s.res);
	const side = useAndroidUi(sideOpen);
	const debug = useAndroidUi(debugShown);
	const phones = useAndroidUi(phonesShown);
	const page = useRef<HTMLDivElement>(null);
	// The wide grid eases only while the side column opens or closes (data-moving), not on a resize or full screen.
	const [moving, setMoving] = useState(false);
	const [wasSide, setWasSide] = useState(side);
	if (wasSide !== side) {
		setWasSide(side);
		setMoving(true);
	}
	useEffect(() => {
		if (!moving) return;
		const t = setTimeout(() => setMoving(false), MOVE_MS);
		return () => clearTimeout(t);
	}, [moving, side]);
	// #android is fixed to the window: its border box is the window the layout rule takes, and the screen its native
	// size in CSS px (as Phone.tsx caps it; the ratio read again at each measure). Measured before the first paint,
	// then on each resize; a new screen size, and the side column's open or close, measure again.
	useLayoutEffect(() => {
		const el = page.current!;
		const { width, height } = RES[res];
		const measure = () => setLayout({ w: el.offsetWidth, h: el.offsetHeight }, nativeSize({ w: width, h: height }, devicePixelRatio));
		measure();
		const ro = new ResizeObserver(measure);
		ro.observe(el, { box: "border-box" });
		return () => ro.disconnect();
	}, [res, side]);
	return (
		<div id="android" ref={page} data-phase={phase} data-layout={layout} data-side={side ? "open" : undefined} data-debug={debug ? "open" : undefined}
			data-phones={phones ? "open" : undefined} data-moving={moving || undefined} style={{ "--col": `${column}px` } as CSSProperties}>
			<Notes />
			<Phone />
			<Side />
			<Column />
			<Toast />
			<PhonesToast />
			<CpuQuestion />
			<RestartQuestion />
			<AndroidQuestion />
			<OpenQuestion />
			<HelpTip />
			<ShareQuestion />
			<ReceiveRunningQuestion />
			<DeleteSaveQuestion />
			<AboutSheet />
			<WhatsNewSheet />
			<RelaySheet />
			<DetailsSheet />
		</div>
	);
}

/**
 * The side column (#side): wide, android.css grows its track; stacked, growSide grows it under the slim row, and from
 * one panel's height to the other's when they switch (lastH: its height before the change, as the observer saw it).
 */
function Side() {
	const which = useAndroidUi((s) => (debugShown(s) ? "debug" : phonesShown(s) ? "phones" : agentShown(s) ? "ai" : null));
	const open = which !== null;
	const stack = useAndroidUi((s) => s.layout === "stack");
	const ref = useRef<HTMLDivElement>(null);
	const was = useRef<{ which: typeof which; stack: boolean } | null>(null);
	const lastH = useRef(0);
	useLayoutEffect(() => {
		const el = ref.current!, page = el.parentElement!;
		const prev = was.current;
		was.current = { which, stack };
		if (!stack) return void (el.style.height = "");
		// A page that turns stacked (or starts so) takes its height at once; open, the row and the panel come into view.
		if (!prev?.stack) {
			el.style.height = open ? "auto" : "0px";
			if (open && prev) scrollToRow(page, reducedMotion());
			return;
		}
		if (prev.which === which) return;
		const reduced = reducedMotion();
		if (prev.which !== null && open) return growSide(el, true, reduced, undefined, lastH.current);
		growSide(el, open, reduced, open ? () => scrollToRow(page, reduced) : undefined, lastH.current);
		if (!open) page.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
	}, [which, open, stack]);
	// Its height is #android's --side-h on a stacked page, so the legal footer hangs under it.
	useEffect(() => {
		const el = ref.current!, page = el.parentElement!;
		if (!stack) return;
		const ro = new ResizeObserver(() => {
			lastH.current = el.offsetHeight;
			page.style.setProperty("--side-h", `${el.offsetHeight}px`);
		});
		ro.observe(el);
		return () => {
			ro.disconnect();
			page.style.removeProperty("--side-h");
		};
	}, [stack]);
	return <div id="side" ref={ref}><DebugPanel /><PhonesDrawer /><AgentPanel /></div>;
}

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
 * The notices, each hidden while it has nothing to say. #fresh's text and its link are what a check reads ("This
 * restore's screen failed its check (<why>): boot LineageOS fresh"). #saved's links are the Save's files again, should
 * the browser hold a download back. The card says why Android does not run on this visit (with the report's links once
 * the page has them; the phone's screen stays dark); the last visit's stop is a landing notice.
 */
function Notes() {
	const fresh = useAndroidUi((s) => s.fresh);
	const saved = useAndroidUi((s) => s.saved);
	const lastStopped = useAndroidUi((s) => (s.phase === "landing" ? s.lastStopped : null));
	const landing = useAndroidUi((s) => s.phase === "landing");
	const pending = useAndroidUi((s) => s.lastStoppedPending);
	const offersStart = useAndroidUi((s) => s.circle.kind === "checking" || s.circle.kind === "downloading" || s.circle.kind === "ready");
	const nav = navigator as Navigator & { deviceMemory?: number; brave?: unknown };
	const lowMemory = landing && offersStart && !lastStopped && !pending && !isBrave(nav, undefined) ? lowMemoryText(nav.deviceMemory, MOBILE) : null;
	const phonesWarn = useAndroidUi((s) => s.phonesWarn);
	const error = useAndroidUi((s) => s.error);
	const report = useAndroidUi((s) => s.report);
	const use = useAndroidUi(relayUseOf);
	const down = useAndroidUi((s) => relayDown(relayUseOf(s), s.net));
	return (
		<div className="android-notes">
			{down && use.kind === "own" && (
				<div className="android-note" data-tone="warn">
					<p id="relay-down" role="alert">{relayDownText(use.host, use.loopback)}</p>
					<button id="relay-ours" type="button" className="btn btn-sm" onClick={useOurs}>{USE_OURS_LABEL}</button>
				</div>
			)}
			{error && <ErrorCard id="android-error" title={error.title} msg={error.msg} actions={report ? <ReportLinks links={report} /> : undefined} />}
			<p id="fresh" role="alert" hidden={!fresh} className="android-note" data-tone="warn">
				{fresh && <>{`This restore's screen failed its check (${fresh.why}): `}<a href={fresh.href}>boot LineageOS fresh</a></>}
			</p>
			<section id="saved" hidden={!saved} aria-labelledby="saved-title" className="android-note">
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
			</section>
			{lastStopped && <p className="android-last-stopped">{lastStoppedText(MOBILE)} <ReportLinks links={lastStopped} /></p>}
			{phonesWarn && <p id="phones-warn" className="android-note" data-tone="warn">{phonesWarn}</p>}
			{lowMemory && <p id="low-memory" className="android-note" data-tone="warn">{lowMemory}</p>}
		</div>
	);
}

/** The toast (android-ui.ts uiToast); the last message stays while it fades out. */
function Toast() {
	const t = useAndroidUi((s) => s.toast);
	const last = useRef("");
	if (t) last.current = t.msg;
	return <ToastView msg={last.current} show={!!t} />;
}
