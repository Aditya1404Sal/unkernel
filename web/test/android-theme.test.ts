// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the android page's colour theme (src/android-theme.ts) without a DOM: the stored choice (kw.theme,
// unkernel.dev's key), the theme it shows (auto follows the computer's scheme), what it sets on the root and in the
// metas (as index.html's first-paint script does), and watchTheme following the scheme, a Look change and another
// tab's change, against fake page objects.
//
//   node --test web/test/android-theme.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { THEME_KEY, applyTheme, readThemePref, shownTheme, watchTheme } from "../src/android-theme.ts";

const META = {
	color: 'meta[name="theme-color"]',
	scheme: 'meta[name="color-scheme"]',
	bar: 'meta[name="apple-mobile-web-app-status-bar-style"]',
};

/** A fake root element whose document has the three metas: every attribute set, as [where, name, value]. */
function fakeRoot() {
	const set: Array<[string, string, string]> = [];
	const meta = (where: string) => ({ setAttribute: (k: string, v: string) => void set.push([where, k, v]) });
	const metas: Record<string, unknown> = { [META.color]: meta("theme-color"), [META.scheme]: meta("color-scheme"), [META.bar]: meta("status-bar") };
	const root = {
		setAttribute: (k: string, v: string) => void set.push(["root", k, v]),
		ownerDocument: { querySelector: (s: string) => metas[s] ?? null },
	};
	return { root: root as unknown as HTMLElement, set };
}

test("THEME_KEY is unkernel.dev's kw.theme", () => {
	assert.equal(THEME_KEY, "kw.theme");
});

test("readThemePref: dark and light as stored, anything else auto (none stored, a bogus value, a refused read)", () => {
	assert.equal(readThemePref(() => "dark"), "dark");
	assert.equal(readThemePref(() => "light"), "light");
	assert.equal(readThemePref(() => "auto"), "auto");
	assert.equal(readThemePref(() => "bogus"), "auto");
	assert.equal(readThemePref(() => null), "auto");
	assert.equal(readThemePref(() => {
		throw new DOMException("The operation is insecure.", "SecurityError");
	}), "auto", "a private window");
});

test("shownTheme: auto is light only when the computer prefers light; dark and light are shown as chosen", () => {
	assert.equal(shownTheme("auto", true), "light");
	assert.equal(shownTheme("auto", false), "dark");
	assert.equal(shownTheme("auto", undefined), "dark", "no matchMedia");
	assert.equal(shownTheme("dark", true), "dark");
	assert.equal(shownTheme("light", false), "light");
	assert.equal(shownTheme("light", undefined), "light");
});

test("applyTheme sets exactly data-theme and the three metas, as index.html's first-paint script does", () => {
	const light = fakeRoot();
	applyTheme(light.root, "light");
	assert.deepEqual(light.set, [
		["root", "data-theme", "light"],
		["theme-color", "content", "#ffffff"],
		["color-scheme", "content", "light"],
		["status-bar", "content", "default"],
	]);
	const dark = fakeRoot();
	applyTheme(dark.root, "dark");
	assert.deepEqual(dark.set, [
		["root", "data-theme", "dark"],
		["theme-color", "content", "#000000"],
		["color-scheme", "content", "dark"],
		["status-bar", "content", "black"],
	]);
});

test("applyTheme on a document without the metas still sets data-theme", () => {
	const set: string[] = [];
	const root = { setAttribute: (k: string, v: string) => void set.push(`${k}=${v}`), ownerDocument: { querySelector: () => null } };
	applyTheme(root as unknown as HTMLElement, "light");
	assert.deepEqual(set, ["data-theme=light"]);
});

/**
 * The page's globals for watchTheme, replaced for `f`: localStorage (`storage`: a map, or "refused": every use
 * throws), matchMedia's light query, the window's listeners, and document.documentElement.
 */
