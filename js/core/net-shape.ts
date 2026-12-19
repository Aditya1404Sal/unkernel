// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// A NetBackend wrapper that shapes traffic to a rate and a delay: each direction (the guest's writes and datagrams, the
// server's data and datagrams) waits rttMs/2, then leaves through a token bucket at bps. Order is kept per connection and
// flow; with no shape (null) everything passes at once and what was queued is released.
import type { NetBackend, NetConnection, NetConnectionEvents, NetDatagramEvents, NetDatagramSocket } from "./net.ts";

/** The rate (bits per second) and the round trip (ms) a backend's traffic is held to. */
export interface NetShape { bps: number; rttMs: number }

/** The most a direction sends at once after being idle. */
export const SHAPE_BURST = 16 * 1024;

/** The clock shaping runs on (the page's own by default). */
export interface ShapeClock { now(): number; after(f: () => void, ms: number): unknown; cancel(handle: unknown): void }
const REAL_CLOCK: ShapeClock = { now: () => performance.now(), after: (f, ms) => setTimeout(f, ms), cancel: (h) => clearTimeout(h as ReturnType<typeof setTimeout>) };

/** One connection or flow: its queued bytes (guest to server), whether the stack paused it, whether it is over. */
interface Flow { up: number; paused: boolean; dead: boolean }
/** Something waiting in a direction: when it came, its size in bytes (0 for an event), what it belongs to and what it does. */
interface Item { at: number; size: number; flow: Flow; run(): void }

export function shapedBackend(inner: NetBackend, clock: ShapeClock = REAL_CLOCK): NetBackend & { shape(s: NetShape | null): void } {
	let current: NetShape | null = null;

	/** One direction: its queue, its bucket and the timer for its head. */
	class Lane {
		queue: Item[] = [];
		tokens = SHAPE_BURST;
		stamp = clock.now();
		timer: unknown = null;
		busy = false;

		/** `it` leaves now (shape off and nothing of its flow queued) or waits its turn. */
		put(it: Item): boolean {
			if (!current && !this.queue.some((q) => q.flow === it.flow)) {
				it.run();
				return false;
			}
			this.queue.push(it);
			this.pump();
			return true;
		}

		drop(flow: Flow): void {
			this.queue = this.queue.filter((q) => q.flow !== flow);
		}

		clear(): void {
			this.queue = [];
			if (this.timer !== null) clock.cancel(this.timer);
			this.timer = null;
		}

		/** Sends what may leave, in order (a paused flow's items stay), and times the next wake. */
		pump(): void {
			if (this.busy) return;
			this.busy = true;
			if (this.timer !== null) clock.cancel(this.timer);
			this.timer = null;
			let wait = -1;
			try {
				const t = clock.now();
				const s = current;
				if (s) this.tokens = Math.min(SHAPE_BURST, this.tokens + ((t - this.stamp) * s.bps) / 8000);
				this.stamp = t;
				for (let i = 0; i < this.queue.length;) {
					const it = this.queue[i]!;
					if (it.flow.paused) {
						i++;
						continue;
					}
					if (s) {
						const ready = it.at + s.rttMs / 2, need = Math.min(it.size, SHAPE_BURST);
						if (ready > t) { wait = ready - t; break; }
						if (this.tokens < need) { wait = ((need - this.tokens) * 8000) / s.bps; break; }
						this.tokens -= it.size;
					}
					this.queue.splice(i, 1);
					it.run();
				}
			} finally {
				this.busy = false;
			}
			if (wait >= 0) this.timer = clock.after(() => this.pump(), Math.max(1, Math.ceil(wait)));
		}
	}
	const up = new Lane(), down = new Lane();
	const item = (flow: Flow, size: number, run: () => void): Item => ({ at: clock.now(), size, flow, run });

	const out: NetBackend & { shape(s: NetShape | null): void } = {
		connect(addr, ev: NetConnectionEvents): NetConnection {
			const flow: Flow = { up: 0, paused: false, dead: false };
			const toGuest = (size: number, f: () => void) => {
				if (!flow.dead) down.put(item(flow, size, () => { if (!flow.dead) f(); }));
			};
			const conn = inner.connect(addr, {
				onConnect: () => toGuest(0, () => ev.onConnect()),
				onData: (d) => toGuest(d.length, () => ev.onData(d)),
				onEnd: () => toGuest(0, () => ev.onEnd()),
				onDrain: () => toGuest(0, () => ev.onDrain()),
				onClose: (e) => toGuest(0, () => { flow.dead = true; ev.onClose(e); }),
			});
			const toServer = (size: number, f: () => void) => {
				if (flow.dead) return;
				let waited = false;
				flow.up += size;
				waited = up.put(item(flow, size, () => {
					flow.up -= size;
					f();
					// Bytes that waited here left: that frees room in the guest's window, which the inner backend does not say.
					if (waited && size && !flow.dead) ev.onDrain();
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
			const flow: Flow = { up: 0, paused: false, dead: false };
			const toGuest = (size: number, f: () => void) => {
				if (!flow.dead) down.put(item(flow, size, () => { if (!flow.dead) f(); }));
			};
			const sock = innerUdp(addr, {
				onMessage: (d) => toGuest(d.length, () => ev.onMessage(d)),
				onClose: (e) => toGuest(0, () => { flow.dead = true; ev.onClose(e); }),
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
		up.clear();
		down.clear();
		inner.close?.();
	};
	return out;
}
