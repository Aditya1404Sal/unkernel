// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The side column's motion on a stacked page (#side under the slim row, Page.tsx Side): its height goes from where it
// is to the shown panel's height (the child marked data-on) or to 0, on android.css's transition, then to auto so the
// panel can change; under reduced motion at once. And the scroll that brings the slim row and the panel under it into
// view. The wide page's motion is android.css's alone (the grid track).

/** The listener of a growth still under way, per element: a new growth takes its place. */
const pending = new WeakMap<HTMLElement, (e: TransitionEvent) => void>();

/** Grows #side (`el`) to its shown panel's height (`open`) or to 0; `done` runs once it is there. */
export function growSide(el: HTMLElement, open: boolean, reduced: boolean, done?: () => void): void {
	const was = pending.get(el);
	if (was) el.removeEventListener("transitionend", was);
	pending.delete(el);
	const from = el.offsetHeight;
	const to = open ? (el.querySelector<HTMLElement>(":scope > [data-on]")?.offsetHeight ?? 0) : 0;
	if (reduced || from === to) {
		el.style.height = open ? "auto" : "0px";
		done?.();
		return;
	}
	el.style.height = `${from}px`;
	// Laid out at the start height first, so the change to the end height transitions.
	void el.offsetHeight;
	el.style.height = `${to}px`;
	const end = (e: TransitionEvent) => {
		if (e.target !== el || e.propertyName !== "height") return;
		el.removeEventListener("transitionend", end);
		pending.delete(el);
		if (open) el.style.height = "auto";
		done?.();
	};
	pending.set(el, end);
	el.addEventListener("transitionend", end);
}

/** Scrolls the stacked page (`page`, #android) so the slim row is at its top, the panel under it. */
export function scrollToRow(page: HTMLElement, reduced: boolean): void {
	const row = page.querySelector<HTMLElement>(".android-cc");
	if (!row) return;
	const top = row.getBoundingClientRect().top - page.getBoundingClientRect().top + page.scrollTop;
	page.scrollTo({ top, behavior: reduced ? "auto" : "smooth" });
}
