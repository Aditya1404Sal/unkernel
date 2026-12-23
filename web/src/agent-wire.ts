// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// An AI link's data channels: ctl (one JSON text a message), net (one Wisp packet a binary message) and file (install_app's
// file: its head, then its bytes). Each text is checked as adb-wire.ts checks a frame; a refused one ends the link as broken.

import type { AgentCode } from "./agent-error.ts";
import type { AgentTool } from "./android-agent.ts";
import type { AgentState } from "./android-ui.ts";
import { ANDROID_VERSIONS, type AndroidVersion } from "./android-versions.ts";
import { NAME_OK } from "./phone-names.ts";

/** The version; a program's ctl text and a binary part at most (bytes); a channel's max message size at least (a 64 KiB
 * Wisp packet and its head); the program's tick during a call (ms); the client's name at most (code points). */
export const WIRE_V = 1, CTL_MAX = 65536, PART_MAX = 65536, MESSAGE_MIN = 65541, TICK_MS = 50, WHO_MAX = 40;
/** install_app's file at most (4 GiB), and its name at most (UTF-8 bytes). */
export const FILE_MAX = 4 * 2 ** 30, FILE_NAME_MAX = 255;

/** A phone's state in list_phones; the program adds waiting and reconnecting from its own side of the link. */
export type ListState = "waiting" | "connecting" | "starting" | "ready" | "driving" | "paused" | "person_turn" | "stopped" | "saving" | "reconnecting";
export type ByeWhy = "off" | "stop" | "tab" | "lost" | "ended" | "left" | "old" | "broken";

/** The program's ctl messages. */
export type FromProgram =
	| { t: "hello"; v: number } | { t: "call"; call: number; tool: AgentTool; args: Record<string, unknown> } | { t: "cancel"; call: number }
	| { t: "close"; save: boolean } | { t: "tick" } | { t: "ping"; n: number } | { t: "pong"; n: number } | { t: "net-closed" } | { t: "bye"; why: ByeWhy };
/** The page's ctl messages; a result's `data` and an error's `data` are JSON objects, and an image's bytes follow as binary parts. */
export type FromPage =
	| { t: "phone"; v: number; name: string; android: AndroidVersion; lite: boolean; screen: { w: number; h: number; dpi: number }; opened: boolean }
	| { t: "state"; state: ListState; step?: string }
	| { t: "result"; call: number; ok: true; data: unknown; image?: { mime: "image/png" | "image/jpeg"; bytes: number } }
	| { t: "result"; call: number; ok: false; error: { code: AgentCode; text: string; data?: unknown } }
	| { t: "progress"; call: number; text: string } | { t: "ping"; n: number } | { t: "pong"; n: number }
	| { t: "net-open" } | { t: "net-close" } | { t: "closed"; saved: boolean } | { t: "left-open" } | { t: "bye"; why: ByeWhy };
/** The `file` channel's first message for an install_app call; its bytes follow as binary parts. */
export interface FileHead { t: "file"; call: number; name: string; size: number; sha256: string }

// Records keyed by the unions, so a tool or code added there must be added here.
const TOOL_KEYS: Readonly<Record<AgentTool, true>> = {
	screenshot: true, snapshot: true, tap: true, fill: true, type: true, press: true, swipe: true, scroll: true, wait_for: true, install_app: true,
	launch_app: true, stop_app: true, list_apps: true, open_url: true, logs: true, crashes: true, ask_person: true,
};
const CODE_KEYS: Readonly<Record<AgentCode, true>> = {
	link_bad: true, link_ended: true, link_lost: true, refused: true, no_path: true, site_unreachable: true, program_old: true,
	relay_not_running: true, relay_old: true, no_phone: true, name_taken: true, not_allowed: true, phone_busy: true, browser_full: true,
	open_failed: true, tab_waiting: true, paused_by_person: true, stopped_by_person: true, person_turn: true, not_found: true, ambiguous: true,
	not_actionable: true, stale_ref: true, password_field: true, bad_target: true, file_refused: true, install_failed: true, timeout: true,
};
const LIST_OF: Readonly<Record<AgentState, ListState>> = {
	off: "connecting", accepted: "ready", driving: "driving", paused: "paused", asking: "driving", person: "person_turn", stopped: "stopped", saving: "saving",
};
/** The page's tools a `call` may name, the error codes, list_phones' states and the reasons of a `bye`. */
export const AGENT_TOOLS: readonly AgentTool[] = Object.freeze(Object.keys(TOOL_KEYS) as AgentTool[]);
export const AGENT_CODES: readonly AgentCode[] = Object.freeze(Object.keys(CODE_KEYS) as AgentCode[]);
export const LIST_STATES: readonly ListState[] = Object.freeze(["waiting", "connecting", "starting", "ready", "driving", "paused", "person_turn", "stopped", "saving", "reconnecting"] as const);
export const BYE_WHYS: readonly ByeWhy[] = Object.freeze(["off", "stop", "tab", "lost", "ended", "left", "old", "broken"] as const);

