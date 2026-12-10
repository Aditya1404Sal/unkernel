// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Which ?wisp= servers a visit may use: a link must not point a visitor's phone at a stranger's server.

const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]"]);

/** Whether `hostname` (URL.hostname form) is one of this computer's names. */
export const isLoopbackHost = (hostname: string): boolean => LOOPBACK.has(hostname);

/** Whether a ?wisp= server may be used: the page's own host (ws or wss), a loopback host, or anything on a test or dev build. */
export function wispAllowed(url: string, pageHost: string, open: boolean): boolean {
	if (open) return true;
	let u: URL;
	try {
		u = new URL(url);
	} catch {
		return false;
	}
	if (u.protocol !== "ws:" && u.protocol !== "wss:") return false;
	return u.host === pageHost || isLoopbackHost(u.hostname);
}

/** The Wisp servers of a visit: the ?wisp= value (0: none, else a comma list, kept only where allowed), or the build's own. */
export function wispServersFor(param: string | null, builtIn: readonly string[], pageHost: string, open: boolean): string[] {
	if (param === "0") return [];
	if (!param) return [...builtIn];
	const given = param.split(",").map((x) => x.trim()).filter(Boolean);
	if (given.length === 0 || !given.every((x) => wispAllowed(x, pageHost, open))) return [...builtIn];
	return given;
}
