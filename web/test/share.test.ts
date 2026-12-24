// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for a share's two sessions (src/share.ts) on a fake WebRTC and room (fake-rtc.ts), into an OPFS save
// (fake-opfs.ts): the check words and Send (a channel before it), the room as the attacker, the receiver's refusals and
// its replace question, a drop and its resume, room sockets dropped or black-holed, no path, a tab whose timers never
// fire, slow links and the progress both sides tell the room, the clocks once every byte is in, and a used link.
//
//   node --test web/test/share.test.ts
import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { NotRestored, type SaveManifest } from "../src/android-manifest.ts";
import { savedPhone } from "../src/saved-phone.ts";
import { secretOf, shareKeys, usedRooms } from "../src/share-key.ts";
import { BACK_WAITS, PING_MS } from "../src/share-signal.ts";
import { CHUNK_MAX } from "../src/share-wire.ts";
import { NO_PATH_MS, PAGE_STALL_MS, PROGRESS_STEP, SHARE_JOIN_MS, shareReceive, shareSend, type GetOutcome, type GetState, type SendOutcome, type SendState } from "../src/share.ts";
import { partsOf } from "../src/wasmdroid-file.ts";
import { receiveNoRoom, shareEndText } from "../src/wasmdroid-text.ts";
import { fakeOpfs } from "./fake-opfs.ts";
import { EARLY_CAND, fakeRtc, type FakeRtcOptions } from "./fake-rtc.ts";
import { fakeSave, savedIn } from "./save-manifest.ts";

const PAGE = new URL("https://wasmdroid.dev/v7/");
/** Android 17's saved phone, the one a receive writes here. */
const { begin: beginSave, read: readSaved } = savedPhone("17");
const ROOMY = async () => ({ quota: 2 ** 40, usage: 0 });
const MOCK = { apis: ["setTimeout", "setInterval", "Date"] } as const;

/** Event-loop turns (setImmediate is never mocked here) until `ok()`, 5 s at most. */
async function until(ok: () => boolean, what: string): Promise<void> {
	const end = performance.now() + 5000;
	while (!ok()) {
		if (performance.now() > end) throw new Error(`no ${what} within 5 s`);
		await new Promise((r) => setImmediate(r));
	}
}
const settle = () => new Promise((r) => setImmediate(r));

interface ShareOpts {
	rtc?: FakeRtcOptions;
	/** fakeSave's manifest with these fields. */
	save?: Partial<SaveManifest>;
	check?: (m: SaveManifest) => Promise<void>;
	replace?: (m: SaveManifest) => Promise<boolean>;
	estimate?: () => Promise<StorageEstimate>;
	root?: FileSystemDirectoryHandle;
	/** Runs after each part's put has resolved (`r`: this share). */
	afterPut?: (name: string, r: Share) => unknown;
	/** Runs at each of the sender's ui states. */
	onSendUi?: (s: SendState, r: Share) => void;
	/** The sender's part source, given fakeSave's. */
	part?: (part: (name: string) => Promise<Blob>) => (name: string) => Promise<Blob>;
	/** The receiver's store of links it opened. */
	used?: { has(room: string): boolean; add(room: string): void };
}

type Share = ReturnType<typeof share>;

/** A sender of fakeSave's save on a fake WebRTC; join() starts the receiver on its link, writing into an OPFS root. */
function share(o: ShareOpts = {}) {
	const f = fakeRtc(o.rtc);
	const save = fakeSave(o.save);
	const m = save.m, part = o.part ? o.part(save.part) : save.part;
	const opfs = o.root ? null : fakeOpfs();
	const root = o.root ?? opfs!.root;
	const sendUi: SendState[] = [], getUi: GetState[] = [];
	const puts: string[] = [];
	const count = { begun: 0, checks: 0, asked: 0 };
	const send = shareSend({
		env: f.env, page: PAGE, base: "/v7/", android: "16", manifest: m, part,
		ui: (s) => {
			sendUi.push(s);
			o.onSendUi?.(s, r);
		},
	});
	let get: ReturnType<typeof shareReceive> | null = null;
	const r = {
		f, m, root, sendUi, getUi, puts, count, send,
		/** The files in the saved phone's two slots (none after an aborted save into a new root). */
		slotFiles(): string[] {
			const dir = opfs?.tree.get("wasmdroid-saved");
			if (!(dir instanceof Map)) return [];
			return ["a", "b"].flatMap((slot) => {
				const d = dir.get(slot);
				return d instanceof Map ? [...d.keys()].map((n) => `${slot}/${n}`) : [];
			});
		},
		get get() {
			if (!get) throw new Error("the receiver has not joined");
			return get;
		},
		/** The sender's link, once its ui waits. */
		async waiting(): Promise<Extract<SendState, { stage: "waiting" }>> {
			await until(() => sendUi.some((s) => s.stage === "waiting"), "waiting stage");
			return sendUi.find((s) => s.stage === "waiting") as Extract<SendState, { stage: "waiting" }>;
		},
		join(): void {
			const w = sendUi.find((s) => s.stage === "waiting") as Extract<SendState, { stage: "waiting" }>;
			const secret = secretOf(new URL(w.link).hash);
			assert.ok(secret, "the link carries a secret");
			get = shareReceive({
				env: f.env,
				page: PAGE,
				secret,
				check: async (x) => {
					count.checks++;
					await o.check?.(x);
				},
				replace: async (x) => {
					count.asked++;
					return o.replace ? o.replace(x) : true;
				},
				writer: async () => {
					count.begun++;
					const w = await beginSave(root);
					return {
						put: async (name, b) => {
							await w.put(name, b);
							puts.push(name);
							await o.afterPut?.(name, r);
						},
						commit: (x) => w.commit(x),
						abort: () => w.abort(),
					};
				},
				estimate: o.estimate ?? ROOMY,
				ui: (s) => void getUi.push(s),
				...(o.used ? { used: o.used } : {}),
			});
		},
		/** Both sides show their words, and the sender's Send is ready. */
		async ready(): Promise<void> {
			await until(() => sendUi.some((s) => s.stage === "words" && s.ready) && getUi.some((s) => s.stage === "words"), "words on both sides");
		},
		both(): Promise<[SendOutcome, GetOutcome]> {
			return Promise.all([send.done, r.get.done]);
		},
	};
	return r;
}

