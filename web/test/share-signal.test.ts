// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for a share's room client (src/share-signal.ts): the SDP rules (no address, one sha-256 fingerprint), the
// room's URL, its messages as the room sends them, and the socket: up at the room's first message, pinged, and back
// with back=1 and the side's own token after a drop, on a fake WebSocket and node:test's mock timers.
//
//   node --test web/test/share-signal.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import {
	BACK_WAITS, PING_MS, SignalRefused, linkUrl, openSignal, parseRoomMsg, roomLink, sdpFingerprint, sdpWithoutAddresses, shareUrl,
	type ClientMsg, type EndWhy, type LinkMsg, type RoomMsg, type RoomSocket, type Side,
} from "../src/share-signal.ts";

const R = "0123456789abcdef0123456789abcdef";
const T = "0123456789_-abcdefghij"; // a send token: 22 base64url characters
const T2 = "ZYXWVUTSRQPONMLKJIHGFE"; // a get token
const fpOf = (k: number, n = 32) => Array.from({ length: n }, (_, i) => ((i * 37 + k) & 255).toString(16).padStart(2, "0").toUpperCase()).join(":");
const FP = fpOf(1), FP2 = fpOf(2);
const ICE = [
	{ urls: ["stun:stun.cloudflare.com:3478"] },
	// Any list parses, one with a username and credential too: the parser does not know the room gives only STUN.
	{ urls: ["turn:192.0.2.1:3478?transport=udp"], username: "1800000900:r-get", credential: "c3VyZQ==" },
];
const PING = '{"t":"ping"}', PONG = '{"t":"pong"}';
const SITE = new URL("https://wasmdroid.dev/v7/"), LOCAL = new URL("http://127.0.0.1:8497/v7/");
const json = (m: unknown) => JSON.stringify(m);

/** A fake WebSocket: records what is sent and its close() code; the test fires open, messages and the close. */
class FakeSocket implements RoomSocket {
	binaryType: BinaryType = "blob";
	onopen: (() => unknown) | null = null;
	onmessage: ((ev: MessageEvent) => unknown) | null = null;
	onclose: ((ev: CloseEvent) => unknown) | null = null;
	sent: string[] = [];
	closedWith: number | null = null;
	readonly url: string;
	readonly at = Date.now();
	constructor(url: string) {
		this.url = url;
	}
	send(text: string) {
		this.sent.push(text);
	}
	close(code = 1000) {
		this.closedWith ??= code;
	}
	open() {
		this.onopen?.();
	}
	message(data: string | ArrayBuffer) {
		this.onmessage?.({ data } as MessageEvent);
	}
	closeWith(code: number) {
		this.onclose?.({ code } as CloseEvent);
	}
}

function fakes() {
	const made: FakeSocket[] = [];
	const make = (url: string) => {
		const s = new FakeSocket(url);
		made.push(s);
		return s;
	};
	const last = () => made[made.length - 1]!;
	return { made, make, last };
}

const timers = { setTimer: (f: () => void, ms: number) => setTimeout(f, ms), clearTimer: (h: ReturnType<typeof setTimeout>) => clearTimeout(h) };

/** A roomLink that is up: its first socket got `open` (send, token T) or `joined` (get, token T2). */
async function upLink(side: Side, page = SITE) {
	const f = fakes();
	const got: LinkMsg[] = [];
	const p = roomLink(page, R, side, (m) => got.push(m), { make: f.make, ...timers });
	f.last().open();
	f.last().message(json(side === "send" ? { t: "open", token: T } : { t: "joined", ice: ICE, token: T2 }));
	return { ...f, got, sig: await p };
}

const sdpLines = (lines: string[], end = "\r\n") => lines.map((l) => l + end).join("");
const OFFER = [
	"v=0",
	"o=- 4611731400430051336 2 IN IP4 127.0.0.1",
	"s=-",
	"t=0 0",
	"a=group:BUNDLE 0",
	`a=fingerprint:sha-256 ${FP}`,
	"m=application 51234 UDP/DTLS/SCTP webrtc-datachannel",
	"c=IN IP4 203.0.113.9",
	"a=candidate:1 1 udp 2113937151 203.0.113.9 51234 typ host generation 0",
	"a=candidate:2 1 tcp 1518280447 198.51.100.7 9 typ host tcptype active generation 0",
	"a=end-of-candidates",
	"a=ice-ufrag:Wq3b",
	"a=ice-pwd:p8vRz0tq1mFh6wJx2kLnYc4d",
	"a=mid:0",
	"a=sctp-port:5000",
	"a=max-message-size:262144",
];

