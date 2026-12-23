// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// A fake AI link room (the Worker's LinkRoom messages) and a fake agent's program (the Go program's order) for the link's
// tests, on fake-rtc.ts's peers; every delivery runs on a microtask.

import { checkWords, commitOf, FP_RE, fpMacOk, helloMac, LINK_NAMES, sdpMac, sdpMacOk, shareKeys, type ShareKeys } from "../src/share-key.ts";
import { sdpFingerprint, sdpWithoutAddresses, type RoomSocket } from "../src/share-signal.ts";
import type { PeerEnv } from "../src/share.ts";
import type { FakePeer, RtcChannel } from "./fake-rtc.ts";

type LSide = "page" | "agent";
type Msg = Record<string, unknown>;
const OTHER: Record<LSide, LSide> = { page: "agent", agent: "page" };
const CONTROL = new Set(["joined", "commit", "hello", "approved", "cancel", "bye"]);
const CANCEL_WHYS = new Set(["no-path", "unverified", "stalled", "broken"]);
const ICE = [{ urls: ["stun:stun.cloudflare.com:3478"] }];
export const SEAT_MS = 60000, SETUP_MS = 600000;
const token = () => Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("base64url");
const json = (m: unknown) => JSON.stringify(m);
const later = (f: () => void, ms: number) => {
	const h = setTimeout(f, ms);
	(h as { unref?(): void }).unref?.();
	return h;
};

/** One socket between a client and the room. */
class LinkSock implements RoomSocket {
	binaryType: BinaryType = "blob";
	onmessage: ((ev: MessageEvent) => unknown) | null = null;
	onclose: ((ev: CloseEvent) => unknown) | null = null;
	shut = false;
	readonly url: string;
	readonly #room: FakeLinkRoom;
	constructor(room: FakeLinkRoom, url: string) {
		this.#room = room;
		this.url = url;
	}
	send(text: string): void {
		if (this.shut) return;
		queueMicrotask(() => this.#room.message(this, text));
	}
	close(code = 1000): void {
		if (this.shut) return;
		this.shut = true;
		queueMicrotask(() => {
			this.#room.closed(this);
			this.onclose?.({ code } as CloseEvent);
		});
	}
	/** A frame from the room; frames queued before a close still arrive first, as on a real socket. */
	deliver(text: string, binary: boolean): void {
		if (this.shut) return;
		const data = binary ? new TextEncoder().encode(text).buffer : text;
		queueMicrotask(() => this.onmessage?.({ data } as MessageEvent));
	}
	/** Closed by the room or the network: the client hears `code`. */
	drop(code: number): void {
		if (this.shut) return;
		this.shut = true;
		queueMicrotask(() => this.onclose?.({ code } as CloseEvent));
	}
}

interface Seat { token: string; sock: LinkSock | null }
interface Rec { phase: "open" | "joined" | "approved"; page: Seat; agent: Seat | null; committed: boolean; hellos: Set<LSide> }

/** The room: one link's LinkRoom in memory. */
export class FakeLinkRoom {
	/** Each client message but pings: its side, its `t`, the message. */
	readonly log: Array<[LSide, string, Msg]> = [];
	/** Pings per side, and every socket's URL. */
	readonly pings = { page: 0, agent: 0 };
	readonly urls: string[] = [];
	/** Why the room last ended. */
	ended: string | null = null;
	/** Frames as binary (serve-local's) instead of text (the Worker's). */
	binary = false;
	/** Out of reach (offline, a deploy not yet serving): every socket drops 1006 at once. */
	down = false;
	#id: string | null = null;
	#rec: Rec | null = null;
	#queues: Record<LSide, Msg[]> = { page: [], agent: [] };
	#timers = new Map<string, ReturnType<typeof setTimeout>>();
	#late = new Map<string, Msg[]>();

