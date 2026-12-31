// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The rule that picks the android page's layout (chooseBench): the workbench ("wide": the rail, the side panel, the
// stage with the phone, the bottom panel, the top and status bars) or the phone layout ("stack"), and the phone's size.
// All sizes are CSS px; pure functions, no DOM. android.css and bench.css draw with these numbers (android-layout.test.ts
// reads them). And where the files portal sits on the stage (portalPlace).
export type Size = { w: number; h: number };

/** Wide from WIDE_MIN_W x WIDE_MIN_H; narrower or shorter, the phone layout. */
export const WIDE_MIN_W = 900, WIDE_MIN_H = 560;
/**
 * The workbench (bench.css): the rail, the side panel, the top bar, the status bar, the bottom panel's tab row; under the
 * phone its keys and the legal line; the stage's padding. Open, the bottom panel takes a third of the height between the
 * top bar and the status bar. On a coarse pointer the status bar is a touch target's height (--status-h: var(--hit)):
 * chooseBench takes the bar's height the page measures (statusH).
 */
export const RAIL_W = 64, PANEL_W = 280, TOP_H = 44, STATUS_H = 24, TABS_H = 32, NAV_H = 44, LEGAL_H = 28, STAGE_PAD = 24;
/**
 * The sizes a person can give the side panel and the open bottom panel (bench.css --panel-w, --bottom-h): the side panel
 * 240 to 480 px, never so wide that the stage beside the rail gets under 360 px; the bottom panel from 120 px to 70 % of
 * the room between the top bar and the status bar. android-ui.ts keeps them under these localStorage keys.
 */
export const PANEL_W_MIN = 240, PANEL_W_MAX = 480, STAGE_MIN_W = 360, BOTTOM_MIN_H = 120, BOTTOM_MAX_SHARE = 0.7;
export const PANEL_W_KEY = "wasmdroid.panel-w", BOTTOM_H_KEY = "wasmdroid.bottom-h";

/**
 * The phone layout (bench.css): the top bar (TOP_H), the stage with its padding (STACK_PAD) round the phone, the key pill
 * (NAV_H) and the legal line under it (at most STACK_LEGAL_H at 360 px and up), then the tab bar (BAR_H, above the
 * window's safe area). An open sheet (a panel, a bottom tab, the AI's accept card) lies between the stage and the tab
 * bar, the legal line not drawn, and the phone shrinks to the stage it leaves, so it stays in view above it (sheetMax).
 */
export const BAR_H = 56, STACK_PAD = 8, STACK_LEGAL_H = 64;
/** The width in device pixels a screen narrower than it is drawn up to (smoothly): 1080p's, so every size fills the same space. */
export const NATIVE_FLOOR = 1080;

// A screen's native size in CSS px: its device pixels (a 1080p phone's width at least, at its own ratio) over the
// device pixel ratio (1 when that is not a usable number).
export function nativeSize(px: Size, dpr: number | undefined): Size {
	const d = typeof dpr === "number" && Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
	const up = px.w > 0 && px.w < NATIVE_FLOOR ? NATIVE_FLOOR / px.w : 1;
	return { w: (px.w * up) / d, h: (px.h * up) / d };
}

// The largest rectangle of the screen's ratio that fits the stage, never above the screen's own height.
export function phoneHeight(stage: Size, screen: Size): number {
	return Math.max(0, Math.min(screen.h, stage.h, (stage.w * screen.h) / screen.w));
}

/** The workbench's choice for a window: its layout, how the side panel meets the stage, and the phone it draws. */
export type Bench = { layout: "wide" | "stack"; side: "push" | "overlay"; phone: Size };

/**
 * The layout for window `win` and the screen's native size `screen` (nativeSize: it caps the phone), with the side panel
 * (`panel`) and the bottom panel (`bottomOpen`) open or not. Wide, the side panel at its default width pushes the stage
 * while the stage beside it is still wider than the phone at the stage's height (the bottom panel closed) plus its two
 * paddings, else it lays over the stage's left edge: that panel never takes from the phone, and a tab that opens never
 * moves the stage aside. A width a person set always pushes: the phone shrinks to the stage it leaves.
 * The phone layout draws the phone its stage holds with no sheet open (an open sheet takes from the stage's height).
 */
/** The bars' heights as drawn where a coarse pointer makes them taller (Page.tsx measures them); else the constants. */
export type Bars = { statusH?: number; tabsH?: number; legalH?: number };
/**
 * `panelW`, `bottomH`: the side panel's width and the open bottom panel's height (its tab row in it) a person set,
 * clamped (clampPanelW, clampBottomH, so the stage keeps STAGE_MIN_W); null or left out, PANEL_W and the 2 : 1 split.
 */
