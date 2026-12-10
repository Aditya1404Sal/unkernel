// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// A share's two sessions over its room (share-signal.ts) and one data channel (share-wire.ts). Both: get's commitment,
// the two MAC'd hellos, the check words, an offer and an answer without addresses (MAC'd, one fingerprint: the hello's).
// Then the sender's Send (the answer applied only then), the ICE candidates, the manifest (the receiver's checks, its
// replace question) and the parts, each checked and written; a channel or a message before Send ends the share
// unverified. Both sides tell the room their progress from the data path; once the last byte is in, no clock runs
// unless the channel goes. A connection lost after Send resumes on a new peer at the first part not yet whole.

import { NotRestored, checkSaveManifest, firstLine, type SaveManifest } from "./android-manifest.ts";
import { roomFor, type SaveWriter } from "./saved-phone.ts";
import {
	checkWords, commitOf, fpMac, fpMacOk, newSecret, normFp, sdpMac, sdpMacOk, shareKeys, shareLink, type ShareKeys,
} from "./share-key.ts";
import {
	SignalRefused, roomLink, sdpFingerprint, sdpWithoutAddresses, type ClientMsg, type EndWhy, type LinkMsg, type Side, type Signal,
} from "./share-signal.ts";
import { CHUNK_MAX, PartReceiver, parseWire, sendParts } from "./share-wire.ts";
import { partsOf } from "./wasmdroid-file.ts";
import { receiveNoRoom } from "./wasmdroid-text.ts";

/** The link works this long (the room's JOIN_MS); no channel this long after Send is no path; no byte this long after the first `ready` is a stall. */
export const SHARE_JOIN_MS = 600000, NO_PATH_MS = 30000, PAGE_STALL_MS = 60000;
/**
 * Each side tells the room its bytes moved every PROGRESS_STEP or, read on the data path (no timer), PROGRESS_MS after
 * the last time; the receiver also at each `ready`, after each part and at once after its room link is back.
 */
export const PROGRESS_STEP = 16 << 20, PROGRESS_MS = 10000;
/** After the share's end a link waits for the room's own end this long at most. */
const LINGER_MS = 120000;
/** A connection "disconnected" this long is lost. */
const DISCONNECTED_MS = 5000;
/** A received share's channel gets this long at most to send its `done` before its peer closes. */
const DRAIN_MS = 2000;
/** The receiver's `at` (and its card) at most this often within a part. */
const AT_MS = 250;
/** A data channel's max message size where the connection does not say. */
const MESSAGE_MAX = 262144;

export type Via = "direct" | "relay";

/** What a session needs of the browser (tests pass a fake: test/fake-rtc.ts). */
export interface PeerEnv {
	peer(cfg: RTCConfiguration): RTCPeerConnection;
	/** A certificate for this share's peers and its sha-256 fingerprint (normFp'd). */
	cert(): Promise<{ cert: RTCCertificate; fp: string }>;
	signal: typeof roomLink;
	now(): number;
	setTimer(f: () => void, ms: number): unknown;
	clearTimer(t: unknown): void;
}

/** The browser: its RTCPeerConnection, an ECDSA P-256 certificate, the room's WebSocket, Date.now and its timers. */
export const browserEnv: PeerEnv = {
	peer: (cfg) => new RTCPeerConnection(cfg),
	async cert() {
		const cert = await RTCPeerConnection.generateCertificate({ name: "ECDSA", namedCurve: "P-256" } as EcKeyGenParams);
		// The fingerprint as SDP writes it, from a peer that needs no ICE server and is closed at once.
		const pc = new RTCPeerConnection({ certificates: [cert] });
		try {
			pc.createDataChannel("fp");
			const fp = sdpFingerprint((await pc.createOffer()).sdp ?? "");
			if (!fp) throw new Error("this browser's offer has no single sha-256 fingerprint");
			return { cert, fp };
		} finally {
			pc.close();
		}
	},
	signal: roomLink,
	now: () => Date.now(),
	setTimer: (f, ms) => setTimeout(f, ms),
	clearTimer: (t) => clearTimeout(t as Parameters<typeof clearTimeout>[0]),
};

/** The sender's card: waiting (the link, until a Date.now time), joined, the words (Send ready or not), sending. */
export type SendState =
	| { stage: "waiting"; link: string; until: number }
	| { stage: "joined" }
	| { stage: "words"; words: [string, string]; ready: boolean }
	| { stage: "sending"; n: number; total: number; via: Via };
/** The receiver's card. */
export type GetState = { stage: "joining" } | { stage: "words"; words: [string, string] } | { stage: "receiving"; n: number; total: number; via: Via };
/** A share that did not complete; `mine`: this side cancelled (its cancel(), or the receiver's No to the replace question). */
export type Ended = { kind: "ended"; why: EndWhy; note?: string; mine?: true };
export type SendOutcome = { kind: "sent"; bytes: number; ms: number; via: Via; resumes: number[] } | Ended;
export type GetOutcome = { kind: "received"; manifest: SaveManifest; ms: number; via: Via; resumes: number[] } | Ended;

