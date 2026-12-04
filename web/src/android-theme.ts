// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The android page's colour theme, unkernel.dev's: the visitor's choice in localStorage kw.theme ("auto", "dark" or
// "light"; auto follows this computer's colour scheme), shown as the root's data-theme and in the metas the browser's
// own bars read, as index.html's first-paint script and ui.ts's showTheme set them. A choice made in unkernel.dev's
// tab reaches this page through the storage event. Android's night mode follows the shown theme (android.ts).

export type ThemePref = "auto" | "dark" | "light";
export type Shown = "dark" | "light";

/** unkernel.dev's key (ui.ts stores it through prefs.ts as `theme`). */
export const THEME_KEY = "kw.theme";

/** The stored choice (`get`: localStorage THEME_KEY's): "dark" or "light" as stored, anything else (none, a refused read) "auto". */
export function readThemePref(get: () => string | null): ThemePref {
	let v: string | null = null;
	try {
		v = get();
	} catch {}
	return v === "dark" || v === "light" ? v : "auto";
}

/** The theme shown for a choice: auto is light only when the computer prefers light (`prefersLight`; undefined: unknown). */
export function shownTheme(pref: ThemePref, prefersLight: boolean | undefined): Shown {
	return pref === "auto" ? (prefersLight === true ? "light" : "dark") : pref;
}

/** Shows `shown`: the root's data-theme, and the theme-color, color-scheme and apple status-bar metas (index.html's values). */
export function applyTheme(root: HTMLElement, shown: Shown): void {
	root.setAttribute("data-theme", shown);
	const meta = (name: string, content: string) => root.ownerDocument.querySelector(`meta[name="${name}"]`)?.setAttribute("content", content);
	meta("theme-color", shown === "light" ? "#ffffff" : "#000000");
	meta("color-scheme", shown);
	meta("apple-mobile-web-app-status-bar-style", shown === "light" ? "default" : "black");
}

/**
 * The page's theme, watched for its life: the stored choice is applied to the document at once (applyTheme) and again
 * whenever the shown theme changes (the computer's scheme while the choice is auto, set(), or a storage event of
 * THEME_KEY from another tab, unkernel.dev's); each change of the shown theme or of the choice (Dark on a dark computer
 * shows the same theme) is then told to `onChange`. set() stores the choice; storage the browser refuses (a private
 * window) reads as auto and keeps a choice for this page's life only.
 */
export function watchTheme(onChange: (shown: Shown, pref: ThemePref) => void): { pref(): ThemePref; shown(): Shown; set(p: ThemePref): void } {
	const scheme = typeof matchMedia === "function" ? matchMedia("(prefers-color-scheme: light)") : null;
	const read = () => readThemePref(() => localStorage.getItem(THEME_KEY));
	let pref = read(), told = pref;
	let shown = shownTheme(pref, scheme?.matches);
	applyTheme(document.documentElement, shown);
	const show = () => {
		const now = shownTheme(pref, scheme?.matches);
		if (now === shown && pref === told) return;
		if (now !== shown) applyTheme(document.documentElement, now);
		shown = now;
		told = pref;
		onChange(shown, pref);
	};
	scheme?.addEventListener("change", show);
	addEventListener("storage", (e) => {
		if (e.key !== THEME_KEY && e.key !== null) return;
		pref = read();
		show();
	});
	return {
		pref: () => pref,
		shown: () => shown,
		set(p) {
			pref = p;
			try {
				localStorage.setItem(THEME_KEY, p);
			} catch {}
			show();
		},
	};
}
