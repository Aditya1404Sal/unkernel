// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// A phone's AI link, the page's side: the mode's secret and room, the words and the card, Accept, then the ctl, file and
// net channels; a drop comes back on a new peer with the same certificate, and the secret lives in this closure only.
// A tab the relay opened (opened) takes only the program the relay vouched for, with no card, and its internet stays put.
import { AgentError } from "./agent-error.ts";
import type { pacedClock } from "./agent-clock.ts";
import type { AgentNet } from "./agent-net.ts";
import {
	MESSAGE_MIN, PART_MAX, WIRE_V, decodeFileHead, decodeFromProgram, encodeFromPage, listStateOf, whoOf, type ByeWhy, type FileHead, type FromPage,
} from "./agent-wire.ts";
import type { AgentApi, AgentTool } from "./android-agent.ts";
import type { AgentState } from "./android-ui.ts";
import type { AndroidVersion } from "./android-versions.ts";
import { NAME_OK } from "./phone-names.ts";
import { Sha256 } from "./sha256-stream.ts";
import {
	LINK_NAMES, checkWords, commitOf, fpMac, helloMacOk, newSecret, normFp, sdpMac, sdpMacOk, shareKeys, type ShareKeys,
} from "./share-key.ts";
import { SignalRefused, PING_MS, linkUrl, sdpFingerprint, sdpWithoutAddresses, type ClientMsg, type LinkMsg, type Signal } from "./share-signal.ts";
import { pathOf, type PeerEnv, type Via } from "./share.ts";
import { OPEN_TEXT } from "./wasmdroid-text.ts";

/** The link's path on the site: `<origin>/ai#ai=<secret>`. */
export const LINK_PATH = "/ai";
export const linkOf = (origin: string, secret: string): string => `${origin}${LINK_PATH}#ai=${secret}`;

/** The AI's name as the page draws it (the accept card, the panel's hint): whoOf's, without line or paragraph separators. */
const oneLine = (who: string | null): string | null => who?.replace(/[\u2028\u2029]/g, "") || null;

/** No channel this long after Accept is no path; a call in flight answers link_lost this long into a drop, and the AI is let go at LET_GO_MS. */
export const NO_PATH_MS = 30_000, LOST_CALLS_MS = 30_000, LET_GO_MS = 60_000;
/** After the agent's room socket goes, its ctl pong within PONG_MS; a file head waits FILE_CALL_MS for its call; a gone agent keeps its seat SEAT_MS. */
export const PONG_MS = 2_000, FILE_CALL_MS = 5_000, SEAT_MS = 60_000;
/** A connection "disconnected" this long is lost; a closing link's peer stays BYE_MS for its bye; an opened tab still there LEFT_OPEN_MS after its close says left-open. */
const DISCONNECTED_MS = 5_000, BYE_MS = 1_000, LEFT_OPEN_MS = 1_000;
/** install_app's parts move from the page's memory into a Blob (the browser's blob store) every FOLD_BYTES. */
const FOLD_BYTES = 8 << 20;
const TEXT = {
	link_lost: "the connection to the phone was lost: call connect_phone again with the link",
	unsent: "the page could not send this answer",
	cancelled: "the call was cancelled",
	too_big: "the answer is too big for the link; ask for less",
	file_bad: "the file's bytes or name do not match the call's: send it again",
	refused: "the person refused the AI",
	no_phone: "this phone's machine has ended: call list_phones",
} as const;

export type LinkState = "off" | "waiting" | "asking" | "connecting" | "connected" | "lost" | "no_path" | "ended" | "old";
/** The link's own rows for the panel's Steps: an AI asked, the person's Accept and Refuse, the AI gone, a drop and its end, no path, an older program. */
export type LinkRow = "asked" | "accepted" | "refused" | "left" | "dropped" | "back" | "noPath" | "old";
/** The panel's view: the mode, the state, the link's start only, the card's words and the AI's name, the path. */
export interface LinkUi { on: boolean; state: LinkState; shown: string | null; words: readonly [string, string] | null; who: string | null; path: Via | null }

export interface AgentLink {
	/** A new secret and the room as its page side; rejects before the human check. */
	on(): Promise<void>;
	/** bye; the room ends; the AI is let go; the internet goes back. */
	off(why: "off" | "stop" | "ended"): void;
	accept(): void;
	refuse(): void;
	/** The whole link to the clipboard. */
	copy(): Promise<void>;
	/** bye when it can. */
	pagehide(): void;
	/** An opened tab's machine runs now: the program hears the phone's state (no longer starting). */
	ran(): void;
}

/** A tab the relay opened: the agent's link secret, the vouched fingerprint, and what its close and its program's end ask of the page. */
export interface OpenedLink {
	secret: string;
	fp: string;
	/** The phone's machine does not run yet: the program's list says starting. */
	starting: () => boolean;
	/** The phone saved under its name (the Save path); true when saved. */
	save: () => Promise<boolean>;
	/** The phone's machine ends (the link stays while the tab closes). */
	end: () => void;
	/** window.close(). */
	close: () => void;
	/** A text for the person. */
	say: (text: string) => void;
}

