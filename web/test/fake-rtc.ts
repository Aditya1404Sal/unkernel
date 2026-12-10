// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// A fake WebRTC and a fake share room for the share sessions' tests (src/share.ts). The peers' SDPs carry their
// certificate's sha-256 fingerprint and a host candidate; two peers connect once each added a remote candidate (or,
// connectEarly, with none, before Send), over fake-channel.ts's pair. The room speaks the Worker's share room protocol
// to roomLink's sockets and plays the attacker or the network as asked. Every delivery runs on a microtask, never a timer.

import { roomLink, sdpFingerprint, type RoomMsg, type RoomSocket, type Side } from "../src/share-signal.ts";
import { SHARE_JOIN_MS, type PeerEnv } from "../src/share.ts";
import { pair, type FakeChannel } from "./fake-channel.ts";

export interface FakeRtcOptions {
	/** The room swaps the fingerprint of a hello for another: send's (true) or that side's. */
	tamperHello?: true | Side;
	/** The room changes get's commitment (one character). */
	tamperCommit?: boolean;
	/** The room changes one byte of the first offer. */
	tamperSdp?: boolean;
	/** The peers' SDPs (true: all, else only the offers or the answers) have a second fingerprint line, sha-512, at media level (their MACs are right). */
	extraFp?: true | "offer" | "answer";
	/** That side's peers (true: both) ignore the certificate they are given: their SDP's one fingerprint is not the hello's (its MAC is right). */
	otherCert?: true | Side;
	/** The room passes get a `cand` right after the first offer, and send one right after the first answer, before `approved`. */
	earlyCand?: boolean;
	/** The room changes one byte of every answer after the first (a resume's). */
	tamperResumeAnswer?: boolean;
	/** The peers never connect. */
	noPath?: boolean;
	/**
	 * The peers connect without any candidate (a path the ICE agents found by themselves) once the receiver's peer has
	 * both descriptions, whatever the sender's holds; only this side's page hears of the channel (the other end is played
	 * by the test through the channel's `end`).
	 */
	connectEarly?: Side;
	/** Channel messages arrive an event-loop turn later (setImmediate): a closed peer drops what is still queued. */
	lateDelivery?: boolean;
	/** The room passes send the first answer again right after a later, different offer (an answer crossing a resume). */
	staleAnswer?: boolean;
	/** The connection's max message size (sctp.maxMessageSize; default 262144). */
	maxMessage?: number;
	/**
	 * "real": env's timers and clock are the global setTimeout (unref'd: a share a failing test left running never holds
	 * the process), clearTimeout and Date.now at call time; "never": no timer fires.
	 */
	timers?: "real" | "never";
}

/** The candidate the room passes before approval (earlyCand). */
export const EARLY_CAND = { candidate: "candidate:9 1 udp 2113937151 203.0.113.66 9999 typ host generation 0", sdpMid: "0", sdpMLineIndex: 0 };
const ICE: RTCIceServer[] = [{ urls: ["stun:turn.wasmdroid.dev:3478"] }];
const PONG = '{"t":"pong"}';
// What a gone side's queue keeps (the room's CONTROL).
const CONTROL = new Set(["commit", "hello", "approved", "refuse", "cancel"]);
const CANCEL_WHYS = new Set(["no-path", "unverified", "stalled", "broken"]);
/** The room's STALL_MS: no rise of either side's progress this long ends it stalled. */
const STALL_MS = 60000;

const hexBytes = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, "0").toUpperCase()).join(":");
const token = () => Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("base64url");
const json = (m: unknown) => JSON.stringify(m);
/** One byte of an SDP changed: the first character of its ice-pwd. */
const changeByte = (sdp: string) => sdp.replace(/a=ice-pwd:(.)/, (_all, c: string) => `a=ice-pwd:${c === "A" ? "B" : "A"}`);
const domError = (name: string, msg: string) => Object.assign(new Error(msg), { name });

type Listener = (ev: never) => void;

