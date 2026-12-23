// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for an AI link's data channels (src/agent-wire.ts) against agent-wire.json, which the agent's program
// tests against too: each message of both directions and each file head decoded or refused, the sizes, the page's
// encoder, whoOf and listStateOf.
//
//   node --test web/test/agent-wire.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { AgentState } from "../src/android-ui.ts";
import { ANDROID_VERSIONS } from "../src/android-versions.ts";
import { NAME_OK } from "../src/phone-names.ts";
import {
	AGENT_CODES, AGENT_TOOLS, AgentWireError, BYE_WHYS, CTL_MAX, FILE_MAX, FILE_NAME_MAX, LIST_STATES, MESSAGE_MIN, PART_MAX, TICK_MS, WHO_MAX, WIRE_V,
	decodeFileHead, decodeFromPage, decodeFromProgram, encodeFromPage, listStateOf, whoOf, type FromPage,
} from "../src/agent-wire.ts";

type Row = { note: string; text: string } & ({ ok: Record<string, unknown> } | { refused: true });
type Dir = "fromProgram" | "fromPage" | "fileHead";
type Long = { dir: Dir; note: string; head: string; fill: string; count: number; tail: string; bytes: number; ok?: true; refused?: true };
interface Fixture {
	about: string;
	limits: Record<string, number>;
	rules: { phoneName: string; sha256: string };
	enums: { tools: string[]; codes: string[]; listStates: string[]; byeWhys: string[]; android: string[] };
	fromProgram: Row[];
	fromPage: Row[];
	fileHead: Row[];
	long: Long[];
	who: { name: unknown; who: string | null }[];
	errors: Row[];
}
const F = JSON.parse(readFileSync(new URL("./agent-wire.json", import.meta.url), "utf8")) as Fixture;
const DECODE: Record<Dir, (text: string) => unknown> = { fromProgram: decodeFromProgram, fromPage: decodeFromPage, fileHead: decodeFileHead };
const STATES: readonly AgentState[] = ["off", "accepted", "driving", "paused", "asking", "person", "stopped", "saving"];

const refused = (f: () => unknown, note: string) => assert.throws(f, AgentWireError, note);
const sorted = (a: Iterable<string>) => [...a].sort();

test("wire: every fixture message decodes or is refused as the fixture says", () => {
	assert.deepEqual(F.limits, { WIRE_V, CTL_MAX, PART_MAX, MESSAGE_MIN, TICK_MS, WHO_MAX, FILE_MAX, FILE_NAME_MAX });
	assert.equal(F.rules.phoneName, NAME_OK.source);
	assert.deepEqual(F.enums, { tools: [...AGENT_TOOLS], codes: [...AGENT_CODES], listStates: [...LIST_STATES], byeWhys: [...BYE_WHYS], android: [...ANDROID_VERSIONS] });
	for (const dir of ["fromProgram", "fromPage", "fileHead"] as const)
		for (const row of dir === "fromPage" ? [...F.fromPage, ...F.errors] : F[dir]) {
			if ("ok" in row) assert.deepEqual(DECODE[dir](row.text), row.ok, `${dir}: ${row.note}`);
			else refused(() => DECODE[dir](row.text), `${dir}: ${row.note}`);
		}
	// The page sends only what the program takes, rebuilt, and refuses to send the rest.
	for (const row of [...F.fromPage, ...F.errors]) {
		let m: unknown;
		try {
			m = JSON.parse(row.text);
		} catch {
			continue;
		}
		if ("ok" in row) assert.deepEqual(JSON.parse(encodeFromPage(m as FromPage)), row.ok, `encode: ${row.note}`);
		else refused(() => encodeFromPage(m as FromPage), `encode: ${row.note}`);
	}
	for (const r of F.long) {
		const text = r.head + r.fill.repeat(r.count) + r.tail;
		assert.equal(Buffer.byteLength(text), r.bytes, r.note);
		if (r.ok) assert.doesNotThrow(() => DECODE[r.dir](text), r.note);
		else refused(() => DECODE[r.dir](text), r.note);
	}
	// Every message of both directions is in the fixture good at least once, and every code has one error result.
	const good = (rows: Row[]) => sorted(new Set(rows.flatMap((r) => ("ok" in r ? [String(r.ok.t)] : []))));
	assert.deepEqual(good(F.fromProgram), ["bye", "call", "cancel", "close", "hello", "net-closed", "ping", "pong", "tick"]);
	assert.deepEqual(good(F.fromPage), ["bye", "closed", "left-open", "net-close", "net-open", "phone", "ping", "pong", "progress", "result", "state"]);
	assert.deepEqual(good(F.fileHead), ["file"]);
	const codes = F.errors.map((r) => ("ok" in r ? (r.ok.error as { code: string }).code : ""));
	assert.deepEqual(sorted(codes), sorted(AGENT_CODES));
	assert.equal(new Set(codes).size, AGENT_CODES.length);
	assert.deepEqual(sorted(BYE_WHYS), sorted(F.fromProgram.flatMap((r) => ("ok" in r && r.ok.t === "bye" ? [String(r.ok.why)] : []))));
});

