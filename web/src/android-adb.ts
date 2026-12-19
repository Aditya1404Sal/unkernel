// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// adb in the page: with Allow adb on, the tab's phone is offered on the person's own relay (its /adb/ WebSocket,
// adb-wire.ts), which then listens on adb's port for it; each adb client it takes is piped to adbd's vsock port in the
// phone. adbd runs while the offer stands; no snapshot holds adbd or a computer's name in the phone's adb key files.
import type { KernelHandle } from "../../js/core/instance.ts";
import type { VsockConnection } from "../../js/core/vsock.ts";
import { ADB_PROTOCOL, ADB_WINDOW, AdbWireError, adbPortOf, decodeAdbFrame, encodeAdbFrame, type AdbFrame } from "./adb-wire.ts";
import { execWithin, firstLine } from "./android-manifest.ts";
import { androidUi, phoneDebugOf, uiPhoneDebug, type AdbUi } from "./android-ui.ts";
import type { RelayUse } from "./wasmdroid-relay.ts";
import {
	ADB_CHECKING, ADB_CONNECTED, ADB_RELAY_NONE, ADB_RELAY_OLD, ADB_RELAY_RUNNING, ADB_STARTING, ADB_WAITING, adbBusy, adbStartFailed, adbStopFailed, adbStopNote,
} from "./wasmdroid-text.ts";
import { isLoopbackHost } from "./wasmdroid-wisp.ts";

export { adbBusy } from "./wasmdroid-text.ts";

/** adbd's vsock port in the phone. */
export const ADB_VSOCK_PORT = 5555;
/** adbd on vsock only, restarted there if it ran (Developer options start it on TCP); Android's adb setting on. */
export const ADBD_START_SH = `setprop service.adb.listen_addrs vsock:${ADB_VSOCK_PORT}; [ "$(getprop init.svc.adbd)" = running ] && setprop ctl.restart adbd; settings put global adb_enabled 1`;
/** Android's adb setting off and adbd stopped; vsock stays adbd's only address. */
export const ADBD_STOP_SH = "settings put global adb_enabled 0; setprop ctl.stop adbd";
const KEYS = "/data/misc/adb/adb_keys", TEMP_KEYS = "/data/misc/adb/adb_temp_keys.xml";
/** Each adb_keys line keeps its key, not its " user@host"; the binary temp key file, which names it too, goes. */
export const ADB_KEYS_STRIP_SH = `if [ -s ${KEYS} ]; then k=$(cut -d' ' -f1 ${KEYS}) && printf '%s\\n' "$k" > ${KEYS}; fi; rm -f ${TEMP_KEYS}`;
/** Holds when no adbd runs and no key file names a computer. */
export const ADB_GONE_SH = `[ -z "$(pidof adbd)" ] && ! grep -qs ' ' ${KEYS} && [ ! -e ${TEMP_KEYS} ]`;
/** Allow adb off and every snapshot: stop, wait for adbd to go (5 s at most), strip; its status is ADB_GONE_SH's. */
export const ADB_OFF_SH = `${ADBD_STOP_SH}; for i in $(seq 1 50); do [ -z "$(pidof adbd)" ] && break; sleep 0.1; done; ${ADB_KEYS_STRIP_SH}; ${ADB_GONE_SH}`;

/** The relay's port when the page uses no relay on this computer (the relay's own default). */
export const ADB_RELAY_PORT = 6001;
/** How long a look for the relay waits for each answer: long enough for the browser's local-network question. */
export const PROBE_MS = 20_000;
/** A guest command's budget, and a vsock connection's. */
const EXEC_MS = 15_000, CONNECT_MS = 5_000;
/** adbd's bytes wait while this much is queued on the WebSocket (the relay keeps no window towards adb). */
const SEND_HIGH = 4 << 20, SEND_WAIT_MS = 20;

type OpenWs = (url: string, protocol: string) => WebSocket;
const openWs: OpenWs = (url, protocol) => (protocol ? new WebSocket(url, protocol) : new WebSocket(url));
const portOf = (u: URL) => u.port || (u.protocol === "wss:" ? "443" : "80");

/** adb's WebSocket on the relay: the relay on this computer the page uses (typed, a link's or a local build's), else 6001's. */
export function adbRelayUrl(use: RelayUse): string {
	let port = String(ADB_RELAY_PORT);
	try {
		if (use.kind === "own" && use.loopback) port = portOf(new URL(use.url));
		else if (use.kind === "local") {
			const u = new URL(`ws://${use.host}/`);
			if (isLoopbackHost(u.hostname)) port = portOf(u);
		}
	} catch { /* not an address: the default */ }
	return `ws://127.0.0.1:${port}/adb/`;
}

