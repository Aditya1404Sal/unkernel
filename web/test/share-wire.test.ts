// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the transfer over a data channel (src/share-wire.ts): the wire messages, the parts sent in chunks
// with back-pressure, each checked as it arrives (order, size, SHA-256) before it is put, a resume from a whole part,
// and a large part folded into a Blob as it comes, on a fake channel pair (fake-channel.ts).
//
//   node --test web/test/share-wire.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { NotRestored, short, type SaveManifest } from "../src/android-manifest.ts";
import { CHUNK_MAX, FOLD, HIGH_WATER, LOW_WATER, PartReceiver, parseWire, sendParts } from "../src/share-wire.ts";
import { MANIFEST_MAX, partsOf } from "../src/wasmdroid-file.ts";
import { pair, type FakeChannel } from "./fake-channel.ts";
import { fakeSave } from "./save-manifest.ts";

const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const bytesOf = async (b: Blob) => new Uint8Array(await b.arrayBuffer());
const refusedWith = (re: RegExp) => (e: unknown) => e instanceof NotRestored && e.kind === "manifest" && re.test(e.message);
const go = () => ({ chunk: CHUNK_MAX, signal: new AbortController().signal });
const header = (i: number, size: number) => JSON.stringify({ t: "part", i, size });

/** A PartReceiver of `m` from part `from`, and what it put. */
function receiver(m: SaveManifest, from = 0) {
	const puts: Array<[string, Blob]> = [];
	const rx = new PartReceiver(m, async (name, b) => void puts.push([name, b]), from);
	return { rx, puts };
}

/** `end`'s messages fed one after another into rx.take: "all", or the first refusal. `each` sees every take's answer. */
function feed(end: FakeChannel, rx: PartReceiver, each?: (r: "more" | "all") => void): Promise<unknown> {
	let chain: Promise<unknown> = Promise.resolve();
	return new Promise((done) => {
		end.addEventListener("message", (ev) => {
			chain = chain.then(async () => {
				const r = await rx.take(ev.data);
				each?.(r);
				if (r === "all") done("all");
			});
			chain.catch(done);
		});
	});
}

/** A save whose `which` file ("piece 0" or the data disk) is `size` bytes. */
function bigSave(which: "piece" | "data", size: number) {
	const m = fakeSave().m;
	return which === "piece" ? fakeSave({ pieces: [{ ...m.pieces[0]!, size }, m.pieces[1]!] }) : fakeSave({ data: { ...m.data, size } });
}

test("every part arrives byte for byte, each put once, in the manifest's order, after its SHA-256", async () => {
	const { m, parts, part } = fakeSave();
	const [a, b] = pair();
	const { rx, puts } = receiver(m);
	const answers: string[] = [];
	const ended = feed(b, rx, (r) => void answers.push(r));
	// Each binary message is one chunk, but a part's last; piece 0 comes from its Blob one byte at a time.
	const lens: number[][] = [];
	b.addEventListener("message", (ev) => void (typeof ev.data === "string" ? lens.push([]) : lens.at(-1)!.push((ev.data as ArrayBuffer).byteLength)));
	const sent: number[] = [];
	const bytewise = async (n: string) => (n === "p0.bin" ? new Blob([...parts.get(n)!].map((x) => Uint8Array.of(x))) : part(n));
	await sendParts(a, m, bytewise, 0, { chunk: 7, signal: new AbortController().signal, sent: (n) => void sent.push(n) });
	assert.equal(await ended, "all");
	assert.deepEqual(puts.map(([name]) => name), partsOf(m).map((p) => p.f.file));
	for (const [name, blob] of puts) {
		assert.deepEqual(await bytesOf(blob), parts.get(name), name);
		assert.equal(sha256(await bytesOf(blob)), partsOf(m).find((p) => p.f.file === name)!.f.sha256);
	}
	assert.deepEqual(lens, [[7, 3], [7, 7, 6], [7, 7, 7, 7, 2], [7, 7, 7, 7, 7, 5]]);
	assert.equal(answers.at(-1), "all");
	assert.equal(answers.filter((r) => r === "all").length, 1);
	assert.equal(rx.bytes, m.bytes);
	assert.equal(rx.next, 4);
	// `sent`: the bytes of the save handed to the channel so far, after each chunk, up to all of them.
	assert.equal(sent.length, 2 + 3 + 5 + 6);
	assert.ok(sent.every((n, i) => i === 0 || n > sent[i - 1]!));
	assert.equal(sent.at(-1), m.bytes);
	// An empty part is its `part` message alone, put as an empty Blob.
	const empty = fakeSave({ head: { ...m.head, size: 0 } });
	const [c, d] = pair();
	const e = receiver(empty.m);
	const all = feed(d, e.rx);
	await sendParts(c, empty.m, empty.part, 0, go());
	assert.equal(await all, "all");
	assert.deepEqual(e.puts.map(([name, blob]) => [name, blob.size]), [["head.bin", 0], ["p0.bin", 20], ["p1.bin", 30], ["data.bin", 40]]);
});