	/** roomLink's `make`, and the agent's: a socket to the room at `url`. */
	socket(url: string): RoomSocket {
		this.urls.push(url);
		const u = new URL(url);
		const sock = new LinkSock(this, url);
		const id = /^\/link\/([0-9a-f]{32})$/.exec(u.pathname)?.[1] ?? "";
		queueMicrotask(() => this.#connect(id, u.searchParams.get("side"), sock, u.searchParams.get("back") === "1", u.searchParams.get("token") ?? ""));
		return sock;
	}

	/** The room's id (from the page's first open), and whether each seat is held. */
	get id() {
		return this.#id;
	}
	seat(side: LSide): boolean {
		return !!this.#rec?.[side];
	}
	get phase() {
		return this.#rec?.phase ?? null;
	}
	/** The page's messages of type `t`. */
	sent(t: string): Msg[] {
		return this.log.filter(([s, tt]) => s === "page" && tt === t).map(([, , m]) => m);
	}

	/** A deploy: every socket drops 1006, the room is forgotten (a back=1 is then 4404). */
	restart(): void {
		const rec = this.#rec;
		this.#reset();
		for (const s of [rec?.page.sock, rec?.agent?.sock]) s?.drop(1006);
	}

	/** The network drops `side`'s socket: that client hears `code`, the room the close. */
	dropSocket(side: LSide, code = 1006): void {
		const sock = this.#rec?.[side]?.sock;
		if (!sock) return;
		sock.drop(code);
		this.closed(sock);
	}

	#reset() {
		for (const h of this.#timers.values()) clearTimeout(h);
		this.#timers.clear();
		this.#rec = null;
		this.#queues = { page: [], agent: [] };
	}

	#put(sock: LinkSock, m: Msg) {
		sock.deliver(json(m), this.binary);
	}

	#connect(id: string, side: string | null, sock: LinkSock, back: boolean, given: string): void {
		if (this.down) return sock.drop(1006);
		if (side !== "page" && side !== "agent") return sock.drop(4400);
		if (side === "page" && !back && !this.#rec) this.#id = id;
		if (id !== this.#id) return sock.drop(4404);
		const rec = this.#rec;
		if (back) {
			const seat = rec?.[side];
			if (seat && given === seat.token) return this.#rejoin(side, sock);
			const late = side === "agent" ? this.#late.get(given) : undefined;
			if (late) {
				this.#late.delete(given);
				for (const m of late) this.#put(sock, m);
				return sock.drop(1000);
			}
			return sock.drop(seat ? 4409 : 4404);
		}
		if (side === "page") {
			if (rec) return sock.drop(4409);
			this.#rec = { phase: "open", page: { token: token(), sock }, agent: null, committed: false, hellos: new Set() };
			this.#queues = { page: [], agent: [] };
			return this.#put(sock, { t: "open", token: this.#rec.page.token });
		}
		if (!rec) return sock.drop(4404);
		if (rec.agent) return sock.drop(4409);
		Object.assign(rec, { phase: "joined", agent: { token: token(), sock }, committed: false, hellos: new Set() });
		this.#queues.agent = [];
		this.#arm("setup", SETUP_MS, () => this.#letAgentGo([{ t: "refuse", why: "expired" }], "expired", { t: "cancel", why: "expired" }));
		this.#put(sock, { t: "joined", ice: ICE, token: rec.agent!.token });
		this.#deliver("page", { t: "joined", ice: ICE });
	}

	#rejoin(side: LSide, sock: LinkSock) {
		const rec = this.#rec!;
		const other = OTHER[side];
		rec[side]!.sock?.drop(4000);
		this.#disarm(`seat-${side}`);
		rec[side]!.sock = sock;
		this.#put(sock, rec.phase === "open" ? { t: "rejoined" } : { t: "rejoined", ice: ICE });
		for (const m of this.#queues[side].splice(0)) this.#put(sock, m);
		if (rec[other] && !rec[other]!.sock) this.#put(sock, { t: "gone" });
		this.#deliver(other, { t: "back" });
	}

	#sideOf(sock: LinkSock): LSide | null {
		const rec = this.#rec;
		return rec?.page.sock === sock ? "page" : rec?.agent?.sock === sock ? "agent" : null;
	}

