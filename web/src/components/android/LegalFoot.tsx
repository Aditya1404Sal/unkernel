// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The footer on every page (Column.tsx renders it in both phases): that wasmdroid is not affiliated with Google, LineageOS
// or microG, and the links to the Legal page, the licences and the contact address. Inert while an overlay covers the
// wide column (Column.tsx `covered`), as the Control Center is.
import { SITE } from "../../wasmdroid.ts";
import { LEGAL_FOOT, LEGAL_LINK, LICENCES_LINK } from "../../wasmdroid-text.ts";

export function LegalFoot({ inert }: { inert: boolean }) {
	return (
		<footer className="android-legal" inert={inert}>
			<p>{LEGAL_FOOT}</p>
			<nav aria-label={LEGAL_LINK}>
				<a href={SITE.legal} target="_blank" rel="noopener">{LEGAL_LINK}</a>
				<a href={SITE.licenses} target="_blank" rel="noopener">{LICENCES_LINK}</a>
				<a href={`mailto:${SITE.contact}`} target="_blank" rel="noopener">{SITE.contact}</a>
			</nav>
		</footer>
	);
}