type Label = "ctl" | "net" | "file";
const LABELS: readonly Label[] = ["ctl", "net", "file"];
/** One agent seat in the room: its commitment, its hello's fingerprint and name, the words, approve sent; `dead`: a joiner refused or gone. */
interface Seat { commit: string | null; fp: string | null; who: string | null; words: [string, string] | null; approved: boolean; present: boolean; dead: boolean }
/** The room's messages about its agent seat. */
const AGENT_SEAT = new Set<LinkMsg["t"]>(["gone", "back", "bye", "cancel", "commit", "hello", "sdp", "cand"]);
/** A program's call: its abort, whether the session runs it, and for install_app the file it waits for. */
interface Call { id: number; tool: AgentTool; args: Record<string, unknown>; ac: AbortController; ran: boolean; lost: boolean; file: FileIn | null }
/** A call's result as ctl sends it: its text, and a picture's bytes after it. */
interface Result { call: number; items: Array<string | ArrayBuffer> }
/** install_app's file coming in on `file`: counted and hashed; `dropped`: its call ended, the rest is read and thrown away. */
interface FileIn { head: FileHead; sha: Sha256; blob: Blob; parts: Uint8Array<ArrayBuffer>[]; inParts: number; got: number; call: Call | null; dropped: boolean }

const utf8Bytes = (s: string) => new TextEncoder().encode(s).length;
function bytesOf(base64: string): Uint8Array {
	const s = atob(base64);
	const b = new Uint8Array(s.length);
	for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
	return b;
}

