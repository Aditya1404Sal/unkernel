// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Which Wisp relay the phone's internet goes through (wasmdroid's, none, the person's own or a local build's), how a
// typed relay's address is checked and kept, and how it is kept out of logs, facts and reports.

import { localRelayHost } from "./wasmdroid.ts";
import { isLoopbackHost, wispAllowed, wispServersFor } from "./wasmdroid-wisp.ts";
import { RELAY_EMPTY, RELAY_NEEDS_WSS, RELAY_NO_HASH, RELAY_NO_LOGIN, RELAY_NOT_ADDRESS, RELAY_NOT_KEPT, RELAY_SCHEME, ownRelayCard } from "./wasmdroid-text.ts";

/** The relay choice in localStorage: absent for wasmdroid's relay, else the typed relay's normalized URL. */
export const RELAY_KEY = "wasmdroid.relay";

export type RelayChoice = { kind: "ours" } | { kind: "own"; url: string };
export const OURS: RelayChoice = { kind: "ours" };

/** typed: from the Internet group; false: a ?wisp= link that is not the page's host (loopback, or any on a test or dev build). */
export type RelayUse =
	| { kind: "ours" }
	| { kind: "none" }
	| { kind: "local"; host: string }
	| { kind: "own"; url: string; host: string; loopback: boolean; typed: boolean };

const NONE: RelayUse = { kind: "none" };

const parse = (url: string): URL | null => {
	try {
		return new URL(url);
	} catch {
		return null;
	}
};

/** A typed address, checked in order: empty, not a URL, scheme, login, `#`, ws:// off this computer. */
export function checkOwnRelay(text: string): { url: string; host: string; loopback: boolean } | { refused: string } {
	const t = text.trim();
	if (!t) return { refused: RELAY_EMPTY };
	const u = parse(t);
	if (!u) return { refused: RELAY_NOT_ADDRESS };
	if (u.protocol !== "ws:" && u.protocol !== "wss:") return { refused: RELAY_SCHEME };
	if (u.username || u.password) return { refused: RELAY_NO_LOGIN };
	// An empty fragment ("/#") leaves u.hash empty, and a WebSocket refuses it too.
	if (u.href.includes("#")) return { refused: RELAY_NO_HASH };
	const loopback = isLoopbackHost(u.hostname);
	if (u.protocol === "ws:" && !loopback) return { refused: RELAY_NEEDS_WSS };
	return { url: u.href, host: u.host, loopback };
}

/** The stored choice (RELAY_KEY's value), checked again: one refused now is OURS. */
export function readRelay(raw: string | null): RelayChoice {
	if (raw === null) return OURS;
	const c = checkOwnRelay(raw);
	return "refused" in c ? OURS : { kind: "own", url: c.url };
}

/** Stores a typed address once it passes checkOwnRelay; a browser that refuses to keep it is a refusal too. */
export function chooseOwnRelay(text: string, store: Pick<Storage, "setItem">): { choice: RelayChoice } | { refused: string } {
	const c = checkOwnRelay(text);
	if ("refused" in c) return { refused: c.refused };
	try {
		store.setItem(RELAY_KEY, c.url);
	} catch {
		return { refused: RELAY_NOT_KEPT };
	}
	return { choice: { kind: "own", url: c.url } };
}

/** Goes back to wasmdroid's relay; false where the browser refused the removal. */
export function chooseOurRelay(store: Pick<Storage, "removeItem">): boolean {
	try {
		store.removeItem(RELAY_KEY);
		return true;
	} catch {
		return false;
	}
}

/** A page address without its ?wisp= (a link relay that is down: Restart must not come back to it). */
export function withoutWisp(href: string): string {
	const u = new URL(href);
	u.searchParams.delete("wisp");
	return u.href;
}

/** A ws:// or wss:// server on this computer. */
const onThisComputer = (server: string): boolean => {
	const u = parse(server);
	return !!u && (u.protocol === "ws:" || u.protocol === "wss:") && isLoopbackHost(u.hostname);
};

/** An accepted link's relay: ours where any server is on the page's host (the SDK may run on it), else its first, as own. */
function linkUse(servers: readonly string[], pageHost: string): RelayUse {
	const first = servers[0];
	if (first === undefined || servers.some((s) => parse(s)?.host === pageHost)) return { kind: "ours" };
	return { kind: "own", url: first, host: parse(first)?.host ?? first, loopback: servers.every(onThisComputer), typed: false };
}

/** What relayFor takes besides the choice: the address's ?wisp= (null: none) and the build's and page's facts. */
export type RelayAt = { param: string | null; builtIn: readonly string[]; pageHost: string; open: boolean; local: boolean };

/**
 * The visit's Wisp servers and the relay they are. ?wisp=0 is none. A local build keeps today's rule over its own
 * relay and never reads a typed choice. A typed choice is the only server, whatever the link names (linkIgnored),
 * except a link whose servers are all on this computer: that one is the person's own for this visit and is not saved.
 * Else today's rule (wispServersFor), and an accepted link off the page's host is an own relay (typed: false).
 */