	message(sock: LinkSock, text: string): void {
		const side = this.#sideOf(sock);
		if (!side) return;
		let msg: Msg;
		try {
			msg = JSON.parse(text);
		} catch {
			msg = {};
		}
		if (msg.t === "ping") {
			this.pings[side]++;
			return this.#put(sock, { t: "pong" });
		}
		this.log.push([side, String(msg.t), msg]);
		if (this.#handle(side, msg) !== "bad") return;
		if (side === "page") this.#end("broken");
		else this.#letAgentGo([], "broken", { t: "cancel", why: "broken" });
	}

	/** A socket closed (its own close or the network's). */
	closed(sock: LinkSock): void {
		const side = this.#sideOf(sock);
		if (!side) return;
		this.#rec![side]!.sock = null;
		this.#deliver(OTHER[side], { t: "gone" });
		this.#arm(`seat-${side}`, SEAT_MS, () => (side === "page" ? this.#end("gone") : this.#letAgentGo([], "gone", null, false)));
	}

	#handle(side: LSide, m: Msg): "ok" | "skip" | "bad" {
		const rec = this.#rec!;
		const page = side === "page";
		const skip = page ? "skip" : "bad";
		const text = (v: unknown, max = Infinity): v is string => typeof v === "string" && v.length <= max;
		switch (m.t) {
			case "commit":
				if (page || !text(m.c, 128) || rec.phase !== "joined" || rec.committed) return "bad";
				rec.committed = true;
				this.#deliver("page", { t: "commit", c: m.c });
				return "ok";
			case "hello": {
				if (!text(m.fp) || !text(m.mac)) return "bad";
				if (!page && !(FP_RE.test(m.fp) && text(m.who, 256) && !/[\u0000-\u001f\u007f-\u009f]/.test(m.who))) return "bad";
				if (rec.phase !== "joined" || rec.hellos.has(side)) return skip;
				rec.hellos.add(side);
				this.#deliver(OTHER[side], page ? { t: "hello", fp: m.fp, mac: m.mac } : { t: "hello", fp: m.fp, mac: m.mac, who: m.who });
				return "ok";
			}
			case "sdp":
				if (m.kind !== (page ? "offer" : "answer") || !text(m.sdp) || !text(m.mac, 64)) return "bad";
				if ((m.sdp as string).split(/\r\n|\r|\n/).some((l) => l.startsWith("a=candidate") || (l.startsWith("c=") && l !== "c=IN IP4 0.0.0.0"))) return "bad";
				if (rec.phase !== "joined" && rec.phase !== "approved") return skip;
				this.#deliver(OTHER[side], { t: "sdp", kind: m.kind, sdp: m.sdp, mac: m.mac });
				return "ok";
			case "approve":
				if (!page) return "bad";
				if (rec.phase !== "joined" || rec.hellos.size !== 2) return "skip";
				rec.phase = "approved";
				this.#disarm("setup");
				this.#deliver("agent", { t: "approved" });
				return "ok";
			case "cand":
				if (rec.phase !== "approved") return skip;
				this.#deliver(OTHER[side], { t: "cand", c: m.c });
				return "ok";
			case "refuse":
				if (!page || !text(m.why)) return "bad";
				if (!rec.agent) return "skip";
				this.#letAgentGo([{ t: "refuse", why: m.why.slice(0, 300) }], "refused", null);
				return "ok";
			case "cancel": {
				const note = CANCEL_WHYS.has(m.why as string) ? { t: "cancel", why: m.why } : { t: "cancel" };
				if (!page) this.#letAgentGo([], "cancelled", note);
				else if (!rec.agent) return "skip";
				else this.#letAgentGo([note], "cancelled", null);
				return "ok";
			}
			case "bye": {
				if (!text(m.why)) return "bad";
				const note = { t: "bye", why: m.why.slice(0, 64) };
				if (page) this.#end("bye", [note]);
				else this.#letAgentGo([], "bye", note);
				return "ok";
			}
			case "free":
				if (!page) return "bad";
				if (!rec.agent) return "skip";
				this.#letAgentGo([], "freed", null);
				return "ok";
			default:
				return "bad";
		}
	}

	#letAgentGo(msgs: Msg[], why: string, toPage: Msg | null, late = true) {
		const rec = this.#rec!;
		this.#sendOff(msgs, why, late);
		this.#disarm("setup");
		this.#disarm("seat-agent");
		Object.assign(rec, { phase: "open", agent: null, committed: false, hellos: new Set() });
		this.#queues.agent = [];
		if (toPage) this.#deliver("page", toPage);
	}