export function agentLink(o: {
	env: PeerEnv;
	page: URL;
	human: () => boolean;
	session: AgentApi;
	clock: ReturnType<typeof pacedClock>;
	facts: () => { name: string; android: AndroidVersion; lite: boolean; screen: { w: number; h: number; dpi: number } };
	net: AgentNet;
	ui: (l: LinkUi) => void;
	/** A row for the Steps, once per event. */
	row?: (r: LinkRow) => void;
	opened?: OpenedLink;
}): AgentLink {
	const { env } = o;
	const op = o.opened ?? null;
	const origin = o.page.origin;
	const timers = new Map<string, unknown>();
	const arm = (name: string, ms: number, f: () => void) => {
		stop(name);
		const h: unknown = env.setTimer(() => {
			if (timers.get(name) !== h) return;
			timers.delete(name);
			f();
		}, ms);
		timers.set(name, h);
	};
	const stop = (name: string) => {
		if (!timers.has(name)) return;
		env.clearTimer(timers.get(name));
		timers.delete(name);
	};
	const armed = (name: string) => timers.has(name);

	let on = false, state: LinkState = "off";
	let secret: string | null = null, k: ShareKeys | null = null, cert: RTCCertificate | null = null, fp = "";
	// The room: one link at a time (a deploy's reopen makes a new one); messages before it is up wait for it.
	let room: { sig: Signal | null; early: ClientMsg[] } | null = null;
	let ice: RTCIceServer[] = [];
	let seat: Seat | null = null;
	// A program that joined while an AI holds the phone, until its hello shows whether it is that AI's program run.
	let joiner: Seat | null = null;
	// The fingerprint the person accepted in this link's life: the same program run comes back with no card.
	let accepted: string | null = null;
	// The current peer (gen counts every peer), its channels, its offer and candidates, the answer held until Accept.
	let gen = 0, pc: RTCPeerConnection | null = null, chans: Record<Label, RTCDataChannel> | null = null;
	const opened = new Set<Label>();
	let offer: (ClientMsg & { t: "sdp" }) | null = null, cands: ClientMsg[] = [], told = 0, answered = false;
	const offers: string[] = [];
	let held: { p: RTCPeerConnection; sdp: string } | null = null;
	// The agent's candidates that came before its answer went in.
	let early: unknown[] = [];
	// applied: this peer has a remote description (only after Accept); hello: the program's, before all three opened;
	// live: the program's hello was answered; holding: the session has the AI.
	let applied = false, hello = false, live = false, holding = false, path: Via | null = null;
	// The peer (its gen) whose internet move is under way.
	let moving = -1;
	let steps: Promise<void> = Promise.resolve();
	const calls = new Map<number, Call>();
	// Results that came while ctl was not open, for the next ctl.
	let pending: Result[] = [];
	let fileIn: FileIn | null = null;
	// install_app calls answered before their file came: a late head's bytes are read and thrown away.
	const gaveUp = new Set<number>();
	let pingN = 0;
	let last: { s: AgentState; step: string | null } = { s: "off", step: null };
	let stateSays = 0;
	// An opened tab: its link went on once; its close runs; it lets its phone go after 60 s with no channel.
	let spent = false, closing = false, leaving = false;

	// An opened tab's link is the AI's own: nothing of it to show, and no card's words.
	const shownOf = () => (secret && !op ? linkOf(origin, secret).slice(0, linkOf(origin, "").length + 4) : null);
	const publish = () => o.ui({ on, state, shown: shownOf(), words: op ? null : seat?.words ?? null, who: seat?.who ?? null, path: live ? path : null });
	const row = (r: LinkRow) => o.row?.(r);
	/** The new state; a card, a drop, its end, no path and an older program write their row as they come. */
	const to = (s: LinkState) => {
		const was = state;
		state = s;
		if (s !== was) {
			if (s === "asking") row("asked");
			else if (s === "lost") row("dropped");
			else if (s === "connected" && was === "lost") row("back");
			else if (s === "no_path") row("noPath");
			else if (s === "old") row("old");
		}
		publish();
	};
	/** The AI's program went while it asked, connected or held the phone. */
	const leftRow = (had: boolean, was: LinkState) => {
		if (had || was === "asking" || was === "connecting" || was === "connected" || was === "lost") row("left");
	};

	const say = (m: ClientMsg) => {
		if (!room) return;
		if (room.sig) room.sig.send(m);
		else room.early.push(m);
	};
	const ctlOpen = () => chans?.ctl.readyState === "open";
	const ctlSend = (items: ReadonlyArray<string | ArrayBuffer>) => {
		const c = chans?.ctl;
		if (!c || c.readyState !== "open") return;
		try {
			for (const x of items) c.send(x as ArrayBuffer);
		} catch {}
	};
	const ctlSay = (m: FromPage) => {
		let text: string;
		try {
			text = encodeFromPage(m);
		} catch {
			return;
		}
		ctlSend([text]);
	};
	const sayState = () => {
		const st = listStateOf(last.s, !!op?.starting());
		ctlSay(last.step ? { t: "state", state: st, step: last.step } : { t: "state", state: st });
	};
	o.session.onState((s, step) => {
		last = { s, step };
		stateSays++;
		if (live) sayState();
	});

	const closePeer = (linger = 0) => {
		gen++;
		const p = pc;
		pc = null;
		chans = null;
		opened.clear();
		offer = null;
		cands = [];
		told = 0;
		answered = false;
		held = null;
		early = [];
		applied = false;
		hello = false;
		live = false;
		path = null;
		fileIn = null;
		stop("disconnected");
		stop("gone");
		armLeft();
		const shut = () => {
			try {
				p?.close();
			} catch {}
		};
		if (linger) env.setTimer(shut, linger);
		else shut();
	};

	/** The AI is let go: its calls end, the session lets go, the internet goes back (an opened tab's never moved). */
	const letGo = (why: "link_ended" | "link_lost") => {
		holding = false;
		calls.clear();
		pending = [];
		for (const n of ["lost-calls", "let-go", "gone", "file-call"]) stop(n);
		o.session.letGo(why);
		if (op) publish();
		else void o.net.back().catch(() => {}).then(publish);
	};

	/** An opened tab with no channel: LET_GO_MS later its program is gone (left). */
	function armLeft() {
		if (op && on && !live && !closing && !leaving && !armed("left")) arm("left", LET_GO_MS, () => void left());
	}
	/** The program is gone: the phone saved under its name and ended, the tab closed, and the person told. */
	const left = async () => {
		if (!op || !on || closing || leaving) return;
		leaving = true;
		for (const n of ["left", "let-go", "lost-calls"]) stop(n);
		if (seat) say({ t: "free" });
		seat = null;
		joiner = null;
		closePeer();
		if (holding) letGo("link_lost");
		await phoneGoes(() => finish("ended", "ended", null));
	};
	/** An opened tab's phone that no AI can reach: saved under its name, then `then`, the machine ended, the tab closed, the person told. */
	const phoneGoes = async (then: () => void) => {
		leaving = true;
		const name = o.facts().name;
		const saved = await op!.save().catch(() => false);
		then();
		op!.end();
		op!.close();
		op!.say(saved ? OPEN_TEXT.left(name) : OPEN_TEXT.leftUnsaved);
	};
	/** The program's close_phone: saved (when asked), closed, the machine ended with the link kept, then the tab closed. */
	const closeIn = async (save: boolean) => {
		if (!op || closing || leaving) return;
		closing = true;
		stop("left");
		const saved = save ? await op.save().catch(() => false) : false;
		if (!on) return;
		ctlSay({ t: "closed", saved });
		op.end();
		op.close();
		// Still here: window.close() was refused.
		arm("left-open", LEFT_OPEN_MS, () => {
			ctlSay({ t: "left-open" });
			finish("ended", "ended", "ended");
			op.say(OPEN_TEXT.closed);
		});
	};

	/** The link ends: bye on ctl and in the room, the mode off; `st` its state after; `byPage`: the page's own off or pagehide. */
	const finish = (st: LinkState, why: string, ctlWhy: ByeWhy | null, byPage = false) => {
		if (!on) return;
		const bye = !!ctlWhy && ctlOpen();
		// The machine's end: the calls in flight answer no_phone first (the program answers another bye link_ended).
		if (bye && why === "ended") for (const c of [...calls.values()]) answer(c, { err: new AgentError("no_phone", TEXT.no_phone) });
		if (bye) ctlSay({ t: "bye", why: ctlWhy });
		say({ t: "bye", why });
		const r = room;
		room = null;
		r?.sig?.close();
		on = false;
		secret = null;
		k = null;
		cert = null;
		fp = "";
		accepted = null;
		seat = null;
		joiner = null;
		for (const h of timers.values()) env.clearTimer(h);
		timers.clear();
		closePeer(bye ? BYE_MS : 0);
		if (holding) letGo("link_ended");
		else if (!op) void o.net.back().catch(() => {});
		calls.clear();
		pending = [];
		offers.length = 0;
		gaveUp.clear();
		to(st);
		// An opened tab's link that ended by itself leaves a phone no AI can reach: it goes as when its program left.
		if (op && !byPage && !closing && !leaving) void phoneGoes(() => {});
	};
	const unverified = () => finish("ended", "unverified", null);

	/** This agent's session ends as broken; the link stays on. */
	const broken = () => {
		if (!on) return;
		const bye = ctlOpen();
		if (bye) ctlSay({ t: "bye", why: "broken" });
		say({ t: "free" });
		if (!op) accepted = null;
		seat = null;
		joiner = null;
		closePeer(bye ? BYE_MS : 0);
		if (holding) letGo("link_ended");
		to("ended");
	};
	const fault = () => broken();

	// The room.
	const openRoom = (): Promise<void> => {
		const r: { sig: Signal | null; early: ClientMsg[] } = { sig: null, early: [] };
		room = r;
		const id = k!.room;
		return env
			.signal(o.page, id, "send", (m) => room === r && onRoom(m), { setTimer: (f, ms) => env.setTimer(f, ms), clearTimer: (h) => env.clearTimer(h), url: (t) => linkUrl(o.page, id, t) })
			.then(
				(s) => {
					if (room !== r) return s.close();
					r.sig = s;
					for (const m of r.early.splice(0)) s.send(m);
				},
				(e: unknown) => {
					if (room === r) room = null;
					throw e;
				},
			);
	};
	/** The room is gone (a deploy, or this side away too long): opened again under the same id; a running link goes on. */
	const reopen = () => {
		if (!on) return;
		if (seat) seat.present = false;
		joiner = null;
		if (!live && state === "asking") {
			seat = null;
			closePeer();
			to("waiting");
		}
		// Not reachable yet (offline, a deploy not yet serving): tried again while the mode is on.
		openRoom().catch(() => {
			if (on && !room) arm("reopen", PING_MS, reopen);
		});
	};

	// The room's messages, one at a time in their order (a hello's checks and the offer are async).
	const onRoom = (m: LinkMsg) => {
		if (on) steps = steps.then(() => (on ? step(m) : undefined)).catch(fault);
	};

	const step = async (m: LinkMsg): Promise<void> => {
		// What the room still relays from a dead joiner's seat (it frees it only when our refuse or free arrives) is
		// that joiner's, never the AI's: dropped until the next join.
		if (joiner?.dead && AGENT_SEAT.has(m.t)) return;
		switch (m.t) {
			case "end":
				// A 4404 on the way back, or the room ended this side's seat: it opens again; anything else ends the link.
				if (m.why === "gone" || m.why === "unreachable") return reopen();
				return finish("ended", "broken", "ended");
			case "gone":
				if (joiner) return void (joiner.present = false);
				return agentGone();
			case "back":
				if (joiner) return void (joiner.present = true);
				if (seat) seat.present = true;
				stop("seat");
				return again();
			// A joiner's own end leaves the AI that holds the phone as it is.
			case "bye":
				if (joiner) return void (joiner.dead = true);
				return programBye(m.why);
			case "cancel":
				if (joiner) return void (joiner.dead = true);
				return agentCancel(m.why);
			case "open":
				if (state === "off") to("waiting");
				return armLeft();
			case "joined":
				ice = m.ice;
				if (!(await mine())) return;
				return newSeat();
			case "rejoined":
				if (m.ice) ice = m.ice;
				return again();
			case "commit": {
				const s = joiner ?? seat;
				if (!s) return;
				if (s.commit !== null) return strange(s);
				s.commit = m.c;
				return say({ t: "hello", fp, mac: await fpMac(k!, "send", fp) });
			}
			case "hello":
				return agentHello(m);
			case "sdp":
				if (joiner) return strange(joiner);
				return answerIn(m);
			case "cand":
				if (joiner || !seat?.approved || !pc) return;
				if (!applied) return void early.push(m.c);
				return addCand(pc, m.c);
		}
	};

	/** This turn on's certificate, made when an agent first joins: a browser reads its fingerprint from a throwaway peer. */
	const mine = async () => {
		if (cert) return true;
		const s = secret, c = await env.cert();
		if (!on || secret !== s) return false;
		cert = c.cert;
		fp = normFp(c.fp);
		return true;
	};

	const newSeat = () => {
		const s: Seat = { commit: null, fp: null, who: null, words: null, approved: false, present: true, dead: false };
		// While an AI holds the phone, its seat stays; the join waits beside it.
		joiner = holding ? s : null;
		if (holding) return;
		seat = s;
		stop("seat");
		// An agent that left before Accept leaves a peer no one answers.
		closePeer();
		stop("no-path");
		to("waiting");
	};
	/** A joiner that broke the order frees only its own seat; any other agent ends the link as unverified. */
	const strange = (s: Seat) => {
		if (s !== joiner) return unverified();
		s.dead = true;
		say({ t: "free" });
	};

	const agentHello = async (m: { fp: string; mac: string; who?: string }) => {
		const s = joiner ?? seat;
		if (!s) return;
		if (s.fp !== null || s.commit === null || m.who === undefined) return strange(s);
		const theirs = normFp(m.fp);
		if (!(await helloMacOk(k!, "get", theirs, m.who, m.mac)) || (await commitOf(k!, theirs)) !== s.commit) return strange(s);
		if ((joiner ?? seat) !== s) return;
		if (s === joiner) {
			// Another program while an AI holds the phone: refused, and nothing of the AI's link changes.
			if (holding && theirs !== accepted) {
				s.dead = true;
				return say({ t: "refuse", why: "busy" });
			}
			joiner = null;
			seat = s;
		}
		// An opened tab takes only the program the relay vouched for: another is refused, with no card.
		if (op && theirs !== accepted) {
			s.dead = true;
			seat = null;
			joiner = s;
			return say({ t: "refuse", why: "busy" });
		}
		s.fp = theirs;
		s.who = oneLine(whoOf(m.who));
		s.words = await checkWords(k!, fp, theirs);
		if (theirs === accepted) {
			// The program run the person accepted, back after a drop or a deploy: approved at once, no card.
			s.approved = true;
			say({ t: "approve" });
			if (live) return publish();
			if (!holding) armNoPath();
			if (op && state === "waiting") to("connecting");
			return newPeer();
		}
		publish();
		return newPeer();
	};

	const newPeer = async () => {
		closePeer();
		const g = gen;
		const p = env.peer({ certificates: [cert!], iceServers: ice });
		const made = {} as Record<Label, RTCDataChannel>;
		for (const l of LABELS) {
			const c = p.createDataChannel(l, { ordered: true });
			c.binaryType = "arraybuffer";
			made[l] = c;
			c.addEventListener("open", () => chOpen(g, p, l));
			c.addEventListener("close", () => lost(g));
			// Nothing comes before Accept; net's packets are agent-net's after the program's hello.
			c.addEventListener("message", (ev) => {
				if (g !== gen || !on) return;
				if (!applied) return unverified();
				if (l === "ctl") ctlIn(ev.data);
				else if (l === "file") fileMsg(ev.data);
			});
		}
		pc = p;
		chans = made;
		p.addEventListener("icecandidate", (ev) => {
			if (g !== gen || !on || !ev.candidate) return;
			cands.push({ t: "cand", c: ev.candidate.toJSON() });
			tell();
		});
		p.addEventListener("connectionstatechange", () => watch(g, p));
		const d = await p.createOffer();
		await p.setLocalDescription(d);
		const sdp = sdpWithoutAddresses(d.sdp ?? "");
		const mac = await sdpMac(k!, "offer", sdp);
		if (g !== gen || !on) return;
		offers.push(sdp);
		offer = { t: "sdp", kind: "offer", sdp, mac };
		if (seat?.present) say(offer);
		tell();
	};

	/** The candidates not yet sent: only once this seat is approved, after the offer. */
	const tell = () => {
		if (!seat?.approved || !offer) return;
		while (told < cands.length) say(cands[told++]!);
	};
	/** A side came back: the offer and the candidates again, until the channels run. */
	const again = () => {
		if (live || !offer || !seat?.present) return;
		say(offer);
		if (seat.approved) for (let i = 0; i < told; i++) say(cands[i]!);
	};

	const answerIn = async (m: { kind: string; sdp: string; mac: string }) => {
		const s = seat;
		if (!s) return;
		if (m.kind !== "answer" || !s.fp) return unverified();
		const p = pc, mine = offer?.sdp ?? null;
		if (mine === null || !(await sdpMacOk(k!, "answer", m.sdp, m.mac, mine))) {
			// An answer to an earlier offer of this link is stale, not forged.
			for (const old of offers) if (old !== mine && k && (await sdpMacOk(k, "answer", m.sdp, m.mac, old))) return;
			return unverified();
		}
		if (sdpFingerprint(m.sdp) !== s.fp) return unverified();
		if (!p || p !== pc || p.signalingState !== "have-local-offer" || answered) return;
		answered = true;
		if (s.approved) return apply(p, m.sdp);
		// Held: no remote description before Accept, so no DTLS with anyone.
		held = { p, sdp: m.sdp };
		to("asking");
	};
	const apply = async (p: RTCPeerConnection, sdp: string) => {
		applied = true;
		await p.setRemoteDescription({ type: "answer", sdp: sdpWithoutAddresses(sdp) });
		for (const c of early.splice(0)) if (p === pc) await addCand(p, c);
	};

	const armNoPath = () =>
		arm("no-path", NO_PATH_MS, () => {
			if (live || holding) return;
			say({ t: "free" });
			seat = null;
			joiner = null;
			closePeer();
			to("no_path");
		});

	// The peer's channels and connection.
	const chOpen = (g: number, p: RTCPeerConnection, l: Label) => {
		if (g !== gen || !on) return;
		if (!applied) return unverified();
		opened.add(l);
		if (opened.size < LABELS.length) return;
		const max = p.sctp?.maxMessageSize;
		if (typeof max !== "number" || max < MESSAGE_MIN) return broken();
		stop("no-path");
		void pathOf(p).then((v) => {
			if (g !== gen) return;
			path = v;
			publish();
		});
		if (hello) void programHello().catch(fault);
	};
	const lost = (g: number) => {
		if (!on || g !== gen || !applied) return;
		closePeer();
		if (holding) {
			if (!armed("lost-calls")) arm("lost-calls", LOST_CALLS_MS, lostCalls);
			if (!armed("let-go")) arm("let-go", LET_GO_MS, letGoLost);
			to("lost");
		}
		// A new peer and offer at once, with the same certificate; the approved seat applies the answer as it comes.
		newPeer().catch(fault);
	};
	const watch = (g: number, p: RTCPeerConnection) => {
		if (g !== gen || !on) return;
		if (p.connectionState === "failed") return lost(g);
		if (p.connectionState !== "disconnected") return stop("disconnected");
		arm("disconnected", DISCONNECTED_MS, () => g === gen && p.connectionState === "disconnected" && lost(g));
	};
	const lostCalls = () => {
		for (const c of [...calls.values()]) {
			c.lost = true;
			// One still waiting for its file has no session call to answer it.
			if (!c.ran) answer(c, {});
			else c.ac.abort(new AgentError("link_lost", TEXT.link_lost));
		}
	};
	const letGoLost = () => {
		if (op) return void left();
		say({ t: "free" });
		seat = null;
		joiner = null;
		closePeer();
		letGo("link_lost");
		row("left");
		to("ended");
	};

	// The room's word on the agent.
	const agentGone = () => {
		if (!seat) return;
		seat.present = false;
		if (live) {
			// A crashed program's room socket goes at once, its channels only in about 15 s: is it still there?
			pingN++;
			ctlSay({ t: "ping", n: pingN });
			return arm("gone", PONG_MS, () => {
				say({ t: "free" });
				seat = null;
				joiner = null;
				closePeer();
				leftRow(holding, state);
				if (holding) letGo("link_lost");
				to("ended");
			});
		}
		if (!holding && !seat.approved) {
			arm("seat", SEAT_MS, () => {
				seat = null;
				closePeer();
				leftRow(false, state);
				to("waiting");
			});
		}
	};
	const agentCancel = (why?: string) => {
		const had = holding;
		// The room's own ends (the card's 10 minutes, no path) are not the AI leaving.
		if (why !== "expired" && why !== "no-path") leftRow(had, state);
		seat = null;
		closePeer();
		stop("no-path");
		if (had) letGo("link_ended");
		to(why === "no-path" ? "no_path" : had ? "ended" : "waiting");
	};
	const programBye = (why: string) => {
		// After its bye the same program gets the card again (an opened tab's program has no card: it is gone).
		if (!op) accepted = null;
		const had = holding, was = state;
		seat = null;
		closePeer();
		stop("no-path");
		if (why !== "old") leftRow(had, was);
		if (had) letGo("link_ended");
		if (why === "old") to("old");
		else if (had || was === "connecting" || was === "connected" || was === "lost") to("ended");
		else if (was === "asking") to("waiting");
	};

	// ctl.
	const ctlIn = (data: unknown) => {
		o.clock.beat();
		if (typeof data !== "string") return broken();
		let m: ReturnType<typeof decodeFromProgram>;
		try {
			m = decodeFromProgram(data);
		} catch {
			return broken();
		}
		switch (m.t) {
			case "hello":
				return void programHello().catch(fault);
			case "call":
				return callIn(m);
			case "cancel":
				return cancelCall(m.call);
			case "ping":
				return ctlSay({ t: "pong", n: m.n });
			case "pong":
				if (m.n === pingN) stop("gone");
				return;
			case "net-closed":
				return o.net.closed();
			case "bye":
				return programBye(m.why);
			case "close":
				return void closeIn(m.save);
			case "tick":
				return;
		}
	};

	const programHello = async () => {
		if (live || !chans || moving === gen) return;
		hello = true;
		if (opened.size < LABELS.length) return;
		const ch = chans.net, g = gen;
		// The phone's internet moves to the program before the AI gets the phone; a failed move ends the session. An
		// opened tab's stays on the relay the tab was opened with.
		if (o.net.via !== "none" && !op) {
			moving = g;
			try {
				await o.net.toProgram(ch, (m) => g === gen && ctlSay(m));
			} catch {
				if (g === gen) broken();
				return;
			}
			if (g !== gen || !on) {
				// That peer went during the move: with no AI held, nothing else takes the internet back.
				if (on && !holding && moving === g) void o.net.back().catch(() => {});
				return;
			}
		}
		live = true;
		stop("left");
		const f = o.facts();
		ctlSay({ t: "phone", v: WIRE_V, name: NAME_OK.test(f.name) ? f.name : "phone", android: f.android, lite: f.lite, screen: f.screen, opened: !!op });
		const said = stateSays;
		holding = true;
		o.session.accept();
		if (stateSays === said) sayState();
		stop("lost-calls");
		stop("let-go");
		for (const r of pending.splice(0)) resultOut(r);
		to("connected");
	};

	const callIn = (m: { call: number; tool: AgentTool; args: Record<string, unknown> }) => {
		if (calls.has(m.call)) return broken();
		const c: Call = { id: m.call, tool: m.tool, args: m.args, ac: new AbortController(), ran: false, lost: false, file: null };
		calls.set(c.id, c);
		if (c.tool !== "install_app") return run(c, c.args);
		if (fileIn?.head.call === c.id) bindFile(c);
	};
	const run = (c: Call, args: Record<string, unknown>) => {
		c.ran = true;
		o.session.call(c.tool, args, c.ac.signal).then(
			(data) => answer(c, { data }),
			(err: unknown) => answer(c, { err: err ?? new Error("failed") }),
		);
	};
	const cancelCall = (id: number) => {
		const c = calls.get(id);
		if (!c) return;
		if (c.ran) return c.ac.abort();
		answer(c, { err: new AgentError("timeout", TEXT.cancelled) });
	};

	/** A call's answer: a result on ctl (a picture's bytes after it), or kept for the next ctl while the channels are down. */
	const answer = (c: Call, r: { data?: Record<string, unknown>; err?: unknown }) => {
		if (calls.get(c.id) !== c) return;
		calls.delete(c.id);
		if (c.file && c.file === fileIn && c.file.got < c.file.head.size) c.file.dropped = true;
		if (c.tool === "install_app" && !c.file) {
			gaveUp.add(c.id);
			if (gaveUp.size > 16) gaveUp.delete(gaveUp.values().next().value!);
		}
		const errOf = (e: unknown) => (e instanceof AgentError ? e : new AgentError("timeout", TEXT.unsent));
		let items: Array<string | ArrayBuffer>;
		if (c.lost) items = failItems(c.id, new AgentError("link_lost", TEXT.link_lost));
		else if (r.err !== undefined || !r.data) items = failItems(c.id, errOf(r.err));
		else {
			try {
				items = okItems(c, r.data);
			} catch (e) {
				items = failItems(c.id, errOf(e));
			}
		}
		if (live && ctlOpen()) resultOut({ call: c.id, items });
		else if (holding) pending.push({ call: c.id, items });
	};
	const failItems = (id: number, e: AgentError): string[] => {
		try {
			return [encodeFromPage({ t: "result", call: id, ok: false, error: { code: e.code, text: e.message, ...(e.data ? { data: e.data } : {}) } })];
		} catch {
			return [encodeFromPage({ t: "result", call: id, ok: false, error: { code: "timeout", text: TEXT.unsent } })];
		}
	};
	/** A result on ctl, measured against the peer that sends it: one too big for it answers bad_target instead. */
	const resultOut = (r: Result) => {
		const head = r.items[0], max = pc?.sctp?.maxMessageSize ?? MESSAGE_MIN;
		ctlSend(typeof head === "string" && utf8Bytes(head) > max ? failItems(r.call, new AgentError("bad_target", TEXT.too_big)) : r.items);
	};
	const okItems = (c: Call, data: Record<string, unknown>): Array<string | ArrayBuffer> => {
		if (c.tool === "screenshot" && typeof data.base64 === "string" && (data.mime === "image/png" || data.mime === "image/jpeg")) {
			const { base64, mime, ...rest } = data;
			const bytes = bytesOf(base64 as string);
			const head = encodeFromPage({ t: "result", call: c.id, ok: true, data: rest, image: { mime, bytes: bytes.length } });
			const parts: ArrayBuffer[] = [];
			for (let i = 0; i < bytes.length; i += PART_MAX) parts.push(bytes.slice(i, i + PART_MAX).buffer);
			return [head, ...parts];
		}
		return [encodeFromPage({ t: "result", call: c.id, ok: true, data })];
	};

	// file.
	const fileMsg = (data: unknown) => {
		o.clock.beat();
		if (typeof data === "string") {
			if (fileIn && !fileIn.dropped && fileIn.got < fileIn.head.size) return broken();
			let head: FileHead;
			try {
				head = decodeFileHead(data);
			} catch {
				return broken();
			}
			const c = calls.get(head.call);
			if (c && c.tool !== "install_app") return broken();
			const late = !c && gaveUp.delete(head.call);
			fileIn = { head, sha: new Sha256(), blob: new Blob(), parts: [], inParts: 0, got: 0, call: null, dropped: late };
			if (c) return bindFile(c);
			if (!late) arm("file-call", FILE_CALL_MS, broken);
			return;
		}
		const f = fileIn;
		if (!(data instanceof ArrayBuffer) || !f) return broken();
		const b = new Uint8Array(data);
		if (f.got + b.length > f.head.size) return broken();
		f.got += b.length;
		if (f.dropped) {
			if (f.got === f.head.size && fileIn === f) fileIn = null;
			return;
		}
		f.sha.update(b);
		if (f.inParts + b.length > FOLD_BYTES) {
			f.blob = new Blob([f.blob, ...f.parts]);
			f.parts = [];
			f.inParts = 0;
		}
		f.parts.push(b);
		f.inParts += b.length;
		if (f.got === f.head.size) fileDone(f);
	};
	const bindFile = (c: Call) => {
		const f = fileIn!;
		stop("file-call");
		f.call = c;
		c.file = f;
		const a = c.args;
		if (a.name !== f.head.name || a.size !== f.head.size || a.sha256 !== f.head.sha256) {
			f.dropped = true;
			return answer(c, { err: new AgentError("file_refused", TEXT.file_bad) });
		}
		if (f.got === f.head.size) fileDone(f);
	};
	const fileDone = (f: FileIn) => {
		const c = f.call;
		if (!c) return;
		if (fileIn === f) fileIn = null;
		if (f.sha.hex() !== f.head.sha256) return answer(c, { err: new AgentError("file_refused", TEXT.file_bad) });
		// The File goes to the install tool as an argument, never on the wire.
		run(c, { ...c.args, file: new File([f.blob, ...f.parts], f.head.name) });
	};

	publish();
	return {
		async on() {
			if (on) return;
			if (!o.human()) throw new Error("the AI link needs the human check first");
			if (op && spent) throw new Error("this tab's AI link has ended");
			const s = op ? op.secret : newSecret();
			spent = true;
			on = true;
			secret = s;
			state = "waiting";
			// The relay vouched for this program run: it is the accepted one from the start.
			if (op) accepted = normFp(op.fp);
			try {
				const keys = await shareKeys(s, LINK_NAMES);
				if (!on || secret !== s) return;
				k = keys;
				publish();
				await openRoom();
			} catch (e) {
				// An opened tab has no person to turn it on again: its room is tried again, and its program gets 60 s.
				if (op && k && on && secret === s) {
					arm("reopen", PING_MS, reopen);
					return armLeft();
				}
				if (secret === s) finish("ended", "unreachable", null);
				throw e instanceof SignalRefused ? new Error(`the link's room refused it: ${e.why}`) : e;
			}
		},
		off(why) {
			// An opened tab's link outlives its machine while the tab closes, and its Stop keeps the link (Let the AI go on).
			if (op && (why === "stop" || (why === "ended" && closing))) return;
			const had = holding;
			if (on) finish("off", why, why, true);
			// Stop lets the AI go even with the mode off already (finish did when the link held it).
			if (!had) o.session.letGo("link_ended");
		},
		accept() {
			const s = seat, h = held;
			if (!on || state !== "asking" || !s || !h) return;
			held = null;
			s.approved = true;
			accepted = s.fp;
			say({ t: "approve" });
			// The held answer goes in on `steps`, so before any candidate the room passes after Accept.
			steps = steps.then(() => (on && h.p === pc ? apply(h.p, h.sdp) : undefined)).catch(fault);
			tell();
			armNoPath();
			row("accepted");
			to("connecting");
		},
		refuse() {
			if (!on || state !== "asking" || !seat) return;
			row("refused");
			say({ t: "refuse", why: TEXT.refused });
			seat = null;
			closePeer();
			to("waiting");
		},
		async copy() {
			if (op) throw new Error("this phone's AI link is the AI's own");
			if (!secret) throw new Error("the AI link is off");
			await navigator.clipboard.writeText(linkOf(origin, secret));
		},
		pagehide() {
			finish("off", "tab", "tab", true);
		},
		ran() {
			if (live) sayState();
		},
	};
}

/** Adds a remote candidate, rebuilt from its own fields; one the peer refuses is dropped. */
async function addCand(pc: RTCPeerConnection, c: unknown): Promise<void> {
	if (c === null || typeof c !== "object") return;
	const { candidate, sdpMid, sdpMLineIndex, usernameFragment } = c as Record<string, unknown>;
	if (typeof candidate !== "string") return;
	const init: RTCIceCandidateInit = { candidate };
	if (typeof sdpMid === "string") init.sdpMid = sdpMid;
	if (Number.isSafeInteger(sdpMLineIndex)) init.sdpMLineIndex = sdpMLineIndex as number;
	if (typeof usernameFragment === "string") init.usernameFragment = usernameFragment;
	await pc.addIceCandidate(init).catch(() => {});
}
