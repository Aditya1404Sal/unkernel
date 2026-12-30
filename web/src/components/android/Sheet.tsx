// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The phone layout's sheets (bench.css .b-sheet): the side panel, the bottom panel's open tab and the AI's accept card,
// each in the flow between the stage and the tab bar, so the phone stays in view above it; it slides up from the tab
// bar. The grab handle at its top (SheetGrab), and the head with it (useSheetDrag), follow a drag down: far enough
// (dragCloses) and the sheet closes, else it goes back; a sheet with no close (the accept card, a question) goes back.
// A sheet that goes during a drag keeps no offset (settleSheets). Esc closes a sheet as its host's keys say
// (SidePanel.tsx, BottomPanel.tsx). Wide, the grab is not drawn.
import { useRef, type PointerEvent } from "react";
import { androidUi, TABBAR_IDS, type TabBarItem } from "../../android-ui.ts";

/** A sheet dragged down this far closes: a quarter of its height, at most 80 px. */
export const dragCloses = (dy: number, height: number): boolean => dy > 0 && dy >= Math.min(80, height / 4);
/** How far a sheet with no close follows a drag down: a quarter of the way, then it goes back. */
const RESIST = 4;

/** A sheet that no longer is one: a crossing (a wide page has no sheets), the accept card or another sheet took its place. */
const gone = (el: HTMLElement) => androidUi.get().layout !== "stack" || el.getClientRects().length === 0;
/** A press that starts on a control is the control's, not a drag. */
const onControl = (t: EventTarget | null) => typeof (t as Element | null)?.closest === "function" && !!(t as Element).closest("button, a, input, select, textarea, label, summary");

/**
 * The pointer handlers of a sheet's grab handle or head: the sheet (`.b-sheet` round it) follows a drag down, then closes
 * (`close`) or goes back. Only in the phone layout.
 */
export function useSheetDrag(close?: () => void) {
	// Kept across renders: the store may change during a drag.
	const drag = useRef<{ y: number; dy: number; sheet: HTMLElement; id: number } | null>(null);
	const end = (e: PointerEvent<HTMLElement>, done: boolean) => {
		const d = drag.current;
		if (!d || e.pointerId !== d.id) return;
		drag.current = null;
		d.sheet.style.translate = "";
		if (done && close && !gone(d.sheet) && dragCloses(d.dy, d.sheet.offsetHeight)) close();
	};
	return {
		onPointerDown(e: PointerEvent<HTMLElement>) {
			if (androidUi.get().layout !== "stack" || e.button !== 0 || onControl(e.target)) return;
			const sheet = e.currentTarget.closest<HTMLElement>(".b-sheet");
			if (!sheet) return;
			drag.current = { y: e.clientY, dy: 0, sheet, id: e.pointerId };
			e.currentTarget.setPointerCapture?.(e.pointerId);
		},
		onPointerMove(e: PointerEvent<HTMLElement>) {
			const d = drag.current;
			if (!d || e.pointerId !== d.id) return;
			if (gone(d.sheet)) return end(e, false);
			d.dy = Math.max(0, e.clientY - d.y);
			d.sheet.style.translate = `0 ${close ? d.dy : d.dy / RESIST}px`;
		},
		onPointerUp: (e: PointerEvent<HTMLElement>) => end(e, true),
		onPointerCancel: (e: PointerEvent<HTMLElement>) => end(e, false),
		// The sheet went from under the pointer: a cancel.
		onLostPointerCapture: (e: PointerEvent<HTMLElement>) => end(e, false),
	};
}

/** The offset a drag left on a sheet that went before the drag's end: cleared, so it shows in place (Page.tsx). */
export function settleSheets(root: ParentNode): void {
	for (const el of root.querySelectorAll<HTMLElement>(".b-sheet")) if (el.style.translate && gone(el)) el.style.translate = "";
}

/** The grab handle at a sheet's top: a drag down closes the sheet (`onClose`), or springs back without one. */
export function SheetGrab({ onClose }: { onClose?: () => void }) {
	return <div className="b-grab" aria-hidden="true" {...useSheetDrag(onClose)}><i /></div>;
}

/** The focus back to what opens a part: on a wide page its rail icon or bottom tab (`wide`), in the phone layout its tab bar item. */
export function focusOpener(wide: string, item: TabBarItem): void {
	document.getElementById(androidUi.get().layout === "stack" ? TABBAR_IDS[item] : wide)?.focus({ preventScroll: true });
}