/** The connection's path: "relay" when either end of the selected candidate pair is a relay candidate; null when unknown. */
export async function pathOf(pc: Pick<RTCPeerConnection, "getStats">): Promise<Via | null> {
	try {
		const stats = await pc.getStats();
		let pair: RTCIceCandidatePairStats | undefined;
		stats.forEach((s) => {
			if (s.type === "transport" && s.selectedCandidatePairId) pair ??= stats.get(s.selectedCandidatePairId);
		});
		// Without the transport's pair id: the pair marked selected, or nominated and succeeded.
		if (!pair) stats.forEach((s) => {
			if (s.type === "candidate-pair" && (s.selected || (s.nominated && s.state === "succeeded"))) pair ??= s;
		});
		if (!pair) return null;
		const ends = [stats.get(pair.localCandidateId), stats.get(pair.remoteCandidateId)];
		if (ends.some((c) => !c)) return null;
		return ends.some((c) => c.candidateType === "relay") ? "relay" : "direct";
	} catch {
		return null;
	}
}

/** A remote candidate from the room, rebuilt from its own fields; null for anything else. */
function candidateOf(c: unknown): RTCIceCandidateInit | null {
	if (c === null || typeof c !== "object") return null;
	const { candidate, sdpMid, sdpMLineIndex, usernameFragment } = c as Record<string, unknown>;
	if (typeof candidate !== "string") return null;
	const init: RTCIceCandidateInit = { candidate };
	if (typeof sdpMid === "string") init.sdpMid = sdpMid;
	if (Number.isSafeInteger(sdpMLineIndex)) init.sdpMLineIndex = sdpMLineIndex as number;
	if (typeof usernameFragment === "string") init.usernameFragment = usernameFragment;
	return init;
}

/** Adds a remote candidate; one the peer refuses (another generation's, a closed peer) is dropped. */
async function addCand(pc: RTCPeerConnection, c: unknown): Promise<void> {
	const init = candidateOf(c);
	if (init) await pc.addIceCandidate(init).catch(() => {});
}

const maxMessage = (pc: RTCPeerConnection | null) => {
	const n = pc?.sctp?.maxMessageSize;
	return typeof n === "number" && n > 0 ? n : MESSAGE_MAX;
};

/** A text message on the channel; a channel that is closing throws, and its `close` follows. */
function put(c: RTCDataChannel, msg: object): void {
	try {
		c.send(JSON.stringify(msg));
	} catch {}
}

/** Named timers on the env's clock: one of each name at a time. */
function timerSet(env: PeerEnv) {
	const all = new Map<string, unknown>();
	const stop = (name: string) => {
		if (!all.has(name)) return;
		env.clearTimer(all.get(name));
		all.delete(name);
	};
	return {
		arm(name: string, ms: number, f: () => void) {
			stop(name);
			const h: unknown = env.setTimer(() => {
				if (all.get(name) !== h) return;
				all.delete(name);
				f();
			}, ms);
			all.set(name, h);
		},
		stop,
		stopAll() {
			for (const h of all.values()) env.clearTimer(h);
			all.clear();
		},
	};
}

/**
 * A session's room link (roomLink): messages sent before it is up wait for it. After the share's end it stays up for
 * the room's own end (a cancel or a `done` sent while it is down goes after `rejoined`), LINGER_MS at most.
 */
function openLink(env: PeerEnv, page: URL, room: string, side: Side, on: (m: LinkMsg) => void) {
	let sig: Signal | null = null;
	let released = false;
	const early: ClientMsg[] = [];
	const linger = (s: Signal) => {
		const t = env.setTimer(() => s.close(), LINGER_MS);
		void s.closed.then(() => env.clearTimer(t));
	};
	const ready = env.signal(page, room, side, on, { setTimer: (f, ms) => env.setTimer(f, ms), clearTimer: (t) => env.clearTimer(t) }).then((s) => {
		sig = s;
		for (const m of early.splice(0)) s.send(m);
		if (released) linger(s);
	});
	return {
		ready,
		/** Settles once the link is over (or never came up). */
		closed: ready.then(() => sig!.closed.then(() => {}), () => {}),
		say(m: ClientMsg) {
			if (sig) sig.send(m);
			else early.push(m);
		},
		release() {
			if (released) return;
			released = true;
			if (sig) linger(sig);
		},
	};
}
type RoomLink = ReturnType<typeof openLink>;

const bytesBefore = (m: SaveManifest, from: number) => partsOf(m).slice(0, from).reduce((s, p) => s + p.f.size, 0);
const isLinkWhy = (why: EndWhy) => why === "gone" || why === "taken" || why === "unreachable";