test("wire: an unknown message type is an error, an unknown field is dropped", () => {
	for (const text of ['{"t":"reboot"}', '{"t":"TICK"}', '{"T":"tick"}', '{"t":"phone"}', '{"t":"file"}', "{}", '{"t":"toString"}', '{"t":"__proto__"}'])
		refused(() => decodeFromProgram(text), text);
	for (const text of ['{"t":"tick"}', '{"t":"hello","v":1}', '{"t":"constructor"}']) refused(() => decodeFromPage(text), text);
	refused(() => decodeFileHead('{"t":"call","call":3,"tool":"install_app","args":{}}'), "a call on file");
	refused(() => encodeFromPage({ t: "reboot" } as unknown as FromPage), "encode reboot");
	refused(() => encodeFromPage(null as unknown as FromPage), "encode null");
	refused(() => decodeFromProgram(new ArrayBuffer(4) as unknown as string), "a binary message on ctl");
	// The error names the field, never a value of the other side's.
	assert.throws(() => decodeFromProgram('{"t":"call","call":1,"tool":"rm -rf my-files","args":{}}'), (e: Error) => !e.message.includes("my-files"));
	assert.throws(() => decodeFromProgram('{"t":"my-files"}'), (e: Error) => !e.message.includes("my-files"));

	assert.deepEqual(decodeFromProgram('{"t":"tick","n":1,"__proto__":{"x":1}}'), { t: "tick" });
	assert.deepEqual(decodeFromProgram('{"t":"close","save":true,"saved":false}'), { t: "close", save: true });
	assert.deepEqual(decodeFromPage('{"t":"net-open","why":"x"}'), { t: "net-open" });
	assert.deepEqual(decodeFileHead(`{"t":"file","call":3,"name":"a.apk","size":9,"sha256":"${"0".repeat(64)}","path":"/x"}`), { t: "file", call: 3, name: "a.apk", size: 9, sha256: "0".repeat(64) });
	// The page's encoder rebuilds in its own order and leaves out what it does not know.
	assert.equal(encodeFromPage({ t: "pong", n: 1, extra: 2 } as FromPage), '{"t":"pong","n":1}');
	assert.equal(
		encodeFromPage({ opened: false, screen: { dpi: 213, h: 854, w: 480, x: 1 }, lite: true, android: "17", name: "shopping", v: 1, t: "phone" } as FromPage),
		'{"t":"phone","v":1,"name":"shopping","android":"17","lite":true,"screen":{"w":480,"h":854,"dpi":213},"opened":false}',
	);
	assert.equal(encodeFromPage({ t: "state", state: "ready", step: undefined }), '{"t":"state","state":"ready"}');
	assert.equal(encodeFromPage({ t: "result", call: 2, ok: false, error: { code: "timeout", text: "t", data: undefined } }), '{"t":"result","call":2,"ok":false,"error":{"code":"timeout","text":"t"}}');
});

test("wire: a ctl text over 64 KiB, a call id of 0 or 1.5, and a tool outside AgentTool are refused", () => {
	const call = (text: string) => `{"t":"call","call":1,"tool":"type","args":{"text":"${text}"}}`;
	const room = CTL_MAX - Buffer.byteLength(call(""));
	assert.equal(decodeFromProgram(call("a".repeat(room))).t, "call");
	refused(() => decodeFromProgram(call("a".repeat(room + 1))), "one byte over");
	const wide = call("é".repeat(Math.ceil((room + 1) / 2)));
	assert.ok(wide.length < CTL_MAX && Buffer.byteLength(wide) > CTL_MAX);
	refused(() => decodeFromProgram(wide), "counted in UTF-8 bytes");
	refused(() => decodeFileHead(`{"t":"file","call":1,"name":"a.apk","size":1,"sha256":"${"0".repeat(64)}","pad":"${"a".repeat(CTL_MAX)}"}`), "a long file head");
	// The page's own texts are bounded by the channel only.
	const logs = { t: "result", call: 1, ok: true, data: { lines: ["a".repeat(3 * CTL_MAX)], cursor: "1" } } as const;
	assert.deepEqual(decodeFromPage(encodeFromPage(logs)), logs);

	for (const id of [0, 1.5, -1, 2 ** 53, Number.NaN, "1", null, true]) {
		refused(() => decodeFromProgram(JSON.stringify({ t: "call", call: id, tool: "tap", args: {} })), `call ${String(id)}`);
		refused(() => decodeFromProgram(JSON.stringify({ t: "cancel", call: id })), `cancel ${String(id)}`);
		refused(() => encodeFromPage({ t: "result", call: id, ok: true, data: {} } as FromPage), `result ${String(id)}`);
	}
	assert.equal((decodeFromProgram('{"t":"cancel","call":1}') as { call: number }).call, 1);
	assert.equal((decodeFromProgram(`{"t":"cancel","call":${2 ** 53 - 1}}`) as { call: number }).call, 2 ** 53 - 1);

	assert.deepEqual(sorted(AGENT_TOOLS), sorted([
		"screenshot", "snapshot", "tap", "fill", "type", "press", "swipe", "scroll", "wait_for", "install_app", "launch_app", "stop_app", "list_apps",
		"open_url", "logs", "crashes", "ask_person",
	]));
	for (const tool of AGENT_TOOLS) assert.equal((decodeFromProgram(JSON.stringify({ t: "call", call: 1, tool, args: {} })) as { tool: string }).tool, tool);
	for (const tool of ["connect_phone", "list_phones", "open_phone", "close_phone", "TAP", "tap ", "", "toString", "__proto__", "constructor", 1, null])
		refused(() => decodeFromProgram(JSON.stringify({ t: "call", call: 1, tool, args: {} })), `tool ${String(tool)}`);
});

