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
 * The phone layout (bench.css): the top bar (TOP_H), the stage with its padding (STACK_PAD) round the phone, the key pill
 * (NAV_H) and the legal line under it (at most STACK_LEGAL_H at 360 px and up), then the tab bar (BAR_H, above the
 * window's safe area). An open sheet (a panel, a bottom tab, the AI's accept card) lies between the stage and the tab
 * bar, the legal line not drawn, and the phone shrinks to the stage it leaves, so it stays in view above it (sheetMax).
 */
export const BAR_H = 56, STACK_PAD = 8, STACK_LEGAL_H = 64;
/** Wide: the old column's width and its gaps, gutters and the stage's top and bottom padding (android.css). */
export const COLUMN_W = 420, GAP = 24, GUTTER = 16, STAGE_PAD_Y = 20;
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
/** The badge's float on a stacked page whose stage scrolled away (AgentBadge.tsx, android.css .ai-float): at the window's top, its sides, its width at most. */
export const FLOAT_TOP = 6, FLOAT_SIDE = 8, FLOAT_MAX = 440;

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

/** The workbench's choice for a window: its layout, how the side panel meets the stage, and the phone it draws. */
export type Bench = { layout: "wide" | "stack"; side: "push" | "overlay"; phone: Size };

/**
 * The layout for window `win` and the screen's native size `screen` (nativeSize: it caps the phone), with the side panel
 * (`panel`) and the bottom panel (`bottomOpen`) open or not. Wide, the side panel pushes the stage while the stage beside
 * it is still wider than the phone at the stage's height (the bottom panel closed) plus its two paddings, else it lays
 * over the stage's left edge: the panel never takes from the phone, and a tab that opens never moves the stage aside.
 * The phone layout draws the phone its stage holds with no sheet open (an open sheet takes from the stage's height).
 */
export function chooseBench(win: Size, screen: Size, o: { panel: boolean; bottomOpen: boolean }): Bench {
	const of = (h: number): Size => ({ w: (h * screen.w) / screen.h, h });
	if (win.w < WIDE_MIN_W || win.h < WIDE_MIN_H) {
		const room = { w: win.w - 2 * STACK_PAD, h: win.h - TOP_H - STACK_PAD - NAV_H - STACK_LEGAL_H - BAR_H };
		return { layout: "stack", side: "overlay", phone: of(phoneHeight(room, screen)) };
	}
	const between = win.h - TOP_H - STATUS_H;
	const room = (open: boolean) => (open ? (between * 2) / 3 : between - TABS_H) - 2 * STAGE_PAD - NAV_H - LEGAL_H;
	const tall = of(Math.max(0, Math.min(screen.h, room(false))));
	const side = win.w - RAIL_W - PANEL_W > tall.w + 2 * STAGE_PAD ? "push" : "overlay";
	const stageW = win.w - RAIL_W - (o.panel && side === "push" ? PANEL_W : 0);
	return { layout: "wide", side, phone: of(phoneHeight({ w: stageW - 2 * STAGE_PAD, h: room(o.bottomOpen) }, screen)) };
}

/**
 * An open sheet in the phone layout (bench.css --sheet-max): at most half the window, less where the phone would get
 * under PHONE_MIN_H, never under SHEET_MIN_H (on a window too short for both the phone gets the rest). The room for
 * the phone and the sheet is the window less the top bar, the tab bar, the stage's padding and the key pill (bench.css
 * takes the safe areas off too).
 */
export const SHEET_MIN_H = 160, PHONE_MIN_H = 120;
export const sheetRoom = (h: number): number => h - TOP_H - BAR_H - STACK_PAD - NAV_H;
export const sheetMax = (h: number): number => Math.max(SHEET_MIN_H, Math.min(sheetRoom(h) - PHONE_MIN_H, h / 2));
/** The phone a full sheet leaves in window `win` (`screen`: nativeSize's), at the screen's ratio. */
export function sheetPhone(win: Size, screen: Size): Size {
	const h = phoneHeight({ w: win.w - 2 * STACK_PAD, h: Math.max(0, sheetRoom(win.h) - sheetMax(win.h)) }, screen);
	return { w: (h * screen.w) / screen.h, h };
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
