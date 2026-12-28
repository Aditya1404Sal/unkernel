// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The rule that picks the android page's layout (chooseBench): the workbench ("wide": the rail, the side panel, the
// stage with the phone, the bottom panel, the top and status bars) or the phone layout ("stack"), and the phone's size.
// All sizes are CSS px; pure functions, no DOM. android.css and bench.css draw with these numbers (android-layout.test.ts
// reads them). And where the files portal sits on the stage (portalPlace), and the AI badge's strip (badgeBand, stageTop).
export type Size = { w: number; h: number };

/** Wide from WIDE_MIN_W x WIDE_MIN_H; narrower or shorter, the phone layout. */
export const WIDE_MIN_W = 900, WIDE_MIN_H = 560;
/**
 * The workbench (bench.css): the rail, the side panel, the top bar, the status bar, the bottom panel's tab row; under the
 * phone its keys and the legal line; the stage's padding. Open, the bottom panel takes a third of the height between the
 * top bar and the status bar.
 */
export const RAIL_W = 64, PANEL_W = 280, TOP_H = 44, STATUS_H = 24, TABS_H = 32, NAV_H = 44, LEGAL_H = 28, STAGE_PAD = 24;

/**
 * Wide, and a stacked page before Start: the column (Page.tsx's --col), the gap on each side of the side track (0 px
 * while closed, so 48 px between the stage and the column), the gutters, the stage's top and bottom padding; and the
 * window's height a stacked page before Start leaves under its stage, so the brand row and the headline's two lines show
 * with it (sized for the tallest brand row: its narrow form, How it works touch-sized).
 */
export const COLUMN_W = 420, GAP = 24, GUTTER = 16, STAGE_PAD_Y = 20, LANDING_PEEK = 260;
/**
 * A stacked page before Start keeps a stage of at least STAGE_FLOOR on a short window (Start stays pressable; the words
 * fall below the first view), but leaves FLOOR_ROOM under it, so that phone never outgrows the running one (stackedPhoneHeight).
 */
export const STAGE_FLOOR = 220, FLOOR_ROOM = 38;
/** The stage's height before Start on a stacked page, from the window's height inside the gutters (android.css's row). */
export const landingStage = (room: number): number => Math.max(room - LANDING_PEEK, Math.min(room - FLOOR_ROOM, STAGE_FLOOR));
/**
 * The stage's top padding, where the phone's name label sits: wide, in both phases (nothing jumps at Start); a stacked
 * page while the phone runs. A stacked page before Start has no label (STAGE_PAD_Y).
 */
export const STAGE_PAD_TOP = 54, RUN_PAD_TOP = 46;
/**
 * The AI's badge (AgentBadge.tsx) in the stage's top edge: beside the name label on a stage of BADGE_BESIDE px or more
 * (in the label's band), else under it, where the stage's top padding grows to BADGE_PAD_TOP (BADGE_PAD_STACK stacked).
 * The strip is kept while the badge may show (agent-badge.ts badgeStrip), so the phone does not move between its states.
 */
export const BADGE_BESIDE = 928, BADGE_PAD_TOP = 104, BADGE_PAD_STACK = 96;
export type BadgeBand = "beside" | "under";
/** Where the badge goes on a stage `stageW` px wide (Phone.tsx's data-band); null without the strip. */
export const badgeBand = (stageW: number, strip: boolean): BadgeBand | null => (!strip ? null : stageW >= BADGE_BESIDE ? "beside" : "under");
/** The stage's top padding (android.css's --stage-pt): the name label's band, or the badge's strip under it. */
export function stageTop(layout: "wide" | "stack", phase: "landing" | "phone", band: BadgeBand | null): number {
	if (band === "under") return layout === "wide" ? BADGE_PAD_TOP : BADGE_PAD_STACK;
	return layout === "wide" ? STAGE_PAD_TOP : phase === "phone" ? RUN_PAD_TOP : STAGE_PAD_Y;
}
/**
 * The badge's float on a stacked page whose stage scrolled away (AgentBadge.tsx, android.css .ai-float): at the
 * window's top, its sides, its width at most; and the room the scroll to the slim row leaves above that row for it.
 */
export const FLOAT_TOP = 6, FLOAT_SIDE = 8, FLOAT_MAX = 440, FLOAT_ROOM = 54;
/**
 * A stacked page while the phone runs: narrow edges, and the slim row under the stage (rounded down from the CSS's), the
 * column's only part in the first view (the legal footer hangs under it, out of the flow: android.css).
 */
export const RUN_GUTTER = 8, RUN_PAD_Y = 12, RUN_PAD_X = 8, ROW_H = 36;
/** Below this width the page always stacks (android.css's 640 px block), and the running phone is edge to edge: no
 *  gutters, 8 px of stage above and below it, the slim row with its own padding (6 + 10 px). */
