// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The two links of a report to the site's contact: one opens the visitor's mail app, one Gmail's compose page, each with
// the text filled in. Nothing is sent by the page. Both open apart from the page (a web mail handler would take the
// tab), so a running phone stays.
import type { ReportLinks as Links } from "../../android-ui.ts";
import { GMAIL_LABEL, REPORT_LABEL } from "../../wasmdroid-text.ts";

export function ReportLinks({ links }: { links: Links }) {
	return (
		<span className="android-report">
			<a className="btn btn-sm" href={links.mailto} target="_blank" rel="noopener">{REPORT_LABEL}</a>
			<a href={links.gmail} target="_blank" rel="noopener">{GMAIL_LABEL}</a>
		</span>
	);
}