/** One socket: opened with `protocol` ("other": opened without it), or not; closed at once, no frame sent. */
function knock(url: string, protocol: string, open: OpenWs, ms: number): Promise<"open" | "other" | "fail"> {
	return new Promise((resolve) => {
		let ws: WebSocket;
		try {
			ws = open(url, protocol);
		} catch {
			return resolve("fail");
		}
		const done = (r: "open" | "other" | "fail") => {
			clearTimeout(timer);
			ws.onopen = null;
			ws.onerror = null;
			ws.onclose = null;
			try {
				ws.close();
			} catch { /* closed */ }
			resolve(r);
		};
		const timer = setTimeout(() => done("fail"), ms);
		ws.onopen = () => done(!protocol || ws.protocol === protocol ? "open" : "other");
		ws.onerror = () => done("fail");
		ws.onclose = () => done("fail");
	});
}

/**
 * Whether the person's relay answers at `url`: "running" (the adb protocol), "old" (a relay that refuses it but serves
 * Wisp: the browser fails the adb socket, a plain one opens) or "none". Each socket is closed before any frame.
 */
export async function probeRelay(url: string, open: OpenWs = openWs, ms = PROBE_MS): Promise<"running" | "old" | "none"> {
	const adb = await knock(url, ADB_PROTOCOL, open, ms);
	if (adb !== "fail") return adb === "open" ? "running" : "old";
	return (await knock(url, "", open, ms)) === "open" ? "old" : "none";
}

/** The port the pane's command names: the relay's once it listens, else the phone's own. */
export const adbPortShown = (a: AdbUi, phone: number) => a.port ?? adbPortOf(phone);

/** The relay's line in the pane (null before any look): its words, its tone, and whether Check again shows. */
export function adbStatus(a: AdbUi, phone = 0): { text: string; tone: "ok" | "warn" | null; again: boolean } | null {
	switch (a.relay) {
		case "unknown": return null;
		case "checking": return { text: ADB_CHECKING, tone: null, again: false };
		case "none": return { text: ADB_RELAY_NONE, tone: "warn", again: true };
		case "old": return { text: ADB_RELAY_OLD, tone: "warn", again: true };
	}
	if (!a.allow) return { text: ADB_RELAY_RUNNING, tone: "ok", again: false };
	switch (a.link) {
		case "starting": return { text: ADB_STARTING, tone: null, again: false };
		case "waiting": return { text: ADB_WAITING, tone: "ok", again: false };
		case "connected": return { text: ADB_CONNECTED, tone: "ok", again: false };
		case "busy": return { text: adbBusy(adbPortShown(a, phone)), tone: "warn", again: true };
		case "failed": return { text: ADB_RELAY_RUNNING, tone: "warn", again: true };
		default: return { text: ADB_RELAY_RUNNING, tone: "ok", again: false };
	}
}

/** The status line `adb`: the states in words, never a port, an address or a key. */
const adbLine = (a: AdbUi) => (a.allow ? `allowed; relay ${a.relay}; ${a.link}` : a.relay === "unknown" ? "off" : `off; relay ${a.relay}`);

export type SnapshotKind = "save" | "share";

/** adb's session, as the page and the adb pane call it. */
export interface AdbApi {
	/** Allow adb on (a look for the relay, then the link) or off (the link closed, adbd stopped, key names stripped). */
	allow(on: boolean): Promise<void>;
	/** Check again: the look again, and the link while Allow adb is on. */
	check(): Promise<void>;
	/** The link closed, adbd stopped and key names stripped; a share also leaves Allow adb off. Rejects when the phone keeps either. */
	beforeSnapshot(kind: SnapshotKind): Promise<void>;
	/** After a beforeSnapshot: a link that was up comes back (adbd and the offer again); after a share nothing. */
	afterSnapshot(kind: SnapshotKind): void;
	/** The machine ended: the link closes and Allow adb goes off (no guest command). */
	machineEnded(): void;
}

/** An adb client the relay opened, piped to its own vsock connection. */
interface Conn {
	id: number;
	phone: number;
	ws: WebSocket;
	gone: boolean;
	v: VsockConnection | null;
	w: WritableStreamDefaultWriter<Uint8Array | string> | null;
	/** The writes to adbd, in the order the relay sent them, then the close. */
	chain: Promise<void>;
}

/**
 * The session of the tab's phone `phone()` on the machine `vm()`, to the relay `relayUse()` names (adbRelayUrl);
 * `ws` opens a WebSocket (the browser's by default), `status` gets the status line on each change of state.
 */