export function relayFor(o: RelayAt & { choice: RelayChoice }): {
	servers: string[]; use: RelayUse; linkIgnored: boolean;
} {
	const { param, choice, builtIn, pageHost, open, local } = o;
	if (param === "0") return { servers: [], use: NONE, linkIgnored: false };
	const servers = wispServersFor(param, builtIn, pageHost, open);
	if (local) return { servers, use: servers.length ? { kind: "local", host: localRelayHost(servers, pageHost) } : NONE, linkIgnored: false };
	const given = param === null ? [] : param.split(",").map((x) => x.trim()).filter(Boolean);
	const chosen = choice.kind === "own" ? checkOwnRelay(choice.url) : null;
	if (chosen && !("refused" in chosen) && !(given.length > 0 && given.every(onThisComputer))) {
		return { servers: [chosen.url], use: { kind: "own", ...chosen, typed: true }, linkIgnored: given.length > 0 };
	}
	if (servers.length === 0) return { servers, use: NONE, linkIgnored: false };
	const linked = given.length > 0 && given.every((x) => wispAllowed(x, pageHost, open));
	return { servers, use: linked ? linkUse(servers, pageHost) : { kind: "ours" }, linkIgnored: false };
}

/** The Internet group: the choice it shows, the address field's text, and whether that applies only when Android restarts. */
export type RelayRow = { value: "ours" | "own"; text: string; pending: boolean };

/** The same relay runs: one address is one relay, typed or a link's (a restart would change only how logs name it). */
function sameUse(a: RelayUse, b: RelayUse): boolean {
	if (a.kind === "own" && b.kind === "own") return a.url === b.url;
	if (a.kind === "local" && b.kind === "local") return a.host === b.host;
	return a.kind === b.kind && (a.kind === "ours" || a.kind === "none");
}

/**
 * The Internet group shows what a restart runs (relayFor with the stored choice and the address's ?wisp= now): a link's
 * relay as own with its address, else the stored choice; pending while that is not the relay in use.
 */
export function relayRow(use: RelayUse, stored: RelayChoice, at: RelayAt): RelayRow {
	const next = relayFor({ ...at, choice: stored }).use;
	const pending = !sameUse(next, use);
	return next.kind === "own" && !next.typed ? { value: "own", text: next.url, pending } : { ...choiceRow(stored), pending };
}

/** The row of a stored choice, nothing pending (before the page read the relay). */
export function choiceRow(c: RelayChoice): RelayRow {
	return c.kind === "own" ? { value: "own", text: c.url, pending: false } : { value: "ours", text: "", pending: false };
}

/** The Internet panel's three cards: wasmdroid's relay, Your relay (the script's address) and Your server (any other). */
export type RelayCard = "ours" | "relay" | "server";
/** The card a row shows (an own address by ownRelayCard, as the route names it). */
export const cardOf = (row: RelayRow): RelayCard => (row.value === "ours" ? "ours" : ownRelayCard(row.text));

/** How status lines and logs name the relay at `url`: a typed relay by where it runs, any other by its address. */
export function relayLabel(use: RelayUse, url: string): string {
	if (use.kind !== "own" || !use.typed) return url;
	return use.loopback ? "your private relay on this computer" : "your private relay on a server";
}

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * `text` with a typed relay's address replaced by relayLabel's words, any case, in one pass: its URL, or its host or
 * host name with the port, path and query after it. A bare name that is a word of the label (so a second pass changes
 * nothing) or the page's own host (its downloads keep their addresses) is hidden only after ws:// or wss://.
 */
export function hideRelay(text: string, use: RelayUse, pageHost = ""): string {
	if (use.kind !== "own" || !use.typed) return text;
	const label = relayLabel(use, use.url);
	const names = [...new Set([use.host, parse(use.url)?.hostname ?? use.host])];
	const keep = [...label.split(" "), pageHost.toLowerCase(), parse(`http://${pageHost}`)?.hostname ?? ""];
	const bare = names.filter((n) => !keep.includes(n.toLowerCase()));
	const any = (l: string[]) => l.map(escape).join("|");
	const host = `wss?://(?:${any(names)})${bare.length ? `|${any(bare)}` : ""}`;
	return text.replace(new RegExp(`${escape(use.url)}|(?<![\\w.-])(?:${host})(?::\\d+)?(?:[/?#][^\\s'")]*)?(?![\\w-])`, "gi"), label);
}

/** The relay for window.android.facts: its kind, and for an own relay loopback-or-not and typed-or-link; never its URL or host. */
export function relayFact(use: RelayUse): Record<string, unknown> {
	return use.kind === "own" ? { kind: "own", loopback: use.loopback, typed: use.typed } : { kind: use.kind };
}

/** The relay line of a report. */
export function relayReport(use: RelayUse): string {
	if (use.kind === "ours") return "wasmdroid's";
	if (use.kind === "own") return `${use.typed ? "own" : "a link's"} (${use.loopback ? "this computer" : "a server"})`;
	return use.kind;
}

/** Whether the person's own relay (typed, or a link's for this visit) does not answer: no silent fallback, so the page says so. */
export function relayDown(use: RelayUse, net: "on" | "off" | null): boolean {
	return use.kind === "own" && net === "off";
}
