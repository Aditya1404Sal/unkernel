// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// A tab the relay on this computer opened for an AI agent (agent=1): its secret and open id from the first script, its
// check-in on the relay's /agent/, its phone claimed before the human check or refused, and the texts it shows.

import { pageClock, type AgentClock } from "./agent-clock.ts";
import { AgentError, type AgentCode } from "./agent-error.ts";
import { ANDROID_VERSIONS, type AndroidVersion } from "./android-versions.ts";
import { NAME_OK } from "./phone-names.ts";
import type { PhoneKey } from "./saved-phones.ts";
import { FP_RE, LINK_NAMES, SECRET_RE, shareKeys } from "./share-key.ts";

export const AGENT_PROTOCOL = "wasmdroid-agent.1", AGENT_PATH = "/agent/";
/** The function android.html's first script defines on an agent tab: it gives `<secret>&<open id>` once and deletes itself. */
export const AGENT_TAKE = "__wasmdroidTakeAgent";
/** sessionStorage: the first script's hop only (the next load takes and removes it). */
export const AGENT_OPEN_KEY = "wasmdroid.agent-open";
/** The check-in's version; an open id lives this long at the relay; a message's most bytes. */
export const OPEN_V = 1, OPEN_ID_LIFE_MS = 120_000, OPEN_MAX = 65536;
/** The screen sizes an open names, by their short side. */
export const OPEN_SCREENS = ["1440", "1080", "720", "480"] as const;
export type OpenScreen = (typeof OPEN_SCREENS)[number];
/** Why the relay answers an open busy (the page's own refusals are all but expired). */
export const BUSY_WHYS = ["browser_full", "name_taken", "expired", "phone_busy", "bad_target"] as const;
export type RefuseWhy = "name_taken" | "browser_full" | "phone_busy" | "bad_target";
const REFUSE_WHYS: readonly AgentCode[] = ["name_taken", "browser_full", "phone_busy", "bad_target"];

/** The relay's facts of the phone the program asked for; name "": the page makes one up; fp: the program's certificate. */
export interface OpenFacts { name: string; fresh: boolean; android: AndroidVersion; lite: boolean; screen: OpenScreen; fp: string }
export type ToTab = ({ t: "opened" } & OpenFacts) | { t: "busy"; why: "expired" };
export type FromTab = { t: "open"; v: number; id: string; room: string } | { t: "claimed"; name: string; continued: boolean } | { t: "refused"; why: (typeof BUSY_WHYS)[number] };

/** What an agent tab says to the person (the owner's words, 2026-12-23). */
export const OPEN_TEXT = {
	expired: "This link from the AI has expired.",
	unreachable: "This tab could not reach the AI's program on this computer. You can close this tab.",
	reloaded: "This tab was opened by the AI. Its link ended with the reload.",
	refused: "The AI asked for a phone this browser cannot give it. You can close this tab.",
	closed: "The AI closed this phone. You can close this tab.",
	left: (name: string) => `The AI left. This phone is saved as ${name}.`,
	leftUnsaved: "The AI left. This phone could not be saved.",
	allow: "Press Allow in Chrome's question.",
	human: "Finish the human check below.",
	yours: "This tab is the AI's phone. Open yours in another tab.",
	notContinued: "The AI's phone could not continue here. Its save stays in this browser.",
} as const;

/** The agent's mark for a save of phone `key` (phone.json's `by`): only the phone the agent tab claimed (`run`), never a person's. */
export const agentMark = (key: PhoneKey, run: { key: PhoneKey } | null): { by?: "agent" } =>
	run && run.key.v === key.v && run.key.id === key.id ? { by: "agent" } : {};

/** The check-in failed: the relay answered busy (or nothing in time), or its socket closed or spoke out of turn. */
export class OpenFailed extends Error {
	readonly why: "expired" | "unreachable" | "broken";
	constructor(why: "expired" | "unreachable" | "broken") {
		super(`the relay's check-in: ${why}`);
		this.name = "OpenFailed";
		this.why = why;
	}
}

/** `v`, after an empty match: RegExp's legacy statics then keep no secret a match just saw. */
function forget<T>(v: T): T {
	/^/.exec("");
	return v;
}

