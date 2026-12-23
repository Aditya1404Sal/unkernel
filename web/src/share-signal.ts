// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The page's side of a share's room (/share/<room>) and of an AI link's (/link/<room>): the room's messages, checked as
// it sends them; the socket, up at the room's first message, pinged every PING_MS, and back with back=1 and the side's
// own token after a drop; and the SDP rules: no network address in an SDP, and exactly one fingerprint, sha-256.

import { FP_RE, normFp, type SdpKind, type ShareSide } from "./share-key.ts";

/** A share's two ends (share-key.ts' ShareSide): "send" | "get". */
export type Side = ShareSide;
/** Why a share ended: the room's ends, the page's own for a room it cannot reach again, and a link this browser used. */
export type EndWhy =
	| "expired"
	| "cancelled"
	| "refused"
	| "stalled"
	| "too-long"
	| "broken"
	| "unverified"
	| "no-path"
	| "gone"
	| "taken"
	| "unreachable"
	| "used";
// expired: an AI link's room let an agent go that was not accepted in 10 minutes (a share's room never sends it).
type CancelWhy = "no-path" | "unverified" | "stalled" | "broken" | "expired";

/** Room → page, as the room sends them (`open` to send, `joined`'s token to get only). */
export type RoomMsg =
	| { t: "open"; token: string }
	| { t: "joined"; ice: RTCIceServer[]; token?: string }
	| { t: "rejoined"; ice?: RTCIceServer[] }
	| { t: "back" }
	| { t: "gone" }
	| { t: "commit"; c: string }
	| { t: "hello"; fp: string; mac: string; who?: string }
	| { t: "sdp"; kind: SdpKind; sdp: string; mac: string }
	| { t: "approved" }
	| { t: "cand"; c: unknown }
	| { t: "done" }
	| { t: "refuse"; why: string }
	| { t: "cancel"; why?: CancelWhy }
	| { t: "end"; why: EndWhy | "done" }
	| { t: "bye"; why: string }
	| { t: "pong" };

/** Page → room; `bye` and `free` are an AI link's (the page ends the link, or frees the agent seat). */
export type ClientMsg =
	| { t: "ping" }
	| { t: "commit"; c: string }
	| { t: "hello"; fp: string; mac: string }
	| { t: "sdp"; kind: SdpKind; sdp: string; mac: string }
	| { t: "approve" }
	| { t: "cand"; c: unknown }
	| { t: "progress"; n: number; all?: true }
	| { t: "done" }
	| { t: "refuse"; why: string }
	| { t: "cancel"; why?: CancelWhy }
	| { t: "bye"; why: string }
	| { t: "free" };

/** What roomLink hands on: the room's messages with the side's token taken out of `open` and `joined`. */
export type LinkMsg = Exclude<RoomMsg, { t: "open" } | { t: "joined" }> | { t: "open" } | { t: "joined"; ice: RTCIceServer[] };

/** One room socket (openSignal's or roomLink's). */
export interface Signal {
	send(m: ClientMsg): void;
	close(): void;
	/** The close code the socket (or, for roomLink, the link) ended with. */
	readonly closed: Promise<number>;
}

/** The part of a WebSocket the room's client uses (tests pass a fake). */
export interface RoomSocket {
	binaryType: BinaryType;
	onmessage: ((ev: MessageEvent) => unknown) | null;
	onclose: ((ev: CloseEvent) => unknown) | null;
	send(text: string): void;
	close(code?: number, reason?: string): void;
}

type Refusal = "gone" | "taken" | "unreachable";

/** A room socket closed before the room's first message: 4404 gone, 4409 taken, any other unreachable. */
export class SignalRefused extends Error {
	why: Refusal;
	constructor(why: Refusal) {
		super(`the share's room refused the connection: ${why}`);
		this.name = "SignalRefused";
		this.why = why;
	}
}

export const PING_MS = 30000,
	BACK_WAITS: readonly number[] = [1000, 2000, 4000, 8000, 16000];

/** The exact text the room's auto-response answers (`{"t":"pong"}`). */
const PING = '{"t":"ping"}';
const END_WHYS = new Set<string>([
	"expired", "cancelled", "refused", "stalled", "too-long", "broken", "unverified", "no-path", "gone", "taken", "unreachable", "done",
]);
const CANCEL_WHYS = new Set<string>(["no-path", "unverified", "stalled", "broken", "expired"]);
/** The messages with no field but `t`. */
type Bare = "back" | "gone" | "approved" | "done" | "pong";
const BARE = new Set<string>(["back", "gone", "approved", "done", "pong"] satisfies Bare[]);
const utf8 = new TextDecoder("utf-8", { fatal: true });

