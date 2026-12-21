// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The column's brand row (Landing.tsx before Start, ControlPanel.tsx once the phone runs): the mascot beside the
// wordmark, "wasm" and a green "droid", and under the wordmark three tiles: Source (in a new tab, so a running phone
// stays), About (its sheet; `aboutId` on the panel's) and What's new (its sheet; while the store's `news` says this
// browser has not read the newest entry, the mascot peeks out of it with that entry's version, NewsSign.tsx, and its
// name says so; pressing it marks that entry read). Before Start, How it works (`how`: to #how) under the tiles.
import { androidUi, useAndroidUi } from "../../android-ui.ts";
import MASCOT_URL from "../../assets/wasmdroid-mascot.svg?url";
import { SITE } from "../../wasmdroid.ts";
import { NEWS_SEEN_KEY, markNewsSeen, newsSign } from "../../wasmdroid-news.ts";
import { NEWS_LABEL, WHATS_NEW } from "../../wasmdroid-text.ts";
import { ArrowDownIcon, CodeIcon, InfoIcon, SparkIcon } from "../icons.tsx";
import { NewsSign } from "./NewsSign.tsx";
import { openedBy } from "./sheet-focus.ts";

export function BrandRow({ how, aboutId, className = "" }: { how?: boolean; aboutId?: string; className?: string }) {
	const news = useAndroidUi((s) => s.news);
	const sign = newsSign(news, WHATS_NEW[0]!);
	return (
		<nav className={`android-landing-nav ${className}`} aria-label="Site links">
			<div className="android-brand-box">
				<img src={MASCOT_URL} width={74} height={74} alt="" />
				<b className="android-brand">wasm<span>droid</span></b>
				<span className="android-landing-links">
					<a className="android-link-tile" href={SITE.source[0].href} target="_blank" rel="noopener"><CodeIcon size={16} />Source</a>
					<button id={aboutId} type="button" className="android-link-tile" onClick={(e) => { openedBy(e.currentTarget); androidUi.set({ popover: false, sheet: "about" }); }}><InfoIcon size={16} />About</button>
					<button type="button" className="android-link-tile android-news" data-news={sign ? "" : undefined} aria-label={sign?.label} onClick={(e) => {
						openedBy(e.currentTarget);
						androidUi.set({ popover: false, sheet: "whatsnew", news: false });
						markNewsSeen(() => localStorage.getItem(NEWS_SEEN_KEY), (k, v) => localStorage.setItem(k, v), WHATS_NEW[0]!.date);
					}}><SparkIcon size={16} />{NEWS_LABEL}{sign && <NewsSign tag={sign.tag} />}</button>
				</span>
				{how && <a className="android-how-link" href="#how"><ArrowDownIcon size={13} />How it works</a>}
			</div>
		</nav>
	);
}