/** A share up to Send: the receiver joined, both show their words. */
async function toWords(o: ShareOpts = {}) {
	const r = share(o);
	await r.waiting();
	r.join();
	await r.ready();
	return r;
}

const words = (ui: Array<SendState | GetState>) => ui.flatMap((s) => (s.stage === "words" ? [s.words] : []));
const index = (r: Share, side: string, t: string) => r.f.room.log.findIndex(([s, k]) => s === side && k === t);
const progressN = (r: Share) => r.f.room.log.flatMap(([s, t, msg]) => (s === "get" && t === "progress" ? [(msg as { n: number }).n] : []));
const files = (m: SaveManifest) => partsOf(m).map((p) => p.f.file);
const partsSent = (r: Share) => r.f.peers.flatMap((p) => p.channels.flatMap((c) => c.sentText.filter((t) => JSON.parse(t).t === "part")));
/** The times (Date.now()) of `side`'s progress messages in the room's log. */
const progressAt = (r: Share, side: string) => r.f.room.log.flatMap(([s, t, , at]) => (s === side && t === "progress" ? [at] : []));
/** A save whose first piece is `chunks` channel messages long. */
const longPiece = (chunks: number) => {
	const base = fakeSave().m;
	return { pieces: [{ ...base.pieces[0]!, size: chunks * CHUNK_MAX }, base.pieces[1]!] };
};
/** Parts whose streams give one CHUNK_MAX at a time, `each()` running before each once the last one arrived (a slow link's clock). */
const slowParts = (each: () => void) => (part: (name: string) => Promise<Blob>) => async (name: string) => {
	const b = await part(name);
	return {
		size: b.size,
		stream() {
			let bytes: Uint8Array<ArrayBuffer> | null = null, at = 0;
			return new ReadableStream<Uint8Array<ArrayBuffer>>({
				async pull(c) {
					bytes ??= new Uint8Array(await b.arrayBuffer());
					if (at >= bytes.length) return c.close();
					await new Promise((res) => setImmediate(res));
					each();
					c.enqueue(bytes.slice(at, (at += CHUNK_MAX)));
				},
			}, { highWaterMark: 0 });
		},
	} as unknown as Blob;
};

/** An old save of another phone, committed in a new OPFS root. */
async function rootWithOldSave() {
	const { root } = fakeOpfs();
	const old = fakeSave({ phoneId: "phone-0", made: "2026-12-01T09:00:00Z" });
	const w = await beginSave(root);
	for (const name of files(old.m)) await w.put(name, await old.part(name));
	await w.commit(old.m);
	return { root, old: old.m };
}