const isText = (v: unknown, max = Infinity): v is string => typeof v === "string" && v.length <= max;

// 22 base64url characters, checked without a regular expression (RegExp's statics would keep the token).
function isToken(v: unknown): v is string {
	if (typeof v !== "string" || v.length !== 22) return false;
	for (let i = 0; i < 22; i++) {
		const c = v.charCodeAt(i);
		const ok = (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 45 || c === 95;
		if (!ok) return false;
	}
	return true;
}

/** An array of ICE servers, each rebuilt from `urls` (a string or strings) and string `username`/`credential`. */
function iceOf(v: unknown): RTCIceServer[] | null {
	if (!Array.isArray(v)) return null;
	const out: RTCIceServer[] = [];
	for (const s of v) {
		if (s === null || typeof s !== "object") return null;
		const { urls, username, credential } = s as Record<string, unknown>;
		const list = typeof urls === "string" ? urls : Array.isArray(urls) && urls.every((u) => typeof u === "string") ? [...urls] : null;
		if (list === null) return null;
		const server: RTCIceServer = { urls: list };
		for (const [key, value] of [["username", username], ["credential", credential]] as const) {
			if (value === undefined) continue;
			if (!isText(value)) return null;
			server[key] = value;
		}
		out.push(server);
	}
	return out;
}

const noControl = (v: string) => v.replace(/\p{Cc}/gu, "");

/**
 * One room message, rebuilt from its own fields after its shape is checked, or null. The other side's words lose their
 * control characters: `refuse.why` cut to 300, a link agent's `hello.who` at most 256, `bye.why` cut to 64.
 */
export function parseRoomMsg(text: string): RoomMsg | null {
	let v: unknown;
	try {
		v = JSON.parse(text);
	} catch {
		return null;
	}
	if (v === null || typeof v !== "object" || Array.isArray(v)) return null;
	const m = v as Record<string, unknown>;
	switch (m.t) {
		case "open":
			return isToken(m.token) ? { t: "open", token: m.token } : null;
		case "joined": {
			const ice = iceOf(m.ice);
			if (!ice) return null;
			if (m.token === undefined) return { t: "joined", ice };
			return isToken(m.token) ? { t: "joined", ice, token: m.token } : null;
		}
		case "rejoined": {
			if (m.ice === undefined) return { t: "rejoined" };
			const ice = iceOf(m.ice);
			return ice ? { t: "rejoined", ice } : null;
		}
		case "commit":
			return isText(m.c, 128) ? { t: "commit", c: m.c } : null;
		case "hello": {
			if (!isText(m.fp) || !FP_RE.test(m.fp) || !isText(m.mac)) return null;
			if (m.who === undefined) return { t: "hello", fp: m.fp, mac: m.mac };
			return isText(m.who, 256) ? { t: "hello", fp: m.fp, mac: m.mac, who: noControl(m.who) } : null;
		}
		case "sdp":
			return (m.kind === "offer" || m.kind === "answer") && isText(m.sdp) && isText(m.mac) ? { t: "sdp", kind: m.kind, sdp: m.sdp, mac: m.mac } : null;
		case "cand":
			return "c" in m ? { t: "cand", c: m.c } : null;
		case "refuse":
			return isText(m.why) ? { t: "refuse", why: noControl(m.why).slice(0, 300) } : null;
		case "bye":
			return isText(m.why) ? { t: "bye", why: noControl(m.why).slice(0, 64) } : null;
		case "cancel":
			if (m.why === undefined) return { t: "cancel" };
			return isText(m.why) && CANCEL_WHYS.has(m.why) ? { t: "cancel", why: m.why as CancelWhy } : null;
		case "end":
			return isText(m.why) && END_WHYS.has(m.why) ? { t: "end", why: m.why as EndWhy | "done" } : null;
		default:
			return isText(m.t) && BARE.has(m.t) ? { t: m.t as Bare } : null;
	}
}

const roomUrl = (page: URL, path: string, room: string, side: string, token?: string) => {
	const url = `${page.protocol === "https:" ? "wss:" : "ws:"}//${page.host}/${path}/${encodeURIComponent(room)}?side=${side}`;
	return token === undefined ? url : `${url}&back=1&token=${encodeURIComponent(token)}`;
};

/** The room's socket URL: `ws:` or `wss:` as the page, `/share/<room>?side=<side>`, with a token `&back=1&token=<token>`. */
export function shareUrl(page: URL, room: string, side: Side, token?: string): string {
	return roomUrl(page, "share", room, side, token);
}

/** An AI link's room for its page: `/link/<room>?side=page` on the page's host, with a token `&back=1&token=<token>`. */
export function linkUrl(page: URL, room: string, token?: string): string {
	return roomUrl(page, "link", room, "page", token);
}

/**
 * The SDP with no network address: no `a=candidate` or `a=end-of-candidates` line, every `c=` line
 * `c=IN IP4 0.0.0.0` and every `m=` line's port 9 (a port of 0, a rejected section, stays 0). Each line keeps its ending.
 */
export function sdpWithoutAddresses(sdp: string): string {
	const parts = sdp.split(/(\r\n|\r|\n)/);
	let out = "";
	for (let i = 0; i < parts.length; i += 2) {
		const line = parts[i]!, end = parts[i + 1] ?? "";
		if (line.startsWith("a=candidate") || line.startsWith("a=end-of-candidates")) continue;
		if (line.startsWith("c=")) out += "c=IN IP4 0.0.0.0" + end;
		else if (line.startsWith("m=")) out += line.replace(/^(m=\S+ )(\d+)/, (all, head: string, port: string) => (/^0+$/.test(port) ? all : head + "9")) + end;
		else out += line + end;
	}
	return out;
}

/**
 * The SDP's certificate fingerprint (normFp'd) when every `a=fingerprint:` line, session and media level, is sha-256
 * with one same value; null for none, for any other hash on any line, or for two values.
 */
export function sdpFingerprint(sdp: string): string | null {
	let fp: string | null = null;
	for (const line of sdp.split(/\r\n|\r|\n/)) {
		if (!line.toLowerCase().startsWith("a=fingerprint:")) continue;
		const m = /^(\S+)[ \t]+(\S+)[ \t]*$/.exec(line.slice("a=fingerprint:".length));
		if (!m || m[1]!.toLowerCase() !== "sha-256") return null;
		const v = normFp(m[2]!);
		if (!FP_RE.test(v) || (fp !== null && v !== fp)) return null;
		fp = v;
	}
	return fp;
}

function say(ws: RoomSocket, text: string): void {
	try {
		ws.send(text);
	} catch {}
}

function shut(ws: RoomSocket, code: number, reason?: string): void {
	try {
		ws.close(code, reason);
	} catch {}
}

const refusal = (code: number): Refusal => (code === 4404 ? "gone" : code === 4409 ? "taken" : "unreachable");

function textOf(data: unknown): string | null {
	if (typeof data === "string") return data;
	if (!(data instanceof ArrayBuffer)) return null;
	try {
		return utf8.decode(data);
	} catch {
		return null;
	}
}

/** Makes one room socket: binary frames read as UTF-8, each message parsed (an unparsable one is `end broken`). */
function dial(url: string, make: (url: string) => RoomSocket, heard: (m: RoomMsg) => void, lost: (code: number) => void): RoomSocket {
	const ws = make(url);
	ws.binaryType = "arraybuffer";
	ws.onmessage = (e) => {
		const text = textOf(e.data);
		heard((text === null ? null : parseRoomMsg(text)) ?? { t: "end", why: "broken" });
	};
	ws.onclose = (e) => lost(e.code);
	return ws;
}

const browserSocket = (url: string): RoomSocket => new WebSocket(url);

/**
 * One socket to the room, given once the room's first message (`open`, `joined` or `rejoined`) has come, which also
 * goes to `on`: the room accepts, then closes a refused one 4404 or 4409. A close before it rejects SignalRefused.
 */
export function openSignal(url: string, on: (m: RoomMsg) => void, make: (url: string) => RoomSocket = browserSocket): Promise<Signal> {
	return new Promise((resolve, reject) => {
		let ws: RoomSocket | null = null;
		let first = true;
		let ended!: (code: number) => void;
		const closed = new Promise<number>((r) => (ended = r));
		const signal: Signal = {
			send: (m) => ws && say(ws, JSON.stringify(m)),
			close: () => ws && shut(ws, 1000),
			closed,
		};
		const heard = (m: RoomMsg) => {
			if (first) resolve(signal);
			first = false;
			on(m);
		};
		const lost = (code: number) => {
			ended(code);
			if (first) reject(new SignalRefused(refusal(code)));
			first = false;
		};
		try {
			ws = dial(url, make, heard, lost);
		} catch {
			reject(new SignalRefused("unreachable"));
		}
	});
}

/** roomLink's clock: the page's timers (node:test's mock timers in tests). */
export type LinkTimers<H> = { setTimer(f: () => void, ms: number): H; clearTimer(h: H): void };

/**
 * The page's link to its side of a room: openSignal, plus the side's token taken out of `open` (send) or `joined`
 * (get) and kept here only; `{"t":"ping"}` every PING_MS, and a ping still without its pong at the next one (no pong
 * in 2 × PING_MS) or a socket with no first message in 2 × PING_MS closes that socket 4001; an unexpected close (not
 * by close(), not after an `end`) comes back with back=1 and the token after BACK_WAITS. Meanwhile control messages
 * wait and go after `rejoined`, `sdp` and `cand` are dropped (a fresh offer follows). A 4404 or 4409 on the way back
 * gives `end` gone or taken, five failed tries `end` unreachable. The first connect's refusal rejects SignalRefused.
 * `url` gives the socket's URL with or without a comeback's token (shareUrl's by default; an AI link's: linkUrl).
 */
export function roomLink<H>(
	page: URL,
	room: string,
	side: Side,
	on: (m: LinkMsg) => void,
	o: LinkTimers<H> & { make?: (url: string) => RoomSocket; url?: (token?: string) => string },
): Promise<Signal> {
	const make = o.make ?? browserSocket;
	const urlOf = o.url ?? ((token?: string) => shareUrl(page, room, side, token));
	let token: string | null = null;
	let ws: RoomSocket | null = null; // the socket being tried, or the one the link is up on
	let up = false;
	let over = false;
	let tries = 0; // failed tries since the last drop
	let answered = true; // the last ping has had its pong
	let timer: { h: H } | null = null; // one at a time: a socket's first-message deadline, the ping, or the next try
	const queue: ClientMsg[] = [];
	let first: { resolve(s: Signal): void; reject(e: SignalRefused): void } | null = null;
	let ended!: (code: number) => void;
	const closed = new Promise<number>((r) => (ended = r));

	const disarm = () => {
		if (timer) o.clearTimer(timer.h);
		timer = null;
	};
	const arm = (ms: number, f: () => void) => {
		disarm();
		const t: { h: H } = {
			h: o.setTimer(() => {
				if (timer !== t) return;
				timer = null;
				f();
			}, ms),
		};
		timer = t;
	};

	// The link is over: no ping, no try, nothing more sent.
	const finish = (code: number) => {
		over = true;
		disarm();
		queue.length = 0;
		const s = ws;
		ws = null;
		up = false;
		if (s) shut(s, 1000);
		ended(code);
	};

	const signal: Signal = {
		send(m) {
			if (over) return;
			if (up && ws) return say(ws, JSON.stringify(m));
			if (m.t !== "sdp" && m.t !== "cand" && m.t !== "ping") queue.push(m);
		},
		close() {
			if (!over) finish(1000);
		},
		closed,
	};

	const ping = () => {
		if (!answered) return drop(4001);
		answered = false;
		if (ws) say(ws, PING);
		arm(PING_MS, ping);
	};

	// The current socket is lost (its close, no pong, no first message): try again, or end.
	const lost = (code: number) => {
		const wasUp = up;
		ws = null;
		up = false;
		disarm();
		if (first) {
			const f = first;
			first = null;
			finish(code);
			return f.reject(new SignalRefused(refusal(code)));
		}
		if (!wasUp) {
			if (code === 4404 || code === 4409) return giveUp(refusal(code), code);
			if (++tries >= BACK_WAITS.length) return giveUp("unreachable", code);
		}
		if (token === null) return giveUp("unreachable", code);
		const back = token;
		arm(BACK_WAITS[tries]!, () => connect(urlOf(back)));
	};
	const drop = (code: number) => {
		const s = ws;
		ws = null;
		if (s) shut(s, code);
		lost(code);
	};
	const giveUp = (why: Refusal, code: number) => {
		finish(code);
		on({ t: "end", why });
	};

	const heard = (m: RoomMsg) => {
		if (!up) {
			up = true;
			tries = 0;
			answered = true;
			arm(PING_MS, ping);
			if (first) first.resolve(signal);
			first = null;
			const ws0 = ws!;
			for (const q of queue.splice(0)) say(ws0, JSON.stringify(q));
		}
		if (m.t === "pong") {
			answered = true;
			return;
		}
		let out: LinkMsg = m;
		if (m.t === "open" || m.t === "joined") {
			const mine = side === "send" ? m.t === "open" : m.t === "joined";
			if (mine && token === null && m.token !== undefined) token = m.token;
			out = m.t === "open" ? { t: "open" } : { t: "joined", ice: m.ice };
		}
		if (m.t === "end") finish(1000);
		on(out);
	};

	const connect = (url: string) => {
		let s: RoomSocket | null = null;
		try {
			s = dial(
				url,
				make,
				(m) => s === ws && !over && heard(m),
				(code) => s === ws && !over && lost(code),
			);
		} catch {
			return lost(1006);
		}
		ws = s;
		arm(2 * PING_MS, () => drop(4001));
	};

	return new Promise((resolve, reject) => {
		first = { resolve, reject };
		connect(urlOf());
	});
}