test("sdpWithoutAddresses", () => {
	const want = OFFER.filter((l) => !l.startsWith("a=candidate") && !l.startsWith("a=end-of-candidates")).map((l) =>
		l.startsWith("m=") ? "m=application 9 UDP/DTLS/SCTP webrtc-datachannel" : l.startsWith("c=") ? "c=IN IP4 0.0.0.0" : l,
	);
	const out = sdpWithoutAddresses(sdpLines(OFFER));
	assert.equal(out, sdpLines(want), "every other line kept in order, CRLF kept");
	assert.ok(out.includes("m=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n"));
	assert.ok(out.includes("c=IN IP4 0.0.0.0\r\n"));
	for (const line of out.split("\r\n")) assert.ok(!line.startsWith("a=candidate") && !line.startsWith("a=end-of-candidates"), line);
	assert.ok(!out.includes("203.0.113.9") && !out.includes("198.51.100.7"));
	assert.equal(sdpWithoutAddresses(sdpLines(OFFER, "\n")), sdpLines(want, "\n"), "LF kept");
	assert.equal(sdpWithoutAddresses(sdpWithoutAddresses(sdpLines(OFFER))), out, "the same again");
	const two = sdpLines(["v=0", "m=application 0 UDP/DTLS/SCTP webrtc-datachannel", "c=IN IP6 2001:db8::1", "m=audio 49170/2 RTP/AVP 0"]);
	assert.equal(sdpWithoutAddresses(two), sdpLines(["v=0", "m=application 0 UDP/DTLS/SCTP webrtc-datachannel", "c=IN IP4 0.0.0.0", "m=audio 9/2 RTP/AVP 0"]));
});

test("sdpFingerprint", () => {
	const sdp = (...fps: string[]) => sdpLines(["v=0", "s=-", fps[0]!, "m=application 9 UDP/DTLS/SCTP webrtc-datachannel", ...fps.slice(1), "a=mid:0"]);
	assert.equal(sdpFingerprint(sdp(`a=fingerprint:sha-256 ${FP.toLowerCase()}`)), FP, "upper case");
	assert.equal(sdpFingerprint(sdp(`a=fingerprint:sha-256 ${FP}`, `a=fingerprint:sha-256 ${FP.toLowerCase()}`)), FP, "session and media");
	assert.equal(sdpFingerprint(sdp(`a=fingerprint:SHA-256 ${FP}`)), FP);
	assert.equal(sdpFingerprint(sdp(`a=fingerprint:sha-1 ${fpOf(1, 20)}`)), null, "sha-1 only");
	assert.equal(sdpFingerprint(sdp(`a=fingerprint:sha-1 ${FP}`)), null, "another hash's name on 32 bytes");
	assert.equal(sdpFingerprint(sdp(`a=fingerprint:sha-256 ${FP}`, `a=fingerprint:sha-384 ${FP}`)), null);
	assert.equal(sdpFingerprint(sdp(`a=fingerprint:sha-256 ${FP}`, `a=fingerprint:sha-256 ${FP2}`)), null, "two sha-256 values");
	assert.equal(sdpFingerprint(sdp("a=setup:actpass")), null, "none");
	assert.equal(sdpFingerprint(sdp(`a=fingerprint:sha-256 ${FP}`, `a=fingerprint:sha-512 ${fpOf(3, 64)}`)), null, "a sha-512 media line");
	assert.equal(sdpFingerprint(sdp(`a=fingerprint:sha-256 ${FP}`, `a=Fingerprint:sha-1 ${fpOf(3, 20)}`)), null, "any case of the name");
	assert.equal(sdpFingerprint(sdp(`a=fingerprint:sha-256 ${FP.slice(3)}`)), null, "not 32 bytes");
	assert.equal(sdpFingerprint(sdp(`a=fingerprint:sha-256 ${FP} x`)), null);
	assert.equal(sdpFingerprint(sdpLines(OFFER)), FP);
});

