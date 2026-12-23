// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for a linked phone's internet (src/agent-net.ts); the worker's end is net-port.ts's portSocket on a real
// MessageChannel, the channel and the machine are fakes.
//
//   node --test web/test/agent-net.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import type { KernelHandle } from "../../js/core/instance.ts";
import type { NetUse } from "../../js/core/devices.ts";
import { portSocket } from "../../js/core/net-port.ts";
import { agentNet, type Channel } from "../src/agent-net.ts";
import type { FromPage } from "../src/agent-wire.ts";
import { pair } from "./fake-channel.ts";

const flush = async () => { for (let i = 0; i < 20; i++) await new Promise<void>((r) => setImmediate(r)); };
async function until(f: () => boolean, what: string): Promise<void> {
	for (let i = 0; i < 200; i++) {
		if (f()) return;
		await flush();
	}
	assert.fail(`never: ${what}`);
}
const SERVERS = ["wss://relay.example.test/", "wss://relay2.example.test/"];

type Listener = (ev: { data?: unknown }) => void;
/** A net channel: records what the page sends, and lets the test deliver the program's packets or close it. */
class FakeNetChannel {
	binaryType: BinaryType = "blob";
	readyState: RTCDataChannelState = "open";
	bufferedAmount = 0;
	bufferedAmountLowThreshold = 0;
	readonly sent: unknown[] = [];
	readonly #on = new Map<string, Set<Listener>>();
	send(d: unknown) {
		if (this.readyState !== "open") throw Object.assign(new Error("closed"), { name: "InvalidStateError" });
		this.sent.push(d);
	}
	addEventListener(type: string, f: Listener) {
		const set = this.#on.get(type) ?? new Set();
		set.add(f);
		this.#on.set(type, set);
	}
	removeEventListener(type: string, f: Listener) {
		this.#on.get(type)?.delete(f);
	}
	listeners(type: string) {
		return this.#on.get(type)?.size ?? 0;
	}
	emit(type: string, data?: unknown) {
		for (const f of [...(this.#on.get(type) ?? [])]) f({ data });
	}
	close() {
		this.readyState = "closed";
		this.emit("close");
	}
}

/** A machine whose netUse() records where its Wisp went, and keeps the worker's end of each port. */
function machine() {
	const uses: NetUse[] = [];
	const ports: MessagePort[] = [];
	const vm = {
		async netUse(to: NetUse) {
			uses.push(to);
			if ("port" in to) ports.push(to.port);
		},
	} as unknown as KernelHandle;
	return { vm, uses, ports };
}

test("net: the port's packets go to the net channel and back, moved, not copied; the worker's open and close send net-open and net-close; net-closed closes the port's transport", async (t) => {
	const m = machine();
	const net = agentNet({ vm: () => m.vm, servers: SERVERS });
	assert.equal(net.via, "own");
	const ch = new FakeNetChannel();
	const ctl: FromPage[] = [];
	await net.toProgram(ch as unknown as Channel, (x) => ctl.push(x));
	assert.equal(net.via, "program");
	assert.equal(m.uses.length, 1);
	assert.ok("port" in m.uses[0]!, "the worker's Wisp moved to a port");
	assert.equal(ch.binaryType, "arraybuffer");
	const worker = m.ports[0]!;
	t.after(() => worker.close());

	// The worker opens its transport (a fresh Wisp session): the program is asked to dial its side.
	const sock = portSocket(worker);
	const fromPage: Uint8Array[] = [];
	let closes = 0;
	sock.onmessage = (e: MessageEvent) => void fromPage.push(new Uint8Array(e.data as ArrayBuffer));
	sock.onclose = () => void closes++;
	await flush();
	assert.deepEqual(ctl, [{ t: "net-open" }]);

	// The worker's packet reaches the channel as its own buffer (moved out of the worker).
	const out = new Uint8Array([2, 1, 0, 0, 0, 7, 7]);
	sock.send(out);
	assert.equal(out.byteLength, 0, "the worker's buffer moved");
	await flush();
	assert.equal(ch.sent.length, 1);
	assert.ok(ch.sent[0] instanceof ArrayBuffer, "the buffer itself, no view or copy");
	assert.deepEqual([...new Uint8Array(ch.sent[0] as ArrayBuffer)], [2, 1, 0, 0, 0, 7, 7]);

	// The program's packet reaches the worker, its buffer moved out of the page.
	const back = new Uint8Array([3, 0, 0, 0, 0, 0x80, 0, 0, 0]).buffer;
	ch.emit("message", back);
	assert.equal(back.byteLength, 0, "the page's buffer moved to the worker");
	await flush();
	assert.deepEqual(fromPage.map((b) => [...b]), [[3, 0, 0, 0, 0, 0x80, 0, 0, 0]]);
	// A text on net is no Wisp packet: dropped.
	ch.emit("message", "not a packet");
	await flush();
	assert.equal(fromPage.length, 1);

	// The worker closes its transport: net-close; the old session's late packets from the program are dropped.
	sock.close();
	await flush();
	assert.deepEqual(ctl, [{ t: "net-open" }, { t: "net-close" }]);
	ch.emit("message", new Uint8Array([2, 9, 0, 0, 0, 1]).buffer);
	await flush();
	assert.equal(fromPage.length, 1, "nothing between net-close and the next net-open");

	// A new transport on the same port: net-open again, and packets pass again.
	const sock2 = portSocket(worker);
	const got2: number[][] = [];
	let closed2 = 0;
	sock2.onmessage = (e: MessageEvent) => void got2.push([...new Uint8Array(e.data as ArrayBuffer)]);
	sock2.onclose = () => void closed2++;
	await flush();
	assert.deepEqual(ctl.at(-1), { t: "net-open" });
	ch.emit("message", new Uint8Array([3, 0, 0, 0, 0, 1, 0, 0, 0]).buffer);
	await flush();
	assert.deepEqual(got2, [[3, 0, 0, 0, 0, 1, 0, 0, 0]]);

	// The program's Wisp side ended by itself (net-closed): the worker's transport closes, and late data is dropped.
	net.closed();
	await flush();
	assert.equal(closed2, 1, "the port's transport closed");
	assert.equal(sock2.readyState, 3);
	ch.emit("message", new Uint8Array([2, 9, 0, 0, 0, 1]).buffer);
	await flush();
	assert.equal(got2.length, 1);
	assert.equal(closes, 1, "the first transport closed once, by its own close()");

	// back(): the load's servers again; the page closes its port, and the channel no longer feeds anything.
	await net.back();
	assert.equal(net.via, "own");
	assert.deepEqual(m.uses.at(-1), { servers: SERVERS });
	assert.equal(ch.listeners("message"), 0, "the channel's listeners are gone");
	const before = ch.sent.length;
	const sock3 = portSocket(worker);
	sock3.send(new Uint8Array([2, 0, 0, 0, 0]));
	await flush();
	assert.equal(ch.sent.length, before, "a closed port carries nothing");
	assert.deepEqual(ctl.at(-1), { t: "net-open" }, "and asks for nothing");
	await net.back();
	assert.equal(m.uses.length, 2, "back() twice moves once");
});

test("net: a dropped channel ends the worker's transport at once, and an open meanwhile is answered closed: no internet, never the servers", async (t) => {
	const m = machine();
	const net = agentNet({ vm: () => m.vm, servers: SERVERS });
	const ch = new FakeNetChannel();
	const ctl: FromPage[] = [];
	await net.toProgram(ch as unknown as Channel, (x) => ctl.push(x));
	const worker = m.ports[0]!;
	t.after(() => worker.close());
	const sock = portSocket(worker);
	let closed = 0;
	sock.onclose = () => void closed++;
	await flush();
	assert.deepEqual(ctl, [{ t: "net-open" }]);
	ch.close();
	await flush();
	assert.equal(closed, 1, "the transport ended with the channel");
	// The guest tries again while the link is down: no net-open, the transport ends at once.
	const again = portSocket(worker);
	let closedAgain = 0;
	again.onclose = () => void closedAgain++;
	await flush();
	assert.equal(closedAgain, 1);
	assert.deepEqual(ctl, [{ t: "net-open" }]);
	assert.equal(net.via, "program", "still the program's, with no internet");
	assert.equal(m.uses.length, 1, "never the load's servers during a drop");
	// The link's new channels: a new port.
	const ch2 = new FakeNetChannel();
	await net.toProgram(ch2 as unknown as Channel, (x) => ctl.push(x));
	assert.equal(m.uses.length, 2);
	assert.ok("port" in m.uses[1]!);
	assert.notEqual(m.ports[1], worker);
	t.after(() => m.ports[1]!.close());
	await net.back();
});

test("net: with no servers (?wisp=0) toProgram changes nothing and via stays none", async () => {
	const m = machine();
	const net = agentNet({ vm: () => m.vm, servers: [] });
	assert.equal(net.via, "none");
	const ch = new FakeNetChannel();
	const ctl: FromPage[] = [];
	await net.toProgram(ch as unknown as Channel, (x) => ctl.push(x));
	net.closed();
	await net.back();
	assert.equal(net.via, "none");
	assert.deepEqual(m.uses, []);
	assert.equal(ch.listeners("message"), 0);
	assert.deepEqual(ctl, []);
});

test("net: while the channel holds more than 4 MiB the worker's packets wait in order and go at bufferedamountlow; three parallel 8 MiB uploads arrive whole, and the worker's socket hears the backlog", async (t) => {
	const MiB = 1 << 20, PACKET = 64 * 1024, EACH = 128;
	const m = machine();
	const net = agentNet({ vm: () => m.vm, servers: SERVERS });
	// A channel that throws past 16 MiB queued (Chrome's limit); its far end gets a packet only when the test lets it through.
	const uplink: Array<() => void> = [];
	const [ch, far] = pair(16 * MiB, (f) => uplink.push(f));
	Object.assign(ch, { readyState: "open" });
	let tries = 0, throws = 0;
	const send = ch.send.bind(ch);
	ch.send = (d) => {
		tries++;
		try {
			send(d);
		} catch (e) {
			throws++;
			throw e;
		}
	};
	const got = new Map<number, number[]>([[1, []], [2, []], [3, []]]);
	let bad = 0;
	far.addEventListener("message", (ev) => {
		const b = new Uint8Array(ev.data as ArrayBuffer);
		const id = b[0]!, seq = new DataView(b.buffer).getUint32(1);
		if (b.length !== PACKET || b.some((x, i) => i >= 5 && x !== ((seq + id + i) & 255))) bad++;
		got.get(id)!.push(seq);
	});
	await net.toProgram(ch as unknown as Channel, () => {});
	const worker = m.ports[0]!;
	t.after(() => worker.close());
	const sock = portSocket(worker);
	await flush();
	const packetOf = (id: number, seq: number) => {
		const b = Uint8Array.from({ length: PACKET }, (_, i) => (seq + id + i) & 255);
		b[0] = id;
		new DataView(b.buffer).setUint32(1, seq);
		return b;
	};
	// Three streams' uploads at once, their packets interleaved, faster than the uplink takes them.
	for (let i = 0; i < EACH; i++) for (const id of [1, 2, 3]) sock.send(packetOf(id, i));
	for (let last = -1, same = 0; same < 3; last = tries) {
		await flush();
		same = tries === last ? same + 1 : 0;
	}
	assert.equal(throws, 0, "send() never throws");
	assert.ok(ch.bufferedAmount <= 4 * MiB + PACKET, `the channel holds ${ch.bufferedAmount}`);
	await until(() => sock.bufferedAmount === 3 * EACH * PACKET, "the worker hears the whole backlog");
	assert.ok(sock.bufferedAmount >= MiB, "so its Wisp drops UDP");
	// The uplink takes the packets: each bufferedamountlow sends the waiting ones on, in order.
	while (uplink.length) {
		uplink.shift()!();
		if (uplink.length % 64 === 0) await flush();
	}
	await flush();
	assert.equal(throws, 0, "send() never throws");
	assert.ok(ch.peak <= 4 * MiB + PACKET, `the channel's peak was ${ch.peak}`);
	for (const [id, seqs] of got) assert.deepEqual(seqs, Array.from({ length: EACH }, (_, i) => i), `stream ${id} whole and in order`);
	assert.equal(bad, 0, "every byte as sent");
	await until(() => sock.bufferedAmount < MiB, "the worker's UDP goes again");
	await net.back();
});
