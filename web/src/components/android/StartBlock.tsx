// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The start block, in the phone's screen before Android runs: the version line, a first visit's headline, Start
// (#start) and its states' controls under it. Every id is rendered at every state, hidden where it does not apply.
import { stageContinues, useAndroidUi } from "../../android-ui.ts";
import { sharedCircle } from "../../shared-circle.ts";
import { RES } from "../../wasmdroid-visit.ts";
import { DOWNLOAD_AGAIN, HEADLINE, checkingText, circleWords, gettingReady, leadText, sharedCircleWords, startLabel, startLine, wrapAtDots } from "../../wasmdroid-text.ts";
import { LOCAL_RUN, TEST_SITE } from "../../wasmdroid.ts";
import { PlayIcon } from "../icons.tsx";
import { FillLine } from "./FillLine.tsx";
import { ReportLinks } from "./ReportLinks.tsx";

/** The kinds that show a sentence in the outline's place instead of Start. */
const SAYS = new Set(["phone", "inapp", "unsupported", "resting", "gpu", "no-webgl2", "captcha-failed", "failed", "deleted"]);

/** Start's state: the stage's #start and the New phone sheet's Start (PhonesPanel.tsx) say and do the same. */
export function useStart() {
	const c = useAndroidUi((s) => s.circle);
	const kept = useAndroidUi((s) => s.kept);
	const android = useAndroidUi((s) => s.android);
	const loading = useAndroidUi((s) => s.loading);
	const receive = useAndroidUi((s) => s.receive);
	const name = useAndroidUi((s) => s.tab?.name ?? "");
	// Start waits while a shared phone arrives: it would boot over the files being written.
	const receiving = !!receive && receive.stage !== "ended";
	const continues = useAndroidUi(stageContinues);
	const shared = sharedCircle(receive);
	const { title, sub } = shared ? sharedCircleWords(shared) : circleWords(c, new Date(), undefined, kept ?? undefined, continues);
	const says = !shared && SAYS.has(c.kind);
	const ready = !shared && c.kind === "ready";
	const label = c.kind === "checking" ? checkingText(LOCAL_RUN)
		: c.kind === "downloading" ? gettingReady(android, c.got, c.total)
		: c.kind === "starting" ? title
		: startLabel(android, continues, name);
	const pct = shared
		? shared.kind === "receiving" && shared.total > 0 ? Math.min(100, (shared.n / shared.total) * 100) : 0
		: c.kind === "downloading" && c.total > 0 ? Math.min(100, (c.got / c.total) * 100) : 0;
	const filling = shared ? shared.kind === "receiving" : c.kind === "downloading";
	return { c, android, loading, receiving, continues, shared, title, sub, says, ready, label, pct, filling };
}

/** `hide`: the phone runs, or a card is in the screen's place; the block stays mounted so that #ts and #start exist. */
export function StartBlock({ hide }: { hide: boolean }) {
	const { c, android, loading, receiving, shared, title, sub, says, ready, label, pct, filling } = useStart();
	const report = useAndroidUi((s) => s.report);
	const copyText = useAndroidUi((s) => s.copyText);
	const res = useAndroidUi((s) => s.res);
	const first = useAndroidUi((s) => s.savedPhone === null && s.unreadableSave === null);
	const onPhone = !shared && (c.kind === "phone" || c.kind === "inapp");
	const { width, height } = RES[res];
	// Under Start: the shared phone's words, a sentence in the outline's place, or what Start keeps.
	const line = shared ? sub || title : says ? title : c.kind === "downloading" || ready ? sub : "";
	return (
		<div className="b-startblock" data-kind={c.kind} data-says={says || undefined} hidden={hide || c.kind === "running"}>
			<p className="b-mono b-start-line">{wrapAtDots(startLine(android, width, height))}</p>
			{first && !says && <div className="b-start-head"><h1 className="b-start-headline">{HEADLINE}</h1><p className="b-start-lead">{leadText(android)}</p></div>}
			<div className="b-start-foot">
				{shared && <p className="b-start-shared">{title}</p>}
				<button id="start" type="button" className="b-start" hidden={shared !== null || says} disabled={!ready || loading || receiving}>
					<span className="b-start-l"><PlayIcon size={12} /><span className="b-start-t">{label}</span></span>{ready && <kbd className="b-kbd" aria-hidden="true">Enter</kbd>}
				</button>
				<div id="ts" className="android-ts" />
				{filling && <FillLine pct={pct} />}
				<p role="status" className={says ? "b-start-says" : "b-mono b-start-sub"}>{says || shared ? line : wrapAtDots(line)}</p>
				<button id="download-again" type="button" className="b-btn small" hidden={shared !== null || c.kind !== "deleted"} onClick={() => location.reload()}>{DOWNLOAD_AGAIN}</button>
				<button id="boot-fresh" type="button" className="b-btn small android-fresh" hidden={!ready || !TEST_SITE}>Boot fresh</button>
				<button id="copy-link" type="button" className="b-btn small" hidden={!onPhone}>Copy link</button>
				<input id="copy-link-text" className="android-copytext" type="text" readOnly value={copyText ?? ""} aria-label="The link, to copy by hand" hidden={!onPhone || !copyText}
					onFocus={(e) => e.currentTarget.select()} />
				<button id="retry" type="button" className="b-btn small" hidden={shared !== null || (c.kind !== "failed" && c.kind !== "captcha-failed")}>Retry</button>
				{!shared && report && (c.kind === "gpu" || c.kind === "no-webgl2" || c.kind === "failed" || c.kind === "captcha-failed" || c.kind === "unsupported") && <ReportLinks links={report} />}
			</div>
		</div>
	);
}
