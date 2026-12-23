// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// A NetBackend wrapper that holds each direction to a rate and a delay (rttMs/2, then a token bucket at bps), with one
// queue per connection or flow served in turn; no shape (null) passes everything at once.
import type { NetBackend, NetConnection, NetConnectionEvents, NetDatagramEvents, NetDatagramSocket } from "./net.ts";

/** The rate (bits per second) and the round trip (ms) a backend's traffic is held to. */
export interface NetShape { bps: number; rttMs: number }

/** The most a direction sends at once after being idle. */
export const SHAPE_BURST = 16 * 1024;
/** The most a direction holds queued; the flow that would pass it sends its queue at once, unshaped. */
export const SHAPE_CAP = 64 * 1024 * 1024;

/** The clock shaping runs on (the page's own by default). */
export interface ShapeClock { now(): number; after(f: () => void, ms: number): unknown; cancel(handle: unknown): void }
const REAL_CLOCK: ShapeClock = { now: () => performance.now(), after: (f, ms) => setTimeout(f, ms), cancel: (h) => clearTimeout(h as ReturnType<typeof setTimeout>) };

/** One connection or flow: its queued bytes (guest to server), whether the stack paused it, whether it is over or closing. */
interface Flow { up: number; paused: boolean; dead: boolean; drainDue: boolean; closeDue: boolean }
/** Something waiting in a direction: when it came, its size in bytes (0 for an event), what it belongs to and what it does. */
interface Item { at: number; size: number; flow: Flow; run(waited: boolean): void }
/** A flow's queue: its items from `head` on (taking one moves `head`, so a long queue costs no copying per item). */
interface Queue { items: Item[]; head: number }