test("shareUrl", () => {
	assert.equal(shareUrl(SITE, R, "send"), `wss://wasmdroid.dev/share/${R}?side=send`);
	assert.equal(shareUrl(LOCAL, R, "get", T), `ws://127.0.0.1:8497/share/${R}?side=get&back=1&token=${T}`);
	assert.equal(shareUrl(LOCAL, R, "send"), `ws://127.0.0.1:8497/share/${R}?side=send`);
});

test("parseRoomMsg", () => {
	const ends: Array<EndWhy | "done"> = [
		"expired", "cancelled", "refused", "stalled", "too-long", "broken", "unverified", "no-path", "gone", "taken", "unreachable", "done",
	];
	const shapes: RoomMsg[] = [
		{ t: "open", token: T },
		{ t: "joined", ice: ICE },
		{ t: "joined", ice: [] },
		{ t: "joined", ice: ICE, token: T2 },
		{ t: "rejoined" },
		{ t: "rejoined", ice: ICE },
		{ t: "back" },
		{ t: "gone" },
		{ t: "commit", c: "c".repeat(43) },
		{ t: "hello", fp: FP, mac: "m".repeat(43) },
		{ t: "sdp", kind: "offer", sdp: sdpWithoutAddresses(sdpLines(OFFER)), mac: "m".repeat(43) },
		{ t: "sdp", kind: "answer", sdp: "v=0\r\n", mac: "a" },
		{ t: "approved" },
		{ t: "cand", c: { candidate: "candidate:1 1 udp 1 192.0.2.1 9 typ host", sdpMid: "0" } },
		{ t: "cand", c: null },
		{ t: "done" },
		{ t: "refuse", why: "this browser keeps too little for it" },
		{ t: "cancel" },
		{ t: "cancel", why: "no-path" },
		{ t: "cancel", why: "unverified" },
		{ t: "cancel", why: "stalled" },
		{ t: "cancel", why: "broken" },
		{ t: "pong" },
		...ends.map((why): RoomMsg => ({ t: "end", why })),
	];
	for (const m of shapes) assert.deepEqual(parseRoomMsg(json(m)), m, json(m));
	assert.deepEqual(parseRoomMsg(json({ t: "end", why: "done" })), { t: "end", why: "done" });
	assert.deepEqual(parseRoomMsg(json({ t: "gone", token: T })), { t: "gone" }, "only its own fields");
	assert.deepEqual(parseRoomMsg(json({ t: "joined", ice: [{ urls: "stun:a", x: 1 }] })), { t: "joined", ice: [{ urls: "stun:a" }] });
	const bad: unknown[] = [
		{ t: "x" },
		{ t: "hello", fp: "zz", mac: "a" },
		{ t: "hello", fp: FP },
		{ t: "sdp", kind: "offer", sdp: "v=0\r\n" },
		{ t: "sdp", kind: "other", sdp: "v=0\r\n", mac: "a" },
		{ t: "open" },
		{ t: "open", token: T.slice(1) },
		{ t: "open", token: T.slice(1) + "=" },
		{ t: "joined", ice: ICE, token: "short" },
		{ t: "joined" },
		{ t: "joined", ice: [{ username: "u" }] },
		{ t: "turn", ice: ICE },
		{ t: "rejoined", ice: [null] },
		{ t: "commit", c: "c".repeat(129) },
		{ t: "commit", c: 1 },
		{ t: "cand" },
		{ t: "refuse" },
		{ t: "cancel", why: "x" },
		{ t: "end", why: "x" },
		{ t: "end" },
		{ t: "ping" },
		null,
		[{ t: "gone" }],
		"gone",
	];
	for (const m of bad) assert.equal(parseRoomMsg(json(m)), null, json(m));
	assert.equal(parseRoomMsg("not json"), null);
	assert.equal(parseRoomMsg(""), null);
	const why = "w".repeat(200) + "\u0007" + "x".repeat(199);
	assert.equal(why.length, 400);
	const r = parseRoomMsg(json({ t: "refuse", why }));
	assert.equal(r?.t, "refuse");
	const cut = r?.t === "refuse" ? r.why : "";
	assert.equal(cut.length, 300);
	assert.ok(!/\p{Cc}/u.test(cut), "no control character");
	assert.equal(cut, "w".repeat(200) + "x".repeat(100));
});