test("a share end to end", async () => {
	const r = share();
	const w = await r.waiting();
	assert.match(w.link, /^https:\/\/wasmdroid\.dev\/v7\/\?android=16#get=[A-Za-z0-9_-]{22}$/);
	r.join();
	await r.ready();
	r.send.approve();
	const [sent, got] = await r.both();
	assert.equal(sent.kind, "sent");
	assert.equal(got.kind, "received");
	if (sent.kind !== "sent" || got.kind !== "received") return;
	assert.deepEqual([sent.bytes, sent.via, sent.resumes], [r.m.bytes, "direct", []]);
	assert.deepEqual([got.manifest, got.via, got.resumes], [r.m, "direct", []]);
	// The same two words on both sides.
	const [sw, gw] = [words(r.sendUi), words(r.getUi)];
	assert.equal(sw.length, 2, "words, then words with Send ready");
	assert.equal(gw.length, 1);
	assert.deepEqual(sw[0], gw[0]);
	assert.deepEqual(sw[1], gw[0]);
	assert.deepEqual(r.sendUi.map((s) => s.stage).slice(0, 5), ["waiting", "joined", "words", "words", "sending"]);
	assert.deepEqual(r.sendUi.at(-1), { stage: "sending", n: r.m.bytes, total: r.m.bytes, via: "direct" });
	assert.deepEqual(r.getUi.map((s) => s.stage).slice(0, 3), ["joining", "words", "receiving"]);
	// No candidate passes the room before Send.
	const approve = index(r, "send", "approve");
	assert.ok(approve > 0);
	const cands = r.f.room.log.flatMap(([, t], i) => (t === "cand" ? [i] : []));
	assert.ok(cands.length >= 2, "both sides' candidates");
	assert.ok(cands.every((i) => i > approve));
	assert.deepEqual((await savedIn(r.root)).manifest, r.m);
	assert.deepEqual(r.puts, files(r.m));
	assert.equal(r.f.room.ended, "done");
	// The page's facts carry neither the link's secret nor a token.
	const secret = secretOf(new URL(w.link).hash)!;
	assert.ok(!JSON.stringify([sent, got, r.getUi]).includes(secret));
});

test("file and share: a lite phone's share is received as lite", async () => {
	const r = share({ save: { variant: "lite" } });
	await r.waiting();
	r.join();
	await r.ready();
	r.send.approve();
	const [sent, got] = await r.both();
	assert.equal(sent.kind, "sent");
	assert.equal(got.kind, "received");
	if (got.kind !== "received") return;
	assert.equal(got.manifest.variant, "lite");
	assert.deepEqual(got.manifest, r.m);
	assert.equal((await savedIn(r.root)).manifest.variant, "lite");
});

test("Send waits for approve()", async () => {
	const r = share();
	await r.waiting();
	r.send.approve(); // before the words and the answer: nothing
	r.join();
	await until(() => r.sendUi.some((s) => s.stage === "words"), "the sender's words");
	r.send.approve();
	await r.ready();
	for (let i = 0; i < 3; i++) await new Promise((res) => setTimeout(res, 0));
	assert.equal(r.count.checks, 0, "no manifest");
	assert.equal(r.count.begun, 0, "the writer never begun");
	assert.equal(index(r, "send", "approve"), -1);
	assert.ok(!r.f.room.log.some(([, t]) => t === "cand"), "no candidate before approve");
	assert.ok(r.f.peers.every((p) => !p.connected));
	// The checked answer waits for Send: the sender's peer has no remote description, so no DTLS with anyone.
	assert.deepEqual([r.f.peers[0]!.remoteDescription, r.f.peers[0]!.signalingState], [null, "have-local-offer"]);
	r.send.cancel();
	assert.deepEqual(await r.both(), [{ kind: "ended", why: "cancelled", mine: true }, { kind: "ended", why: "cancelled" }]);
});

test("a data channel that opens before Send: unverified on both, no manifest and no part on any channel, nothing written", async () => {
	// The channel reaches one side's page only; the other end is someone else's, played here.
	for (const only of ["send", "get"] as const) {
		const r = share({ rtc: { connectEarly: only } });
		await r.waiting();
		r.join();
		if (only === "get") {
			await until(() => r.f.peers.some((p) => p.connected), "the early connection");
			await settle();
			try {
				r.f.peers[0]!.channels[0]!.end!.send(JSON.stringify({ t: "manifest", m: r.m }));
			} catch {}
		}
		const ends: unknown[] = [];
		void r.both().then((x) => ends.push(...x));
		await until(() => ends.length === 2, `both ends (${only})`);
		assert.deepEqual(ends, [{ kind: "ended", why: "unverified" }, { kind: "ended", why: "unverified" }], only);
		assert.ok(r.f.peers.some((p) => p.connected), `the peers connected (${only})`);
		const texts = r.f.peers.flatMap((p) => p.channels.flatMap((c) => c.sentText.map((t) => (JSON.parse(t) as { t: string }).t)));
		assert.deepEqual(texts.filter((t) => t === "manifest" || t === "part"), [], only);
		assert.equal(r.f.peers.reduce((n, p) => n + p.channels.reduce((s, c) => s + c.sentBytes, 0), 0), 0, only);
		assert.equal(index(r, "send", "approve"), -1);
		assert.equal(r.f.peers[0]!.remoteDescription, null, "the sender applies no answer before Send");
		assert.equal(r.count.checks + r.count.begun, 0, only);
		assert.equal(await readSaved(r.root), null);
		assert.equal(r.f.room.ended, "unverified");
	}
});

test("a swapped hello fingerprint, a changed SDP byte, or a second fingerprint line: unverified on both, nothing approved, nothing written", async () => {
	const cases: FakeRtcOptions[] = [
		{ tamperHello: true },
		{ tamperHello: "get" },
		{ tamperCommit: true },
		{ tamperSdp: true },
		{ extraFp: true },
		{ extraFp: "offer" },
		{ extraFp: "answer" },
		{ otherCert: "send" },
		{ otherCert: "get" },
	];
	for (const rtc of cases) {
		const r = share({ rtc });
		await r.waiting();
		r.join();
		assert.deepEqual(await r.both(), [{ kind: "ended", why: "unverified" }, { kind: "ended", why: "unverified" }], JSON.stringify(rtc));
		// A hello the room changed: the side that took it shows no words.
		if (rtc.tamperHello) assert.deepEqual(words(rtc.tamperHello === "get" ? r.sendUi : r.getUi), [], JSON.stringify(rtc));
		assert.equal(index(r, "send", "approve"), -1);
		assert.ok(!r.sendUi.some((s) => s.stage === "words" && s.ready), "Send never ready");
		assert.ok(r.f.peers.every((p) => !p.connected));
		assert.equal(r.count.begun, 0);
		assert.equal(await readSaved(r.root), null);
		assert.equal(r.f.room.ended, "unverified");
	}
});

test("a cand the room passes before approval is never added to the receiver's peer", async () => {
	const r = await toWords({ rtc: { earlyCand: true } });
	r.send.approve();
	const [sent, got] = await r.both();
	assert.deepEqual([sent.kind, got.kind], ["sent", "received"]);
	const approve = index(r, "send", "approve");
	const added = r.f.peers.flatMap((p) => p.added);
	assert.ok(added.length >= 2);
	assert.ok(added.every((a) => a.at > approve), "addIceCandidate saw no candidate before approved");
	assert.ok(r.f.peers.every((p) => p.added.length > 0), "each side added the other's candidates after Send");
	assert.ok(!added.some((a) => a.c.candidate === EARLY_CAND.candidate));
});

test("a receiver check that refuses: the sender ends refused with the reason, no part sent, nothing written", async () => {
	const why = "its phone runs on 6.0.0; open 6.0.0 and load it there";
	const r = await toWords({ check: async () => { throw new NotRestored("mismatch", `${why}\nand a second line`); } });
	r.send.approve();
	assert.deepEqual(await r.both(), [{ kind: "ended", why: "refused", note: why }, { kind: "ended", why: "refused", note: why }]);
	assert.equal(r.count.checks, 1);
	assert.deepEqual(partsSent(r), []);
	assert.equal(r.count.begun, 0);
	assert.equal(await readSaved(r.root), null);
});

test("too little room", async () => {
	const r = await toWords({ estimate: async () => ({ quota: 50, usage: 0 }) });
	r.send.approve();
	const note = receiveNoRoom(50, Math.ceil(r.m.bytes * 1.1));
	assert.deepEqual(await r.both(), [{ kind: "ended", why: "refused", note }, { kind: "ended", why: "refused", note }]);
	assert.equal(r.count.begun, 0, "the writer never begun");
	assert.equal(r.count.asked, 0, "refused before the replace question");
	assert.deepEqual(partsSent(r), []);
});

test("the replace question answered No: cancelled on both, nothing written, the old save stays", async () => {
	const { root, old } = await rootWithOldSave();
	const r = await toWords({ root, replace: async () => false });
	r.send.approve();
	assert.deepEqual(await r.both(), [{ kind: "ended", why: "cancelled" }, { kind: "ended", why: "cancelled", mine: true }]);
	assert.equal(r.count.asked, 1);
	assert.equal(r.count.begun, 0);
	assert.deepEqual(partsSent(r), []);
	assert.deepEqual((await savedIn(root)).manifest, old);
});

test("the replace question answered after 300 s still ends received", async (t: TestContext) => {
	t.mock.timers.enable(MOCK);
	let answer!: (ok: boolean) => void;
	const r = await toWords({ replace: () => new Promise((res) => (answer = res)) });
	r.send.approve();
	await until(() => r.count.asked === 1, "the replace question");
	for (let ms = 0; ms < 300000; ms += PING_MS) {
		t.mock.timers.tick(PING_MS);
		await settle();
	}
	assert.equal(Date.now(), 300000);
	answer(true);
	const [sent, got] = await r.both();
	assert.deepEqual([sent.kind, got.kind], ["sent", "received"]);
	assert.deepEqual((await savedIn(r.root)).manifest, r.m);
});

test("a drop mid-transfer resumes from the last whole part", async () => {
	let dropped = false;
	const r = await toWords({
		afterPut: async (name, s) => {
			if (name !== files(s.m)[2] || dropped) return;
			dropped = true;
			// Every byte has reached the receiver's channel: what the old channel still holds is dropped.
			const ch = s.f.peers[0]!.channels[0]!;
			await until(() => ch.sentBytes === s.m.bytes && ch.bufferedAmount === 0, "every byte sent");
			s.get.drop();
		},
	});
	r.send.approve();
	const [sent, got] = await r.both();
	assert.equal(sent.kind, "sent");
	assert.equal(got.kind, "received");
	if (sent.kind !== "sent" || got.kind !== "received") return;
	assert.ok(dropped);
	assert.deepEqual(got.resumes, [3]);
	assert.deepEqual(sent.resumes, [3]);
	assert.deepEqual(r.puts, files(r.m), "each of the 4 parts put exactly once");
	assert.deepEqual((await savedIn(r.root)).manifest, r.m);
	const n = progressN(r);
	assert.ok(n.length >= 6, `progress after the ready, each part and the resume's ready: ${n}`);
	assert.ok(n.every((x, i) => i === 0 || x >= n[i - 1]!), `never down: ${n}`);
	assert.equal(r.f.peers.filter((p) => p.localDescription?.type === "offer").length, 2, "a new peer after the drop");
	assert.equal(new Set(r.f.peers.map((p) => p.fp)).size, 2, "each side kept its certificate");
});

test("room sockets dropped or black-holed: roomLink comes back and the share ends received", async (t: TestContext) => {
	t.mock.timers.enable(MOCK);
	const files0 = files(fakeSave().m);
	let held = false;
	let release!: () => void;
	const r = share({
		afterPut: async (name, s) => {
			if (name === files0[1]) {
				s.f.room.closeSocket("get");
				held = true;
				await new Promise<void>((res) => (release = res));
			}
			if (name === files0[2]) s.f.room.silentDrop("get");
		},
	});
	await r.waiting();
	// The sender's socket drops before get joins: back=1 a second later.
	r.f.room.closeSocket("send");
	await settle();
	t.mock.timers.tick(BACK_WAITS[0]!);
	await until(() => r.f.room.backs.length === 1, "the sender's back=1");
	r.join();
	await r.ready();
	r.send.approve();
	// get's socket drops after part 1: back=1 a second later, the transfer held meanwhile.
	await until(() => held, "part 1");
	await settle();
	t.mock.timers.tick(BACK_WAITS[0]!);
	await until(() => r.f.room.backs.length === 2, "the receiver's back=1");
	release();
	// After part 2 get's socket is black-holed: the share ends, and its `done` to the room is lost.
	const [sent, got] = await r.both();
	assert.deepEqual([sent.kind, got.kind], ["sent", "received"]);
	assert.equal(r.f.room.ended, null);
	// No pong for the ping at 30 s: still the same socket; closed at the next ping (60 s), back=1 a second later.
	t.mock.timers.tick(PING_MS);
	await settle();
	assert.equal(r.f.room.backs.length, 2);
	t.mock.timers.tick(PING_MS);
	await settle();
	t.mock.timers.tick(BACK_WAITS[0]!);
	await until(() => r.f.room.backs.length === 3, "back=1 after the black hole");
	// The room replaced the old socket and took the `done` sent again.
	await until(() => r.f.room.ended === "done", "the room's end");
	assert.deepEqual(r.f.room.backs, [["send", true], ["get", true], ["get", true]]);
	assert.deepEqual((await savedIn(r.root)).manifest, r.m);
	assert.deepEqual(r.puts, files0);
	const ui = JSON.stringify([r.sendUi, r.getUi]);
	assert.equal(r.f.room.tokens.length, 2);
	for (const tok of r.f.room.tokens) assert.ok(!ui.includes(tok), "no ui state holds a token");

	await t.test("a 4404 on the way back ends gone", async () => {
		const s = share();
		await s.waiting();
		s.f.room.refuseBack = 4404;
		s.f.room.closeSocket("send");
		await settle();
		t.mock.timers.tick(BACK_WAITS[0]!);
		assert.deepEqual(await s.send.done, { kind: "ended", why: "gone" });
		assert.deepEqual(s.f.room.backs, [["send", true]]);
	});
});

test("a resume whose answer the room changed: unverified on both, no part after the resume point sent", async () => {
	let dropped = false;
	const r = await toWords({
		rtc: { tamperResumeAnswer: true },
		afterPut: (name, s) => {
			if (name !== files(s.m)[2] || dropped) return;
			dropped = true;
			s.get.drop();
		},
	});
	r.send.approve();
	assert.deepEqual(await r.both(), [{ kind: "ended", why: "unverified" }, { kind: "ended", why: "unverified" }]);
	assert.deepEqual(r.puts, files(r.m).slice(0, 3));
	const offerers = r.f.peers.filter((p) => p.localDescription?.type === "offer");
	assert.equal(offerers.length, 2);
	assert.ok(!offerers[1]!.connected);
	assert.deepEqual(offerers[1]!.channels.flatMap((c) => c.sentText), [], "nothing on the resumed peer");
	assert.equal(await readSaved(r.root), null, "nothing written");
	assert.deepEqual(r.slotFiles(), [], "the begun save aborted");
});

test("no path: no channel within NO_PATH_MS after approve → no-path on both", async (t: TestContext) => {
	t.mock.timers.enable(MOCK);
	const r = await toWords({ rtc: { noPath: true } });
	r.send.approve();
	await until(() => r.f.room.log.some(([s, t]) => s === "get" && t === "cand"), "the receiver's candidates");
	t.mock.timers.tick(NO_PATH_MS - 1);
	await settle();
	assert.equal(r.f.room.ended, null);
	t.mock.timers.tick(1);
	assert.deepEqual(await r.both(), [{ kind: "ended", why: "no-path" }, { kind: "ended", why: "no-path" }]);
	assert.equal(r.f.room.ended, "no-path");
	assert.equal(r.count.begun, 0);
});

test("a backgrounded tab: received with timers that never fire, and the room had a progress after each part", async () => {
	const r = await toWords({ rtc: { timers: "never" } });
	r.send.approve();
	const [sent, got] = await r.both();
	assert.deepEqual([sent.kind, got.kind], ["sent", "received"]);
	const n = progressN(r);
	// One at the ready (the room's setup window ends), one `all` at the last byte, and one after each of the 4 parts.
	assert.equal(n.length, 1 + 1 + 4, `${n}`);
	assert.equal(r.f.room.log.filter(([s, t, msg]) => s === "get" && t === "progress" && (msg as { all?: true }).all).length, 1);
	assert.equal(n[0], 0);
	assert.equal(n.at(-1), r.m.bytes);
	assert.ok(n.every((x, i) => i === 0 || x >= n[i - 1]!));
	assert.ok(index(r, "get", "done") > r.f.room.log.findLastIndex(([, t]) => t === "progress"));
	assert.deepEqual((await savedIn(r.root)).manifest, r.m);
});

test("the room's end {expired} while waiting ends the sender expired; cancel() on the receiver ends the sender cancelled", async (t: TestContext) => {
	t.mock.timers.enable(MOCK);
	const r = share();
	const w = await r.waiting();
	assert.equal(w.until, SHARE_JOIN_MS);
	t.mock.timers.tick(SHARE_JOIN_MS);
	assert.deepEqual(await r.send.done, { kind: "ended", why: "expired" });
	assert.equal(r.f.room.ended, "expired");

	const s = await toWords();
	s.get.cancel();
	assert.deepEqual(await s.both(), [{ kind: "ended", why: "cancelled" }, { kind: "ended", why: "cancelled", mine: true }]);
	assert.equal(s.count.begun, 0);
});

test("no byte for PAGE_STALL_MS after the first ready: stalled on both", async (t: TestContext) => {
	t.mock.timers.enable(MOCK);
	// The sender's third part never comes from its store.
	const third = files(fakeSave().m)[2];
	const r = await toWords({ part: (part) => (name) => (name === third ? new Promise(() => {}) : part(name)) });
	r.send.approve();
	await until(() => r.puts.length === 2, "the first two parts written");
	// get's socket black-holed: each side's cancel reaches nobody, so each ends on its own clock.
	r.f.room.silentDrop("get");
	t.mock.timers.tick(PAGE_STALL_MS - 1);
	await settle();
	assert.equal(r.f.room.ended, null);
	t.mock.timers.tick(1);
	assert.deepEqual(await r.both(), [{ kind: "ended", why: "stalled" }, { kind: "ended", why: "stalled" }]);
	assert.equal(r.f.room.ended, "stalled");
	assert.equal(await readSaved(r.root), null);
	assert.deepEqual(r.slotFiles(), [], "the begun save aborted");
});

test("a manifest over the connection's message limit: broken, with its note, before any part", async () => {
	const r = await toWords({ rtc: { maxMessage: 1024 } });
	r.send.approve();
	const note = "the save's manifest is over this connection's 1 KB message limit";
	const [sent, got] = await r.both();
	assert.deepEqual([sent, got], [{ kind: "ended", why: "broken", note }, { kind: "ended", why: "broken" }]);
	// The other side's card says the pages did not agree, not that someone cancelled.
	assert.equal(got.kind === "ended" && shareEndText("get", got.why), shareEndText("get", "broken"));
	assert.notEqual(shareEndText("get", "broken"), shareEndText("get", "cancelled"));
	assert.equal(r.f.room.ended, "broken");
	assert.equal(r.count.checks, 0);
	assert.deepEqual(partsSent(r), []);
});

test("a large part: the room hears progress at each PROGRESS_STEP within it, from the data path", async () => {
	const base = fakeSave().m;
	const r = await toWords({ rtc: { timers: "never" }, save: { pieces: [{ ...base.pieces[0]!, size: 40 << 20 }, base.pieces[1]!] } });
	r.send.approve();
	const [sent, got] = await r.both();
	assert.deepEqual([sent.kind, got.kind], ["sent", "received"]);
	const n = progressN(r);
	assert.equal(n.length, 1 + 4 + 2 + 1, `the ready, each part, two steps and the last byte's: ${n}`);
	for (const step of [PROGRESS_STEP, 2 * PROGRESS_STEP]) assert.ok(n.some((x) => x >= step && x < step + CHUNK_MAX), `a progress at ${step}: ${n}`);
	assert.ok(n.every((x, i) => i === 0 || x >= n[i - 1]!));
	assert.deepEqual((await savedIn(r.root)).manifest, r.m);
});

test("get joins while the sender's socket is down: the sender learns it from get's commit and the share goes through", async (t: TestContext) => {
	t.mock.timers.enable(MOCK);
	const r = share();
	await r.waiting();
	r.f.room.closeSocket("send");
	r.join();
	// The room drops `joined` for the gone sender; get's commit waits in its queue.
	await until(() => r.f.room.log.some(([s, t]) => s === "get" && t === "commit"), "get's commit");
	t.mock.timers.tick(BACK_WAITS[0]!);
	await r.ready();
	r.send.approve();
	const [sent, got] = await r.both();
	assert.deepEqual([sent.kind, got.kind], ["sent", "received"]);
	assert.deepEqual(r.f.room.backs, [["send", true]]);
});

test("room links lost for good while parts move: the parts still finish", async (t: TestContext) => {
	t.mock.timers.enable(MOCK);
	let held = false;
	let release!: () => void;
	const r = await toWords({
		afterPut: async (name, s) => {
			if (name !== files(s.m)[1]) return;
			s.f.room.refuseBack = 4404;
			s.f.room.closeSocket("get");
			s.f.room.closeSocket("send");
			held = true;
			await new Promise<void>((res) => (release = res));
		},
	});
	r.send.approve();
	await until(() => held, "part 1");
	await settle();
	t.mock.timers.tick(BACK_WAITS[0]!);
	await until(() => r.f.room.backs.length === 2, "both refused back=1");
	release();
	const [sent, got] = await r.both();
	assert.deepEqual([sent.kind, got.kind], ["sent", "received"]);
	assert.deepEqual((await savedIn(r.root)).manifest, r.m);
});

test("get away when the offer goes, send away after the answer: the offer and the answer go again", async (t: TestContext) => {
	t.mock.timers.enable(MOCK);
	let away = false;
	const r = share({
		onSendUi: (s, x) => {
			// The sender's words come right before its offer: get's socket is down when it goes.
			if (s.stage === "words" && !s.ready && !away) {
				away = true;
				x.f.room.closeSocket("get");
			}
		},
	});
	await r.waiting();
	r.join();
	await until(() => r.f.room.log.some(([s, t]) => s === "send" && t === "sdp"), "the offer");
	assert.ok(away);
	t.mock.timers.tick(BACK_WAITS[0]!);
	// get is back: the room tells send, which offers again.
	await until(() => r.sendUi.some((s) => s.stage === "words" && s.ready), "the answer");
	assert.equal(r.f.room.log.filter(([s, t]) => s === "send" && t === "sdp").length, 2);
	// Now send's socket drops: after its rejoined it offers again, and get answers that same offer with the same answer.
	r.f.room.closeSocket("send");
	await settle();
	t.mock.timers.tick(BACK_WAITS[0]!);
	await until(() => r.f.room.log.filter(([s, t]) => s === "get" && t === "sdp").length === 2, "the answer again");
	const sdps = (side: string) => r.f.room.log.flatMap(([s, t, msg]) => (s === side && t === "sdp" ? [(msg as { sdp: string }).sdp] : []));
	assert.equal(sdps("send").length, 3);
	assert.equal(new Set(sdps("send")).size, 1, "the same offer each time");
	assert.equal(sdps("get").length, 2);
	assert.equal(new Set(sdps("get")).size, 1, "the same answer");
	assert.equal(r.f.peers.length, 2, "no new peer for the same offer");
	r.send.approve();
	const [sent, got] = await r.both();
	assert.deepEqual([sent.kind, got.kind], ["sent", "received"]);
	assert.deepEqual(r.f.room.backs, [["get", true], ["send", true]]);
});

test("the last part's write and the commit take longer than the stall: no clock ends the share once every byte is in", async (t: TestContext) => {
	t.mock.timers.enable(MOCK);
	let release!: () => void;
	const r = await toWords({ afterPut: (name, s) => (name === files(s.m)[3] ? new Promise<void>((res) => (release = res)) : undefined) });
	r.send.approve();
	await until(() => r.puts.length === 4, "the last part written");
	assert.deepEqual(r.sendUi.at(-1), { stage: "sending", n: r.m.bytes, total: r.m.bytes, via: "direct" });
	for (let ms = 0; ms < 5 * PAGE_STALL_MS; ms += PING_MS) {
		t.mock.timers.tick(PING_MS);
		await settle();
	}
	assert.equal(r.f.room.ended, null);
	release();
	const [sent, got] = await r.both();
	assert.deepEqual([sent.kind, got.kind], ["sent", "received"]);
	assert.equal(r.f.room.ended, "done");
	assert.deepEqual(r.f.room.log.filter(([, t, msg]) => t === "progress" && (msg as { all?: true }).all).map(([side]) => side).sort(), ["get", "send"]);
});

/**
 * Every byte in while part 1's write is held, then both pages drop the path (`noPath`: it does not come back;
 * `senderGone`: the sender's room socket black-holed and refused on its way back first; `part`: the sender's source).
 */
async function tailLost(t: TestContext, o: { noPath: boolean; senderGone?: true; part?: ShareOpts["part"] }) {
	t.mock.timers.enable(MOCK);
	const rtc: FakeRtcOptions = {};
	let release!: () => void;
	const held = new Promise<void>((res) => (release = res));
	const r = await toWords({ rtc, afterPut: (name, s) => (name === files(s.m)[1] ? held : undefined), ...(o.part ? { part: o.part } : {}) });
	const ends: Array<SendOutcome | GetOutcome> = [];
	void r.send.done.then((x) => ends.push(x));
	void r.get.done.then((x) => ends.push(x));
	r.send.approve();
	await until(() => r.sendUi.some((s) => s.stage === "sending" && s.n === r.m.bytes), "the last byte in");
	assert.equal(r.puts.length, 2, "part 1's write still runs");
	if (o.senderGone) {
		r.f.room.refuseBack = 4404;
		r.f.room.silentDrop("send");
	}
	rtc.noPath = o.noPath;
	r.get.drop();
	r.send.drop();
	for (let i = 0; i < 5; i++) await settle();
	return { r, rtc, ends, release };
}
/** `ms` of the fake clock in steps of 1 s at most, each followed by event-loop turns. */
async function pass(t: TestContext, ms: number) {
	for (let at = 0; at < ms; at += 1000) {
		t.mock.timers.tick(Math.min(1000, ms - at));
		for (let i = 0; i < 3; i++) await settle();
	}
}
const whys = (ends: Array<SendOutcome | GetOutcome>) => ends.map((e) => (e.kind === "ended" ? e.why : e.kind));

test("the path lost for good after the last byte is in: the sender ends stalled PAGE_STALL_MS after the loss", async (t: TestContext) => {
	const { r, ends, release } = await tailLost(t, { noPath: true });
	release();
	for (let i = 0; i < 5; i++) await settle();
	t.mock.timers.tick(PAGE_STALL_MS - 1);
	for (let i = 0; i < 5; i++) await settle();
	assert.deepEqual([ends, r.f.room.ended], [[], null], "nothing ends before PAGE_STALL_MS");
	t.mock.timers.tick(1);
	await until(() => ends.length === 2, "both ends");
	assert.deepEqual(await r.send.done, { kind: "ended", why: "stalled" });
	assert.deepEqual(await r.get.done, { kind: "ended", why: "stalled" });
	assert.equal(r.f.room.ended, "stalled");
	assert.equal(await readSaved(r.root), null);
});

test("the path back at once after the last byte is in, while the receiver's write runs past PAGE_STALL_MS: no stalled, received", async (t: TestContext) => {
	const { r, ends, release } = await tailLost(t, { noPath: false });
	const manifests = () => r.f.peers.flatMap((p) => p.channels.flatMap((c) => c.sentText.filter((x) => JSON.parse(x).t === "manifest"))).length;
	await until(() => manifests() === 2, "the new channel open (its manifest sent)");
	for (let ms = 0; ms < 3 * PAGE_STALL_MS; ms += PING_MS) {
		t.mock.timers.tick(PING_MS);
		await settle();
	}
	assert.deepEqual([ends, r.f.room.ended], [[], null], "no clock ends a share whose channel came back");
	release();
	const [sent, got] = await r.both();
	assert.deepEqual([sent.kind, got.kind], ["sent", "received"]);
	if (sent.kind === "sent") assert.equal(sent.resumes.length, 1, "one resume");
	assert.deepEqual((await savedIn(r.root)).manifest, r.m);
});

test("the path gone for good in the tail, the receiver still answering and a new peer failing every 20 s: both end stalled PAGE_STALL_MS after the first loss", async (t: TestContext) => {
	const { r, ends } = await tailLost(t, { noPath: true });
	const t0 = Date.now();
	// Each failed new peer is a lost(), as watch() calls it on `failed`; the receiver's write still runs.
	for (const at of [20000, 40000]) {
		await pass(t, t0 + at - Date.now());
		r.send.drop();
	}
	await pass(t, t0 + PAGE_STALL_MS - 1 - Date.now());
	assert.deepEqual([ends, r.f.room.ended], [[], null], "nothing ends before PAGE_STALL_MS");
	await pass(t, 1);
	await until(() => ends.length === 2, "both ends");
	assert.deepEqual(whys(ends), ["stalled", "stalled"]);
	assert.equal(r.f.room.ended, "stalled");
});

test("a tail loss whose channel came back, a resume that moved bytes, then a second loss: the stall rule ends the share, not the first loss's clock", async (t: TestContext) => {
	const last = files(fakeSave().m)[3];
	let asked = 0;
	// The sender's store gives the last part once: after the resume no byte comes after part 2.
	const { r, rtc, ends, release } = await tailLost(t, { noPath: false, part: (part) => (name) => (name === last && ++asked > 1 ? new Promise<Blob>(() => {}) : part(name)) });
	const t0 = Date.now();
	await pass(t, 30000);
	release();
	const upTo2 = partsOf(r.m).slice(0, 3).reduce((n, p) => n + p.f.size, 0);
	await until(() => r.getUi.some((s) => s.stage === "receiving" && s.n === upTo2), "part 2 taken after the resume");
	const lastByte = Date.now();
	await pass(t, t0 + 55000 - Date.now());
	rtc.noPath = true;
	r.get.drop();
	r.send.drop();
	await pass(t, lastByte + PAGE_STALL_MS - 1000 - Date.now());
	assert.deepEqual([ends, r.f.room.ended], [[], null], "no end at the first loss + PAGE_STALL_MS, nor before the stall rule's");
	await pass(t, 2000);
	await until(() => ends.length === 2, "both ends");
	assert.deepEqual(whys(ends), ["stalled", "stalled"]);
});

test("the sender gone for good in the tail while the receiver holds chunks it has not taken: the receiver ends stalled by the stall rule", async (t: TestContext) => {
	const { r, release } = await tailLost(t, { noPath: true, senderGone: true });
	let got: GetOutcome | null = null;
	void r.get.done.then((x) => (got = x));
	release();
	for (let i = 0; i < 5; i++) await settle();
	await pass(t, PAGE_STALL_MS - 1000);
	assert.equal(got, null, "nothing before PAGE_STALL_MS after its write ended");
	await pass(t, 2000);
	await until(() => got !== null, "the receiver's end");
	assert.deepEqual(got, { kind: "ended", why: "stalled" });
	const took = r.getUi.flatMap((s) => (s.stage === "receiving" ? [s.n] : [])).at(-1)!;
	assert.ok(took < r.m.bytes, `${took} of ${r.m.bytes} taken`);
	assert.equal(await readSaved(r.root), null);
});

test("a slow link (20 s between chunks): each side tells the room its progress within every 20 s, and the share ends received", async (t: TestContext) => {
	t.mock.timers.enable(MOCK);
	const r = await toWords({ save: longPiece(8), part: slowParts(() => t.mock.timers.tick(20000)) });
	r.send.approve();
	const [sent, got] = await r.both();
	assert.deepEqual([sent.kind, got.kind], ["sent", "received"]);
	assert.equal(r.f.room.ended, "done");
	const end = r.f.room.log.find(([s, t]) => s === "get" && t === "done")![3];
	assert.ok(end >= 8 * 20000, `${end}`);
	for (const side of ["get", "send"]) {
		const at = progressAt(r, side);
		const gaps = at.slice(1).map((x, i) => x - at[i]!);
		assert.ok(at[0]! <= 20000 && gaps.every((g) => g <= 20000), `${side}: ${at}`);
		assert.ok(at.at(-1)! >= end - 20000, `${side}: ${at}`);
	}
});

test("the receiver's room socket black-holed while a slow share moves: the sender's progress keeps the room, received", async (t: TestContext) => {
	t.mock.timers.enable(MOCK);
	let holed = false;
	const r = await toWords({
		save: longPiece(8),
		part: (part) => slowParts(() => {
			if (!holed) r.f.room.silentDrop("get");
			holed = true;
			t.mock.timers.tick(20000);
		})(part),
	});
	r.send.approve();
	const [sent, got] = await r.both();
	assert.deepEqual([sent.kind, got.kind], ["sent", "received"]);
	assert.equal(r.f.room.ended, "done");
	assert.deepEqual(r.f.room.backs, [["get", true]], "the receiver's link came back once");
	assert.ok(progressAt(r, "get").some((at) => at > 2 * PING_MS), "the receiver's progress after its way back");
	assert.deepEqual((await savedIn(r.root)).manifest, r.m);
});

test("the receiver's room link back after a drop while no byte moves: it tells the room its progress at once", async (t: TestContext) => {
	t.mock.timers.enable(MOCK);
	const third = files(fakeSave().m)[2];
	let open!: () => void;
	const gate = new Promise<void>((res) => (open = res));
	const r = await toWords({ part: (part) => async (name) => (name === third ? gate.then(() => part(name)) : part(name)) });
	r.send.approve();
	await until(() => r.puts.length === 2, "the first two parts written");
	await settle();
	r.f.room.closeSocket("get");
	await settle();
	const mark = r.f.room.log.length;
	t.mock.timers.tick(BACK_WAITS[0]!);
	await until(() => r.f.room.backs.length === 1, "the receiver's back=1");
	for (let i = 0; i < 5; i++) await settle();
	const said = r.f.room.log.slice(mark).filter(([s]) => s === "get").map(([, k, msg]) => [k, (msg as { n?: number }).n]);
	assert.deepEqual(said, [["progress", partsOf(r.m).slice(0, 2).reduce((n, p) => n + p.f.size, 0)]]);
	open();
	const [sent, got] = await r.both();
	assert.deepEqual([sent.kind, got.kind], ["sent", "received"]);
});

test("a link works once in a browser: the first receive marks it when the room answers, and it is refused as used after", async () => {
	const kept = new Map<string, string>();
	const used = usedRooms({ getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v) });
	const r = await toWords({ used });
	const w = r.sendUi.find((st) => st.stage === "waiting") as Extract<SendState, { stage: "waiting" }>;
	const room = (await shareKeys(secretOf(new URL(w.link).hash)!)).room;
	assert.equal(used.has(room), true, "marked once the room answered");
	assert.ok(![...kept.values()].join().includes(secretOf(new URL(w.link).hash)!), "the room id is kept, never the secret");
	r.send.approve();
	assert.deepEqual((await r.both()).map((x) => x.kind), ["sent", "received"]);

	const s = share({ used });
	await s.waiting();
	used.add((await shareKeys(secretOf(new URL((await s.waiting()).link).hash)!)).room);
	s.join();
	assert.deepEqual(await s.get.done, { kind: "ended", why: "used" });
	assert.equal(s.f.room.tokens.length, 1, "the receiver never reached the room");
	assert.equal(shareEndText("get", "used"), "This link was used already. Ask for a new one.");
	s.send.cancel();
});