/** One fake WebSocket between roomLink and the room. */
class FakeSocket implements RoomSocket {
	binaryType: BinaryType = "blob";
	onmessage: ((ev: MessageEvent) => unknown) | null = null;
	onclose: ((ev: CloseEvent) => unknown) | null = null;
	/** Black-holed: nothing passes either way and no close is heard. */
	hole = false;
	/** The page closed it, or it was closed under it. */
	shut = false;
	readonly #room: FakeRoom;

	constructor(room: FakeRoom) {
		this.#room = room;
	}

	send(text: string): void {
		if (this.shut || this.hole) return;
		queueMicrotask(() => !this.hole && this.#room.message(this, text));
	}

	close(code = 1000): void {
		if (this.shut) return;
		this.shut = true;
		queueMicrotask(() => {
			if (!this.hole) this.#room.closed(this);
			this.onclose?.({ code } as CloseEvent);
		});
	}

	/** A frame from the room. */
	deliver(text: string): void {
		if (this.shut || this.hole) return;
		queueMicrotask(() => !this.hole && this.onmessage?.({ data: text } as MessageEvent));
	}

	/** Closed by the room or the network: the page hears `code` (a black-holed socket hears nothing). */
	drop(code: number): void {
		if (this.shut) return;
		this.shut = true;
		queueMicrotask(() => !this.hole && this.onclose?.({ code } as CloseEvent));
	}
}

type Phase = "new" | "open" | "joined" | "approved" | "ended";
interface SideState { token: string | null; sock: FakeSocket | null; queue: RoomMsg[] }
const OTHER: Record<Side, Side> = { send: "get", get: "send" };

/** The room: one share's room in memory, as the Worker's Room runs it (no TURN renewals; the join and stall timers). */
export class FakeRoom {
	/** Each client message but pings (the Worker's auto-response answers those): its side, its `t`, the message, Date.now(). */
	readonly log: Array<[Side, string, unknown, number]> = [];
	/** Each back=1: its side, and whether its token was that side's. */
	readonly backs: Array<[Side, boolean]> = [];
	/** Every token the room sent. */
	readonly tokens: string[] = [];
	/** A back=1 is closed with this code (a room no longer there). */
	refuseBack?: number;
	/** Why the room ended, once it has. */
	ended: string | null = null;
	readonly #o: FakeRtcOptions;
	#id: string | null = null;
	#phase: Phase = "new";
	readonly #sides: Record<Side, SideState> = { send: { token: null, sock: null, queue: [] }, get: { token: null, sock: null, queue: [] } };
	readonly #hellos = new Set<Side>();
	#committed = false;
	#offers = 0;
	#answers = 0;
	#join: ReturnType<typeof setTimeout> | null = null;
	#stall: ReturnType<typeof setTimeout> | null = null;
	readonly #tops: Record<Side, number | null> = { send: null, get: null };
	#tail = false;
	#first: { offer: string; answer: RoomMsg | null; again: boolean } | null = null;
	/** After the end: the refuse or cancel each gone side still gets on its back=1, until a Date.now() time. */
	#late: { sides: Partial<Record<Side, { token: string; msgs: RoomMsg[] }>>; why: string; until: number } | null = null;

	constructor(o: FakeRtcOptions) {
		this.#o = o;
	}

