// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// What's new (#whatsnew, opened from the brand row's What's new): WHATS_NEW (wasmdroid-text.ts) as a sheet (Dialog size
// "sheet"; a bottom sheet below 640 px), its head and Close fixed and its body scrolling: a card per release (its version
// and day on a rail, its lines with their subject in bold), the newest marked NEW with the mascot peeking over its edge
// (NewsSign.tsx), and the days without a version in a closed group, Earlier (splitNews). Opened, it starts at its top
// with the focus on Close; closed, it gives the focus back to More on a stacked page (the button went with the sheet).
import { useEffect, useRef } from "react";
import { androidUi, useAndroidUi } from "../../android-ui.ts";
import MASCOT_URL from "../../assets/wasmdroid-mascot.svg?url";
import { newsDate, newsLede, newsRange, splitNews } from "../../wasmdroid-news.ts";
import { NEWS_EARLIER, NEWS_LEAD, NEWS_NEW_TAG, NEWS_TITLE, WHATS_NEW, type NewsEntry } from "../../wasmdroid-text.ts";
import { AlertButton, Dialog } from "../Dialog.tsx";
import { ChevronIcon } from "../icons.tsx";
import { NewsSign } from "./NewsSign.tsx";

const { cards, earlier } = splitNews(WHATS_NEW);

/** An entry's lines, each with its subject (before its first ": ") in bold. */
function Lines({ entry }: { entry: NewsEntry }) {
	return (
		<ul className="news-lines">
			{entry.lines.map((l) => {
				const [subject, rest] = newsLede(l);
				return <li key={l}>{subject && <b>{subject}</b>}{rest}</li>;
			})}
		</ul>
	);
}

export function WhatsNewSheet() {
	const open = useAndroidUi((s) => s.sheet === "whatsnew");
	const close = () => androidUi.set({ sheet: null });
	const was = useRef(open);
	const body = useRef<HTMLDivElement>(null);
	const closeButton = useRef<HTMLButtonElement>(null);
	// After the dialog's own effect (it is a child), which opened or closed it.
	useEffect(() => {
		if (open) {
			closeButton.current?.focus();
			body.current!.scrollTop = 0;
		}
		if (was.current && !open) document.getElementById("settings")?.focus();
		was.current = open;
	}, [open]);
	return (
		<Dialog id="whatsnew" open={open} onCancel={close} size="sheet" labelledBy="whatsnew-title" describedBy="whatsnew-msg" className="android-sheet android-sheet-split">
			<header className="sheet-head">
				<img src={MASCOT_URL} width={56} height={56} alt="" />
				<div><h2 id="whatsnew-title" className="sheet-title">{NEWS_TITLE}</h2><p id="whatsnew-msg" className="sheet-lead">{NEWS_LEAD}</p></div>
			</header>
			<div ref={body} className="sheet-body news-list">
				{cards.map((e, i) => (
					<article key={e.date} className="news-card" data-new={i === 0 || undefined}>
						<h3 className="news-rail">
							{e.version && <span className="news-ver">{e.version}</span>}
							{i === 0 && <span className="news-new">{NEWS_NEW_TAG}</span>}
							<time className="news-date" dateTime={e.date}>{newsDate(e.date)}</time>
						</h3>
						<Lines entry={e} />
						{i === 0 && <NewsSign tag={null} />}
					</article>
				))}
				{earlier.length > 0 && (
					<details className="news-earlier">
						<summary><ChevronIcon size={14} />{NEWS_EARLIER}<span>{newsRange(earlier)}</span></summary>
						{earlier.map((e) => (
							<section key={e.date} className="news-day">
								<h3 className="news-rail"><time className="news-date" dateTime={e.date}>{newsDate(e.date)}</time></h3>
								<Lines entry={e} />
							</section>
						))}
					</details>
				)}
			</div>
			<div className="alert-actions sheet-foot"><AlertButton ref={closeButton} kind="primary" onClick={close}>Close</AlertButton></div>
		</Dialog>
	);
}