export const STACK_BELOW = 640, EDGE_PAD_Y = 8, EDGE_ROW_H = 40;

/** The width in device pixels a screen narrower than it is drawn up to (smoothly): 1080p's, so every size fills the same space. */
export const NATIVE_FLOOR = 1080;

// A screen's native size in CSS px: its device pixels (a 1080p phone's width at least, at its own ratio) over the
// device pixel ratio (1 when that is not a usable number).
export function nativeSize(px: Size, dpr: number | undefined): Size {
	const d = typeof dpr === "number" && Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
	const up = px.w > 0 && px.w < NATIVE_FLOOR ? NATIVE_FLOOR / px.w : 1;
	return { w: (px.w * up) / d, h: (px.h * up) / d };
}

export function stagePadX(winW: number): number {
	return Math.min(88, Math.max(40, 0.05 * winW));
}

// The largest rectangle of the screen's ratio that fits the stage, never above the screen's own height.
export function phoneHeight(stage: Size, screen: Size): number {
	return Math.max(0, Math.min(screen.h, stage.h, (stage.w * screen.h) / screen.w));
}

// The larger of the two phones a stacked page draws: before Start, and while it runs (the slim row under it).
export function stackedPhoneHeight(win: Size, screen: Size): number {
	const before = phoneHeight({ w: win.w - 2 * GUTTER - 2 * stagePadX(win.w), h: landingStage(win.h - 2 * GUTTER) - 2 * STAGE_PAD_Y }, screen);
	const running = win.w < STACK_BELOW
		? phoneHeight({ w: win.w, h: win.h - RUN_PAD_TOP - EDGE_PAD_Y - EDGE_ROW_H }, screen)
		: phoneHeight({ w: win.w - 2 * RUN_GUTTER - 2 * RUN_PAD_X, h: win.h - 2 * RUN_GUTTER - RUN_PAD_TOP - RUN_PAD_Y - ROW_H }, screen);
	return Math.max(before, running);
}

/** The workbench's choice for a window: its layout, how the side panel meets the stage, and the phone it draws. */
export type Bench = { layout: "wide" | "stack"; side: "push" | "overlay"; phone: Size };

/**
 * The layout for window `win` and the screen's native size `screen` (nativeSize: it caps the phone), with the side panel
 * (`panel`) and the bottom panel (`bottomOpen`) open or not. Wide, the side panel pushes the stage while the stage beside
 * it is still wider than the phone at the stage's height (the bottom panel closed) plus its two paddings, else it lays
 * over the stage's left edge: the panel never takes from the phone, and a tab that opens never moves the stage aside.
 * The phone layout draws the stacked page's phone, its sheets over it.
 */
export function chooseBench(win: Size, screen: Size, o: { panel: boolean; bottomOpen: boolean }): Bench {
	const of = (h: number): Size => ({ w: (h * screen.w) / screen.h, h });
	if (win.w < WIDE_MIN_W || win.h < WIDE_MIN_H) return { layout: "stack", side: "overlay", phone: of(stackedPhoneHeight(win, screen)) };
	const between = win.h - TOP_H - STATUS_H;
	const room = (open: boolean) => (open ? (between * 2) / 3 : between - TABS_H) - 2 * STAGE_PAD - NAV_H - LEGAL_H;
	const tall = of(Math.max(0, Math.min(screen.h, room(false))));
	const side = win.w - RAIL_W - PANEL_W > tall.w + 2 * STAGE_PAD ? "push" : "overlay";
	const stageW = win.w - RAIL_W - (o.panel && side === "push" ? PANEL_W : 0);
	return { layout: "wide", side, phone: of(phoneHeight({ w: stageW - 2 * STAGE_PAD, h: room(o.bottomOpen) }, screen)) };
}

/** The files portal's full width (its height is 150 at this width), and the room right of the phone it needs. */
export const PORTAL_SIZE = 104, PORTAL_EDGE_BELOW = 80, PORTAL_LABEL_FROM = 120;
/**
 * Where the files portal goes for `room`, the CSS px from the phone frame's right edge to the stage's: wide, centred in
 * that room at min(104, room − 24) px wide, its label under it from 120 px of room; stacked, or a wide room under 80 px,
 * at the screen's right edge (`edge`) at full size and without a label.
 */
export function portalPlace(room: number, layout: "wide" | "stack"): { size: number; edge: boolean; label: boolean } {
	if (layout === "stack" || room < PORTAL_EDGE_BELOW) return { size: PORTAL_SIZE, edge: true, label: false };
	return { size: Math.min(PORTAL_SIZE, room - 24), edge: false, label: room >= PORTAL_LABEL_FROM };
}