	#sendOff(msgs: Msg[], why: string, late = true) {
		const all = [...msgs, { t: "end", why }];
		const seat = this.#rec!.agent!;
		if (seat.sock) {
			for (const m of all) this.#put(seat.sock, m);
			return seat.sock.drop(1000);
		}
		if (late) this.#late.set(seat.token, all);
	}

	#end(why: string, toAgent: Msg[] = []) {
		const rec = this.#rec;
		if (!rec) return;
		this.ended = why;
		if (rec.agent) this.#sendOff(toAgent, why);
		if (rec.page.sock) {
			this.#put(rec.page.sock, { t: "end", why });
			rec.page.sock.drop(1000);
		}
		this.#reset();
	}

	#deliver(side: LSide, m: Msg) {
		const seat = this.#rec?.[side];
		if (seat?.sock) return this.#put(seat.sock, m);
		if (seat && CONTROL.has(m.t as string)) this.#queues[side].push(m);
	}

	#arm(name: string, ms: number, f: () => void) {
		this.#disarm(name);
		const h = later(() => {
			if (this.#timers.get(name) !== h) return;
			this.#timers.delete(name);
			f();
		}, ms);
		this.#timers.set(name, h);
	}

	#disarm(name: string) {
		const h = this.#timers.get(name);
		if (h !== undefined) clearTimeout(h);
		this.#timers.delete(name);
	}
}

/** The made-up client name of the fake agents. */
export const WHO = "Made-up Agent 2.1";

/** The agent's program: the room's order, an answer to each offer, its ctl hello once the three channels open, pongs. */
export class FakeAgent {
	readonly got: Msg[] = [];
	readonly ctl: unknown[] = [];
	readonly fp: string;
	readonly who: string;
	words: [string, string] | null = null;
	approved = false;
	pc: FakePeer | null = null;
	readonly ch = new Map<string, RtcChannel>();
	pongs = true;
	hello = true;
	sock: RoomSocket | null = null;
	token: string | null = null;
	offers = 0;
	readonly #env: PeerEnv;
	readonly #room: FakeLinkRoom;
	readonly #k: ShareKeys;
	#pageFp: string | null = null;
	#cands: unknown[] = [];
	#lastOffer: string | null = null;
	#lastAnswer: Msg | null = null;
	#steps: Promise<void> = Promise.resolve();

	private constructor(env: PeerEnv, room: FakeLinkRoom, k: ShareKeys, fp: string, who: string) {
		this.#env = env;
		this.#room = room;
		this.#k = k;
		this.fp = fp;
		this.who = who;
	}

	/** A program run (its own certificate's `fp`) that joins the link's room. */
	static async join(env: PeerEnv, room: FakeLinkRoom, link: string, o: { fp?: string; who?: string } = {}): Promise<FakeAgent> {
		const secret = /#ai=([A-Za-z0-9_-]{22})$/.exec(link)?.[1];
		if (!secret) throw new Error("not a link");
		const fp = o.fp ?? (await env.cert()).fp;
		const a = new FakeAgent(env, room, await shareKeys(secret, LINK_NAMES), fp, o.who ?? WHO);
		a.connect();
		return a;
	}

	/** The room's socket: a join, or with the seat's token a comeback. */
	connect(back = false): void {
		const id = this.#k.room;
		const url = `ws://127.0.0.1:8505/link/${id}?side=agent${back && this.token ? `&back=1&token=${this.token}` : ""}`;
		const sock = this.#room.socket(url);
		sock.binaryType = "arraybuffer";
		this.sock = sock;
		sock.onmessage = (e) => {
			const data = e.data as unknown;
			const m = JSON.parse(typeof data === "string" ? data : new TextDecoder().decode(data as ArrayBuffer)) as Msg;
			this.got.push(m);
			this.#steps = this.#steps.then(() => this.#step(m));
		};
		sock.onclose = () => {
			if (this.sock === sock) this.sock = null;
		};
	}

	say(m: Msg): void {
		this.sock?.send(json(m));
	}

