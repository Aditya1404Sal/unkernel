// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// wasmdroid.dev's words: what the circle says for each state, and the landing's, the footer's and the APK panel's
// copy, without a DOM.

import type { Circle } from "./wasmdroid-visit.ts";

export const HEADLINE = "Android, running entirely in your browser.";
export const LEAD = "A real Android 17 phone, booted inside this tab. No app to install, no server running it: Linux compiled to WebAssembly runs it on your own device.";
/** The line under the phone, as its steps. */
export const HOW = ["Your browser", "Linux in WebAssembly", "Android 17", "your screen"] as const;
export const REQS = "Chrome or Edge on a computer, or Chrome on an Android phone · about 1.2 GB download";
export const FOOT = "built on unkernel · open source";
export const REPORT_LABEL = "Email us the report";
export const GMAIL_LABEL = "open in Gmail";
export const GPU_TEXT = "This device's GPU cannot run wasmdroid yet.";
export const LAST_STOPPED = "Your last visit stopped while Android was starting.";
export const PHONES_TEXT = "wasmdroid does not run on iPhone or iPad yet. Open wasmdroid.dev on a computer, or in Chrome on an Android phone.";

/** "Will my app work?": what works, and what does not. */
export const APK_WORKS = [
	"Single .apk files built for 64-bit ARM phones (arm64-v8a), or apps with no native code, such as most open-source apps from F-Droid.",
] as const;
export const APK_DOES_NOT = [
	"Apps that need Google Play services (there are no Google apps on this phone).",
	"Apps that need the internet (this version has none).",
	"Split bundles (.apks, .xapk, .aab).",
	"Games that need Vulkan or OpenGL ES newer than 3.0.",
	"Camera, GPS, calls and SMS.",
	"32-bit-only apps (the kernel has no AArch32).",
] as const;

/** What a visit's download is kept as: `bytes` is what is stored; `memory`: the browser refused storage, so it is kept for this visit only. */
export type Kept = { bytes: number; memory?: boolean };

const MB = (n: number) => Math.round(n / 1e6);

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
		case "gpu": return { title: GPU_TEXT, sub: "" };
		case "captcha-failed": return { title: "The human check could not run. An ad blocker or VPN may block it.", sub: "" };
		case "failed": return { title: c.text, sub: "" };
	}
}