const TOOLS = new Set<string>(AGENT_TOOLS), CODES = new Set<string>(AGENT_CODES), STATES = new Set<string>(LIST_STATES), WHYS = new Set<string>(BYE_WHYS);
const ANDROID = new Set<string>(ANDROID_VERSIONS), MIMES = new Set<string>(["image/png", "image/jpeg"]);
const SHA256_RE = /^[0-9a-f]{64}$/;
const NOT_A_FILE_NAME = /[\p{Cc}/\\]/u;
const enc = new TextEncoder();

/** A message the wire refuses: not JSON, an unknown type, a missing field, a wrong type, or over its limit. */
export class AgentWireError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "AgentWireError";
	}
}

// Messages name the field, never a value: the values are the other side's.
function fault(message: string): never {
	throw new AgentWireError(message);
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
// More than max UTF-8 bytes; a UTF-16 unit is 1 to 3 of them.
const over = (s: string, max: number) => s.length > max || (s.length * 3 > max && enc.encode(s).length > max);

function parse(text: unknown, max: number): Obj {
	if (typeof text !== "string") fault("a message that is not text");
	if (over(text, max)) fault(`a message over ${max} bytes`);
	let v: unknown;
	try {
		v = JSON.parse(text);
	} catch {
		fault("a message that is not JSON");
	}
	return isObj(v) ? v : fault("a message that is not a JSON object");
}

function num(m: Obj, k: string, min: number, max = Number.MAX_SAFE_INTEGER): number {
	const v = m[k];
	return typeof v === "number" && Number.isSafeInteger(v) && v >= min && v <= max ? v : fault(`${k} is not a whole number from ${min} to ${max}`);
}
const id = (m: Obj) => num(m, "call", 1);
const bool = (m: Obj, k: string): boolean => (typeof m[k] === "boolean" ? (m[k] as boolean) : fault(`${k} is not true or false`));
const str = (m: Obj, k: string): string => (typeof m[k] === "string" ? (m[k] as string) : fault(`${k} is not text`));
const obj = (m: Obj, k: string): Obj => (isObj(m[k]) ? (m[k] as Obj) : fault(`${k} is not an object`));
function oneOf<T extends string>(m: Obj, k: string, values: ReadonlySet<string>): T {
	const v = m[k];
	return typeof v === "string" && values.has(v) ? (v as T) : fault(`${k} is not one of its values`);
}

function fromProgram(m: Obj): FromProgram {
	switch (m.t) {
		case "hello":
			return { t: "hello", v: num(m, "v", 1) };
		case "call":
			return { t: "call", call: id(m), tool: oneOf<AgentTool>(m, "tool", TOOLS), args: obj(m, "args") };
		case "cancel":
			return { t: "cancel", call: id(m) };
		case "close":
			return { t: "close", save: bool(m, "save") };
		case "tick":
		case "net-closed":
			return { t: m.t };
		case "ping":
		case "pong":
			return { t: m.t, n: num(m, "n", 0) };
		case "bye":
			return { t: "bye", why: oneOf<ByeWhy>(m, "why", WHYS) };
		default:
			return fault("a message of an unknown type");
	}
}

function result(m: Obj): FromPage {
	const call = id(m);
	if (m.ok === true) {
		const data = obj(m, "data");
		if (m.image === undefined) return { t: "result", call, ok: true, data };
		const image = obj(m, "image");
		return { t: "result", call, ok: true, data, image: { mime: oneOf(image, "mime", MIMES), bytes: num(image, "bytes", 1) } };
	}
	if (m.ok !== false) fault("ok is not true or false");
	const e = obj(m, "error");
	const error: { code: AgentCode; text: string; data?: unknown } = { code: oneOf<AgentCode>(e, "code", CODES), text: str(e, "text") };
	if (e.data !== undefined) error.data = obj(e, "data");
	return { t: "result", call, ok: false, error };
}

function fromPage(m: Obj): FromPage {
	switch (m.t) {
		case "phone": {
			const v = num(m, "v", 1), name = str(m, "name");
			if (!NAME_OK.test(name)) fault("name breaks the phone name rule");
			const android = oneOf<AndroidVersion>(m, "android", ANDROID), lite = bool(m, "lite"), s = obj(m, "screen");
			return { t: "phone", v, name, android, lite, screen: { w: num(s, "w", 1), h: num(s, "h", 1), dpi: num(s, "dpi", 1) }, opened: bool(m, "opened") };
		}
		case "state": {
			const state = oneOf<ListState>(m, "state", STATES);
			return m.step === undefined ? { t: "state", state } : { t: "state", state, step: str(m, "step") };
		}
		case "result":
			return result(m);
		case "progress":
			return { t: "progress", call: id(m), text: str(m, "text") };
		case "ping":
		case "pong":
			return { t: m.t, n: num(m, "n", 0) };
		case "net-open":
		case "net-close":
		case "left-open":
			return { t: m.t };
		case "closed":
			return { t: "closed", saved: bool(m, "saved") };
		case "bye":
			return { t: "bye", why: oneOf<ByeWhy>(m, "why", WHYS) };
		default:
			return fault("a message of an unknown type");
	}
}

/** A program's ctl text, rebuilt from its own fields; throws AgentWireError on anything else, or on more than CTL_MAX bytes. */
export function decodeFromProgram(text: string): FromProgram {
	return fromProgram(parse(text, CTL_MAX));
}

/** A page's ctl text as the program reads it; no cap of its own, as the channel's max message size bounds it. */
export function decodeFromPage(text: string): FromPage {
	return fromPage(parse(text, Infinity));
}

/** The `file` channel's first text: a file's name (no folder, no control character), its size (1 to FILE_MAX) and SHA-256. */
export function decodeFileHead(text: string): FileHead {
	const m = parse(text, CTL_MAX);
	if (m.t !== "file") fault("a file channel's first message that is no file head");
	const call = id(m), name = str(m, "name");
	if (name === "" || over(name, FILE_NAME_MAX) || NOT_A_FILE_NAME.test(name)) fault("name is not a file's name");
	const size = num(m, "size", 1, FILE_MAX), sha256 = str(m, "sha256");
	if (!SHA256_RE.test(sha256)) fault("sha256 is not 64 lower-case hex digits");
	return { t: "file", call, name, size, sha256 };
}

/** The page's message as ctl text, rebuilt from its own fields in their order; throws AgentWireError as decodeFromPage would. */
export function encodeFromPage(m: FromPage): string {
	return JSON.stringify(fromPage(isObj(m) ? m : fault("a message that is not an object")));
}

/** list_phones' state of a phone whose session is in `s`; `starting`: its machine does not run yet. */
export function listStateOf(s: AgentState, starting: boolean): ListState {
	return starting ? "starting" : LIST_OF[s];
}

// Control characters (Cc) and the bidi controls, which could reorder the card's own text around the name.
const hidden = (cp: number) =>
	cp < 0x20 || (cp >= 0x7f && cp <= 0x9f) || cp === 0x061c || cp === 0x200e || cp === 0x200f || (cp >= 0x202a && cp <= 0x202e) || (cp >= 0x2066 && cp <= 0x2069);

/** The client's name for the accept card: control and bidi characters out, then cut at WHO_MAX code points, no trimming; null when nothing is left. */
export function whoOf(name: unknown): string | null {
	if (typeof name !== "string") return null;
	let who = "", n = 0;
	for (const c of name) {
		if (hidden(c.codePointAt(0)!)) continue;
		if (n === WHO_MAX) break;
		who += c;
		n++;
	}
	return who === "" ? null : who;
}
