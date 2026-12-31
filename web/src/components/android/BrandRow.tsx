// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The top bar's brand row (TopBar.tsx): the wordmark (Wordmark.tsx, 28 px; 20 in the phone layout), then three links:
// About (#android-about: its sheet), Source (in a new tab, so a running phone stays) and What's new (its sheet; while
// the store's `news` says this browser has not read the newest entry, the mascot peeks out of it with that entry's
// version, NewsSign.tsx, and its name says so; pressing it marks that entry read, and the room kept after it for the
// mascot goes). Install APK comes next in the bar (TopBar.tsx). The phone layout hides the links: they are More's.
import { androidUi, openNews, useAndroidUi } from "../../android-ui.ts";
import { SITE } from "../../wasmdroid.ts";
import { newsSign } from "../../wasmdroid-news.ts";
import { NEWS_LABEL, WHATS_NEW } from "../../wasmdroid-text.ts";
import { signWidth } from "../../wasmdroid-sign.ts";
import { CodeIcon, InfoIcon, SparkIcon } from "../icons.tsx";
import { NewsSign } from "./NewsSign.tsx";
import { openedBy } from "./sheet-focus.ts";
import { Wordmark } from "./Wordmark.tsx";

export function BrandRow() {
	const news = useAndroidUi((s) => s.news);
	const sign = newsSign(news, WHATS_NEW[0]!);
	const stack = useAndroidUi((s) => s.layout === "stack");
	return (
		<nav className="android-landing-nav b-brand" aria-label="Site links">
			<div className="android-brand-box">
				<Wordmark size={stack ? 20 : 28} />
				<span className="android-landing-links">
					<button id="android-about" type="button" className="android-link-tile" onClick={(e) => { openedBy(e.currentTarget); androidUi.set({ sheet: "about" }); }}><InfoIcon size={16} />About</button>
					<a className="android-link-tile" href={SITE.source[0].href} target="_blank" rel="noopener"><CodeIcon size={16} />Source</a>
					<button type="button" className="android-link-tile android-news" data-news={sign ? "" : undefined} aria-label={sign?.label}
						// The mascot is out of the flow, 4 px after the button: keep its width clear so Install APK stays off it.
						style={sign ? { marginRight: `calc(${signWidth(sign.tag)}px + 4px)` } : undefined} onClick={(e) => {
						openedBy(e.currentTarget);
						openNews();
					}}><SparkIcon size={16} />{NEWS_LABEL}{sign && <NewsSign tag={sign.tag} />}</button>
				</span>
			</div>
		</nav>
	);
}
