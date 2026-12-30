// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Which notices the page has to show (Notices.tsx draws them, the status bar's bell counts them), and their tones.
import { noticeCause, type AndroidUi, type NoticeId } from "./android-ui.ts";
import { isBrave } from "./wasmdroid-report.ts";
import { lowMemoryText } from "./wasmdroid-text.ts";
import { isMobile } from "../../js/web/memory.ts";

export type Tone = "info" | "warn" | "error";

/** Each notice's tone, in the stack's order. */
const TONES: ReadonlyArray<readonly [NoticeId, Tone]> = [
	["relay-down", "warn"], ["android-error", "error"], ["fresh", "error"], ["saved", "info"], ["last-stopped", "info"], ["phones-warn", "warn"], ["low-memory", "warn"],
];

/** The low-memory warning's words for this browser, else null. */
export function lowMemoryNow(): string | null {
	const nav = navigator as Navigator & { deviceMemory?: number; brave?: unknown };
	return isBrave(nav, undefined) ? null : lowMemoryText(nav.deviceMemory, isMobile());
}

/** The notices open: each has its cause and is not closed. `low`: the low-memory warning's words (lowMemoryNow). */
export const noticesOf = (s: AndroidUi, low: string | null = lowMemoryNow()): readonly { id: NoticeId; tone: Tone }[] =>
	TONES.filter(([id]) => !s.bench.closed.includes(id) && noticeCause(s, id) !== null && (id !== "low-memory" || low !== null)).map(([id, tone]) => ({ id, tone }));