export function shapedBackend(inner: NetBackend, clock: ShapeClock = REAL_CLOCK): NetBackend & { shape(s: NetShape | null): void } {
	let current: NetShape | null = null;

	/** One direction: each flow's queue in serving turn, its bucket and the timer for the next item. */
	class Lane {
		flows = new Map<Flow, Queue>();
		bytes = 0;
		tokens = SHAPE_BURST;
		stamp = clock.now();
		timer: unknown = null;
		busy = false;
		/** Only the server-to-guest direction stops for a flow the stack paused. */
		readonly holdsPaused: boolean;
		constructor(holdsPaused: boolean) {
			this.holdsPaused = holdsPaused;
		}

		/** `it` leaves now (shape off and nothing of its flow queued) or waits its turn. */
		put(it: Item): void {
			const q = this.flows.get(it.flow);
			if (!current && !q) return it.run(false);
			if (q) q.items.push(it);
			else this.flows.set(it.flow, { items: [it], head: 0 });
			this.bytes += it.size;
			if (this.bytes > SHAPE_CAP) this.flush(it.flow);
			this.pump();
		}

		/** Takes `flow`'s head; a flow with more queued goes to the back of the turn (after an event, it keeps its place). */
		take(flow: Flow): Item {
			const q = this.flows.get(flow)!;
			const it = q.items[q.head++]!;
			this.bytes -= it.size;
			if (q.head === q.items.length) {
				this.flows.delete(flow);
				return it;
			}
			if (q.head >= 1024 && q.head * 2 >= q.items.length) {
				q.items = q.items.slice(q.head);
				q.head = 0;
			}
			if (it.size > 0) {
				this.flows.delete(flow);
				this.flows.set(flow, q);
			}
			return it;
		}

		/** Past the cap: `flow`'s queue leaves at once, in order. */
		flush(flow: Flow): void {
			while (this.flows.has(flow)) this.take(flow).run(true);
		}

		drop(flow: Flow): void {
			const q = this.flows.get(flow);
			if (!q) return;
			for (let i = q.head; i < q.items.length; i++) this.bytes -= q.items[i]!.size;
			this.flows.delete(flow);
		}

		clear(): void {
			this.flows.clear();
			this.bytes = 0;
			if (this.timer !== null) clock.cancel(this.timer);
			this.timer = null;
		}

		/** Sends what may leave, a flow at a time in turn (a paused flow waits here), and times the next wake. */
		pump(): void {
			if (this.busy) return;
			this.busy = true;
			if (this.timer !== null) clock.cancel(this.timer);
			this.timer = null;
			let wait = -1;
			try {
				for (;;) {
					const t = clock.now(), s = current;
					if (s) this.tokens = Math.min(SHAPE_BURST, this.tokens + ((t - this.stamp) * s.bps) / 8000);
					this.stamp = t;
					// The first flow in turn whose head's delay is over and the bucket allows; else the soonest wake.
					// Events cost no bytes: they pass even while the first due bytes wait for the bucket.
					let next: Item | undefined, short: Item | undefined;
					wait = -1;
					for (const [flow, q] of this.flows) {
						if (this.holdsPaused && flow.paused) continue;
						const head = q.items[q.head]!;
						const due = s ? head.at + s.rttMs / 2 - t : 0;
						if (due > 0) {
							if (wait < 0 || due < wait) wait = due;
							continue;
						}
						if (head.size === 0 || (!short && (!s || this.tokens >= Math.min(head.size, SHAPE_BURST)))) { next = head; break; }
						short ??= head;
					}
					if (!next) {
						if (short && s) {
							const w = ((Math.min(short.size, SHAPE_BURST) - this.tokens) * 8000) / s.bps;
							wait = wait < 0 ? w : Math.min(wait, w);
						}
						break;
					}
					if (s) this.tokens -= next.size;
					this.take(next.flow).run(true);
				}
			} finally {
				this.busy = false;
			}
			if (wait >= 0) this.timer = clock.after(() => this.pump(), Math.max(1, Math.ceil(wait)));
		}
	}
	const up = new Lane(false), down = new Lane(true);
	const item = (flow: Flow, size: number, run: (waited: boolean) => void): Item => ({ at: clock.now(), size, flow, run });
	const newFlow = (): Flow => ({ up: 0, paused: false, dead: false, drainDue: false, closeDue: false });

	const out: NetBackend & { shape(s: NetShape | null): void } = {
		connect(addr, ev: NetConnectionEvents): NetConnection {
			const flow = newFlow();
			const toGuest = (size: number, f: () => void) => {
				if (!flow.dead) down.put(item(flow, size, () => { if (!flow.dead) f(); }));
			};
			const conn = inner.connect(addr, {
				onConnect: () => toGuest(0, () => ev.onConnect()),
				onData: (d) => toGuest(d.length, () => ev.onData(d)),
				onEnd: () => toGuest(0, () => ev.onEnd()),
				onDrain: () => toGuest(0, () => ev.onDrain()),
				onClose: (e) => {
					flow.closeDue = true;
					toGuest(0, () => { flow.dead = true; ev.onClose(e); });
				},
			});
			// Bytes that waited here left: that frees room in the guest's window, which the inner backend does not say.
			// Said once after the caller's turn (a cap flush runs inside the stack's own write).
			const drained = () => {
				if (flow.drainDue) return;
				flow.drainDue = true;
				queueMicrotask(() => {
					flow.drainDue = false;
					if (!flow.dead) ev.onDrain();
				});
			};
			const toServer = (size: number, f: () => void) => {
				if (flow.dead) return;
				flow.up += size;
				up.put(item(flow, size, (waited) => {
					flow.up -= size;
					f();
					if (waited && size) drained();
				}));
			};
			return {
				write: (data) => toServer(data.length, () => conn.write(data)),
				end: () => toServer(0, () => conn.end()),
				destroy() {
					flow.dead = true;
					flow.up = 0;
					up.drop(flow);
					down.drop(flow);
					conn.destroy();
				},
				pause() {
					flow.paused = true;
					conn.pause();
				},
				resume() {
					flow.paused = false;
					conn.resume();
					down.pump();
				},
				get buffered() { return conn.buffered + flow.up; },
			};
		},
		lookup: (name) => inner.lookup(name),
		shape(s) {
			current = s;
			up.pump();
			down.pump();
		},
	};
	if (inner.udp) {
		const innerUdp = inner.udp.bind(inner);
		out.udp = (addr, ev: NetDatagramEvents): NetDatagramSocket => {
			const flow = newFlow();
			const toGuest = (size: number, f: () => void) => {
				if (!flow.dead) down.put(item(flow, size, () => { if (!flow.dead) f(); }));
			};
			const sock = innerUdp(addr, {
				onMessage: (d) => toGuest(d.length, () => ev.onMessage(d)),
				onClose: (e) => {
					flow.closeDue = true;
					toGuest(0, () => { flow.dead = true; ev.onClose(e); });
				},
			});
			return {
				send: (data) => { if (!flow.dead) up.put(item(flow, data.length, () => sock.send(data))); },
				close() {
					flow.dead = true;
					up.drop(flow);
					down.drop(flow);
					sock.close();
				},
			};
		};
	}
	if (inner.ping) out.ping = inner.ping.bind(inner);
	if (inner.saveState) out.saveState = inner.saveState.bind(inner);
	if (inner.restoreState) out.restoreState = inner.restoreState.bind(inner);
	out.close = () => {
		// A close the inner backend gave already still reaches the guest, after what came before it.
		for (const flow of [...down.flows.keys()]) if (flow.closeDue) down.flush(flow);
		up.clear();
		down.clear();
		inner.close?.();
	};
	return out;
}