	/** roomLink's `make`: a socket to the room at `url`. */
	socket(url: string): RoomSocket {
		const u = new URL(url);
		const sock = new FakeSocket(this);
		const id = /^\/share\/([0-9a-f]{32})$/.exec(u.pathname)?.[1] ?? "";
		const side = u.searchParams.get("side");
		queueMicrotask(() => this.#connect(id, side, sock, u.searchParams.get("back") === "1", u.searchParams.get("token") ?? ""));
		return sock;
	}

	/** The network drops `side`'s socket: the page hears `code`, the room the close. */
	closeSocket(side: Side, code = 1006): void {
		const sock = this.#sides[side].sock;
		if (!sock) return;
		sock.drop(code);
		this.closed(sock);
	}

	/** `side`'s socket is black-holed: no close, no pong, nothing either way; the room still thinks it open. */
	silentDrop(side: Side): void {
		const sock = this.#sides[side].sock;
		if (sock) sock.hole = true;
	}

	#connect(id: string, side: string | null, sock: FakeSocket, back: boolean, given: string): void {
		this.#id ??= id;
		if (id !== this.#id) return sock.drop(4404);
		if (this.#phase === "ended") {
			if (back && (side === "send" || side === "get")) this.backs.push([side, given === this.#sides[side].token]);
			const late = this.#late, mine = back && (side === "send" || side === "get") ? late?.sides[side] : undefined;
			if (!mine || Date.now() >= late!.until || given !== mine.token) return sock.drop(4404);
			delete late!.sides[side as Side];
			for (const m of mine.msgs) sock.deliver(json(m));
			sock.deliver(json({ t: "end", why: late!.why }));
			return sock.drop(1000);
		}
		if (side !== "send" && side !== "get") return sock.drop(4400);
		const s = this.#sides[side];
		if (back) {
			this.backs.push([side, s.token !== null && given === s.token]);
			if (this.refuseBack !== undefined) return sock.drop(this.refuseBack);
			if (s.token === null) return sock.drop(4404);
			if (given !== s.token) return sock.drop(4409);
			// A socket the room still thinks open is replaced.
			s.sock?.drop(4000);
			s.sock = sock;
			sock.deliver(json(this.#phase === "open" ? { t: "rejoined" } : { t: "rejoined", ice: ICE }));
			this.#deliver(OTHER[side], { t: "back" });
			for (const m of s.queue.splice(0)) sock.deliver(json(m));
			return;
		}
		if (s.token !== null) return sock.drop(4409);
		s.token = token();
		this.tokens.push(s.token);
		s.sock = sock;
		if (side === "send") {
			this.#phase = "open";
			this.#join = setTimeout(() => this.#end("expired"), SHARE_JOIN_MS);
			(this.#join as { unref?(): void }).unref?.();
			return sock.deliver(json({ t: "open", token: s.token }));
		}
		if (this.#phase !== "open") {
			s.token = null;
			s.sock = null;
			return sock.drop(4404);
		}
		this.#phase = "joined";
		this.#deliver("send", { t: "joined", ice: ICE });
		sock.deliver(json({ t: "joined", ice: ICE, token: s.token }));
	}

	/** The page closed its socket (or the network did). */
	closed(sock: FakeSocket): void {
		const side = this.#sideOf(sock);
		if (!side) return;
		this.#sides[side].sock = null;
		this.#deliver(OTHER[side], { t: "gone" });
	}

	message(sock: FakeSocket, text: string): void {
		const side = this.#sideOf(sock);
		if (!side) return;
		let msg: Record<string, unknown>;
		try {
			msg = JSON.parse(text);
		} catch {
			return this.#end("broken");
		}
		if (msg.t === "ping") return sock.deliver(PONG);
		this.log.push([side, String(msg.t), msg, Date.now()]);
		if (!this.#handle(side, msg)) this.#end("broken");
	}

	#sideOf(sock: FakeSocket): Side | null {
		return this.#sides.send.sock === sock ? "send" : this.#sides.get.sock === sock ? "get" : null;
	}

	/** One client message as the Worker's Room takes it; false ends the room broken. */
	#handle(side: Side, msg: Record<string, unknown>): boolean {
		const other = OTHER[side];
		const phase = this.#phase;
		const text = (v: unknown, max = Infinity): v is string => typeof v === "string" && v.length <= max;
		switch (msg.t) {
			case "commit":
				if (side !== "get" || phase !== "joined" || this.#committed || !text(msg.c, 128)) return false;
				this.#committed = true;
				this.#deliver(other, { t: "commit", c: this.#o.tamperCommit ? (msg.c[0] === "A" ? "B" : "A") + msg.c.slice(1) : msg.c });
				return true;
			case "hello": {
				if (phase !== "joined" || this.#hellos.has(side) || !text(msg.fp) || !text(msg.mac)) return false;
				this.#hellos.add(side);
				let fp = msg.fp;
				if (this.#o.tamperHello === side || (this.#o.tamperHello === true && side === "send")) fp = fp.slice(0, -2) + (fp.endsWith("00") ? "01" : "00");
				this.#deliver(other, { t: "hello", fp, mac: msg.mac });
				return true;
			}
			case "sdp": {
				if (phase !== "joined" && phase !== "approved") return false;
				const kind = side === "send" ? "offer" : "answer";
				if (msg.kind !== kind || !text(msg.sdp) || !text(msg.mac, 64)) return false;
				for (const line of msg.sdp.split(/\r\n|\r|\n/)) {
					if (line.startsWith("a=candidate") || (line.startsWith("c=") && line !== "c=IN IP4 0.0.0.0" && line !== "c=IN IP6 ::")) return false;
				}
				let sdp = msg.sdp;
				if (kind === "offer" && this.#offers++ === 0 && this.#o.tamperSdp) sdp = changeByte(sdp);
				if (kind === "answer" && this.#answers++ > 0 && this.#o.tamperResumeAnswer) sdp = changeByte(sdp);
				this.#deliver(other, { t: "sdp", kind, sdp, mac: msg.mac });
				// staleAnswer: the first answer, once, after the first offer that differs from the first.
				if (kind === "offer") this.#first ??= { offer: sdp, answer: null, again: false };
				else if (this.#first && !this.#first.answer) this.#first.answer = { t: "sdp", kind, sdp, mac: msg.mac as string };
				if (kind === "offer" && this.#o.staleAnswer && this.#first?.answer && !this.#first.again && sdp !== this.#first.offer) {
					this.#first.again = true;
					this.#deliver("send", this.#first.answer);
				}
				if (phase === "joined" && this.#o.earlyCand && (kind === "offer" ? this.#offers : this.#answers) === 1) this.#deliver(other, { t: "cand", c: EARLY_CAND });
				return true;
			}
			case "approve":
				if (side !== "send" || phase !== "joined" || this.#hellos.size !== 2) return false;
				this.#phase = "approved";
				if (this.#join) clearTimeout(this.#join);
				this.#join = null;
				this.#deliver("get", { t: "approved" });
				return true;
			case "cand":
				if (phase !== "approved" || !("c" in msg)) return false;
				this.#deliver(other, { t: "cand", c: msg.c });
				return true;
			case "progress": {
				if (phase !== "approved" || !Number.isFinite(msg.n) || (msg.all !== undefined && msg.all !== true)) return false;
				// `all`: every byte is in, no clock after it; else a rise of either side's own top starts the wait again.
				if (msg.all === true) this.#tail = true;
				const top = this.#tops[side];
				if (this.#tail) this.#clearStall();
				else if (top === null || (msg.n as number) > top) {
					this.#tops[side] = msg.n as number;
					this.#clearStall();
					this.#stall = setTimeout(() => this.#end("stalled"), STALL_MS);
					(this.#stall as { unref?(): void }).unref?.();
				}
				return true;
			}
			case "done":
				if (side !== "get" || phase !== "approved") return false;
				this.#deliver(other, { t: "done" });
				this.#end("done");
				return true;
			case "refuse":
				if (side !== "get" || !text(msg.why)) return false;
				this.#deliver(other, { t: "refuse", why: msg.why.slice(0, 300) });
				this.#end("refused");
				return true;
			case "cancel": {
				const why = typeof msg.why === "string" && CANCEL_WHYS.has(msg.why) ? (msg.why as "no-path" | "unverified" | "stalled" | "broken") : null;
				this.#deliver(other, why ? { t: "cancel", why } : { t: "cancel" });
				this.#end(why ?? "cancelled");
				return true;
			}
			default:
				return false;
		}
	}

	/** To a connected side; for a gone one control messages wait and the rest is dropped. */
	#deliver(side: Side, msg: RoomMsg): void {
		const s = this.#sides[side];
		if (s.sock) return s.sock.deliver(json(msg));
		if (s.token !== null && CONTROL.has(msg.t)) s.queue.push(msg);
	}

	#clearStall(): void {
		if (this.#stall) clearTimeout(this.#stall);
		this.#stall = null;
	}

	#end(why: string): void {
		if (this.#phase === "ended") return;
		this.#phase = "ended";
		this.ended = why;
		if (this.#join) clearTimeout(this.#join);
		this.#join = null;
		this.#clearStall();
		const sides: Partial<Record<Side, { token: string; msgs: RoomMsg[] }>> = {};
		for (const side of ["send", "get"] as const) {
			const s = this.#sides[side];
			const msgs = s.sock || s.token === null ? [] : s.queue.filter((m) => m.t === "refuse" || m.t === "cancel");
			if (msgs.length) sides[side] = { token: s.token!, msgs };
		}
		if (Object.keys(sides).length) this.#late = { sides, why, until: Date.now() + STALL_MS };
		for (const s of Object.values(this.#sides)) {
			s.queue.length = 0;
			if (!s.sock) continue;
			s.sock.deliver(json({ t: "end", why }));
			s.sock.drop(1000);
			s.sock = null;
		}
	}
}

/** A data channel on a fake peer: fake-channel.ts's end once the peers connect, with `open`, readyState and a label. */
export class RtcChannel {
	readonly label: string;
	readonly ordered = true;
	binaryType: BinaryType = "arraybuffer";
	/** The text messages sent on it, and its binary bytes. */
	readonly sentText: string[] = [];
	sentBytes = 0;
	end: FakeChannel | null = null;
	#open = false;
	#closed = false;
	#threshold = 0;
	readonly #pending: Array<[string, Listener]> = [];
	readonly #onOpen = new Set<Listener>();

	constructor(label: string, end: FakeChannel | null = null) {
		this.label = label;
		if (end) this.attach(end);
	}

	get readyState(): RTCDataChannelState {
		return this.#closed || this.end?.closed ? "closed" : this.#open ? "open" : "connecting";
	}

	get bufferedAmount(): number {
		return this.end?.bufferedAmount ?? 0;
	}

	get bufferedAmountLowThreshold(): number {
		return this.end?.bufferedAmountLowThreshold ?? this.#threshold;
	}

	set bufferedAmountLowThreshold(n: number) {
		this.#threshold = n;
		if (this.end) this.end.bufferedAmountLowThreshold = n;
	}

	attach(end: FakeChannel): void {
		this.end = end;
		end.bufferedAmountLowThreshold = this.#threshold;
		for (const [type, f] of this.#pending.splice(0)) end.addEventListener(type as "message", f as () => void);
	}

	opened(): void {
		this.#open = true;
		for (const f of [...this.#onOpen]) f(undefined as never);
	}

	send(d: string | ArrayBufferView<ArrayBuffer>): void {
		if (!this.end || !this.#open || this.readyState !== "open") throw domError("InvalidStateError", "the data channel is not open");
		if (typeof d === "string") this.sentText.push(d);
		else this.sentBytes += d.byteLength;
		this.end.send(d);
	}

	addEventListener(type: string, f: Listener): void {
		if (type === "open") this.#onOpen.add(f);
		else if (this.end) this.end.addEventListener(type as "message", f as () => void);
		else this.#pending.push([type, f]);
	}

	removeEventListener(type: string, f: Listener): void {
		if (type === "open") this.#onOpen.delete(f);
		else if (this.end) this.end.removeEventListener(type as "message", f as () => void);
		else {
			const i = this.#pending.findIndex(([t, g]) => t === type && g === f);
			if (i >= 0) this.#pending.splice(i, 1);
		}
	}

	close(): void {
		if (this.#closed) return;
		this.#closed = true;
		if (this.end) return this.end.close();
		// Never connected: its own `close` listeners hear it.
		const heard = this.#pending.filter(([t]) => t === "close").map(([, f]) => f);
		queueMicrotask(() => heard.forEach((f) => f(undefined as never)));
	}
}

interface World { o: FakeRtcOptions; room: FakeRoom; peers: FakePeer[] }

/** A fake RTCPeerConnection: what the sessions use of one. */
export class FakePeer {
	readonly cfg: RTCConfiguration;
	readonly ufrag: string;
	readonly relay: boolean;
	connectionState: RTCPeerConnectionState = "new";
	signalingState: RTCSignalingState = "stable";
	localDescription: RTCSessionDescriptionInit | null = null;
	remoteDescription: RTCSessionDescriptionInit | null = null;
	sctp: { maxMessageSize: number } | null = null;
	/** Each addIceCandidate: the candidate, and the room log's length at the call. */
	readonly added: Array<{ c: RTCIceCandidateInit; at: number }> = [];
	readonly channels: RtcChannel[] = [];
	remote: FakePeer | null = null;
	closed = false;
	connected = false;
	readonly #n: number;
	readonly #world: World;
	readonly #on = new Map<string, Set<Listener>>();
	readonly #given: string;
	readonly #own = hexBytes(32);
	#gathered = false;
	#candIn = false;

	constructor(cfg: RTCConfiguration, world: World) {
		this.cfg = cfg;
		this.#world = world;
		this.#n = world.peers.length + 1;
		this.#given = (cfg.certificates?.[0] as unknown as { fp?: string } | undefined)?.fp ?? this.#own;
		this.ufrag = `u${this.#n}x${hexBytes(2).replace(":", "")}`;
		this.relay = cfg.iceTransportPolicy === "relay";
	}

	/** Its certificate's fingerprint: the given one, unless otherCert names its side (send's peers offer). */
	get fp(): string {
		return this.#fpOf(this.localDescription?.type === "offer" ? "send" : this.localDescription ? "get" : null);
	}

	#fpOf(side: Side | null): string {
		const o = this.#world.o.otherCert;
		return side && (o === true || o === side) ? this.#own : this.#given;
	}

	#ip(): [string, number] {
		return this.relay ? [`198.51.100.${(this.#n % 250) + 1}`, 49160 + this.#n] : [`192.0.2.${(this.#n % 250) + 1}`, 50000 + this.#n];
	}

	#sdp(setup: "actpass" | "active"): string {
		const [ip, port] = this.#ip();
		const extra = this.#world.o.extraFp;
		const lines = [
			"v=0",
			`o=- ${4611731400430051336n + BigInt(this.#n)} 2 IN IP4 127.0.0.1`,
			"s=-",
			"t=0 0",
			"a=group:BUNDLE 0",
			`m=application ${port} UDP/DTLS/SCTP webrtc-datachannel`,
			`c=IN IP4 ${ip}`,
			`a=candidate:1 1 udp 2113937151 ${ip} ${port} typ ${this.relay ? "relay raddr 0.0.0.0 rport 0" : "host"} generation 0`,
			`a=ice-ufrag:${this.ufrag}`,
			`a=ice-pwd:p8vRz0tq1mFh6wJx2kLn${String(this.#n).padStart(4, "0")}`,
			`a=fingerprint:sha-256 ${this.#fpOf(setup === "actpass" ? "send" : "get")}`,
			...(extra === true || extra === (setup === "actpass" ? "offer" : "answer") ? [`a=fingerprint:sha-512 ${hexBytes(64)}`] : []),
			`a=setup:${setup}`,
			"a=mid:0",
			"a=sctp-port:5000",
			"a=max-message-size:262144",
		];
		return lines.map((l) => l + "\r\n").join("");
	}

	addEventListener(type: string, f: Listener): void {
		const set = this.#on.get(type) ?? new Set();
		set.add(f);
		this.#on.set(type, set);
	}

	removeEventListener(type: string, f: Listener): void {
		this.#on.get(type)?.delete(f);
	}

	#emit(type: string, ev: unknown): void {
		for (const f of [...(this.#on.get(type) ?? [])]) f(ev as never);
	}

	createDataChannel(label: string, _init?: RTCDataChannelInit): RtcChannel {
		if (this.closed) throw domError("InvalidStateError", "the peer is closed");
		const c = new RtcChannel(label);
		this.channels.push(c);
		return c;
	}

	async createOffer(): Promise<RTCSessionDescriptionInit> {
		if (this.closed) throw domError("InvalidStateError", "the peer is closed");
		return { type: "offer", sdp: this.#sdp("actpass") };
	}

	async createAnswer(): Promise<RTCSessionDescriptionInit> {
		if (this.signalingState !== "have-remote-offer") throw domError("InvalidStateError", `no offer to answer (${this.signalingState})`);
		return { type: "answer", sdp: this.#sdp("active") };
	}

	async setLocalDescription(d: RTCSessionDescriptionInit): Promise<void> {
		if (this.closed) throw domError("InvalidStateError", "the peer is closed");
		if (d.type === "offer" && this.signalingState === "stable") this.signalingState = "have-local-offer";
		else if (d.type === "answer" && this.signalingState === "have-remote-offer") this.signalingState = "stable";
		else throw domError("InvalidStateError", `a local ${d.type} in ${this.signalingState}`);
		this.localDescription = { type: d.type, sdp: d.sdp ?? "" };
		if (!this.#gathered) {
			this.#gathered = true;
			// One candidate, then the end of candidates.
			queueMicrotask(() => {
				if (this.closed) return;
				this.#emit("icecandidate", { candidate: this.#candidate() });
				this.#emit("icecandidate", { candidate: null });
			});
		}
		if (d.type === "answer" && this.#world.o.connectEarly) this.#connectEarly(this.#world.o.connectEarly);
		this.#tryConnect();
	}

	async setRemoteDescription(d: RTCSessionDescriptionInit): Promise<void> {
		if (this.closed) throw domError("InvalidStateError", "the peer is closed");
		if (d.type === "offer" && this.signalingState === "stable") this.signalingState = "have-remote-offer";
		else if (d.type === "answer" && this.signalingState === "have-local-offer") this.signalingState = "stable";
		else throw domError("InvalidStateError", `a remote ${d.type} in ${this.signalingState}`);
		this.remoteDescription = { type: d.type, sdp: d.sdp ?? "" };
		const ufrag = /a=ice-ufrag:(\S+)/.exec(d.sdp ?? "")?.[1];
		this.remote = this.#world.peers.find((p) => p.ufrag === ufrag) ?? null;
		this.sctp = { maxMessageSize: this.#world.o.maxMessage ?? 262144 };
		this.#tryConnect();
	}

	async addIceCandidate(c: RTCIceCandidateInit): Promise<void> {
		this.added.push({ c, at: this.#world.room.log.length });
		if (this.closed) throw domError("InvalidStateError", "the peer is closed");
		if (!this.remoteDescription) throw domError("InvalidStateError", "no remote description");
		const theirs = /a=ice-ufrag:(\S+)/.exec(this.remoteDescription.sdp ?? "")?.[1];
		if (c.usernameFragment && c.usernameFragment !== theirs) throw domError("OperationError", "a candidate of another ICE generation");
		if (c.candidate) this.#candIn = true;
		this.#tryConnect();
	}

	#candidate() {
		const [ip, port] = this.#ip();
		const init = {
			candidate: this.relay
				? `candidate:2 1 udp 41885439 ${ip} ${port} typ relay raddr 0.0.0.0 rport 0 generation 0`
				: `candidate:1 1 udp 2113937151 ${ip} ${port} typ host generation 0`,
			sdpMid: "0",
			sdpMLineIndex: 0,
			usernameFragment: this.ufrag,
		};
		return { ...init, toJSON: () => ({ ...init }) };
	}

	#state(s: RTCPeerConnectionState): void {
		this.connectionState = s;
		queueMicrotask(() => this.#emit("connectionstatechange", {}));
	}

	/** Connects once both peers have each other's descriptions and each added a remote candidate. */
	#tryConnect(): void {
		const r = this.remote;
		if (this.#world.o.noPath || this.connected || !r || r.remote !== this || this.closed || r.closed) return;
		if (!this.#candIn || !r.#candIn || this.signalingState !== "stable" || r.signalingState !== "stable") return;
		if (!this.localDescription || !r.localDescription) return;
		// DTLS: each end's certificate must be the one the other's remote SDP names.
		if (sdpFingerprint(this.remoteDescription!.sdp ?? "") !== r.fp || sdpFingerprint(r.remoteDescription!.sdp ?? "") !== this.fp) {
			this.#state("failed");
			r.#state("failed");
			return;
		}
		this.#join(r);
	}

	/** connectEarly: this answerer, with both its descriptions, and its offerer connect; only this end's DTLS check holds. */
	#connectEarly(only: Side): void {
		const r = this.remote;
		if (this.#world.o.noPath || this.connected || !r || r.connected || this.closed || r.closed || r.localDescription?.type !== "offer") return;
		if (sdpFingerprint(this.remoteDescription?.sdp ?? "") !== r.fp) return;
		r.remote = this;
		this.#join(r, only);
	}

	/** Connected: the offerer's channels paired with new ones on the answerer; `only`: the one side whose page hears of them. */
	#join(r: FakePeer, only?: Side): void {
		this.connected = r.connected = true;
		const [offerer, answerer] = this.localDescription!.type === "offer" ? [this, r] : [r, this];
		const made: RtcChannel[] = [];
		for (const c of offerer.channels) {
			const [a, b] = pair(Infinity, this.#world.o.lateDelivery ? setImmediate : undefined);
			c.attach(a);
			const theirs = new RtcChannel(c.label, b);
			answerer.channels.push(theirs);
			made.push(theirs);
		}
		this.#state("connected");
		r.#state("connected");
		queueMicrotask(() => {
			// The answerer hears datachannel before anything can arrive on it.
			if (only !== "send") {
				for (const c of made) {
					answerer.#emit("datachannel", { channel: c });
					c.opened();
				}
			}
			if (only !== "get") for (const c of offerer.channels) if (c.end && c.readyState !== "closed") c.opened();
		});
	}

	async getStats(): Promise<RTCStatsReport> {
		if (!this.connected || !this.remote) return new Map() as unknown as RTCStatsReport;
		const kind = (relay: boolean) => (relay ? "relay" : "host");
		return new Map<string, unknown>([
			["T", { id: "T", type: "transport", selectedCandidatePairId: "CP" }],
			["CP", { id: "CP", type: "candidate-pair", localCandidateId: "L", remoteCandidateId: "R", state: "succeeded", nominated: true }],
			["L", { id: "L", type: "local-candidate", candidateType: kind(this.relay) }],
			["R", { id: "R", type: "remote-candidate", candidateType: kind(this.remote.relay) }],
		]) as unknown as RTCStatsReport;
	}

	close(): void {
		if (this.closed) return;
		this.closed = true;
		this.connectionState = "closed";
		this.signalingState = "closed";
		for (const c of this.channels) c.close();
	}
}

/**
 * A fake WebRTC env (PeerEnv) and the room its links reach. `peers`: every peer made, in order. The env's `signal` is
 * roomLink with the room's sockets; its timers are "real" (the global ones, so node:test's mock timers apply) or "never".
 */
export function fakeRtc(o: FakeRtcOptions = {}): { env: PeerEnv; room: FakeRoom; peers: FakePeer[] } {
	const room = new FakeRoom(o);
	const peers: FakePeer[] = [];
	const world: World = { o, room, peers };
	const never = o.timers === "never";
	const env: PeerEnv = {
		peer(cfg) {
			const p = new FakePeer(cfg, world);
			peers.push(p);
			return p as unknown as RTCPeerConnection;
		},
		async cert() {
			const fp = hexBytes(32);
			return { cert: { fp, expires: Date.now() + 864e5 } as unknown as RTCCertificate, fp };
		},
		signal: (page, id, side, on, t) => roomLink(page, id, side, on, { ...t, make: (url) => room.socket(url) }),
		now: () => Date.now(),
		setTimer: never
			? () => ({ never: true })
			: (f, ms) => {
					const h = setTimeout(f, ms);
					(h as { unref?(): void }).unref?.();
					return h;
				},
		clearTimer: never ? () => {} : (t) => clearTimeout(t as ReturnType<typeof setTimeout>),
	};
	return { env, room, peers };
}

