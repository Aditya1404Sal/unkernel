// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The circle in the phone's screen before Android runs (wasmdroid-text.ts circleWords says what it shows): a ring that
// turns while the human check runs, fills as the phone downloads (its green arc a starfield, StarArc) and becomes the
// green Start, a disc of stars (#start, which android.ts
// wires; it reads Continue while the welcome card offers the saved phone, which a press then continues; it waits while
// a file loads), under which a
// small Delete (#delete; asks #delete-yes or #delete-no first, its question naming the browser's saved phone, which it
// deletes too, and offering #download-first, its copy as a file, which android.ts wires; or naming a saved phone this
// page cannot read, with no copy to offer) when the download is kept in storage; grey when the daily limit is reached; for a phone, a browser that cannot run it, a failed check or a failed
// download, a GPU that cannot run it, a sentence (with #copy-link on a phone or in an app's browser, and the link as
// selectable text, #copy-link-text, when the clipboard refused it; #retry on a failure). #ts is the human check's own box, where
// Turnstile shows itself when it asks for a click. After a delete, the words and #download-again. On the test site (TEST_SITE), a red #boot-fresh under Start.
// While a shared phone arrives (shared-circle.ts), its ring and words only. Hidden once Android runs.
import type { CSSProperties } from "react";
import { androidUi, reloadWith, useAndroidUi } from "../../android-ui.ts";
import { ReportLinks } from "./ReportLinks.tsx";
import { StarSky } from "./Starfield.tsx";
import { sharedCircle } from "../../shared-circle.ts";
import { TEST_SITE } from "../../wasmdroid.ts";
import { CANCEL_LABEL, DELETE_LABEL, DOWNLOAD_AGAIN, DOWNLOAD_FIRST, NO_STORAGE, canDelete, circleWords, deleteAsk, deleteSavedLine, deleteUnreadableLine, savedWhen, sharedCircleWords } from "../../wasmdroid-text.ts";

/** `hide`: the phone runs, or a card is in the screen's place; the circle stays mounted so that #ts and #start exist. */
export function Circle({ hide }: { hide: boolean }) {
	const c = useAndroidUi((s) => s.circle);
	const kept = useAndroidUi((s) => s.kept);
	const report = useAndroidUi((s) => s.report);
	const confirm = useAndroidUi((s) => s.confirmDelete === "circle");
	const noStorage = useAndroidUi((s) => s.noStorage);
	const copyText = useAndroidUi((s) => s.copyText);
	const saved = useAndroidUi((s) => s.savedPhone);
	const unreadable = useAndroidUi((s) => s.unreadableSave);
	const loading = useAndroidUi((s) => s.loading);
	const receive = useAndroidUi((s) => s.receive);
	// Start waits while a shared phone arrives: it would boot over the files being written.
	const receiving = !!receive && receive.stage !== "ended";
	const continues = useAndroidUi((s) => !!s.welcome && !!s.savedPhone?.mine);
	const shared = sharedCircle(receive);
	const { title, sub } = shared ? sharedCircleWords(shared) : circleWords(c, new Date(), undefined, kept ?? undefined, continues);
	const ring = !!shared || c.kind === "checking" || c.kind === "downloading" || c.kind === "ready" || c.kind === "starting" || c.kind === "resting";
	const pct = shared
		? shared.kind === "receiving" && shared.total > 0 ? Math.min(100, (shared.n / shared.total) * 100) : 0
		: c.kind === "downloading" && c.total > 0 ? Math.min(100, (c.got / c.total) * 100) : c.kind === "ready" ? 100 : 0;
	const spin = shared ? shared.kind === "joining" || shared.kind === "words" : c.kind === "checking" || c.kind === "starting";
	const resting = !shared && c.kind === "resting";
	// Under the ring: the sub line where there is one, else the words.
	const line = shared || c.kind === "downloading" || c.kind === "ready" ? sub : title;
	const style = { "--p": pct } as CSSProperties;
	return (
		<div className="android-circle" data-kind={c.kind} hidden={hide || c.kind === "running"}>
			<div id="ts" className="android-ts" />
			{c.kind === "ready" && !shared ? (
				<button id="start" type="button" className="android-ring" data-tone="ok" style={style} disabled={loading || receiving}><StarSky sky="disc" /><span>{title}</span></button>
			) : ring && (
				<div className="android-ring" style={style} data-tone={resting ? "off" : undefined} data-spin={spin || undefined}>
					{!resting && <StarArc />}
					<span>{shared || c.kind === "downloading" ? title : ""}</span>
				</div>
			)}
			<p role="status" className={ring && (shared || c.kind !== "resting") ? "android-circle-sub" : "android-circle-words"}>{line}</p>
			{c.kind === "ready" && !shared && canDelete(kept) && (confirm ? (
				<span className="android-delete">
					<span role="status">{noStorage ? NO_STORAGE : deleteAsk(kept!.bytes)}{!noStorage && saved && ` ${deleteSavedLine(savedWhen(new Date(saved.made), new Date()), saved.bytes)}`}
						{!noStorage && !saved && unreadable && ` ${deleteUnreadableLine(unreadable.made ? savedWhen(new Date(unreadable.made), new Date()) : null)}`}</span>
					{!noStorage && saved && <button id="download-first" type="button" className="btn btn-sm">{DOWNLOAD_FIRST}</button>}
					{!noStorage && <button id="delete-yes" type="button" className="btn btn-sm" onClick={() => reloadWith("delete")}>{DELETE_LABEL}</button>}
					<button id="delete-no" type="button" className="btn btn-sm" onClick={() => androidUi.set({ confirmDelete: null, noStorage: false })}>{CANCEL_LABEL}</button>
				</span>
			) : (
				<button id="delete" type="button" className="android-textbtn" onClick={() => androidUi.set({ confirmDelete: "circle", noStorage: false })}>{DELETE_LABEL}</button>
			))}
			{c.kind === "deleted" && !shared && <button id="download-again" type="button" className="btn btn-sm" onClick={() => location.reload()}>{DOWNLOAD_AGAIN}</button>}
			{c.kind === "ready" && !shared && TEST_SITE && <button id="boot-fresh" type="button" className="btn btn-sm android-fresh">Boot fresh</button>}
			{(c.kind === "phone" || c.kind === "inapp") && <button id="copy-link" type="button" className="btn btn-sm">Copy link</button>}
			{(c.kind === "phone" || c.kind === "inapp") && copyText && (
				<input id="copy-link-text" className="android-copytext" type="text" readOnly value={copyText} aria-label="The link, to copy by hand"
					onFocus={(e) => e.currentTarget.select()} />
			)}
			{!shared && (c.kind === "failed" || c.kind === "captcha-failed") && <button id="retry" type="button" className="btn btn-sm">Retry</button>}
			{!shared && report && (c.kind === "gpu" || c.kind === "failed" || c.kind === "captcha-failed" || c.kind === "unsupported") && <ReportLinks links={report} />}
		</div>
	);
}

/** A ring's green arc as a starfield (android.css .cc-ring), kept to the ring's band: its fill, its stars, its glowing edge. */
function StarArc() {
	return (
		<i className="cc-ring" aria-hidden="true">
			<i className="cc-ring-glow"><i className="cc-ring-arc cc-ring-band" /></i>
			<i className="cc-ring-band"><i className="cc-ring-lit"><StarSky sky="ring" /></i></i>
			<i className="cc-ring-edge" />
		</i>
	);
}