export function chooseBench(win: Size, screen: Size, o: { panel: boolean; bottomOpen: boolean; panelW?: number | null; bottomH?: number | null } & Bars): Bench {
	const of = (h: number): Size => ({ w: (h * screen.w) / screen.h, h });
	if (win.w < WIDE_MIN_W || win.h < WIDE_MIN_H) {
		const room = { w: win.w - 2 * STACK_PAD, h: win.h - TOP_H - STACK_PAD - NAV_H - STACK_LEGAL_H - BAR_H };
		return { layout: "stack", side: "overlay", phone: of(phoneHeight(room, screen)) };
	}
	const between = win.h - TOP_H - (o.statusH ?? STATUS_H);
	const above = (open: boolean) => (!open ? between - (o.tabsH ?? TABS_H) : o.bottomH == null ? (between * 2) / 3 : between - o.bottomH);
	const room = (open: boolean) => above(open) - 2 * STAGE_PAD - NAV_H - (o.legalH ?? LEGAL_H);
	const tall = of(Math.max(0, Math.min(screen.h, room(false))));
	const panelW = o.panelW ?? PANEL_W;
	// A width set always pushes; the default lies over a stage too narrow for the phone.
	const side = o.panelW != null || win.w - RAIL_W - panelW > tall.w + 2 * STAGE_PAD ? "push" : "overlay";
	const stageW = win.w - RAIL_W - (o.panel && side === "push" ? panelW : 0);
	return { layout: "wide", side, phone: of(phoneHeight({ w: stageW - 2 * STAGE_PAD, h: room(o.bottomOpen) }, screen)) };
}

/** The side panel's width `w` within its limits for window `win`, in whole px: the stage's 360 px give way only to the 240 px floor. */
export function clampPanelW(w: number, win: Size): number {
	return Math.max(PANEL_W_MIN, Math.min(Math.round(w), PANEL_W_MAX, Math.floor(win.w - RAIL_W - STAGE_MIN_W)));
}
/** The open bottom panel's height `h` within its limits for window `win` (`bars`: as chooseBench takes them), in whole px. */
export function clampBottomH(h: number, win: Size, bars: Bars = {}): number {
	const between = win.h - TOP_H - (bars.statusH ?? STATUS_H);
	return Math.max(BOTTOM_MIN_H, Math.min(Math.round(h), Math.floor(between * BOTTOM_MAX_SHARE)));
}

/** A panel's size as drawn (a default's too) and the most the window lets it take, in whole px: its handle's values. */
export type PanelRange = { now: number; max: number };
export type PanelRanges = { side: PanelRange; bottom: PanelRange };
/**
 * The side panel's and the open bottom panel's ranges in window `win` for `panelW` and `bottomH` as clamped (null: the
 * defaults, 280 px and the bottom row of the 2 : 1 split). The least of each is its floor, PANEL_W_MIN and BOTTOM_MIN_H.
 */
export function panelRanges(win: Size, bars: Bars, panelW: number | null, bottomH: number | null): PanelRanges {
	const between = win.h - TOP_H - (bars.statusH ?? STATUS_H);
	return {
		side: { now: panelW ?? PANEL_W, max: clampPanelW(Infinity, win) },
		bottom: { now: bottomH ?? Math.round(between / 3), max: clampBottomH(Infinity, win, bars) },
	};
}

/**
 * An open sheet in the phone layout (bench.css --sheet-max): at most half the window, less where the phone would get
 * under PHONE_MIN_H, never under SHEET_MIN_H (on a window too short for both the phone gets the rest). The room for
 * the phone and the sheet is the window less the top bar, the tab bar, the stage's padding and the key pill (bench.css
 * takes the safe areas off too), and less `above`: what stands over the phone while it shows (the AI strip's band,
 * BAND_H; the notices, as Notices.tsx measures them).
 */
export const SHEET_MIN_H = 160, PHONE_MIN_H = 120, BAND_H = 56;
export const sheetRoom = (h: number): number => h - TOP_H - BAR_H - STACK_PAD - NAV_H;
export const sheetMax = (h: number, above = 0): number => Math.max(SHEET_MIN_H, Math.min(sheetRoom(h) - above - PHONE_MIN_H, h / 2));
/** The phone a full sheet leaves in window `win` (`screen`: nativeSize's), at the screen's ratio, `above` over it. */
export function sheetPhone(win: Size, screen: Size, above = 0): Size {
	const h = phoneHeight({ w: win.w - 2 * STACK_PAD, h: Math.max(0, sheetRoom(win.h) - above - sheetMax(win.h, above)) }, screen);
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