async function withPage(storage: Map<string, string> | "refused", f: (p: { scheme: { matches: boolean; change(): void }; storageEvent(key: string | null): void; theme(): string | undefined }) => void | Promise<void>) {
	const g = globalThis as Record<string, unknown>;
	const names = ["localStorage", "matchMedia", "addEventListener", "document"];
	const saved = names.map((n) => [n, Object.getOwnPropertyDescriptor(g, n)] as const);
	const refuse = () => {
		throw new DOMException("The operation is insecure.", "SecurityError");
	};
	const local = storage === "refused" ? null : {
		getItem: (k: string) => storage.get(k) ?? null,
		setItem: (k: string, v: string) => void storage.set(k, v),
	};
	const schemeListeners: Array<() => void> = [], storageListeners: Array<(e: { key: string | null }) => void> = [];
	const scheme = {
		matches: false,
		addEventListener: (t: string, l: () => void) => void (t === "change" && schemeListeners.push(l)),
		change: () => schemeListeners.forEach((l) => l()),
	};
	const root = fakeRoot();
	Object.defineProperty(g, "localStorage", { configurable: true, get: () => local ?? refuse() });
	Object.defineProperty(g, "matchMedia", {
		configurable: true, writable: true, value: (q: string) => {
			assert.equal(q, "(prefers-color-scheme: light)");
			return scheme;
		},
	});
	Object.defineProperty(g, "addEventListener", {
		configurable: true, writable: true, value: (t: string, l: (e: { key: string | null }) => void) => void (t === "storage" && storageListeners.push(l)),
	});
	Object.defineProperty(g, "document", { configurable: true, writable: true, value: { documentElement: root.root } });
	try {
		await f({
			scheme,
			storageEvent: (key) => storageListeners.forEach((l) => l({ key })),
			theme: () => root.set.filter(([w, k]) => w === "root" && k === "data-theme").at(-1)?.[2],
		});
	} finally {
		for (const [n, d] of saved) {
			if (d) Object.defineProperty(g, n, d);
			else delete g[n];
		}
	}
}

test("watchTheme: shows the stored choice at once, follows the scheme while auto, and a Look change stores and shows", async () => {
	const storage = new Map<string, string>();
	await withPage(storage, ({ scheme, theme }) => {
		const shown: string[] = [];
		const t = watchTheme((s) => void shown.push(s));
		assert.deepEqual([t.pref(), t.shown(), theme(), shown], ["auto", "dark", "dark", []], "applied at once; told only of a change");
		scheme.matches = true;
		scheme.change();
		assert.deepEqual([t.shown(), theme(), shown], ["light", "light", ["light"]], "auto follows the computer");
		t.set("dark");
		assert.deepEqual([t.pref(), t.shown(), theme(), storage.get(THEME_KEY), shown], ["dark", "dark", "dark", "dark", ["light", "dark"]]);
		scheme.matches = false;
		scheme.change();
		scheme.matches = true;
		scheme.change();
		assert.deepEqual([t.shown(), shown], ["dark", ["light", "dark"]], "a chosen theme does not follow the scheme");
		t.set("auto");
		assert.deepEqual([t.pref(), t.shown(), storage.get(THEME_KEY), shown], ["auto", "light", "auto", ["light", "dark", "light"]]);
		t.set("light");
		assert.deepEqual([t.pref(), t.shown(), shown], ["light", "light", ["light", "dark", "light", "light"]], "the same theme shown, a new choice: told");
	});
});

test("watchTheme: a change in unkernel.dev's tab (a storage event of kw.theme, or storage cleared) is followed; other keys are not", async () => {
	const storage = new Map([[THEME_KEY, "light"]]);
	await withPage(storage, ({ storageEvent, theme }) => {
		const shown: string[] = [];
		const t = watchTheme((s) => void shown.push(s));
		assert.deepEqual([t.pref(), t.shown(), theme()], ["light", "light", "light"], "the stored choice, against a dark scheme");
		storage.set(THEME_KEY, "dark");
		storageEvent("kw.wallpaper-hint");
		assert.deepEqual([t.pref(), shown], ["light", []], "another key: not read");
		storageEvent(THEME_KEY);
		assert.deepEqual([t.pref(), t.shown(), theme(), shown], ["dark", "dark", "dark", ["dark"]]);
		storage.clear();
		storageEvent(null);
		assert.deepEqual([t.pref(), t.shown(), shown], ["auto", "dark", ["dark", "dark"]], "cleared: auto, on a dark scheme (a new choice: told)");
	});
});

test("watchTheme: a new choice that keeps the theme shown is told too (Dark on a dark computer), with the choice", async () => {
	const storage = new Map<string, string>();
	await withPage(storage, ({ storageEvent }) => {
		const told: Array<[string, string]> = [];
		const t = watchTheme((shown, pref) => void told.push([shown, pref]));
		t.set("dark");
		t.set("dark");
		assert.deepEqual(told, [["dark", "dark"]], "Auto to Dark: told once; the same choice again: not told");
		t.set("auto");
		storage.set(THEME_KEY, "dark");
		storageEvent(THEME_KEY);
		assert.deepEqual(told, [["dark", "dark"], ["dark", "auto"], ["dark", "dark"]], "Dark to Auto; Dark from unkernel.dev's tab");
	});
});

test("watchTheme: storage the browser refuses (a private window) is auto; a Look change still shows", async () => {
	await withPage("refused", ({ scheme, theme }) => {
		scheme.matches = true;
		const shown: string[] = [];
		const t = watchTheme((s) => void shown.push(s));
		assert.deepEqual([t.pref(), t.shown(), theme()], ["auto", "light", "light"]);
		t.set("dark");
		assert.deepEqual([t.pref(), t.shown(), theme(), shown], ["dark", "dark", "dark", ["dark"]], "kept for this page's life");
	});
});
