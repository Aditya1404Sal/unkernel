// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// What Share (#row-share, android.ts) shows. In the panel before the save card (SettingsPopover.tsx): the sender's card
// (#share-card): the save for the share, then the link (#share-link, a read-only input; #share-copy, and the time left,
// counted each second), the two check words with Send (#share-send, once the receiver's words are in) and Cancel
// (#share-cancel, also on the joined card), the parts' progress, and the end: Close (#share-close), and Download a copy
// (#share-download) when its save was made. Over the page, the question before a share (#share-ask). Before Start, at the
// top of the column (Column.tsx), the receiver's card (#receive-card): joining, the words, the progress and the end, with
// Cancel (#receive-cancel); over the page, what becomes of a running phone when a shared one arrives (#receive-running:
// Download a copy first, #receive-download; Don't save, #receive-nosave; Cancel, #receive-cancel-ask). The buttons have
// ids and no handlers: android.ts wires them (Esc on the running-phone question is its Dialog's Cancel).
import { useEffect, useState } from "react";
import { answerReceiveRunning, answerShare, useAndroidUi } from "../../android-ui.ts";
import type { Via } from "../../share.ts";
import {
	CANCEL_LABEL, CLOSE_LABEL, COPY_LINK_LABEL, DOWNLOAD_COPY, DOWNLOAD_FIRST, RECEIVE_COMPARE, RECEIVE_JOINING, RECEIVE_NO_SAVE, RECEIVE_RUNNING_ASK, RECEIVE_RUNNING_NOTE, RECEIVE_TITLE,
	SEND_LABEL, SHARE_ASK, SHARE_COMPARE, SHARE_JOINED, SHARE_LINK_NOTE, SHARE_OK, SHARE_SAVING, SHARE_TITLE, SHARE_VIA_DIRECT, SHARE_VIA_RELAY, SHARE_WARNING, checkWordsText,
	receiveProgress, shareLeft, shareProgress, shareSentText,
} from "../../wasmdroid-text.ts";
import { Alert, AlertButton, AlertContent, Dialog } from "../Dialog.tsx";

const viaLine = (via: Via) => (via === "direct" ? SHARE_VIA_DIRECT : SHARE_VIA_RELAY);

/** The time left of the link, redrawn each second. */
function Left({ until }: { until: number }) {
	const [now, setNow] = useState(() => Date.now());
	useEffect(() => {
		const t = setInterval(() => setNow(Date.now()), 1000);
		return () => clearInterval(t);
	}, []);
	return <p className="android-pop-note" role="timer">{shareLeft(until - now)}</p>;
}

export function ShareCard() {
	const share = useAndroidUi((s) => s.share);
	if (!share) return null;
	return (
		<section id="share-card" role="status" className="android-note cc-savecard">
			<h2 className="android-note-title">{SHARE_TITLE}</h2>
			{share.stage === "saving" && <p>{SHARE_SAVING}</p>}
			{share.stage === "waiting" && (
				<>
					<p>{SHARE_LINK_NOTE}</p>
					<input id="share-link" type="text" readOnly value={share.link} aria-label={SHARE_TITLE} className="field h-7 px-2" />
					<Left until={share.until} />
					<span className="cc-savecard-actions">
						<button id="share-copy" type="button" className="btn btn-sm btn-primary">{COPY_LINK_LABEL}</button>
						<button id="share-cancel" type="button" className="btn btn-sm">{CANCEL_LABEL}</button>
					</span>
				</>
			)}
			{share.stage === "joined" && (
				<>
					<p>{SHARE_JOINED}</p>
					<span className="cc-savecard-actions"><button id="share-cancel" type="button" className="btn btn-sm">{CANCEL_LABEL}</button></span>
				</>
			)}
			{share.stage === "words" && (
				<>
					<p className="cc-words">{checkWordsText(share.words)}</p>
					<p>{SHARE_COMPARE}</p>
					<span className="cc-savecard-actions">
						<button id="share-send" type="button" className="btn btn-sm btn-primary" disabled={!share.ready}>{SEND_LABEL}</button>
						<button id="share-cancel" type="button" className="btn btn-sm">{CANCEL_LABEL}</button>
					</span>
				</>
			)}
			{share.stage === "sending" && (
				<>
					<p className="cc-facts">{shareProgress(share.n, share.total)}</p>
					<p className="android-pop-note">{viaLine(share.via)}</p>
					<span className="cc-savecard-actions"><button id="share-cancel" type="button" className="btn btn-sm">{CANCEL_LABEL}</button></span>
				</>
			)}
			{share.stage === "sent" && (
				<>
					<p>{shareSentText(share.bytes, share.ms)}</p>
					<span className="cc-savecard-actions"><button id="share-close" type="button" className="btn btn-sm btn-primary">{CLOSE_LABEL}</button></span>
				</>
			)}
			{share.stage === "ended" && (
				<>
					<p>{share.text}</p>
					<span className="cc-savecard-actions">
						{share.copy && <button id="share-download" type="button" className="btn btn-sm btn-primary">{DOWNLOAD_COPY}</button>}
						<button id="share-close" type="button" className="btn btn-sm">{CLOSE_LABEL}</button>
					</span>
				</>
			)}
		</section>
	);
}

export function ShareQuestion() {
	const ask = useAndroidUi((s) => s.shareAsk);
	return <Alert id="share-ask" open={!!ask} title={SHARE_ASK} msg={SHARE_WARNING} ok={SHARE_OK} cancel={CANCEL_LABEL} danger onAnswer={answerShare} />;
}

export function ReceiveCard() {
	const receive = useAndroidUi((s) => (s.phase === "landing" ? s.receive : null));
	if (!receive) return null;
	return (
		<section id="receive-card" role="status" aria-labelledby="receive-title" className="android-note cc-savecard android-welcome">
			<h2 id="receive-title" className="android-note-title">{RECEIVE_TITLE}</h2>
			{receive.stage === "joining" && <p>{RECEIVE_JOINING}</p>}
			{receive.stage === "words" && (
				<>
					<p className="cc-words">{checkWordsText(receive.words)}</p>
					<p>{RECEIVE_COMPARE}</p>
				</>
			)}
			{receive.stage === "receiving" && (
				<>
					<p className="cc-facts">{receiveProgress(receive.n, receive.total)}</p>
					<p className="android-pop-note">{viaLine(receive.via)}</p>
				</>
			)}
			{receive.stage === "ended" && <p>{receive.text}</p>}
			{receive.stage !== "ended" && <span className="cc-savecard-actions"><button id="receive-cancel" type="button" className="btn btn-sm">{CANCEL_LABEL}</button></span>}
		</section>
	);
}

export function ReceiveRunningQuestion() {
	const ask = useAndroidUi((s) => s.receiveAsk);
	return (
		<Dialog id="receive-running" open={!!ask} onCancel={() => answerReceiveRunning(null)} labelledBy="receive-running-title" describedBy="receive-running-msg">
			{ask && (
				<AlertContent id="receive-running" icon="caution" title={RECEIVE_RUNNING_ASK} msg={RECEIVE_RUNNING_NOTE}
					actions={<>
						<AlertButton id="receive-cancel-ask" title="Cancel (Esc)">{CANCEL_LABEL}</AlertButton>
						<AlertButton id="receive-nosave">{RECEIVE_NO_SAVE}</AlertButton>
						<AlertButton id="receive-download" kind="primary" autoFocus>{DOWNLOAD_FIRST}</AlertButton>
					</>} />
			)}
		</Dialog>
	);
}
