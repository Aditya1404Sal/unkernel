// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Whether a build of the wasmdroid page is a local run (vite.config.ts define __KW_WASMDROID_LOCAL__): KW_WASMDROID_LOCAL=1.
// A local run's phone reaches the internet through a relay on the person's own computer, so the build refuses to be
// made with any other relay (or as the test site).
import { isLoopbackHost } from "../src/wasmdroid-wisp.ts";

/** Whether `url` is on this computer or the page's own origin: one leading "/" (not "//host/..."), or ws:// on a loopback host. */
function onThisComputer(url: string): boolean {
	if (url.startsWith("/")) return !url.startsWith("//");
	try {
		const u = new URL(url);
		return u.protocol === "ws:" && isLoopbackHost(u.hostname);
	} catch {
		return false;
	}
}

/** True for KW_WASMDROID_LOCAL=1; then throws unless KW_WISP lists only relays on this computer, and when KW_WASMDROID_TEST is "1" too. */
export function localBuildFor(env: Record<string, string | undefined>): boolean {
	if (env.KW_WASMDROID_LOCAL !== "1") return false;
	const wisp = (env.KW_WISP ?? "").split(",").map((s) => s.trim()).filter(Boolean);
	if (wisp.length === 0 || !wisp.every(onThisComputer))
		throw new Error("KW_WASMDROID_LOCAL=1 needs KW_WISP to name only relays on this computer (/wisp/ or ws://127.0.0.1:<port>/wisp/): a local run's internet goes through the person's own connection");
	if (env.KW_WASMDROID_TEST === "1") throw new Error("KW_WASMDROID_LOCAL=1 cannot be combined with KW_WASMDROID_TEST=1: a local run is not the test site");
	return true;
}