/**
 * The sender's session: makes the link (`page.origin` + `base`, the secret in its fragment) and shows it, waits in the
 * room for the receiver, checks its hello against its commitment, shows the words, makes the offer and checks the
 * answer, which waits (Send ready). approve() is Send: the answer goes in, the candidates follow, then the manifest and,
 * at each `ready {from}`, the parts from there (`part`: a part's Blob by name). cancel() ends it cancelled (mine); drop() loses the connection
 * (the resume's test hook).
 */
export function shareSend(o: {
	env: PeerEnv;
	page: URL;
	base: string;
	/** Relay only (iceTransportPolicy "relay"). */
	relay: boolean;
	manifest: SaveManifest;
	part(name: string): Promise<Blob>;
	ui(s: SendState): void;
}): { approve(): void; cancel(): void; drop(): void; done: Promise<SendOutcome> } {
	const { env, manifest: m } = o;
	const timers = timerSet(env);
	let settle!: (r: SendOutcome) => void;
	const done = new Promise<SendOutcome>((r) => (settle = r));
	let over = false;
	let room: RoomLink | null = null;
	let k!: ShareKeys, cert!: RTCCertificate;
	let fp = "", link = "";
	let ice: RTCIceServer[] = [];
	let commit: string | null = null, getFp: string | null = null, words: [string, string] = ["", ""];
	// The current peer (gen counts every peer, a closed one too), its channel, its offer and its candidates.
	let gen = 0, pc: RTCPeerConnection | null = null;
	let offer: ClientMsg | null = null, cands: ClientMsg[] = [], told = 0;
	// Every offer's text this share made: an answer to an earlier one is stale, not forged.
	const offers: string[] = [];
	let answered = false, open = false;
	// The checked answer, held until Send: before it the peer has no remote description, so no DTLS with anyone.
	let held: { p: RTCPeerConnection; sdp: string } | null = null;
	let approved = false, opened = false, present = false;
	// The room link lost for good while parts moved: a later resume ends with it.
	let lostWhy: EndWhy | null = null;
	let via: Via = o.relay ? "relay" : "direct";
	let started: number | null = null, moved = 0, readyGen = -1;
	// Every byte sent over every connection, and when the room last heard it; `tail`: the receiver has every byte;
	// `tailWait`: a channel lost in the tail, the tail timer running until one opens.
	let sentAll = 0, nextStep = PROGRESS_STEP, toldAt = 0, tail = false, tailWait = false;
	let sending: AbortController | null = null;
	const resumes: number[] = [];
	let steps: Promise<void> = Promise.resolve();

	const closePeer = () => {
		const p = pc;
		pc = null;
		open = false;
		gen++;
		try {
			p?.close();
		} catch {}
	};
	const finish = (r: SendOutcome) => {
		if (over) return;
		over = true;
		timers.stopAll();
		sending?.abort();
		closePeer();
		room?.release();
		settle(r);
	};
	const end = (why: EndWhy, more: { note?: string; mine?: true } = {}) => finish({ kind: "ended", why, ...more });
	const quit = (why: "unverified" | "no-path" | "stalled") => {
		if (over) return;
		room?.say({ t: "cancel", why });
		end(why);
	};
	const broken = (note?: string) => {
		if (over) return;
		room?.say({ t: "cancel", why: "broken" });
		end("broken", note === undefined ? {} : { note });
	};
	const fault = (e: unknown) => broken(firstLine(e));
	const sent = () => finish({ kind: "sent", bytes: m.bytes, ms: started === null ? 0 : env.now() - started, via, resumes: [...resumes] });

	// No byte for PAGE_STALL_MS: checked against the clock when the timer fires (a hidden tab's fire late).
	const stall = (ms: number) =>
		timers.arm("stall", ms, () => {
			const idle = env.now() - moved;
			if (idle >= PAGE_STALL_MS) quit("stalled");
			else stall(PAGE_STALL_MS - idle);
		});
	// The room hears this side's bytes too, so a receiver whose room socket went quiet cannot stall a moving share.
	const progress = (all = false) => {
		toldAt = env.now();
		nextStep = (Math.floor(sentAll / PROGRESS_STEP) + 1) * PROGRESS_STEP;
		room!.say(all ? { t: "progress", n: sentAll, all } : { t: "progress", n: sentAll });
	};

	// The current peer's candidates not yet sent: only after Send, and after its offer.
	const tell = () => {
		if (!approved || !offer) return;
		while (told < cands.length) room!.say(cands[told++]!);
	};
	// The other side or this one came back: the offer and the candidates again, until a channel opens.
	const again = () => {
		if (open || !offer) return;
		room!.say(offer);
		if (approved) for (let i = 0; i < told; i++) room!.say(cands[i]!);
	};

	const newPeer = async () => {
		const g = ++gen;
		const p = env.peer({ certificates: [cert], iceServers: ice, iceTransportPolicy: o.relay ? "relay" : "all" });
		const c = p.createDataChannel("phone", { ordered: true });
		c.binaryType = "arraybuffer";
		pc = p;
		offer = null;
		cands = [];
		told = 0;
		answered = false;
		open = false;
		p.addEventListener("icecandidate", (ev) => {
			if (g !== gen || over || !ev.candidate) return;
			cands.push({ t: "cand", c: ev.candidate.toJSON() });
			tell();
		});
		p.addEventListener("connectionstatechange", () => watch(g, p));
		c.addEventListener("open", () => void channelOpen(g, p, c).catch(fault));
		c.addEventListener("close", () => lost(g));
		c.addEventListener("message", (ev) => g === gen && !over && wire(g, c, ev.data));
		const d = await p.createOffer();
		await p.setLocalDescription(d);
		const o2 = sdpWithoutAddresses(d.sdp ?? "");
		const msg: ClientMsg = { t: "sdp", kind: "offer", sdp: o2, mac: await sdpMac(k, "offer", o2) };
		if (g !== gen || over) return;
		offers.push(o2);
		offer = msg;
		if (present) room!.say(msg);
		tell();
	};

	// After Send: the channel closed, the connection failed or stayed disconnected, or drop(): a new peer, at once.
	const lost = (g: number) => {
		if (over || g !== gen || !approved) return;
		if (lostWhy) return end(lostWhy);
		sending?.abort();
		sending = null;
		closePeer();
		// Every byte was in, so no stall clock runs: a channel must open within PAGE_STALL_MS of the first loss.
		if (tail && !tailWait) {
			tailWait = true;
			timers.arm("tail", PAGE_STALL_MS, () => quit("stalled"));
		}
		newPeer().catch(fault);
	};
	const watch = (g: number, p: RTCPeerConnection) => {
		if (g !== gen || over) return;
		if (p.connectionState === "failed") return lost(g);
		if (p.connectionState !== "disconnected") return timers.stop("disconnected");
		timers.arm("disconnected", DISCONNECTED_MS, () => g === gen && p.connectionState === "disconnected" && lost(g));
	};

	const channelOpen = async (g: number, p: RTCPeerConnection, c: RTCDataChannel) => {
		if (g !== gen || over) return;
		// Nothing leaves before Send, whatever opened this channel.
		if (!approved) return quit("unverified");
		open = opened = true;
		tailWait = false;
		timers.stop("no-path");
		timers.stop("tail");
		via = (await pathOf(p)) ?? (o.relay ? "relay" : "direct");
		if (g !== gen || over) return;
		const max = maxMessage(p);
		const text = JSON.stringify({ t: "manifest", m });
		if (new TextEncoder().encode(text).length > max) return broken(`the save's manifest is over this connection's ${Math.floor(max / 1024)} KB message limit`);
		try {
			c.send(text);
		} catch {}
	};

	const wire = (g: number, c: RTCDataChannel, d: unknown) => {
		if (!approved) return quit("unverified");
		const w = parseWire(d);
		if (w?.t === "ready") return parts(g, c, w.from);
		if (w?.t === "at" && readyGen === g) {
			moved = env.now();
			// Every byte is in: its write and commit run without a clock here or in the room.
			if (w.n >= m.bytes && !tail) {
				tail = true;
				timers.stop("stall");
				progress(true);
			}
			return o.ui({ stage: "sending", n: Math.min(w.n, m.bytes), total: m.bytes, via });
		}
		if (w?.t === "done" && readyGen === g) return sent();
		broken();
	};

	const parts = (g: number, c: RTCDataChannel, from: number) => {
		if (!approved) return quit("unverified");
		if (readyGen === g) return broken();
		readyGen = g;
		moved = toldAt = env.now();
		if (started === null) started = moved;
		else resumes.push(from);
		tail = false;
		stall(PAGE_STALL_MS);
		o.ui({ stage: "sending", n: Math.min(bytesBefore(m, from), m.bytes), total: m.bytes, via });
		const ac = new AbortController();
		sending = ac;
		const chunk = Math.min(CHUNK_MAX, maxMessage(pc));
		let was = bytesBefore(m, from);
		const sent = (n: number) => {
			sentAll += n - was;
			was = n;
			moved = env.now();
			if (sentAll >= nextStep || moved - toldAt >= PROGRESS_MS) progress();
		};
		sendParts(c, m, o.part, from, { chunk, signal: ac.signal, sent }).catch((e) => {
			// A closed channel is lost() (its own `close`); anything else breaks the share.
			if (g === gen && !over && !ac.signal.aborted && c.readyState === "open") fault(e);
		});
	};

	const hello = async (theirs: string, mac: string) => {
		if (getFp !== null) return broken();
		const g = normFp(theirs);
		if (commit === null || !(await fpMacOk(k, "get", g, mac)) || (await commitOf(k, g)) !== commit) return quit("unverified");
		getFp = g;
		words = await checkWords(k, fp, g);
		o.ui({ stage: "words", words, ready: false });
		await newPeer();
	};

	const answer = async (msg: { kind: string; sdp: string; mac: string }) => {
		if (msg.kind !== "answer" || getFp === null) return broken();
		// The answer's MAC names the offer it answers: the current peer's, else an earlier one (stale: dropped).
		const p = pc, mine = offer?.t === "sdp" ? offer.sdp : null;
		if (mine === null || !(await sdpMacOk(k, "answer", msg.sdp, msg.mac, mine))) {
			for (const old of offers) if (old !== mine && (await sdpMacOk(k, "answer", msg.sdp, msg.mac, old))) return;
			return quit("unverified");
		}
		if (sdpFingerprint(msg.sdp) !== getFp) return quit("unverified");
		// A repeat, or one for a peer replaced meanwhile.
		if (!p || p !== pc || p.signalingState !== "have-local-offer" || answered) return;
		answered = true;
		if (approved) return p.setRemoteDescription({ type: "answer", sdp: sdpWithoutAddresses(msg.sdp) });
		held = { p, sdp: msg.sdp };
		o.ui({ stage: "words", words, ready: true });
	};

	const step = async (msg: LinkMsg): Promise<void> => {
		switch (msg.t) {
			case "open":
				return o.ui({ stage: "waiting", link, until: env.now() + SHARE_JOIN_MS });
			case "joined":
				ice = msg.ice;
				present = true;
				return o.ui({ stage: "joined" });
			case "commit":
				if (commit !== null) return broken();
				commit = msg.c;
				// The receiver is there (a `joined` sent while this side's socket was down is lost).
				if (!present) o.ui({ stage: "joined" });
				present = true;
				return room!.say({ t: "hello", fp, mac: await fpMac(k, "send", fp) });
			case "hello":
				return hello(msg.fp, msg.mac);
			case "sdp":
				return answer(msg);
			case "cand":
				// One before Send came from no receiver of ours: dropped.
				if (approved && pc) await addCand(pc, msg.c);
				return;
			case "gone":
				present = false;
				return;
			case "back":
				present = true;
				return again();
			case "rejoined":
				if (msg.ice) ice = msg.ice;
				return again();
			case "turn":
				// For the next peer only.
				ice = msg.ice;
				return;
			case "approved":
				return broken();
		}
	};

	const onRoom = (msg: LinkMsg) => {
		if (over) return;
		switch (msg.t) {
			case "end":
				if (msg.why === "done") return approved ? sent() : broken();
				if (isLinkWhy(msg.why) && open && readyGen === gen) {
					// The parts go on without the room; a resume, which needs it, ends with this.
					lostWhy = msg.why;
					return;
				}
				return end(msg.why);
			case "done":
				return approved ? sent() : broken();
			case "refuse":
				return end("refused", { note: msg.why });
			case "cancel":
				return end(msg.why ?? "cancelled");
			default:
				steps = steps.then(() => (over ? undefined : step(msg))).catch(fault);
		}
	};

	const start = async () => {
		const secret = newSecret();
		k = await shareKeys(secret);
		({ cert, fp } = await env.cert());
		fp = normFp(fp);
		if (over) return;
		link = shareLink(o.page.origin, o.base, secret);
		room = openLink(env, o.page, k.room, "send", onRoom);
		try {
			await room.ready;
		} catch (e) {
			if (e instanceof SignalRefused) return end(e.why);
			throw e;
		}
	};
	start().catch(fault);

	return {
		approve() {
			if (over || approved || !held) return;
			approved = true;
			const h = held;
			held = null;
			room!.say({ t: "approve" });
			// The held answer goes in on `steps`, so before any candidate the room passes after Send.
			steps = steps.then(() => (over || h.p !== pc ? undefined : h.p.setRemoteDescription({ type: "answer", sdp: sdpWithoutAddresses(h.sdp) }))).catch(fault);
			tell();
			timers.arm("no-path", NO_PATH_MS, () => opened || quit("no-path"));
		},
		cancel() {
			if (over) return;
			room?.say({ t: "cancel" });
			end("cancelled", { mine: true });
		},
		drop() {
			if (!over && approved) lost(gen);
		},
		done,
	};
}