test("back-pressure: never more than HIGH_WATER + one chunk buffered", async () => {
	const { m, parts, part } = bigSave("piece", 9 << 20);
	// A send past HIGH_WATER + one chunk throws, as a channel's full queue does.
	const [a, b] = pair(HIGH_WATER + CHUNK_MAX);
	const { rx, puts } = receiver(m);
	const ended = feed(b, rx);
	let lows = 0;
	a.addEventListener("bufferedamountlow", () => void lows++);
	await sendParts(a, m, part, 0, go());
	assert.equal(await ended, "all");
	assert.equal(a.bufferedAmountLowThreshold, LOW_WATER);
	assert.ok(a.peak > HIGH_WATER, `the sender filled the channel to HIGH_WATER and waited (peak ${a.peak})`);
	assert.ok(a.peak <= HIGH_WATER + CHUNK_MAX, `peak ${a.peak}`);
	assert.ok(lows >= 2, `bufferedamountlow ${lows} times`);
	assert.deepEqual(puts.map(([name]) => name), ["head.bin", "p0.bin", "p1.bin", "data.bin"]);
	assert.equal(sha256(await bytesOf(puts[1]![1])), sha256(parts.get("p0.bin")!));
});

test("a resume from part 2 sends parts 2.. only, and a receiver made with from 2 takes part 2 first", async () => {
	const { m, parts, part } = fakeSave();
	const [a, b] = pair();
	const { rx, puts } = receiver(m, 2);
	assert.deepEqual([rx.next, rx.bytes], [2, 30], "parts 0 and 1 count as whole");
	const ended = feed(b, rx);
	const heads: unknown[] = [];
	b.addEventListener("message", (ev) => void (typeof ev.data === "string" && heads.push(parseWire(ev.data))));
	const asked: string[] = [], sent: number[] = [];
	await sendParts(a, m, async (n) => (asked.push(n), part(n)), 2, { ...go(), sent: (n) => void sent.push(n) });
	assert.equal(await ended, "all");
	assert.deepEqual(asked, ["p1.bin", "data.bin"]);
	assert.deepEqual(heads, [{ t: "part", i: 2, size: 30 }, { t: "part", i: 3, size: 40 }]);
	assert.deepEqual(puts.map(([name]) => name), ["p1.bin", "data.bin"]);
	for (const [name, blob] of puts) assert.deepEqual(await bytesOf(blob), parts.get(name), name);
	assert.equal(rx.bytes, m.bytes);
	assert.deepEqual(sent, [60, 100]);
	// A receiver made with from 2 refuses part 0.
	await assert.rejects(receiver(m, 2).rx.take(header(0, 10)), refusedWith(/^the share sent part 0 when part 2 was due$/));
	// A part begun again (a resume in its middle) starts over: put once, with the bytes of its second start.
	const again = receiver(m, 1);
	const p0 = parts.get("p0.bin")!;
	await again.rx.take(header(1, 20));
	await again.rx.take(new Uint8Array(12).buffer);
	assert.equal(again.rx.bytes, 22);
	await again.rx.take(header(1, 20));
	assert.equal(again.rx.bytes, 10);
	assert.equal(await again.rx.take(p0.slice(0, 15).buffer), "more");
	assert.equal(await again.rx.take(p0.slice(15).buffer), "more");
	assert.deepEqual(again.puts.map(([name]) => name), ["p0.bin"]);
	assert.deepEqual(await bytesOf(again.puts[0]![1]), p0);
	assert.deepEqual([again.rx.next, again.rx.bytes], [2, 30]);
	// A sender asked to start past the last part sends nothing; one asked for a part the save has not is refused.
	const [c, d] = pair();
	let heard = 0;
	d.addEventListener("message", () => void heard++);
	await sendParts(c, m, part, 4, go());
	await assert.rejects(sendParts(c, m, part, 5, go()), /part 5/);
	await Promise.resolve();
	assert.equal(heard, 0);
});