/** The secret and open id android.html's first script kept (`g[AGENT_TAKE]()`, once), or null. */
export function takeAgentOpen(g: object): { secret: string; open: string } | null {
	try {
		const take = (g as Record<string, unknown>)[AGENT_TAKE];
		const v: unknown = typeof take === "function" ? take() : null;
		if (typeof v !== "string") return null;
		const [secret = "", open = "", ...rest] = v.split("&");
		return forget(rest.length === 0 && SECRET_RE.test(secret) && SECRET_RE.test(open)) ? { secret, open } : null;
	} catch {
		return null;
	}
}

/** The port of the relay on this computer, as the relay writes the tab's ?wisp= (ws://127.0.0.1:<port>/); else null. */
export function agentPortOf(wisp: string | null): number | null {
	const m = /^ws:\/\/127\.0\.0\.1:(\d{1,5})\/$/.exec(wisp ?? "");
	const port = m ? Number(m[1]) : 0;
	return port >= 1 && port <= 65535 ? port : null;
}

const fail = (why: string): never => {
	throw new TypeError(`not a check-in message: ${why}`);
};
const parse = (text: unknown): Record<string, unknown> => {
	if (typeof text !== "string" || text.length > OPEN_MAX) return fail("no text, or too long");
	let m: unknown;
	try {
		m = JSON.parse(text);
	} catch {
		return fail("no JSON");
	}
	return typeof m === "object" && m !== null && !Array.isArray(m) ? (m as Record<string, unknown>) : fail("no object");
};
const bool = (m: Record<string, unknown>, k: string): boolean => (typeof m[k] === "boolean" ? (m[k] as boolean) : fail(k));
const oneOf = <T extends string>(m: Record<string, unknown>, k: string, of: readonly T[]): T => (of.includes(m[k] as T) ? (m[k] as T) : fail(k));
const textOf = (m: Record<string, unknown>, k: string, ok: (s: string) => boolean): string =>
	typeof m[k] === "string" && forget(ok(m[k] as string)) ? (m[k] as string) : fail(k);

/** The relay's message to the tab, rebuilt from its own fields; throws on anything else. */
export function decodeToTab(text: string): ToTab {
	const m = parse(text);
	if (m.t === "busy") return { t: "busy", why: oneOf(m, "why", ["expired"] as const) };
	if (m.t !== "opened") return fail("type");
	const name = textOf(m, "name", (s) => s === "" || (NAME_OK.test(s) && s.trim() === s));
	const fresh = bool(m, "fresh"), android = oneOf(m, "android", ANDROID_VERSIONS), lite = bool(m, "lite");
	const screen = oneOf(m, "screen", OPEN_SCREENS), fp = textOf(m, "fp", (s) => FP_RE.test(s));
	if (lite && android !== "17") return fail("lite is for Android 17");
	return { t: "opened", name, fresh, android, lite, screen, fp };
}

/** The tab's message to the relay as its text; throws on one the relay refuses. */
export function encodeFromTab(m: FromTab): string {
	const x = (typeof m === "object" && m !== null ? m : {}) as Record<string, unknown>;
	switch (x.t) {
		case "open":
			if (x.v !== OPEN_V) fail("v");
			return JSON.stringify({ t: "open", v: OPEN_V, id: textOf(x, "id", (s) => SECRET_RE.test(s)), room: textOf(x, "room", (s) => /^[0-9a-f]{32}$/.test(s)) });
		case "claimed":
			return JSON.stringify({ t: "claimed", name: textOf(x, "name", (s) => NAME_OK.test(s)), continued: bool(x, "continued") });
		case "refused":
			return JSON.stringify({ t: "refused", why: oneOf(x, "why", BUSY_WHYS) });
	}
	return fail("type");
}

