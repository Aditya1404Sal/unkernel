// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// A handle that resizes a panel (bench.css .b-split): the side panel's on its right edge (axis x), the bottom panel's on
// its top edge (axis y, where up makes the panel taller). A drag along the axis sets the size at most once a frame
// (onChange) and ends on the release, a cancel, a lost capture or a mouse move with no button held; while it runs the
// handle and #android carry data-drag. The arrow keys move it 16 px (Shift: 64), Home and End go to the limits, and
// Enter or a double-click set the default back (onReset). A focusable separator with its values; the phone layout, or
// `hidden`, hides it, inert.
import { useRef, type KeyboardEvent, type PointerEvent } from "react";
import { useAndroidUi } from "../../android-ui.ts";

/** An arrow key's step, and Shift's. */
const STEP = 16, STEP_FAR = 64;

type Drag = { id: number; from: number; at: number; el: HTMLElement; page: HTMLElement | null; frame: number | null; next: number };

export function Splitter({ axis, value, min, max, label, hidden = false, onChange, onReset }: {
	axis: "x" | "y"; value: number; min: number; max: number; label: string; hidden?: boolean; onChange(v: number): void; onReset(): void;
}) {
	const off = useAndroidUi((s) => s.layout === "stack") || hidden;
	// Kept across renders: each write renders the handle again.
	const drag = useRef<Drag | null>(null);
	const within = (v: number) => Math.max(min, Math.min(max, v));
	const along = (e: PointerEvent<HTMLElement>) => (axis === "x" ? e.clientX : e.clientY);
	/** The drag's end: the release writes the frame still pending; a cancel drops it, so the size stays as last set. */
	const end = (e: PointerEvent<HTMLElement>, write: boolean) => {
		const d = drag.current;
		if (!d || e.pointerId !== d.id) return;
		drag.current = null;
		if (d.frame !== null) {
			cancelAnimationFrame(d.frame);
			if (write) onChange(d.next);
		}
		delete d.el.dataset.drag;
		if (d.page) delete d.page.dataset.drag;
	};
	const onPointerDown = (e: PointerEvent<HTMLElement>) => {
		if (off || drag.current || e.button !== 0) return;
		const el = e.currentTarget, page = el.closest<HTMLElement>("#android");
		drag.current = { id: e.pointerId, from: along(e), at: value, el, page, frame: null, next: value };
		el.setPointerCapture?.(e.pointerId);
		el.dataset.drag = "";
		if (page) page.dataset.drag = axis;
	};
	const onPointerMove = (e: PointerEvent<HTMLElement>) => {
		const d = drag.current;
		if (!d || e.pointerId !== d.id) return;
		// The page went to the phone layout mid-drag: no handle there.
		if (off) return end(e, false);
		// A mouse with no button held lost its release (another window took it): end as a cancel, capture let go.
		if (e.pointerType === "mouse" && e.buttons === 0) {
			end(e, false);
			if (d.el.hasPointerCapture?.(d.id)) d.el.releasePointerCapture(d.id);
			return;
		}
		const moved = along(e) - d.from;
		d.next = within(d.at + (axis === "x" ? moved : -moved));
		d.frame ??= requestAnimationFrame(() => {
			d.frame = null;
			onChange(d.next);
		});
	};
	const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
		const step = e.shiftKey ? STEP_FAR : STEP;
		const grow = axis === "x" ? "ArrowRight" : "ArrowUp", shrink = axis === "x" ? "ArrowLeft" : "ArrowDown";
		const to = e.key === grow ? value + step : e.key === shrink ? value - step : e.key === "Home" ? min : e.key === "End" ? max : null;
		if (to === null && e.key !== "Enter") return;
		e.preventDefault();
		if (to === null) onReset();
		else onChange(within(to));
	};
	return (
		<div className="b-split" role="separator" aria-orientation={axis === "x" ? "vertical" : "horizontal"} aria-valuenow={value} aria-valuemin={min} aria-valuemax={max}
			aria-label={label} tabIndex={0} hidden={off} inert={off} onPointerDown={onPointerDown} onPointerMove={onPointerMove}
			onPointerUp={(e) => end(e, true)} onPointerCancel={(e) => end(e, false)} onLostPointerCapture={(e) => end(e, false)}
			onKeyDown={onKeyDown} onDoubleClick={onReset} />
	);
}
