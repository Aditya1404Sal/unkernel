// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// wasmdroid.dev's words: what the circle says for each state, and the landing's, the footer's and the APK panel's
// copy, without a DOM.

import type { Circle } from "./wasmdroid-visit.ts";

export const HEADLINE = "Android, running entirely in your browser.";
export const LEAD = "A real Android 17 phone, booted inside this tab. No app to install, no server running it: Linux compiled to WebAssembly runs it on your own device.";
/** The line of how it works (#how, in the column), as its steps. */
export const HOW = ["Your browser", "Linux in WebAssembly", "Android 17", "your screen"] as const;
export const REQS = "Chrome or Edge on a computer, or Chrome on an Android phone";
/** The Android row of the landing's column. */
export const ANDROID_VERSION = "17 · LineageOS 24";
export const FOOT = "built on unkernel · open source";
export const REPORT_LABEL = "Email us the report";
/** The running panel's link that shows the report's two links (REPORT_LABEL, GMAIL_LABEL). */
export const REPORT_PROBLEM_LABEL = "Report a problem";
export const GMAIL_LABEL = "open in Gmail";
export const GPU_TEXT = "This device's GPU cannot run wasmdroid yet.";
export const BRAVE_TEXT = "Brave's Shields change what this browser reports about its GPU, so wasmdroid cannot run. Turn Shields off for wasmdroid.dev, then reload.";
export const LAST_STOPPED = "Your last visit stopped while Android was starting.";
/** What the circle says in an app's built-in browser. */
export const INAPP_TEXT = "This app's built-in browser cannot run wasmdroid. Open wasmdroid.dev in Chrome.";
export const PHONES_TEXT = "wasmdroid does not run on iPhone or iPad yet. Open wasmdroid.dev on a computer, or in Chrome on an Android phone.";

/** What About says about the phone's internet (its Wisp server). */
export const INTERNET_TEXT = "The phone's internet goes through wasmdroid's server in Finland. Each visitor gets up to 3 MB/s.";

/** "Will my app work?": what works, and what does not. */
export const APK_WORKS = [
	"Single .apk files built for 64-bit ARM phones (arm64-v8a), or apps with no native code, such as most open-source apps from F-Droid.",
] as const;
export const APK_DOES_NOT = [
	"Apps that need a Google account (microG stands in for Google Play services, with no Google sign-in).",
	// Aurora's token dispenser answers 403 to the Wisp server's address (measured 2026-12-09).
	"Aurora Store's anonymous login: Aurora's server refuses wasmdroid's network. Download the app's .apk file and drop it onto the phone, or use Install APK.",
	"Split bundles (.apks, .xapk, .aab).",
	"Games that need Vulkan or OpenGL ES newer than 3.0.",
	"Camera, GPS, calls and SMS.",
	"32-bit-only apps (the kernel has no AArch32).",
] as const;

/** What a visit's download is kept as: `bytes` is what is stored; `memory`: the browser refused storage, so it is kept for this visit only. */
export type Kept = { bytes: number; memory?: boolean };

const MB = (n: number) => Math.round(n / 1e6);

/** Delete and Restart Android: the controls' words (Circle.tsx, SettingsPopover.tsx). */
export const DELETE_LABEL = "Delete";
export const CANCEL_LABEL = "Cancel";
export const DOWNLOAD_AGAIN = "Download again";
export const deleteAsk = (bytes: number) => `Delete ${MB(bytes)} MB? Your next visit downloads it again.`;
export const DELETED_TEXT = "Deleted. Nothing is kept in this browser.";
export const RESTART_LABEL = "Restart Android";
export const RESTART_NOTE = "Starts again from the saved home screen. Apps you installed are gone.";
/** The question Restart Android asks first (RestartQuestion.tsx), with RESTART_NOTE. */
export const RESTART_ASK = "Restart Android?";
export const DELETE_DOWNLOAD_LABEL = "Delete download";
export const deleteDownloadNote = (bytes: number) => `Stops Android and deletes the ${MB(bytes)} MB this browser keeps for wasmdroid`;
export const DELETE_OTHER_TAB = "wasmdroid is open in another tab. Close the other wasmdroid tab first, then retry.";
export const deleteFailed = (why: string) => `Could not delete: ${why}. Close other wasmdroid tabs, then retry.`;
export const NO_STORAGE = "This browser refused the page's storage, so it cannot do this. Reload the page instead.";
/** A download kept in storage (not only in memory) can be deleted. */
export const canDelete = (kept: Kept | null | undefined): boolean => !!kept && !kept.memory;
/**
 * The Download row of the landing: "kept in this browser" once the files are in storage (canDelete), else the size the
 * visit fetches before Start (null while unknown: no row). Files kept in memory only download again on the next visit.
 */
export const downloadRow = (total: number | null, kept: Kept | null): string | null =>
	canDelete(kept) ? "kept in this browser" : total === null ? null : `${MB(total)} MB before Start`;

/** The time of day (HH:MM) of `d` in `tz` (an IANA zone; default this browser's). */
export const clock = (d: Date, tz?: string) =>
	new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: tz }).format(d);

/**
 * The circle's words: `title` (in the circle, or the sentence for a state that has no circle) and `sub` (under it).
 * `kept` says what the ready state's files are kept as. A resting circle names the time in `tz`; `now` is the
 * moment the words are for.
 */
export function circleWords(c: Circle, now: Date, tz?: string, kept?: Kept): { title: string; sub: string } {
	switch (c.kind) {
		case "phone": return { title: PHONES_TEXT, sub: "" };
		case "inapp": return { title: INAPP_TEXT, sub: "" };
		case "unsupported": return { title: `This browser cannot run wasmdroid: ${c.why}. Use a current Chrome or Edge on a computer, or Chrome on an Android phone.`, sub: "" };
		case "checking": return { title: "Checking you're human…", sub: "" };
		case "downloading": {
			// Rounded, but 100% only once everything is there.
			const pct = c.total > 0 ? (c.got >= c.total ? 100 : Math.min(99, Math.round((c.got / c.total) * 100))) : 0;
			return { title: `${pct}%`, sub: `Getting your phone · ${MB(c.got)} of ${MB(c.total)} MB` };
		}
		case "ready":
			return { title: "Start", sub: kept?.memory ? "Downloads again on your next visit" : `Kept in your browser for your next visit${kept ? ` (${MB(kept.bytes)} MB)` : ""}` };
		case "starting": return { title: "Starting…", sub: "" };
		case "running": return { title: "", sub: "" };
		case "resting": {
			const until = c.until.getTime() > now.getTime() ? clock(c.until, tz) : clock(now, tz);
			return { title: `wasmdroid is resting until ${until} (its free daily limit). Try again then.`, sub: "" };
		}
		case "gpu": return { title: c.brave ? BRAVE_TEXT : GPU_TEXT, sub: "" };
		case "captcha-failed": return { title: "The human check could not run. An ad blocker or VPN may block it.", sub: "" };
		case "failed": return { title: c.text, sub: "" };
		case "deleted": return { title: DELETED_TEXT, sub: "" };
	}
}