	/** Its room socket closes (a crash's, as the room sees it). */
	leaveRoom(): void {
		const s = this.sock;
		this.sock = null;
		s?.close(1006);
	}

	/** The room's messages of type `t` it got. */
	heard(t: string): Msg[] {
		return this.got.filter((m) => m.t === t);
	}

	async #step(m: Msg): Promise<void> {
		const k = this.#k;
		switch (m.t) {
			case "joined":
				this.token = m.token as string;
				this.approved = false;
				return this.say({ t: "commit", c: await commitOf(k, this.fp) });
			case "hello": {
				const fp = m.fp as string;
				if (!(await fpMacOk(k, "send", fp, m.mac as string))) throw new Error("the page's hello did not check");
				this.#pageFp = fp;
				this.say({ t: "hello", fp: this.fp, mac: await helloMac(k, "get", this.fp, this.who), who: this.who });
				this.words = await checkWords(k, fp, this.fp);
				return;
			}
			case "sdp": {
				const sdp = m.sdp as string;
				if (!(await sdpMacOk(k, "offer", sdp, m.mac as string)) || sdpFingerprint(sdp) !== this.#pageFp) throw new Error("the page's offer did not check");
				this.offers++;
				if (sdp === this.#lastOffer && this.#lastAnswer) return this.say(this.#lastAnswer);
				this.pc?.close();
				this.ch.clear();
				this.#cands = [];
				this.#lastAnswer = null;
				const pc = this.#env.peer({ certificates: [{ fp: this.fp } as unknown as RTCCertificate] }) as unknown as FakePeer;
				this.pc = pc;
				// As the Go program: its candidates go only after its answer, and only once approved.
				pc.addEventListener("icecandidate", (ev: { candidate: { toJSON(): unknown } | null }) => {
					if (!ev.candidate || this.pc !== pc) return;
					this.#cands.push(ev.candidate.toJSON());
					if (this.approved && this.#lastAnswer) this.say({ t: "cand", c: ev.candidate.toJSON() });
				});
				pc.addEventListener("datachannel", (ev: { channel: RtcChannel }) => this.#channel(pc, ev.channel));
				await pc.setRemoteDescription({ type: "offer", sdp: sdpWithoutAddresses(sdp) });
				const answer = await pc.createAnswer();
				await pc.setLocalDescription(answer);
				const a2 = sdpWithoutAddresses(answer.sdp ?? "");
				this.#lastOffer = sdp;
				const answerMsg = { t: "sdp", kind: "answer", sdp: a2, mac: await sdpMac(k, "answer", a2, sdp) };
				this.#lastAnswer = answerMsg;
				this.say(answerMsg);
				if (this.approved) for (const c of this.#cands) this.say({ t: "cand", c });
				return;
			}
			case "approved":
				this.approved = true;
				if (this.#lastAnswer) for (const c of this.#cands) this.say({ t: "cand", c });
				return;
			case "cand":
				if (this.pc && this.approved) await this.pc.addIceCandidate(m.c as RTCIceCandidateInit).catch(() => {});
				return;
		}
	}

	#channel(pc: FakePeer, c: RtcChannel): void {
		this.ch.set(c.label, c);
		c.addEventListener("open", () => {
			if (this.pc !== pc || !this.hello) return;
			if (["ctl", "net", "file"].every((l) => this.ch.get(l)?.readyState === "open")) this.send({ t: "hello", v: 1 });
		});
		if (c.label !== "ctl") return;
		c.addEventListener("message", (ev: { data?: unknown }) => {
			const d = ev.data;
			if (typeof d !== "string") return void this.ctl.push(d);
			const m = JSON.parse(d) as Msg;
			this.ctl.push(m);
			if (m.t === "ping" && this.pongs) this.send({ t: "pong", n: m.n });
		});
	}

	/** A ctl message to the page. */
	send(m: Msg): void {
		this.ch.get("ctl")?.send(json(m));
	}

	/** The page's ctl messages of type `t`. */
	fromPage(t: string): Msg[] {
		return this.ctl.filter((m): m is Msg => typeof m === "object" && m !== null && !(m instanceof ArrayBuffer) && (m as Msg).t === t);
	}
}