test("openSignal resolves on the room's first message, not on open", { timeout: 10000 }, async () => {
	const f = fakes();
	const got: RoomMsg[] = [];
	let settled = false;
	const p = openSignal(shareUrl(SITE, R, "send"), (m) => got.push(m), f.make).then((s) => ((settled = true), s));
	const s = f.last();
	assert.equal(s.url, `wss://wasmdroid.dev/share/${R}?side=send`);
	assert.equal(s.binaryType, "arraybuffer");
	s.open();
	await new Promise((r) => setImmediate(r));
	assert.equal(settled, false, "still pending after the socket's open");
	s.message(json({ t: "open", token: T }));
	const sig = await p;
	const bytes = new TextEncoder().encode(json({ t: "joined", ice: ICE }));
	s.message(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
	s.message(json({ t: "gone" }));
	s.message("{not json");
	s.message(new Uint8Array([0xff, 0xfe]).buffer);
	assert.deepEqual(got, [{ t: "open", token: T }, { t: "joined", ice: ICE }, { t: "gone" }, { t: "end", why: "broken" }, { t: "end", why: "broken" }]);
	sig.send({ t: "hello", fp: FP, mac: "m" });
	assert.deepEqual(s.sent, [json({ t: "hello", fp: FP, mac: "m" })]);
	sig.close();
	assert.equal(s.closedWith, 1000);
	s.closeWith(1000);
	assert.equal(await sig.closed, 1000);

	for (const [code, why] of [[4409, "taken"], [4404, "gone"], [1006, "unreachable"], [1011, "unreachable"]] as const) {
		const seen: RoomMsg[] = [];
		const q = openSignal(shareUrl(SITE, R, "get"), (m) => seen.push(m), f.make);
		f.last().open();
		f.last().closeWith(code);
		await assert.rejects(q, (e: unknown) => e instanceof SignalRefused && e.why === why && !String(e.message).includes(R), `${code}`);
		assert.deepEqual(seen, []);
	}
	const thrown = openSignal("ws://x", () => {}, () => {
		throw new SyntaxError("bad url");
	});
	await assert.rejects(thrown, (e: unknown) => e instanceof SignalRefused && e.why === "unreachable");
});

test("roomLink pings and comes back", async (t) => {
	t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"] });
	const { made, got, sig } = await upLink("send");
	assert.equal(made[0]!.url, `wss://wasmdroid.dev/share/${R}?side=send`);
	assert.deepEqual(got, [{ t: "open" }], "open without its token");

	// A ping at 30 s and at 60 s, each answered.
	t.mock.timers.tick(PING_MS - 1);
	assert.deepEqual(made[0]!.sent, []);
	t.mock.timers.tick(1);
	assert.deepEqual(made[0]!.sent, [PING]);
	made[0]!.message(PONG);
	t.mock.timers.tick(PING_MS);
	assert.deepEqual(made[0]!.sent, [PING, PING]);
	made[0]!.message(PONG);
	made[0]!.message(json({ t: "joined", ice: ICE }));
	assert.deepEqual(got, [{ t: "open" }, { t: "joined", ice: ICE }], "a pong does not reach on");

	// A 1006 close: no new socket before 1 s, then one with back=1 and open's token.
	made[0]!.closeWith(1006);
	const down: ClientMsg[] = [
		{ t: "commit", c: "c" },
		{ t: "sdp", kind: "offer", sdp: "v=0\r\n", mac: "m" },
		{ t: "hello", fp: FP, mac: "m" },
		{ t: "cand", c: { candidate: "" } },
	];
	for (const m of down) sig.send(m);
	t.mock.timers.tick(BACK_WAITS[0]! - 1);
	assert.equal(made.length, 1, "no new socket before 1 s");
	t.mock.timers.tick(1);
	assert.equal(made.length, 2);
	assert.equal(made[1]!.url, `wss://wasmdroid.dev/share/${R}?side=send&back=1&token=${T}`);
	assert.equal(made[1]!.at, 60000 + 1000);

	// A second failure waits 2 s.
	made[1]!.open();
	made[1]!.closeWith(1006);
	t.mock.timers.tick(BACK_WAITS[1]! - 1);
	assert.equal(made.length, 2, "the second wait is 2 s");
	t.mock.timers.tick(1);
	assert.equal(made.length, 3);
	assert.equal(made[2]!.url, made[1]!.url);
	made[2]!.open();
	assert.deepEqual(made[2]!.sent, [], "nothing before rejoined");

	// rejoined: the commit and the hello go, in order; the sdp and the cand never.
	made[2]!.message(json({ t: "rejoined", ice: ICE }));
	assert.deepEqual(made[2]!.sent, [json(down[0]), json(down[2])]);
	assert.deepEqual(got.at(-1), { t: "rejoined", ice: ICE });
	sig.send({ t: "approve" });
	assert.deepEqual(made[2]!.sent.at(-1), json({ t: "approve" }));
	t.mock.timers.tick(PING_MS);
	assert.deepEqual(made[2]!.sent.at(-1), PING, "pings again after rejoined");
	made[2]!.message(PONG);
	for (const s of made) for (const text of s.sent) assert.ok(!text.includes('"t":"sdp"') && !text.includes('"t":"cand"'), text);

	// A 4404 on a reconnect is final: end gone, no more sockets.
	made[2]!.closeWith(1006);
	t.mock.timers.tick(BACK_WAITS[0]!);
	assert.equal(made.length, 4);
	made[3]!.closeWith(4404);
	assert.deepEqual(got.at(-1), { t: "end", why: "gone" });
	t.mock.timers.tick(60000);
	assert.equal(made.length, 4);
	assert.equal(await sig.closed, 4404);
	assert.ok(!json(got).includes(T), "no token reached on");

	// A 4409 on a reconnect: end taken.
	{
		const l = await upLink("send");
		l.made[0]!.closeWith(1001);
		t.mock.timers.tick(BACK_WAITS[0]!);
		l.made[1]!.closeWith(4409);
		assert.deepEqual(l.got.at(-1), { t: "end", why: "taken" });
		t.mock.timers.tick(60000);
		assert.equal(l.made.length, 2);
	}

	// Five failed tries: end unreachable, after waits of 1, 2, 4, 8 and 16 s.
	{
		const l = await upLink("send");
		const t0 = Date.now();
		l.made[0]!.closeWith(1006);
		let at = t0;
		for (const [i, wait] of BACK_WAITS.entries()) {
			t.mock.timers.tick(wait);
			at += wait;
			assert.equal(l.made.length, i + 2);
			assert.equal(l.made[i + 1]!.at, at);
			assert.ok(l.made[i + 1]!.url.endsWith(`&back=1&token=${T}`));
			assert.equal(l.got.length, 1, "nothing to on while it tries");
			l.made[i + 1]!.closeWith(1006);
		}
		assert.deepEqual(l.got, [{ t: "open" }, { t: "end", why: "unreachable" }]);
		t.mock.timers.tick(120000);
		assert.equal(l.made.length, 6);
		assert.equal(await l.sig.closed, 1006);
	}

	// After close(): no ping and no reconnect.
	{
		const l = await upLink("send");
		l.sig.close();
		assert.equal(l.made[0]!.closedWith, 1000);
		t.mock.timers.tick(PING_MS);
		t.mock.timers.tick(PING_MS);
		l.made[0]!.closeWith(1006);
		t.mock.timers.tick(BACK_WAITS[0]!);
		t.mock.timers.tick(PING_MS);
		assert.deepEqual(l.made[0]!.sent, []);
		assert.equal(l.made.length, 1);
		l.sig.send({ t: "hello", fp: FP, mac: "m" });
		assert.deepEqual(l.made[0]!.sent, []);
		assert.deepEqual(l.got, [{ t: "open" }]);
		assert.equal(await l.sig.closed, 1000);
	}

	// After the room's end: no ping and no reconnect.
	{
		const l = await upLink("send");
		l.made[0]!.message(json({ t: "end", why: "done" }));
		assert.deepEqual(l.got, [{ t: "open" }, { t: "end", why: "done" }]);
		l.made[0]!.closeWith(1000);
		t.mock.timers.tick(PING_MS);
		t.mock.timers.tick(BACK_WAITS[0]!);
		assert.deepEqual(l.made[0]!.sent, []);
		assert.equal(l.made.length, 1);
	}

	// As get: the token comes from joined, and on gets joined without it.
	{
		const l = await upLink("get", LOCAL);
		assert.equal(l.made[0]!.url, `ws://127.0.0.1:8497/share/${R}?side=get`);
		assert.deepEqual(l.got, [{ t: "joined", ice: ICE }]);
		l.made[0]!.closeWith(1006);
		t.mock.timers.tick(BACK_WAITS[0]!);
		assert.equal(l.made[1]!.url, `ws://127.0.0.1:8497/share/${R}?side=get&back=1&token=${T2}`);
		l.made[1]!.message(json({ t: "rejoined", ice: ICE }));
		assert.deepEqual(l.got, [{ t: "joined", ice: ICE }, { t: "rejoined", ice: ICE }]);
		assert.ok(!json(l.got).includes(T2));
		l.sig.close();
	}

	// A first connect the room refuses rejects SignalRefused, and nothing tries again.
	{
		const f = fakes();
		const q = roomLink(SITE, R, "get", () => assert.fail("no message"), { make: f.make, ...timers });
		f.last().open();
		f.last().closeWith(4404);
		await assert.rejects(q, (e: unknown) => e instanceof SignalRefused && e.why === "gone");
		t.mock.timers.tick(60000);
		assert.equal(f.made.length, 1);
	}
});

test("no pong in 60 s → reconnect", async (t) => {
	t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"] });
	const { made, got, sig } = await upLink("send");
	t.mock.timers.tick(PING_MS);
	made[0]!.message(PONG); // the last pong, at 30 s
	t.mock.timers.tick(PING_MS);
	assert.deepEqual(made[0]!.sent, [PING, PING]);
	t.mock.timers.tick(PING_MS - 1);
	assert.equal(made[0]!.closedWith, null, "open at 89.999 s");
	t.mock.timers.tick(1);
	assert.equal(Date.now(), 90000);
	assert.equal(made[0]!.closedWith, 4001, "closed 4001 at 90 s");
	assert.equal(made.length, 1);
	sig.send({ t: "progress", n: 5 });
	t.mock.timers.tick(BACK_WAITS[0]! - 1);
	assert.equal(made.length, 1);
	t.mock.timers.tick(1);
	assert.equal(made.length, 2);
	assert.equal(made[1]!.at, 91000);
	assert.equal(made[1]!.url, `wss://wasmdroid.dev/share/${R}?side=send&back=1&token=${T}`);
	made[0]!.closeWith(4001); // the old socket's late close changes nothing
	made[0]!.message(json({ t: "gone" })); // nor does a late message on it
	assert.equal(made.length, 2);
	made[1]!.message(json({ t: "rejoined" }));
	assert.deepEqual(made[1]!.sent, [json({ t: "progress", n: 5 })]);
	assert.deepEqual(got, [{ t: "open" }, { t: "rejoined" }]);

	// A try with no first message in 60 s counts as failed.
	made[1]!.closeWith(1006);
	t.mock.timers.tick(BACK_WAITS[0]!);
	assert.equal(made.length, 3);
	made[2]!.open();
	t.mock.timers.tick(2 * PING_MS);
	assert.equal(made[2]!.closedWith, 4001);
	t.mock.timers.tick(BACK_WAITS[1]!);
	assert.equal(made.length, 4);
	sig.close();
});

test("signal: roomLink takes the link's url, also for its comeback", async (t) => {
	assert.equal(linkUrl(SITE, R), `wss://wasmdroid.dev/link/${R}?side=page`);
	assert.equal(linkUrl(LOCAL, R, T), `ws://127.0.0.1:8497/link/${R}?side=page&back=1&token=${T}`);
	t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"] });
	const f = fakes();
	const got: LinkMsg[] = [];
	const p = roomLink(SITE, R, "send", (m) => got.push(m), { make: f.make, ...timers, url: (token) => linkUrl(SITE, R, token) });
	f.last().message(json({ t: "open", token: T }));
	const sig = await p;
	assert.equal(f.made[0]!.url, `wss://wasmdroid.dev/link/${R}?side=page`);
	// While the socket is down, bye and free wait as the other control messages do, and go after rejoined in order.
	f.made[0]!.closeWith(1006);
	sig.send({ t: "free" });
	sig.send({ t: "approve" });
	sig.send({ t: "bye", why: "off" });
	t.mock.timers.tick(BACK_WAITS[0]!);
	assert.equal(f.made.length, 2);
	assert.equal(f.made[1]!.url, `wss://wasmdroid.dev/link/${R}?side=page&back=1&token=${T}`);
	assert.deepEqual(f.made[1]!.sent, [], "nothing before rejoined");
	f.made[1]!.message(json({ t: "rejoined" }));
	assert.deepEqual(f.made[1]!.sent, [json({ t: "free" }), json({ t: "approve" }), json({ t: "bye", why: "off" })]);
	// A 4404 on the way back (a deploy lost the room) ends the link gone, so the page can open the room again.
	f.made[1]!.closeWith(1006);
	t.mock.timers.tick(BACK_WAITS[0]!);
	assert.equal(f.made[2]!.url, `wss://wasmdroid.dev/link/${R}?side=page&back=1&token=${T}`);
	f.made[2]!.closeWith(4404);
	assert.deepEqual(got.at(-1), { t: "end", why: "gone" });
	assert.equal(await sig.closed, 4404);
	// Without `url`, the share's room as before.
	const g = fakes();
	const q = roomLink(SITE, R, "send", () => {}, { make: g.make, ...timers });
	g.last().message(json({ t: "open", token: T }));
	(await q).close();
	assert.equal(g.made[0]!.url, `wss://wasmdroid.dev/share/${R}?side=send`);
});

test("signal: a link hello with who is read, and the share's own tests run unchanged", () => {
	const mac = "m".repeat(43);
	assert.deepEqual(parseRoomMsg(json({ t: "hello", fp: FP, mac, who: "Made-up Agent 1.0" })), { t: "hello", fp: FP, mac, who: "Made-up Agent 1.0" });
	assert.deepEqual(parseRoomMsg(json({ t: "hello", fp: FP, mac })), { t: "hello", fp: FP, mac }, "a share's hello has no who");
	assert.deepEqual(parseRoomMsg(json({ t: "hello", fp: FP, mac, who: "" })), { t: "hello", fp: FP, mac, who: "" });
	assert.deepEqual(parseRoomMsg(json({ t: "hello", fp: FP, mac, who: "a\u0007b\nc\u009fd" })), { t: "hello", fp: FP, mac, who: "abcd" }, "control characters out");
	assert.deepEqual(parseRoomMsg(json({ t: "hello", fp: FP, mac, who: "w".repeat(256) })), { t: "hello", fp: FP, mac, who: "w".repeat(256) });
	for (const who of ["w".repeat(257), 7, null, ["a"]]) assert.equal(parseRoomMsg(json({ t: "hello", fp: FP, mac, who })), null, json(who));
	// The agent's bye: its words without control characters, at most 64.
	assert.deepEqual(parseRoomMsg(json({ t: "bye", why: "left" })), { t: "bye", why: "left" });
	assert.deepEqual(parseRoomMsg(json({ t: "bye", why: "x\u0000".repeat(40) + "y".repeat(40) })), { t: "bye", why: "x".repeat(40) + "y".repeat(24) });
	for (const m of [{ t: "bye" }, { t: "bye", why: 1 }]) assert.equal(parseRoomMsg(json(m)), null, json(m));
	// A page's free and bye are client messages; the room never sends them back as such.
	const sent: ClientMsg[] = [{ t: "free" }, { t: "bye", why: "stop" }];
	assert.deepEqual(sent.map((m) => m.t), ["free", "bye"]);
	assert.equal(parseRoomMsg(json({ t: "free" })), null);
});

test("signal: an AI link's room cancels an agent not accepted in 10 minutes with why expired", () => {
	assert.deepEqual(parseRoomMsg(json({ t: "cancel", why: "expired" })), { t: "cancel", why: "expired" });
	for (const why of ["no-path", "unverified", "stalled", "broken"]) assert.deepEqual(parseRoomMsg(json({ t: "cancel", why })), { t: "cancel", why });
	assert.equal(parseRoomMsg(json({ t: "cancel", why: "later" })), null);
});