test("wire: listStateOf maps accepted to ready, asking to driving, person to person_turn, and a phone still starting to starting, and off to connecting", () => {
	assert.equal(listStateOf("accepted", false), "ready");
	assert.equal(listStateOf("asking", false), "driving");
	assert.equal(listStateOf("person", false), "person_turn");
	assert.equal(listStateOf("off", false), "connecting");
	for (const s of ["driving", "paused", "stopped", "saving"] as const) assert.equal(listStateOf(s, false), s);
	for (const s of STATES) assert.equal(listStateOf(s, true), "starting", s);
	// The program adds waiting and reconnecting from its own link; the page never sends them.
	const sent = new Set(STATES.flatMap((s) => [listStateOf(s, false), listStateOf(s, true)]));
	assert.deepEqual(sorted(LIST_STATES.filter((s) => !sent.has(s))), ["reconnecting", "waiting"]);
});

test("wire: whoOf takes out control characters and cuts at 40 characters; an empty or non-text name is null", () => {
	for (const r of F.who) assert.equal(whoOf(r.name), r.who, JSON.stringify(r.name));
	assert.equal(whoOf("\u0000Test\u0085 Agent\t\u007f"), "Test Agent");
	assert.equal(whoOf("a".repeat(41)), "a".repeat(WHO_MAX));
	assert.equal(whoOf("\u0001" + "a".repeat(40)), "a".repeat(40), "a control character is not counted");
	assert.equal(whoOf(" padded "), " padded ", "no trimming");
	for (const name of ["", "\n\r\t", "\u0080\u009f", undefined, null, 42, ["Test"], { name: "Test" }]) assert.equal(whoOf(name), null, JSON.stringify(name));
});

test("wire: whoOf removes bidi controls as well as control characters", () => {
	const bidi = ["\u061c", "\u200e", "\u200f", "\u202a", "\u202b", "\u202c", "\u202d", "\u202e", "\u2066", "\u2067", "\u2068", "\u2069"];
	for (const c of bidi) assert.equal(whoOf(`Test${c}Agent`), "TestAgent", c.codePointAt(0)!.toString(16));
	assert.equal(whoOf(bidi.join("")), null);
	assert.equal(whoOf("\u2066one\u2069 \u2067two\u2069 \u2068three\u2069"), "one two three");
	// Removed before the cut: 41 code points with one bidi control give the whole 40.
	assert.equal(whoOf("a".repeat(20) + "\u2067" + "b".repeat(20)), "a".repeat(20) + "b".repeat(20));
	assert.equal(whoOf("\u202e" + "a".repeat(40) + "\u202c"), "a".repeat(40));
	// Their neighbours stay: ZWJ, a hyphen, a paragraph separator, a narrow space, U+2065 and U+206A; no trimming.
	assert.equal(whoOf("a\u200db\u2010c\u2029d\u202fe\u2065f\u206ag"), "a\u200db\u2010c\u2029d\u202fe\u2065f\u206ag");
	assert.equal(whoOf(" \u202eTest "), " Test ");
	for (const r of F.who) assert.equal(whoOf(r.name), r.who, JSON.stringify(r.name));
});

test("wire: whoOf counts code points, so an emoji is one", () => {
	assert.equal(whoOf("🤖".repeat(41)), "🤖".repeat(40));
	assert.equal([...whoOf("🤖".repeat(41))!].length, 40);
	assert.equal(whoOf("🤖".repeat(40)), "🤖".repeat(40), "80 UTF-16 units, 40 code points");
	assert.equal(whoOf("a" + "🤖".repeat(40)), "a" + "🤖".repeat(39));
	// Code points, not what a person sees as one character: a joined emoji is three.
	assert.equal(whoOf("👩\u200d💻".repeat(14)), "👩\u200d💻".repeat(13) + "👩");
});
