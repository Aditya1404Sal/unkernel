// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The android page's entry, its first module script (android.html): the page's theme (android-theme.ts, followed for
// the page's life and kept in the store) and full screen (the store's too), then the page itself
// (components/android/Page.tsx), rendered at once so that every element android.ts takes by id exists when android.ts
// runs, #log among them before DOMContentLoaded.
// android.ts, which runs Android and feeds the store (android-ui.ts), is the page's second module script: the browser
// downloads both at once and runs this one first.
import "./android.css";
import "./bench.css";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { watchTheme } from "./android-theme.ts";
import { androidUi, machineHasRun, uiError, uiFull, uiTheme } from "./android-ui.ts";
import { Page } from "./components/android/Page.tsx";

uiTheme(watchTheme((theme, look) => androidUi.set({ theme, look })));
document.addEventListener("fullscreenchange", () => uiFull(!!document.fullscreenElement));
flushSync(() => createRoot(document.getElementById("root")!).render(<Page />));

// android.ts that does not load (its script, or a module it imports) or throws before it has started Android leaves a
// card in the phone's place, not a phone that never starts. An error of another origin's script (an extension's) is
// not the page's.
const early = (e: Event) => {
	if (machineHasRun()) return removeEventListener("error", early, true);
	const t = e.target;
	if (t instanceof HTMLScriptElement) return uiError("The page did not load", `${t.src} did not load; reload the page`);
	if (!(e instanceof ErrorEvent) || (e.filename && new URL(e.filename, location.href).origin !== location.origin)) return;
	uiError("The page did not load", `${e.message || "a script failed"}; reload the page`);
};
addEventListener("error", early, true);
