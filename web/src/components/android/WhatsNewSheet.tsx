// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// What's new (#whatsnew, opened from the brand row's What's new): WHATS_NEW (wasmdroid-text.ts) as a sheet, an
// entry per day, newest first, as About's (AboutSheet.tsx). Closed, it gives the focus back to More on a stacked
// page (the button that opened it went with the sheet).
import { useEffect, useRef } from "react";
import { androidUi, useAndroidUi } from "../../android-ui.ts";
import { newsDate } from "../../wasmdroid-news.ts";
import { NEWS_LEAD, NEWS_TITLE, WHATS_NEW } from "../../wasmdroid-text.ts";
import { AlertButton, AlertContent, Dialog } from "../Dialog.tsx";

export function WhatsNewSheet() {
	const open = useAndroidUi((s) => s.sheet === "whatsnew");
	const close = () => androidUi.set({ sheet: null });
	const was = useRef(open);
	// After the dialog's own effect (it is a child), which opened or closed it: an opened sheet starts at its top, not at Close.
	useEffect(() => {
		if (open) document.getElementById("whatsnew")!.scrollTop = 0;
		if (was.current && !open) document.getElementById("settings")?.focus();
		was.current = open;
	}, [open]);
	return (
		<Dialog id="whatsnew" open={open} onCancel={close} size="sheet" labelledBy="whatsnew-title" className="android-sheet">
			<AlertContent id="whatsnew" icon="mark" title={NEWS_TITLE} msg={NEWS_LEAD}
				actions={<AlertButton kind="primary" onClick={close}>Close</AlertButton>}>
				<div className="android-sheet-body">
					{WHATS_NEW.map((e) => (
						<section key={e.date}>
							<h3>{newsDate(e.date)}</h3>
							<ul>
								{e.lines.map((l) => <li key={l}>{l}</li>)}
							</ul>
						</section>
					))}
				</div>
			</AlertContent>
		</Dialog>
	);
}
