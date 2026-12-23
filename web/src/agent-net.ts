// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// A linked phone's internet: the kernel worker's Wisp moves to a MessagePort carried by the link's `net` channel, and back
// to the load's servers; the page owns the port, and while no channel carries it the guest has no internet.
import type { KernelHandle } from "../../js/core/instance.ts";
import type { PortCtl } from "../../js/core/net-port.ts";
import type { FromPage } from "./agent-wire.ts";
import { HIGH_WATER, LOW_WATER } from "./share-wire.ts";

/** What agent-net uses of an RTCDataChannel (the harness passes a WebSocket-shaped one). */
export type Channel = Pick<RTCDataChannel, "binaryType" | "readyState" | "bufferedAmount" | "bufferedAmountLowThreshold" | "send" | "addEventListener" | "removeEventListener">;

export interface AgentNet {
	/** netUse({port}); the port's packets to `net` and back, moved; the worker's opens and closes as net-open and net-close. */
	toProgram(ch: Channel, ctl: (m: FromPage) => void): Promise<void>;
	/** The program's net-closed: the port's transport ends. */
	closed(): void;
	/** netUse({servers}) with the load's servers; the page's port closes. */
	back(): Promise<void>;
	readonly via: "own" | "program" | "none";
}

/**
 * One channel's pipe: the page's end of a new port, fed by the channel while it lasts. While the channel holds more
 * than HIGH_WATER, the worker's packets wait in order and go on at bufferedamountlow (LOW_WATER), as the program's do.
 */
function pipeOf(ch: Channel, ctl: (m: FromPage) => void) {
	const { port1: port, port2 } = new MessageChannel();
	// A Wisp session runs between the worker's open and its close; packets outside one are an old session's.
	let session = false, live = true;
	let held: ArrayBuffer[] = [], heldBytes = 0, told = 0;
	const say = (m: PortCtl) => port.postMessage(m);
	// The worker's socket reports the backlog as its bufferedAmount (net-wisp drops UDP above 1 MiB). The channel's
	// event comes only on a fall from above LOW_WATER, so a backlog of exactly LOW_WATER is told as one byte under it.
	const tell = () => {
		const n = heldBytes + ch.bufferedAmount;
		const v = n === LOW_WATER ? n - 1 : n;
		if (v !== told) say({ t: "buffered", n: (told = v) });
	};
	const send = (d: ArrayBuffer) => {
		try {
			ch.send(d);
		} catch {}
	};
	const drain = () => {
		if (!session) return;
		while (held.length && ch.bufferedAmount <= HIGH_WATER) {
			const d = held.shift()!;
			heldBytes -= d.byteLength;
			send(d);
		}
		tell();
	};
	const stopSession = () => {
		session = false;
		held = [];
		heldBytes = 0;
		if (told) say({ t: "buffered", n: (told = 0) });
	};
	const endSession = () => {
		if (!session) return;
		stopSession();
		say({ t: "closed" });
	};
	const toWorker = (e: Event) => {
		const d = (e as MessageEvent).data;
		if (session && d instanceof ArrayBuffer) port.postMessage(d, [d]);
	};
	const gone = () => {
		live = false;
		endSession();
	};
	port.onmessage = (e: MessageEvent) => {
		const d: unknown = e.data;
		if (d instanceof ArrayBuffer) {
			if (!session || !live) return;
			if (held.length || ch.bufferedAmount > HIGH_WATER) {
				held.push(d);
				heldBytes += d.byteLength;
			} else send(d);
			return tell();
		}
		const t = (d as PortCtl | null)?.t;
		if (t === "open") {
			// No channel to carry it: the transport ends at once, so the guest is offline, not waiting.
			if (!live || ch.readyState !== "open") return say({ t: "closed" });
			session = true;
			ctl({ t: "net-open" });
		} else if (t === "close" && session) {
			stopSession();
			ctl({ t: "net-close" });
		}
	};
	ch.binaryType = "arraybuffer";
	ch.bufferedAmountLowThreshold = LOW_WATER;
	ch.addEventListener("message", toWorker);
	ch.addEventListener("bufferedamountlow", drain);
	ch.addEventListener("close", gone);
	return {
		port2,
		closed: endSession,
		end() {
			ch.removeEventListener("message", toWorker);
			ch.removeEventListener("bufferedamountlow", drain);
			ch.removeEventListener("close", gone);
			port.onmessage = null;
			port.close();
		},
	};
}

/** A phone's internet over its link; with no servers (?wisp=0) it changes nothing, and via stays none. */
export function agentNet(o: { vm: () => KernelHandle; servers: readonly string[] }): AgentNet {
	let via: AgentNet["via"] = o.servers.length ? "own" : "none";
	let pipe: ReturnType<typeof pipeOf> | null = null;
	// One move at a time, in the order asked.
	let turn: Promise<unknown> = Promise.resolve();
	const inTurn = (f: () => Promise<void>) => {
		const r = turn.then(f);
		turn = r.catch(() => {});
		return r;
	};
	return {
		toProgram(ch, ctl) {
			if (via === "none") return Promise.resolve();
			return inTurn(async () => {
				pipe?.end();
				const p = (pipe = pipeOf(ch, ctl));
				try {
					await o.vm().netUse({ port: p.port2 });
					via = "program";
				} catch (e) {
					if (pipe === p) pipe = null;
					p.end();
					throw e;
				}
			});
		},
		closed() {
			pipe?.closed();
		},
		back() {
			if (via === "none") return Promise.resolve();
			return inTurn(async () => {
				if (!pipe && via !== "program") return;
				const p = pipe;
				pipe = null;
				try {
					await o.vm().netUse({ servers: o.servers });
				} finally {
					p?.end();
					via = "own";
				}
			});
		},
		get via() {
			return via;
		},
	};
}

/** The harness's stand-in for the program: a Wisp server's WebSocket, a new one at each net-open; its close is net-closed. */
export function socketChannel(url: string, closed: () => void, make: (url: string) => WebSocket = (u) => new WebSocket(u)): { ch: Channel; ctl(m: FromPage): void } {
	const events = new EventTarget();
	let ws: WebSocket | null = null, early: ArrayBuffer[] = [];
	const drop = () => {
		const w = ws;
		ws = null;
		early = [];
		try {
			w?.close();
		} catch {}
	};
	// No back-pressure here: its bufferedAmount stays 0.
	const ch = {
		binaryType: "arraybuffer" as BinaryType,
		readyState: "open" as RTCDataChannelState,
		bufferedAmount: 0,
		bufferedAmountLowThreshold: 0,
		send(d: ArrayBuffer) {
			if (ws?.readyState === WebSocket.CONNECTING) early.push(d);
			else if (ws?.readyState === WebSocket.OPEN) ws.send(d);
		},
		addEventListener: events.addEventListener.bind(events),
		removeEventListener: events.removeEventListener.bind(events),
	};
	return {
		ch: ch as unknown as Channel,
		ctl(m) {
			if (m.t === "net-close") return drop();
			if (m.t !== "net-open") return;
			drop();
			const w = (ws = make(url));
			w.binaryType = "arraybuffer";
			w.onopen = () => {
				for (const d of early.splice(0)) w.send(d);
			};
			w.onmessage = (e) => {
				if (ws === w) events.dispatchEvent(new MessageEvent("message", { data: e.data }));
			};
			w.onclose = () => {
				if (ws !== w) return;
				ws = null;
				closed();
			};
		},
	};
}