test("a part with wrong bytes is refused with its SHA-256 line, and nothing is put for it", async () => {
	const { m, parts, part } = fakeSave();
	const damaged = parts.get("p1.bin")!.slice();
	damaged[7]! ^= 1;
	const [a, b] = pair();
	const { rx, puts } = receiver(m);
	const ended = feed(b, rx);
	await sendParts(a, m, async (n) => (n === "p1.bin" ? new Blob([damaged]) : part(n)), 0, go());
	const e = await ended;
	assert.ok(e instanceof NotRestored && e.kind === "manifest", String(e));
	assert.equal(e.message, `its piece 1 (p1.bin) has sha256 ${short(sha256(damaged))}, its manifest says ${short(m.pieces[1]!.sha256)}`);
	assert.deepEqual(puts.map(([name]) => name), ["head.bin", "p0.bin"]);
	assert.equal(rx.next, 2);
	// It stays refused: a later message gets the same refusal, and nothing more is put.
	await assert.rejects(rx.take(header(3, 40)), (x: unknown) => x === e);
	assert.equal(puts.length, 2);
});

test("a part longer than its size, data before a part, and a part out of order are refused", async () => {
	const { m, parts } = fakeSave();
	const head = parts.get("head.bin")!;
	// Longer: in one message, over two, or a header that says so; a header of fewer bytes than the manifest's.
	const longer = receiver(m);
	await longer.rx.take(header(0, 10));
	await assert.rejects(longer.rx.take(new Uint8Array(11).buffer), refusedWith(/^the share's head is longer than its manifest says$/));
	const two = receiver(m);
	await two.rx.take(header(0, 10));
	assert.equal(await two.rx.take(head.slice(0, 6).buffer), "more");
	await assert.rejects(two.rx.take(head.slice(0, 6).buffer), refusedWith(/^the share's head is longer than its manifest says$/));
	await assert.rejects(receiver(m).rx.take(header(0, 11)), refusedWith(/^the share's head is longer than its manifest says$/));
	await assert.rejects(receiver(m, 3).rx.take(header(3, 39)), refusedWith(/^the share's data disk is shorter than its manifest says$/));
	// Data before a part began: at the start, and after the last part.
	await assert.rejects(receiver(m).rx.take(head.slice().buffer), refusedWith(/^the share sent data before a part began$/));
	const after = receiver(m, 3);
	await after.rx.take(header(3, 40));
	assert.equal(await after.rx.take(parts.get("data.bin")!.slice().buffer), "all");
	await assert.rejects(after.rx.take(new Uint8Array(1).buffer), refusedWith(/^the share sent data before a part began$/));
	// Out of order: a later part first, a part again once it is whole, a part after the last.
	await assert.rejects(receiver(m).rx.take(header(1, 20)), refusedWith(/^the share sent part 1 when part 0 was due$/));
	const twice = receiver(m);
	await twice.rx.take(header(0, 10));
	await twice.rx.take(head.slice().buffer);
	await assert.rejects(twice.rx.take(header(0, 10)), refusedWith(/^the share sent part 0 when part 1 was due$/));
	await assert.rejects(receiver(m, 4).rx.take(header(4, 1)), refusedWith(/^the share sent part 4 when no part was due$/));
	// Another message among the parts is no part: a plain failure, not the manifest's.
	for (const d of [JSON.stringify({ t: "ready", from: 0 }), "{not json", 42]) {
		await assert.rejects(receiver(m).rx.take(d), (e: unknown) => !(e instanceof NotRestored) && /^the share sent a message that is neither a part nor its data$/.test((e as Error).message));
	}
	assert.equal(longer.puts.length + two.puts.length + twice.puts.length, 1, "only the head that was whole");
});

test("parseWire: each shape; a manifest message over MANIFEST_MAX + 1024 characters is null", () => {
	assert.deepEqual([CHUNK_MAX, HIGH_WATER, LOW_WATER, FOLD, MANIFEST_MAX], [65536, 4194304, 1048576, 16777216, 1048576]);
	const { m } = fakeSave();
	assert.deepEqual(parseWire(JSON.stringify({ t: "manifest", m })), { t: "manifest", m });
	assert.deepEqual(parseWire('{"t":"ready","from":2,"x":1}'), { t: "ready", from: 2 });
	assert.deepEqual(parseWire('{"t":"part","i":0,"size":0,"sha256":"x"}'), { t: "part", i: 0, size: 0 });
	assert.deepEqual(parseWire('{"t":"at","n":4294967296}'), { t: "at", n: 4294967296 });
	assert.deepEqual(parseWire('{"t":"done","why":"x"}'), { t: "done" });
	for (const bad of [
		"{not json", "null", "[]", '"done"', '{"t":"hello"}', "{}",
		'{"t":"manifest"}', '{"t":"manifest","m":null}', '{"t":"manifest","m":[1]}', '{"t":"manifest","m":"x"}',
		'{"t":"ready"}', '{"t":"ready","from":-1}', '{"t":"ready","from":1.5}', '{"t":"ready","from":"1"}',
		'{"t":"part","i":0}', '{"t":"part","i":0,"size":-1}', '{"t":"part","i":9007199254740992,"size":1}',
		'{"t":"at","n":null}',
	]) assert.equal(parseWire(bad), null, bad);
	for (const bad of [new ArrayBuffer(8), new Uint8Array(8), null, undefined, 5]) assert.equal(parseWire(bad), null);
	// The size limit, before any parse.
	const padded = (n: number, msg: unknown) => JSON.stringify(msg).padEnd(n, " ");
	assert.deepEqual(parseWire(padded(MANIFEST_MAX + 1024, { t: "manifest", m: { a: 1 } })), { t: "manifest", m: { a: 1 } });
	assert.equal(parseWire(padded(MANIFEST_MAX + 1025, { t: "manifest", m: { a: 1 } })), null);
	assert.equal(parseWire(padded(MANIFEST_MAX + 1025, { t: "done" })), null);
});

test("a 40 MiB part through 64 KiB chunks is put once with its SHA-256, and `loose` never passes FOLD + one chunk", async () => {
	const { m, parts, part } = bigSave("data", 40 << 20);
	const [a, b] = pair();
	const { rx, puts } = receiver(m);
	let most = 0, folds = 0, last = 0;
	const ended = feed(b, rx, (r) => {
		if (rx.next === 3 && r === "more" && rx.loose < last) folds++;
		most = Math.max(most, rx.loose);
		last = rx.loose;
	});
	await sendParts(a, m, part, 0, go());
	assert.equal(await ended, "all");
	assert.deepEqual(puts.map(([name]) => name), ["head.bin", "p0.bin", "p1.bin", "data.bin"]);
	const disk = puts[3]![1];
	assert.equal(disk.size, 40 << 20);
	assert.equal(sha256(await bytesOf(disk)), m.data.sha256);
	assert.equal(sha256(parts.get("data.bin")!), m.data.sha256);
	assert.ok(most <= FOLD + CHUNK_MAX, `loose reached ${most}`);
	assert.ok(most >= FOLD - CHUNK_MAX, `loose came near FOLD (${most}) before it was folded`);
	assert.equal(folds, 2, "folded at 16 and 32 MiB");
	assert.equal(rx.loose, 0);
});

test("sendParts rejects on the signal or a close, also while it waits for bufferedamountlow, and sends nothing after", { timeout: 10000 }, async () => {
	const { m, part } = bigSave("data", 9 << 20);
	const counted = (end: FakeChannel, stopped: () => boolean) => {
		const send = end.send.bind(end);
		const late = { n: 0 };
		end.send = (d) => {
			if (stopped()) late.n++;
			send(d);
		};
		return late;
	};
	// The signal, fired by the 20th delivery: the sender is waiting for bufferedamountlow then.
	{
		const [a, b] = pair();
		const stop = new AbortController();
		let got = 0;
		b.addEventListener("message", () => void (++got === 20 && stop.abort(new Error("stopped by the test"))));
		const late = counted(a, () => stop.signal.aborted);
		await assert.rejects(sendParts(a, m, part, 0, { chunk: CHUNK_MAX, signal: stop.signal }), /stopped by the test/);
		assert.ok(a.peak > HIGH_WATER, "it was waiting");
		assert.equal(late.n, 0);
	}
	// The signal, fired by `sent` in the middle of a run of sends: the next chunk is not sent.
	{
		const [a] = pair();
		const stop = new AbortController();
		const late = counted(a, () => stop.signal.aborted);
		const sent = (n: number) => void (n > 1 << 20 && stop.abort(new Error("stopped in sent")));
		await assert.rejects(sendParts(a, m, part, 0, { chunk: CHUNK_MAX, signal: stop.signal, sent }), /stopped in sent/);
		assert.equal(late.n, 0);
	}
	// A signal aborted before: nothing sent.
	{
		const [a, b] = pair();
		let got = 0;
		b.addEventListener("message", () => void got++);
		await assert.rejects(sendParts(a, m, part, 0, { chunk: CHUNK_MAX, signal: AbortSignal.abort(new Error("already")) }), /already/);
		await Promise.resolve();
		assert.equal(got, 0);
	}
	// A close, by the other end at its 20th message: what was queued is lost, and the waiting sender rejects.
	{
		const [a, b] = pair();
		let got = 0;
		b.addEventListener("message", () => void (++got === 20 && b.close()));
		const late = counted(a, () => a.closed);
		await assert.rejects(sendParts(a, m, part, 0, go()), /the data channel closed/);
		assert.equal(late.n, 0);
	}
});
