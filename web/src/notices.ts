// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Which notices the page has to show (Notices.tsx draws them, the status bar's bell counts them), their tones, and
// the bell's hold.
import { androidUi, noticeCause, type AndroidUi, type NoticeId } from "./android-ui.ts";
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

/** The open notices the bell holds behind it, each until its cause comes again. */
export const heldOf = (s: AndroidUi): readonly NoticeId[] => noticesOf(s).filter((n) => s.bench.bell.includes(n.id)).map((n) => n.id);
/** Some open notice shows (is not behind the bell): the bell is pressed. */
export const stackShows = (s: AndroidUi): boolean => noticesOf(s).length > heldOf(s).length;
/**
 * The bell (the status bar's; in the phone layout the top chip's count): while any notice shows, holds every open one
 * behind it; else shows those it holds. One whose cause comes later is not held (android-ui.ts forgets a hold once its
 * notice's cause changes), so it shows with the others still behind, and the next press holds them all.
 */
export const uiBell = () => androidUi.set((s) => {
	const open = noticesOf(s).map((n) => n.id);
	return { bench: { ...s.bench, bell: stackShows(s) ? open : [] } };
});
