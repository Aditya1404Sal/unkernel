// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Whether a build of the wasmdroid page is a local run (vite.config.ts define __KW_WASMDROID_LOCAL__): KW_WASMDROID_LOCAL=1.
// A local run's phone reaches the internet through a relay on the person's own computer, so the build refuses to be
// made with any other relay (or as the test site).
import { localMemory } from "../src/releases.ts";
import { isLoopbackHost } from "../src/wasmdroid-wisp.ts";

/** Whether `url` is on this computer or the page's own origin: a path on any base ("//host/", "/\\host/" and tabs resolve to another host), or ws:// on a loopback host. */
function onThisComputer(url: string): boolean {
	try {
		if (url.startsWith("/")) return new URL(url, "http://relative.invalid/").host === "relative.invalid";
		const u = new URL(url);
		return u.protocol === "ws:" && isLoopbackHost(u.hostname);
	} catch {
		return false;
	}
}

/** True for KW_WASMDROID_LOCAL=1, false when unset or 0, and throws for any other value; for 1 it throws unless KW_WISP lists only relays on this computer, and when KW_WASMDROID_TEST is "1" too. */
export function localBuildFor(env: Record<string, string | undefined>): boolean {
	const flag = env.KW_WASMDROID_LOCAL;
	if (flag === undefined || flag === "0") return false;
	if (flag !== "1") throw new Error(`KW_WASMDROID_LOCAL=${JSON.stringify(flag)}: give 1 for a local run or 0 (or leave it unset) for the live page`);
	const wisp = (env.KW_WISP ?? "").split(",").map((s) => s.trim()).filter(Boolean);
	if (wisp.length === 0 || !wisp.every(onThisComputer))
		throw new Error("KW_WASMDROID_LOCAL=1 needs KW_WISP to name only relays on this computer (/wisp/ or ws://127.0.0.1:<port>/wisp/): a local run's internet goes through the person's own connection");
	if (env.KW_WASMDROID_TEST === "1") throw new Error("KW_WASMDROID_LOCAL=1 cannot be combined with KW_WASMDROID_TEST=1: a local run is not the test site");
	return true;
}

/** Optional default for a local build. A hosted release always runs at its published memory size. */
export function localMemoryFor(env: Record<string, string | undefined>, local: boolean): number | undefined {
	const mib = env.KW_WASMDROID_MEMORY_MIB;
	if (mib === undefined) return undefined;
	if (!local) throw new Error("KW_WASMDROID_MEMORY_MIB requires KW_WASMDROID_LOCAL=1");
	const size = localMemory(mib);
	if (size === undefined) throw new Error("KW_WASMDROID_MEMORY_MIB must be 2048, 3072 or 4096");
	return size;
}