/**
 * The receiver's session for a link's `secret`: joins its room, commits to its fingerprint, checks the sender's
 * hello, shows the words, answers the offer, and after Send takes the manifest: checkSaveManifest, `check` (this page
 * runs it), room in the browser (roomFor with `estimate`), the replace question (`replace`), then `writer` and each
 * part checked and put, and the commit. A link this browser opened before (`used`) ends `used` before the room hears
 * of it. cancel() ends it cancelled (mine); drop() loses the connection.
 */
export function shareReceive(o: {
	env: PeerEnv;
	page: URL;
	relay: boolean;
	secret: string;
	check(m: SaveManifest): Promise<void>;
	replace(m: SaveManifest): Promise<boolean>;
	writer(): Promise<SaveWriter>;
	/** roomFor's estimate (absent: its own, navigator.storage's). */
	estimate?: () => Promise<StorageEstimate>;
	/** The room ids of links this browser opened (share-key.ts usedRooms): a link in it ends `used` at once. */
	used?: { has(room: string): boolean; add(room: string): void };
	ui(s: GetState): void;
}): { cancel(): void; drop(): void; done: Promise<GetOutcome> } {
	const { env } = o;
	const timers = timerSet(env);
	let settle!: (r: GetOutcome) => void;
	const done = new Promise<GetOutcome>((r) => (settle = r));
	let over = false, received = false, committing = false;
	let room: RoomLink | null = null;
	let k!: ShareKeys, cert!: RTCCertificate;
	let fp = "";
	let ice: RTCIceServer[] = [];
	let committed = false, sendFp: string | null = null, approved = false;
	// The current peer (made for `lastOffer`), its answer and its candidates.
	let gen = 0, pc: RTCPeerConnection | null = null;
	let lastOffer: string | null = null, lastAnswer: ClientMsg | null = null, cands: ClientMsg[] = [], told = 0;
	let m: SaveManifest | null = null, rx: PartReceiver | null = null, writer: SaveWriter | null = null;
	// The channel the received share's `done` went on.
	let doneOn: RTCDataChannel | null = null;
	let readyGen = -1;
	// Every byte received over every connection, the next PROGRESS_STEP and when the room last heard; this connection's
	// place in the save (`pos`), and `tail`: every byte is in.
	let got = 0, nextStep = PROGRESS_STEP, toldAt = 0, lastAt = 0, pos = 0, tail = false;
	let started: number | null = null, moved = 0;
	let via: Via = o.relay ? "relay" : "direct";
	let lostWhy: EndWhy | null = null;
	const resumes: number[] = [];
	let steps: Promise<void> = Promise.resolve();
	let work: Promise<void> = Promise.resolve();

	const closePeer = () => {
		const p = pc;
		pc = null;
		gen++;
		try {
			p?.close();
		} catch {}
	};
	const finish = (r: GetOutcome) => {
		if (over || (committing && r.kind !== "received")) return;
		over = true;
		timers.stopAll();
		// A received share's peer stays until the sender closes it, or the room ended and the channel sent its `done`.
		if (r.kind === "received") void room?.closed.then(() => drained(doneOn)).then(closePeer);
		else closePeer();
		room?.release();
		const w = writer;
		writer = null;
		void (async () => {
			if (w) await w.abort().catch(() => {});
			settle(r);
		})();
	};
	const end = (why: EndWhy, more: { note?: string; mine?: true } = {}) => finish({ kind: "ended", why, ...more });
	/** Settles once `c` holds nothing more to send, DRAIN_MS at most. */
	const drained = (c: RTCDataChannel | null) =>
		new Promise<void>((res) => {
			if (!c || c.readyState !== "open" || c.bufferedAmount === 0) return res();
			const t = env.setTimer(res, DRAIN_MS);
			c.bufferedAmountLowThreshold = 0;
			c.addEventListener("bufferedamountlow", () => {
				env.clearTimer(t);
				res();
			});
		});
	const quit = (why: "unverified" | "stalled") => {
		if (over) return;
		room?.say({ t: "cancel", why });
		end(why);
	};
	const broken = (note?: string) => {
		if (over) return;
		room?.say({ t: "cancel", why: "broken" });
		end("broken", note === undefined ? {} : { note });
	};
	const fault = (e: unknown) => broken(firstLine(e));
	const refuse = (why: string) => {
		if (over) return;
		room?.say({ t: "refuse", why });
		end("refused", { note: why });
	};

	const stall = (ms: number) =>
		timers.arm("stall", ms, () => {
			const idle = env.now() - moved;
			if (idle >= PAGE_STALL_MS) quit("stalled");
			else stall(PAGE_STALL_MS - idle);
		});
	const progress = (all = false) => {
		toldAt = env.now();
		nextStep = (Math.floor(got / PROGRESS_STEP) + 1) * PROGRESS_STEP;
		room!.say(all ? { t: "progress", n: got, all } : { t: "progress", n: got });
	};

	// This peer's candidates not yet sent: only after `approved`, and after its answer.
	const tell = () => {
		if (!approved || !lastAnswer) return;
		while (told < cands.length) room!.say(cands[told++]!);
	};

	// After `approved`: the channel closed, the connection failed or stayed disconnected, or drop(). The sender's next
	// offer brings the new peer.
	const lost = (g: number) => {
		if (g !== gen) return;
		if (received) return closePeer();
		if (over || !approved) return;
		if (lostWhy) return end(lostWhy);
		closePeer();
		// Every byte had come, but chunks not yet taken went with the channel: after the running write, the stall rule.
		if (tail) work = work.then(() => {
			if (over || !tail || !rx || !m || rx.bytes >= m.bytes) return;
			tail = false;
			moved = env.now();
			stall(PAGE_STALL_MS);
		});
	};
	const watch = (g: number, p: RTCPeerConnection) => {
		if (g !== gen || over) return;
		if (p.connectionState === "failed") return lost(g);
		if (p.connectionState !== "disconnected") return timers.stop("disconnected");
		timers.arm("disconnected", DISCONNECTED_MS, () => g === gen && p.connectionState === "disconnected" && lost(g));
	};

	const offered = async (msg: { kind: string; sdp: string; mac: string }) => {
		if (msg.kind !== "offer" || sendFp === null) return broken();
		if (!(await sdpMacOk(k, "offer", msg.sdp, msg.mac)) || sdpFingerprint(msg.sdp) !== sendFp) return quit("unverified");
		if (msg.sdp === lastOffer) {
			// The same offer again (one side came back): the same answer and candidates, while its peer lasts.
			if (pc && lastAnswer) {
				room!.say(lastAnswer);
				if (approved) for (let i = 0; i < told; i++) room!.say(cands[i]!);
			}
			return;
		}
		// Another offer: the sender has a new peer, so this side's is over.
		if (pc) closePeer();
		const g = ++gen;
		const p = env.peer({ certificates: [cert], iceServers: ice, iceTransportPolicy: o.relay ? "relay" : "all" });
		pc = p;
		lastOffer = msg.sdp;
		lastAnswer = null;
		cands = [];
		told = 0;
		p.addEventListener("icecandidate", (ev) => {
			if (g !== gen || over || !ev.candidate) return;
			cands.push({ t: "cand", c: ev.candidate.toJSON() });
			tell();
		});
		p.addEventListener("connectionstatechange", () => watch(g, p));
		p.addEventListener("datachannel", (ev) => channel(g, p, ev.channel));
		await p.setRemoteDescription({ type: "offer", sdp: sdpWithoutAddresses(msg.sdp) });
		const a = await p.createAnswer();
		await p.setLocalDescription(a);
		const a2 = sdpWithoutAddresses(a.sdp ?? "");
		const answer: ClientMsg = { t: "sdp", kind: "answer", sdp: a2, mac: await sdpMac(k, "answer", a2, msg.sdp) };
		if (g !== gen || over) return;
		lastAnswer = answer;
		room!.say(answer);
		tell();
	};

	const channel = (g: number, p: RTCPeerConnection, c: RTCDataChannel) => {
		if (g !== gen || over || c.label !== "phone") return c.close();
		// A channel before Send came from no path this side gave.
		if (!approved) {
			c.close();
			return quit("unverified");
		}
		c.binaryType = "arraybuffer";
		c.addEventListener("close", () => lost(g));
		c.addEventListener("message", (ev) => g === gen && !over && data(g, p, c, ev.data));
	};

	// Each message in its turn; bytes counted (and the room told by step or time) as they come.
	const data = (g: number, p: RTCPeerConnection, c: RTCDataChannel, d: unknown) => {
		if (typeof d !== "string") {
			const n = d instanceof ArrayBuffer || ArrayBuffer.isView(d) ? d.byteLength : 0;
			got += n;
			moved = env.now();
			if (m && readyGen === g && !tail && (pos += n) >= m.bytes) {
				// The last byte is in: the last part's write and the commit run without a clock on either page or the room.
				tail = true;
				timers.stop("stall");
				put(c, { t: "at", n: m.bytes });
				progress(true);
			} else if (got >= nextStep || moved - toldAt >= PROGRESS_MS) progress();
		}
		work = work.then(() => (g === gen && !over ? take(g, p, c, d) : undefined)).catch(failed);
	};

	// A part's checks refuse (the sender is told why); anything else is broken.
	const failed = (e: unknown) => (e instanceof NotRestored && e.kind === "manifest" ? refuse(firstLine(e)) : fault(e));

	const take = async (g: number, p: RTCPeerConnection, c: RTCDataChannel, d: unknown) => {
		const w = typeof d === "string" ? parseWire(d) : null;
		if (w?.t === "manifest") return manifestIn(g, p, c, w.m);
		if (readyGen !== g || !rx || !m) throw new Error("the share sent data before this side was ready");
		const before = rx.next;
		const r = await rx.take(d);
		if (over) return;
		const whole = rx.next !== before;
		if (whole) progress();
		const now = env.now();
		if (whole || now - lastAt >= AT_MS) {
			lastAt = now;
			put(c, { t: "at", n: rx.bytes });
			o.ui({ stage: "receiving", n: rx.bytes, total: m.bytes, via });
		}
		if (r === "all") await complete(c);
	};

	const manifestIn = async (g: number, p: RTCPeerConnection, c: RTCDataChannel, raw: unknown) => {
		if (readyGen === g) throw new Error("the share sent its manifest twice");
		if (!m || !rx) {
			let checked: SaveManifest;
			try {
				checked = checkSaveManifest(raw);
				await o.check(checked);
				const { ok, free } = await roomFor(checked.bytes, o.estimate);
				if (!ok) throw new Error(receiveNoRoom(free, Math.ceil(checked.bytes * 1.1)));
			} catch (e) {
				return refuse(firstLine(e));
			}
			if (over) return;
			if (!(await o.replace(checked))) {
				if (over) return;
				room!.say({ t: "cancel" });
				return end("cancelled", { mine: true });
			}
			if (over) return;
			let w: SaveWriter;
			try {
				w = await o.writer();
			} catch (e) {
				return refuse(firstLine(e));
			}
			if (over) return void (await w.abort().catch(() => {}));
			writer = w;
			m = checked;
			rx = new PartReceiver(checked, (name, b) => w.put(name, b));
		} else {
			const r = raw as Record<string, unknown>;
			if (r.made !== m.made || r.phoneId !== m.phoneId || r.bytes !== m.bytes) throw new Error("the share's manifest changed on its way back");
			if (g === gen) resumes.push(rx.next);
		}
		// That channel is gone meanwhile: the next one's manifest goes on.
		if (g !== gen) return;
		via = (await pathOf(p)) ?? (o.relay ? "relay" : "direct");
		if (g !== gen || over) return;
		readyGen = g;
		pos = bytesBefore(m, rx.next);
		tail = false;
		put(c, { t: "ready", from: rx.next });
		progress();
		moved = lastAt = env.now();
		started ??= moved;
		stall(PAGE_STALL_MS);
		o.ui({ stage: "receiving", n: rx.bytes, total: m.bytes, via });
	};

	const complete = async (c: RTCDataChannel) => {
		timers.stop("stall");
		const w = writer!;
		committing = true;
		try {
			await w.commit(m!);
		} catch (e) {
			committing = false;
			throw e;
		}
		writer = null;
		received = true;
		doneOn = c;
		put(c, { t: "done" });
		room!.say({ t: "done" });
		committing = false;
		finish({ kind: "received", manifest: m!, ms: env.now() - (started ?? env.now()), via, resumes: [...resumes] });
	};

	const step = async (msg: LinkMsg): Promise<void> => {
		switch (msg.t) {
			case "joined":
				if (committed) return broken();
				ice = msg.ice;
				committed = true;
				// The room answered: this browser counts the link used.
				o.used?.add(k.room);
				return room!.say({ t: "commit", c: await commitOf(k, fp) });
			case "hello": {
				if (!committed || sendFp !== null) return broken();
				const s = normFp(msg.fp);
				if (!(await fpMacOk(k, "send", s, msg.mac))) return quit("unverified");
				sendFp = s;
				room!.say({ t: "hello", fp, mac: await fpMac(k, "get", fp) });
				return o.ui({ stage: "words", words: await checkWords(k, s, fp) });
			}
			case "sdp":
				return offered(msg);
			case "approved":
				if (approved) return;
				approved = true;
				return tell();
			case "cand":
				// One before `approved` (the room passes none then) is dropped.
				if (approved && pc) await addCand(pc, msg.c);
				return;
			case "rejoined":
				if (msg.ice) ice = msg.ice;
				// What the room missed while this socket was quiet, so it does not count the share stalled.
				if (started !== null) progress(tail);
				return;
			case "turn":
				ice = msg.ice;
				return;
			case "open":
				return broken();
		}
	};

	const onRoom = (msg: LinkMsg) => {
		if (over) {
			// Received: a `done` sent while the link was down, or into a dead socket, goes again.
			if (received && msg.t === "rejoined") room?.say({ t: "done" });
			return;
		}
		switch (msg.t) {
			case "end": {
				// The room never ends done before this side's `done`: a room that does is lost like a link.
				const why = msg.why === "done" ? "broken" : msg.why;
				if ((msg.why === "done" || isLinkWhy(why)) && readyGen === gen && pc) {
					lostWhy = why;
					return;
				}
				return end(why);
			}
			case "cancel":
				return end(msg.why ?? "cancelled");
			case "refuse":
			case "done":
				return broken();
			default:
				steps = steps.then(() => (over ? undefined : step(msg))).catch(fault);
		}
	};

	const start = async () => {
		o.ui({ stage: "joining" });
		k = await shareKeys(o.secret);
		if (o.used?.has(k.room)) return end("used");
		({ cert, fp } = await env.cert());
		fp = normFp(fp);
		if (over) return;
		room = openLink(env, o.page, k.room, "get", onRoom);
		try {
			await room.ready;
		} catch (e) {
			if (e instanceof SignalRefused) return end(e.why);
			throw e;
		}
	};
	start().catch(fault);

	return {
		cancel() {
			if (over || committing) return;
			room?.say({ t: "cancel" });
			end("cancelled", { mine: true });
		},
		drop() {
			if (!over && approved) lost(gen);
		},
		done,
	};
}
