// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The legal line at the stage's foot, under the phone's keys (Stage.tsx), always in view in both phases, and at the foot
// of More (SidePanel.tsx; drawn in the phone layout only): that wasmdroid is not affiliated with Google, LineageOS or
// microG, and the links to the Legal page, the licences and the contact address.
import { SITE } from "../../wasmdroid.ts";
import { LEGAL_FOOT, LEGAL_LINK, LICENCES_LINK } from "../../wasmdroid-text.ts";

export function LegalFoot() {
	return (
		<footer className="android-legal">
			<p>{LEGAL_FOOT}</p>
			<nav aria-label={LEGAL_LINK}>
				<a href={SITE.legal} target="_blank" rel="noopener">{LEGAL_LINK}</a>
				<a href={SITE.licenses} target="_blank" rel="noopener">{LICENCES_LINK}</a>
				<a href={`mailto:${SITE.contact}`} target="_blank" rel="noopener">{SITE.contact}</a>
			</nav>
		</footer>
	);
}