test("a received share whose room links are gone: the receiver's peer closes only after its done went, so the sender ends sent", async (t: TestContext) => {
	t.mock.timers.enable(MOCK);
	let held = false;
	let release!: () => void;
	const r = await toWords({
		rtc: { lateDelivery: true },
		afterPut: async (name, s) => {
			if (name !== files(s.m)[1]) return;
			s.f.room.refuseBack = 4404;
			s.f.room.closeSocket("get");
			s.f.room.closeSocket("send");
			held = true;
			await new Promise<void>((res) => (release = res));
		},
	});
	r.send.approve();
	await until(() => held, "part 1");
	await settle();
	t.mock.timers.tick(BACK_WAITS[0]!);
	await until(() => r.f.room.backs.length === 2, "both refused back=1");
	release();
	const ends: Array<SendOutcome | GetOutcome> = [];
	void r.both().then((x) => ends.push(...x));
	await until(() => ends.length === 2, "both ends");
	assert.deepEqual(ends.map((x) => x.kind), ["sent", "received"]);
});

test("an answer to an earlier offer crossing a resume's offer is dropped, and the share goes on", async () => {
	let dropped = false;
	const r = await toWords({
		rtc: { staleAnswer: true },
		afterPut: (name, s) => {
			if (name !== files(s.m)[1] || dropped) return;
			dropped = true;
			s.get.drop();
		},
	});
	r.send.approve();
	const ends: Array<SendOutcome | GetOutcome> = [];
	void r.both().then((x) => ends.push(...x));
	await until(() => ends.length === 2, "both ends");
	assert.deepEqual(ends.map((x) => x.kind), ["sent", "received"]);
	assert.equal(r.f.peers.filter((p) => p.localDescription?.type === "offer").length, 2);
	assert.ok(r.f.peers.filter((p) => p.localDescription?.type === "offer")[1]!.connected, "the resume's peer connected");
});

test("a refuse for a sender whose room socket is down reaches it on its way back", async (t: TestContext) => {
	t.mock.timers.enable(MOCK);
	const why = "its phone runs on 6.0.0; open 6.0.0 and load it there";
	let room!: Share["f"]["room"];
	const r = await toWords({
		check: async () => {
			room.closeSocket("send");
			throw new NotRestored("mismatch", why);
		},
	});
	room = r.f.room;
	r.send.approve();
	assert.deepEqual(await r.get.done, { kind: "ended", why: "refused", note: why });
	await settle();
	t.mock.timers.tick(BACK_WAITS[0]!);
	assert.deepEqual(await r.send.done, { kind: "ended", why: "refused", note: why });
	assert.deepEqual(r.f.room.backs, [["send", true]]);
});