export function adbBridge(o: { phone: () => number; vm: () => KernelHandle | null; relayUse: () => RelayUse; ws?: OpenWs; status?: (line: string) => void }): AdbApi {
	const open = o.ws ?? openWs;
	/** A newer allow, check, snapshot or end stops an older flow at its next step. */
	let gen = 0;
	let ws: WebSocket | null = null;
	/** The phone the standing offer names (-1: none). */
	let offered = -1;
	const conns = new Map<number, Conn>();
	/** From beforeSnapshot to afterSnapshot: nothing starts; `after` is what afterSnapshot does. */
	let held = false;
	let after: "link" | "look" | null = null;
	/** adb connected since Allow adb went on: turning it off names adb disconnect. */
	let used = false;
	/** The guest commands, one after another (a start never runs after a snapshot's stop). */
	let guest: Promise<unknown> = Promise.resolve();
	let said = "";

	const ui = () => phoneDebugOf(androidUi.get(), o.phone()).adb;
	/** The relay's state once a look in flight is cut short (by Off, a snapshot or the machine's end): not known. */
	const lookCut = () => (ui().relay === "checking" ? "unknown" : ui().relay);
	function patch(p: Partial<AdbUi>) {
		uiPhoneDebug(o.phone(), (d) => ({ adb: { ...d.adb, ...p } }));
		const line = adbLine(ui());
		if (line !== said) o.status?.((said = line));
	}
	const sendOn = (w: WebSocket, f: AdbFrame) => {
		if (w === ws && w.readyState === 1) w.send(encodeAdbFrame(f));
	};
	function inGuest(script: string): Promise<string> {
		const run = async () => {
			const vm = o.vm();
			if (!vm) return "no phone runs";
			try {
				const r = await execWithin(vm, EXEC_MS, "sh", ["-c", script]);
				return r.exitCode === 0 ? "" : firstLine(`${r.stderr}${r.stdout}`.trim() || `exit ${r.exitCode}`);
			} catch (e) {
				return firstLine(e);
			}
		};
		const p = guest.then(run, run);
		guest = p;
		return p;
	}

	/** Ends a client: the relay is told when `tell`; adbd's side closes after the writes queued before. */
	function end(c: Conn, tell: boolean) {
		if (c.gone) return;
		c.gone = true;
		conns.delete(c.id);
		if (tell) sendOn(c.ws, { op: "close", phone: c.phone, conn: c.id });
		const close = () => c.v?.close();
		c.chain = c.chain.then(close, close);
		if (conns.size === 0 && c.ws === ws && ui().link === "connected") patch({ link: "waiting" });
	}

	/** The offer withdrawn, the WebSocket closed, every client ended. */
	function unlink() {
		const w = ws;
		ws = null;
		if (w) {
			if (offered >= 0 && w.readyState === 1) w.send(encodeAdbFrame({ op: "withdraw", phone: offered }));
			w.onopen = null;
			w.onmessage = null;
			w.onclose = null;
			w.onerror = null;
			try {
				w.close();
			} catch { /* closed */ }
		}
		offered = -1;
		for (const c of [...conns.values()]) end(c, false);
	}

	/** adbd's bytes to the relay, in frames of at most ADB_WINDOW; its end closes the client. */
	async function pump(c: Conn, v: VsockConnection) {
		const r = v.readable.getReader();
		try {
			for (;;) {
				const { done, value } = await r.read();
				if (done || c.gone) break;
				for (let at = 0; at < value.length; at += ADB_WINDOW) sendOn(c.ws, { op: "data", phone: c.phone, conn: c.id, bytes: value.subarray(at, at + ADB_WINDOW) });
				while (!c.gone && c.ws.bufferedAmount > SEND_HIGH) await new Promise((t) => setTimeout(t, SEND_WAIT_MS));
			}
		} catch { /* reset */ }
		end(c, true);
	}

	/** An adb client: a vsock connection to adbd. One refused (adbd starting or stopped) is closed quietly: adb tries again. */
	function opened(w: WebSocket, id: number) {
		const vm = o.vm();
		const c: Conn = { id, phone: offered, ws: w, gone: false, v: null, w: null, chain: Promise.resolve() };
		conns.set(id, c);
		c.chain = (async () => {
			let v: VsockConnection;
			try {
				if (!vm?.vsock) throw new Error("no vsock");
				v = await vm.vsock.connect(ADB_VSOCK_PORT, { timeout: CONNECT_MS });
			} catch {
				return end(c, true);
			}
			if (c.gone) return v.close();
			c.v = v;
			c.w = v.writable.getWriter();
			used = true;
			if (ui().link !== "connected") patch({ link: "connected" });
			void pump(c, v);
		})();
	}

	/** The relay's bytes to adbd, then their credit. */
	function data(c: Conn, bytes: Uint8Array) {
		const n = bytes.length;
		c.chain = c.chain.then(async () => {
			if (!c.w) return;
			await c.w.write(bytes);
			sendOn(c.ws, { op: "credit", phone: c.phone, conn: c.id, bytes: n });
		}).catch(() => end(c, true));
	}

	/** The relay listens for the phone: adbd starts (queued before any later stop), then adb connect is awaited. */
	function listening(w: WebSocket, port: number) {
		const g = gen;
		patch({ port });
		void inGuest(ADBD_START_SH).then((why) => {
			if (g !== gen || w !== ws) return;
			if (!why) return patch({ link: "waiting", note: null });
			unlink();
			patch({ link: "failed", port: null, note: adbStartFailed(why) });
		});
	}

	function frame(w: WebSocket, e: MessageEvent) {
		if (w !== ws || !(e.data instanceof ArrayBuffer)) return;
		let f: AdbFrame;
		try {
			f = decodeAdbFrame(new Uint8Array(e.data));
		} catch (err) {
			if (err instanceof AdbWireError) return;
			throw err;
		}
		// A frame for another phone, or for a client the page does not know (it can come after the page's own close).
		if (f.phone !== offered) return;
		const c = "conn" in f ? conns.get(f.conn) : undefined;
		switch (f.op) {
			case "listening": return listening(w, f.port);
			case "busy":
				// Nothing was given to withdraw.
				offered = -1;
				unlink();
				return patch({ link: "busy", port: null });
			case "open": return c ? undefined : opened(w, f.conn);
			case "data": return c && data(c, f.bytes);
			case "close": return c && end(c, false);
		}
	}

	/** The WebSocket with the adb protocol, offering the tab's phone. */
	function link(first: Partial<AdbUi> = {}) {
		unlink();
		let w: WebSocket;
		try {
			w = open(adbRelayUrl(o.relayUse()), ADB_PROTOCOL);
		} catch {
			return patch({ ...first, relay: "none", link: "off", port: null });
		}
		const phone = o.phone();
		ws = w;
		offered = phone;
		w.binaryType = "arraybuffer";
		patch({ ...first, link: "starting", port: null });
		w.onopen = () => {
			if (w !== ws) return;
			// A browser that opened it without the protocol reached an older relay.
			if (w.protocol !== ADB_PROTOCOL) {
				unlink();
				return patch({ relay: "old", link: "off" });
			}
			w.send(encodeAdbFrame({ op: "offer", phone }));
		};
		w.onmessage = (e) => frame(w, e);
		w.onclose = () => {
			if (w !== ws) return;
			unlink();
			patch({ relay: "none", link: "off", port: null });
		};
	}

	/** Looks for the relay, then links while Allow adb is on and the relay runs adb. */
	async function lookThenLink(g: number, first: Partial<AdbUi> = {}) {
		patch({ ...first, relay: "checking" });
		const r = await probeRelay(adbRelayUrl(o.relayUse()), open);
		if (g !== gen) return;
		if (r === "running" && ui().allow) link({ relay: r });
		else patch({ relay: r });
	}

	return {
		async allow(on) {
			const g = ++gen;
			const port = adbPortShown(ui(), o.phone());
			const note = on || !used ? null : adbStopNote(port);
			used = false;
			unlink();
			if (!on) {
				after = null;
				patch({ allow: false, relay: lookCut(), link: "off", port: null, note });
				if (held) return;
				const why = await inGuest(ADB_OFF_SH);
				if (why && g === gen) patch({ note: adbStopFailed(why) });
				return;
			}
			if (held) {
				after = "look";
				return patch({ allow: true, link: "off", port: null, note: null });
			}
			await lookThenLink(g, { allow: true, link: "off", port: null, note: null });
		},
		async check() {
			const g = ++gen;
			const allowed = ui().allow;
			unlink();
			if (held) {
				after = allowed ? "look" : null;
				return patch({ link: "off", port: null, note: null });
			}
			await lookThenLink(g, { link: "off", port: null, note: null });
		},
		async beforeSnapshot(kind) {
			++gen;
			const a = ui();
			held = true;
			// After a save: a link that was up comes back, a look in flight runs again; a busy or failed link stays so.
			const up = a.link === "starting" || a.link === "waiting" || a.link === "connected";
			after = kind === "save" && a.allow ? (up ? "link" : a.relay === "checking" ? "look" : null) : null;
			const note = kind === "share" && used ? adbStopNote(adbPortShown(a, o.phone())) : a.note;
			if (kind === "share") used = false;
			unlink();
			patch({ ...(kind === "share" ? { allow: false } : {}), relay: lookCut(), link: up ? "off" : a.link, port: null, note });
			const why = await inGuest(ADB_OFF_SH);
			if (why) throw new Error(adbStopFailed(why));
		},
		afterSnapshot() {
			if (!held) return;
			held = false;
			const next = after;
			after = null;
			if (!ui().allow || !o.vm()) return;
			const g = ++gen;
			if (next === "link") link();
			else if (next === "look") void lookThenLink(g);
		},
		machineEnded() {
			++gen;
			held = false;
			after = null;
			used = false;
			unlink();
			patch({ allow: false, relay: lookCut(), link: "off", port: null, note: null });
		},
	};
}