/** The check-in on the relay's /agent/: open (the room, never the secret), opened or OpenFailed, then claimed or refused once. */
// `note` says what to press while Chrome asks about the local network, and null once the socket opened.
export function agentOpen(o: { port: number; open: string; room: string; WebSocket?: typeof WebSocket; clock?: AgentClock; note?: (text: string | null) => void }): {
	opened: Promise<OpenFacts>; claimed(name: string, continued: boolean): void; refused(why: RefuseWhy): void;
} {
	const WS = o.WebSocket ?? WebSocket, clock = o.clock ?? pageClock, note = o.note ?? (() => {});
	const ws = new WS(`ws://127.0.0.1:${o.port}${AGENT_PATH}`, AGENT_PROTOCOL);
	const timer = new AbortController();
	let settled = false, facts: OpenFacts | null = null, answered = false, noted = true;
	const quiet = () => {
		if (noted) note(null);
		noted = false;
	};
	const close = () => {
		try {
			ws.close();
		} catch {}
	};
	const opened = new Promise<OpenFacts>((resolve, reject) => {
		const end = (why: OpenFailed["why"]) => {
			if (settled) return;
			settled = true;
			quiet();
			timer.abort();
			close();
			reject(new OpenFailed(why));
		};
		note(OPEN_TEXT.allow);
		ws.onopen = () => {
			quiet();
			try {
				ws.send(encodeFromTab({ t: "open", v: OPEN_V, id: o.open, room: o.room }));
			} catch {
				end("broken");
			}
		};
		ws.onmessage = (ev: MessageEvent) => {
			if (settled) return;
			let m: ToTab;
			try {
				m = decodeToTab(ev.data as string);
			} catch {
				return end("broken");
			}
			if (m.t === "busy") return end("expired");
			settled = true;
			timer.abort();
			const { t: _t, ...f } = m;
			facts = f;
			resolve(f);
		};
		ws.onclose = () => end("unreachable");
		clock.sleep(OPEN_ID_LIFE_MS, timer.signal).then(() => end("expired"), () => {});
	});
	const answer = (m: FromTab) => {
		if (!facts || answered) return;
		answered = true;
		try {
			ws.send(encodeFromTab(m));
		} catch {}
		close();
	};
	return { opened, claimed: (name, continued) => answer({ t: "claimed", name, continued }), refused: (why) => answer({ t: "refused", why }) };
}

/** A refused save of an agent tab's phone is tried again this often, until this long after the first try (in close_phone's 55 s). */
export const SAVE_AGAIN_MS = 1_000, SAVE_TRIES_MS = 40_000;

/** `save` (the Save path's outcome) tried again while it answers "refused" (a refusal soon after boot clears by itself); true when saved. */
export async function saveAgain(save: () => Promise<string>, clock: AgentClock = pageClock): Promise<boolean> {
	const t0 = clock.now();
	for (;;) {
		const r = await save();
		if (r !== "refused" || clock.now() - t0 >= SAVE_TRIES_MS) return r === "saved";
		await clock.sleep(SAVE_AGAIN_MS);
	}
}

/** An agent tab's start before its human check: the check-in, `claim`, then claimed; a refusal closes the tab (`close`). */
// Null when nothing starts (`stop` says why); an error other than the four refusals refuses phone_busy and is thrown on.
export async function openTab(o: {
	took: { secret: string; open: string } | null; wisp: string | null;
	claim: (f: OpenFacts) => Promise<{ name: string; continued: boolean }>; stop: (text: string) => void; close: () => void;
	note?: (text: string | null) => void; WebSocket?: typeof WebSocket; clock?: AgentClock;
}): Promise<{ facts: OpenFacts; secret: string; name: string; continued: boolean } | null> {
	if (!o.took) return (o.stop(OPEN_TEXT.reloaded), null);
	const port = agentPortOf(o.wisp);
	if (port === null) return (o.stop(OPEN_TEXT.expired), null);
	const { room } = await shareKeys(o.took.secret, LINK_NAMES);
	const c = agentOpen({ port, open: o.took.open, room, ...(o.WebSocket ? { WebSocket: o.WebSocket } : {}), ...(o.clock ? { clock: o.clock } : {}), ...(o.note ? { note: o.note } : {}) });
	let facts: OpenFacts;
	try {
		facts = await c.opened;
	} catch (e) {
		return (o.stop(e instanceof OpenFailed && e.why === "unreachable" ? OPEN_TEXT.unreachable : OPEN_TEXT.expired), null);
	}
	let got: { name: string; continued: boolean };
	try {
		got = await o.claim(facts);
	} catch (e) {
		const known = e instanceof AgentError && REFUSE_WHYS.includes(e.code);
		c.refused(known ? (e.code as RefuseWhy) : "phone_busy");
		o.close();
		if (!known) throw e;
		return (o.stop(OPEN_TEXT.refused), null);
	}
	c.claimed(got.name, got.continued);
	return { facts, secret: o.took.secret, ...got };
}
