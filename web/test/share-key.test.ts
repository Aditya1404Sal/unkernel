// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for a share link's keys (src/share-key.ts) and check words (src/share-words.ts): the secret and its link,
// the room id, the MACs and the check words against node:crypto's HKDF and HMAC, the hand-over of the secret, and
// android.html's first script run on a fake page. RegExp's legacy statics must not keep the secret either. An AI
// link's keys (LINK_NAMES) against agent-link-vector.json, which the agent's program tests against too.
//
//   node --test web/test/share-key.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { createHash, createHmac, hkdfSync } from "node:crypto";
import { readFileSync } from "node:fs";
import { runInContext, runInNewContext } from "node:vm";
import { versionOf } from "../src/android-versions.ts";
import { CHECK_WORDS } from "../src/share-words.ts";
import {
	FP_RE, LINK_NAMES, SECRET_RE, SHARE_GET_KEY, SHARE_NAMES, SHARE_TAKE, SHARE_USED_KEY, USED_MS, checkWords, commitOf, fpMac, fpMacOk, helloMac, helloMacOk,
	keepForReload, newSecret, normFp, sdpMac, sdpMacOk, secretOf, shareKeys, shareLink, takeShareSecret, usedRooms,
} from "../src/share-key.ts";

/** A secret whose bytes are 0..15. */
const S = "AAECAwQFBgcICQoLDA0ODw";
const RAW = Buffer.from(S, "base64url");
const hkdf = (info: string, n: number) => Buffer.from(hkdfSync("sha256", RAW, Buffer.alloc(0), info, n));
const hmac = (key: Buffer, text: string) => createHmac("sha256", key).update(text).digest();
const MAC_KEY = hkdf("wasmdroid share mac 1", 32), WORDS_KEY = hkdf("wasmdroid share words 1", 32);
const fpOf = (k: number) => Array.from({ length: 32 }, (_, i) => ((i * 37 + k) & 255).toString(16).padStart(2, "0").toUpperCase()).join(":");
const FP = fpOf(1), FP2 = fpOf(2);

/** RegExp's legacy statics in this realm (or in a vm context) hold no secret. */
const noSecretInStatics = (statics = () => { const r = RegExp as unknown as Record<string, string>; return [r.input, r.lastMatch, r.$1].join(" "); }) =>
	assert.equal(statics().includes(S), false);

test("newSecret, shareLink, secretOf", () => {
	assert.equal(newSecret((b) => b.fill(255)), "_____________________w");
	assert.equal(newSecret((b) => b.set(RAW)), S);
	assert.match(newSecret(), SECRET_RE);
	assert.notEqual(newSecret(), newSecret());
	assert.equal(shareLink("https://wasmdroid.dev", "/v7/", S, "17"), "https://wasmdroid.dev/v7/?android=17#get=" + S);
	assert.equal(secretOf("#get=" + S), S);
	noSecretInStatics();
	for (const h of ["", "#get=", `#get=${S}A`, `#got=${S}`, `#get=!${S.slice(1)}`]) assert.equal(secretOf(h), null, h);
});

test("shareLink carries ?android=16", () => {
	const link = shareLink("https://wasmdroid.dev", "/v10/", S, "16");
	assert.equal(link, `https://wasmdroid.dev/v10/?android=16#get=${S}`);
	// A browser that last chose 17 opens it on 16.
	const v = versionOf({ param: new URL(link).searchParams.get("android"), stored: "17", share: true, served: ["15", "16", "17"] });
	assert.deepEqual(v, { v: "16", why: null, store: true });
});

test("shareLink carries ?android=17", () => {
	const link = shareLink("https://wasmdroid.dev", "/", S, "17");
	assert.equal(link, `https://wasmdroid.dev/?android=17#get=${S}`);
	assert.equal(versionOf({ param: new URL(link).searchParams.get("android"), stored: "16", share: true, served: ["16", "17"] }).v, "17");
});

test("secretOf is unchanged: a versioned link's fragment gives its secret, its query nothing", () => {
	const url = new URL(shareLink("https://wasmdroid.dev", "/v10/", S, "16"));
	assert.equal(url.search, "?android=16");
	assert.equal(secretOf(url.hash), S);
	assert.equal(secretOf(url.search), null);
	noSecretInStatics();
});

test("shareKeys and the MACs", async () => {
	const k = await shareKeys(S);
	noSecretInStatics();
	assert.match(k.room, /^[0-9a-f]{32}$/);
	assert.equal(k.room, hkdf("wasmdroid share room 1", 16).toString("hex"));
	assert.equal(k.mac.extractable || k.words.extractable, false);
	const mac = await fpMac(k, "send", FP);
	assert.equal(mac, hmac(MAC_KEY, `send\n${FP}`).toString("base64url"));
	assert.equal(await fpMacOk(k, "send", FP, mac), true);
	assert.equal(await fpMacOk(k, "get", FP, mac), false);
	assert.equal(await fpMacOk(k, "send", FP, "not base64!"), false);
	assert.equal(await commitOf(k, FP), hmac(MAC_KEY, `commit\n${FP}`).toString("base64url"));
	const sdp = `v=0\r\no=- 4611731400430051336 2 IN IP4 127.0.0.1\r\ns=-\r\na=fingerprint:sha-256 ${FP}\r\n`;
	const sm = await sdpMac(k, "offer", sdp);
	assert.equal(sm, hmac(MAC_KEY, `sdp\noffer\n${sdp}`).toString("base64url"));
	assert.equal(await sdpMacOk(k, "offer", sdp, sm), true);
	assert.equal(await sdpMacOk(k, "offer", sdp.replace("IP4", "IP6"), sm), false);
	await assert.rejects(sdpMacOk(k, "answer", sdp, sm), TypeError);
	// An answer's MAC also names the offer it answers, by its SHA-256.
	const answer = sdp.replace("IP4", "IP6");
	const am = await sdpMac(k, "answer", answer, sdp);
	assert.equal(am, hmac(MAC_KEY, `sdp\nanswer\n${createHash("sha256").update(sdp).digest("base64url")}\n${answer}`).toString("base64url"));
	assert.equal(await sdpMacOk(k, "answer", answer, am, sdp), true);
	assert.equal(await sdpMacOk(k, "answer", answer, am, sdp + "a=x\r\n"), false, "another offer");
	assert.equal(await sdpMacOk(k, "offer", answer, am), false);
	await assert.rejects(sdpMac(k, "answer", answer), TypeError);
	assert.match(FP, FP_RE);
	assert.equal(normFp(` ${FP.toLowerCase()}\n`), FP);
	await assert.rejects(shareKeys(S.slice(1)), TypeError);
});

test("checkWords: CHECK_WORDS at the words HMAC's bytes 0 and 1; the same pair again for the same inputs", async () => {
	const k = await shareKeys(S);
	const h = hmac(WORDS_KEY, `${FP}\n${FP2}`);
	const pair = await checkWords(k, FP, FP2);
	assert.deepEqual(pair, [CHECK_WORDS[h[0]!], CHECK_WORDS[h[1]!]]);
	assert.deepEqual(await checkWords(k, FP, FP2), pair);
	const g = hmac(WORDS_KEY, `${FP2}\n${FP}`);
	assert.deepEqual(await checkWords(k, FP2, FP), [CHECK_WORDS[g[0]!], CHECK_WORDS[g[1]!]]);
});

test("CHECK_WORDS: 256 words, each /^[a-z]{3,7}$/, unique, unique by their first 4 letters", () => {
	assert.equal(CHECK_WORDS.length, 256);
	for (const w of CHECK_WORDS) assert.match(w, /^[a-z]{3,7}$/);
	assert.equal(new Set(CHECK_WORDS).size, 256);
	assert.equal(new Set(CHECK_WORDS.map((w) => w.slice(0, 4))).size, 256);
});

test("keys: shareKeys without names is the share's, as before", async () => {
	assert.deepEqual(SHARE_NAMES, { room: "wasmdroid share room 1", mac: "wasmdroid share mac 1", words: "wasmdroid share words 1" });
	assert.ok(Object.isFrozen(SHARE_NAMES) && Object.isFrozen(LINK_NAMES));
	const a = await shareKeys(S), b = await shareKeys(S, SHARE_NAMES);
	assert.equal(a.room, hkdf("wasmdroid share room 1", 16).toString("hex"));
	assert.equal(b.room, a.room);
	assert.equal(await fpMac(a, "send", FP), hmac(MAC_KEY, `send\n${FP}`).toString("base64url"));
	assert.equal(await fpMac(b, "send", FP), await fpMac(a, "send", FP));
	assert.deepEqual(await checkWords(b, FP, FP2), await checkWords(a, FP, FP2));
	await assert.rejects(shareKeys(S.slice(1), LINK_NAMES), TypeError);
	noSecretInStatics();
});

test("keys: helloMac covers the name: another name with the same fingerprint fails helloMacOk", async () => {
	const k = await shareKeys(S, LINK_NAMES);
	const linkMac = Buffer.from(hkdfSync("sha256", RAW, Buffer.alloc(0), "wasmdroid ai mac 1", 32));
	const mac = await helloMac(k, "get", FP, "Test Agent");
	assert.equal(mac, hmac(linkMac, `get\n${FP}\nTest Agent`).toString("base64url"));
	assert.equal(await helloMacOk(k, "get", FP, "Test Agent", mac), true);
	for (const [side, fp, who] of [["get", FP, "Other Agent"], ["get", FP, "Test Agent "], ["get", FP, ""], ["get", FP2, "Test Agent"], ["send", FP, "Test Agent"]] as const)
		assert.equal(await helloMacOk(k, side, fp, who, mac), false, `${side} ${who}`);
	assert.equal(await helloMacOk(k, "get", FP, "Test Agent", "not base64!"), false);
	// A fingerprint's hello and a named hello never pass for each other, not even with an empty name.
	assert.equal(await helloMacOk(k, "get", FP, "", await fpMac(k, "get", FP)), false);
	assert.equal(await fpMacOk(k, "get", FP, await helloMac(k, "get", FP, "")), false);
	assert.equal(await helloMacOk(await shareKeys(S), "get", FP, "Test Agent", mac), false, "a share's keys");
});

type Signed = { text: string; mac: string };
/** agent-link-vector.json: what both the page and the agent's program derive from one made-up link secret. */
interface LinkVector {
	names: { room: string; mac: string; words: string };
	secret: string;
	pageFp: string;
	agentFp: string;
	who: string;
	room: string;
	pageHello: Signed;
	agentHello: Signed;
	commit: Signed;
	offer: Signed & { sdp: string };
	answer: Signed & { sdp: string };
	words: { text: string; pair: [string, string] };
	checkWords: string[];
}
const VECTOR = JSON.parse(readFileSync(new URL("./agent-link-vector.json", import.meta.url), "utf8")) as LinkVector;

test("keys: the link's names give the vector's room id, MACs and words, and the same secret as a share gives another room", async () => {
	const v = VECTOR;
	assert.deepEqual(LINK_NAMES, { room: "wasmdroid ai room 1", mac: "wasmdroid ai mac 1", words: "wasmdroid ai words 1" });
	assert.deepEqual(v.names, LINK_NAMES);
	assert.match(v.secret, SECRET_RE);
	assert.notEqual(v.secret, S);
	assert.ok(FP_RE.test(v.pageFp) && FP_RE.test(v.agentFp) && v.pageFp !== v.agentFp);
	assert.match(v.who, /[^\x20-\x7e]/, "a name beyond ASCII, so both sides MAC its UTF-8");
	// node:crypto alone: the room id, each MAC over its text, the words at the words HMAC's bytes 0 and 1.
	const raw = Buffer.from(v.secret, "base64url");
	const key = (info: string, n: number) => Buffer.from(hkdfSync("sha256", raw, Buffer.alloc(0), info, n));
	const macKey = key(LINK_NAMES.mac, 32), wordsKey = key(LINK_NAMES.words, 32);
	assert.equal(v.room, key(LINK_NAMES.room, 16).toString("hex"));
	assert.equal(v.pageHello.text, `send\n${v.pageFp}`);
	assert.equal(v.agentHello.text, `get\n${v.agentFp}\n${v.who}`);
	assert.equal(v.commit.text, `commit\n${v.agentFp}`);
	assert.equal(v.offer.text, `sdp\noffer\n${v.offer.sdp}`);
	assert.equal(v.answer.text, `sdp\nanswer\n${createHash("sha256").update(v.offer.sdp).digest("base64url")}\n${v.answer.sdp}`);
	for (const s of [v.pageHello, v.agentHello, v.commit, v.offer, v.answer]) assert.equal(s.mac, hmac(macKey, s.text).toString("base64url"));
	assert.equal(v.words.text, `${v.pageFp}\n${v.agentFp}`);
	const h = hmac(wordsKey, v.words.text);
	assert.deepEqual(v.words.pair, [v.checkWords[h[0]!], v.checkWords[h[1]!]]);
	assert.deepEqual(v.checkWords, CHECK_WORDS);
	// The offer's fingerprint is the page's, the answer's the agent's; neither carries an address.
	assert.ok(v.offer.sdp.includes(`a=fingerprint:sha-256 ${v.pageFp}\r\n`) && v.answer.sdp.includes(`a=fingerprint:sha-256 ${v.agentFp}\r\n`));
	for (const sdp of [v.offer.sdp, v.answer.sdp]) assert.ok(!/^a=candidate/m.test(sdp) && /^c=IN IP4 0\.0\.0\.0\r$/m.test(sdp));
	// share-key.ts under LINK_NAMES gives the same.
	const k = await shareKeys(v.secret, LINK_NAMES);
	assert.equal(k.room, v.room);
	assert.equal(await fpMac(k, "send", v.pageFp), v.pageHello.mac);
	assert.equal(await helloMac(k, "get", v.agentFp, v.who), v.agentHello.mac);
	assert.equal(await helloMacOk(k, "get", v.agentFp, v.who, v.agentHello.mac), true);
	assert.equal(await commitOf(k, v.agentFp), v.commit.mac);
	assert.equal(await sdpMac(k, "offer", v.offer.sdp), v.offer.mac);
	assert.equal(await sdpMac(k, "answer", v.answer.sdp, v.offer.sdp), v.answer.mac);
	assert.equal(await sdpMacOk(k, "answer", v.answer.sdp, v.answer.mac, v.offer.sdp), true);
	assert.deepEqual(await checkWords(k, v.pageFp, v.agentFp), v.words.pair);
	// The share's names give another room and MACs from the same secret.
	const share = await shareKeys(v.secret);
	assert.equal(share.room, key("wasmdroid share room 1", 16).toString("hex"));
	assert.notEqual(share.room, v.room);
	assert.equal(await fpMacOk(share, "send", v.pageFp, v.pageHello.mac), false);
	assert.equal(await sdpMacOk(share, "offer", v.offer.sdp, v.offer.mac), false);
});

test("takeShareSecret and keepForReload", () => {
	assert.equal(SHARE_TAKE, "__wasmdroidTakeShare");
	assert.equal(SHARE_GET_KEY, "wasmdroid.share-get");
	assert.equal(takeShareSecret({ __wasmdroidTakeShare: () => S }), S);
	noSecretInStatics();
	assert.equal(takeShareSecret({ __wasmdroidTakeShare: () => "x" }), null);
	assert.equal(takeShareSecret({ __wasmdroidTakeShare: S }), null);
	assert.equal(takeShareSecret({}), null);
	assert.equal(takeShareSecret({ __wasmdroidTakeShare: () => { throw new Error("gone"); } }), null);
	const writes: string[][] = [];
	keepForReload({ setItem: (key, value) => void writes.push([key, value]) }, S);
	assert.deepEqual(writes, [["wasmdroid.share-get", S]]);
	assert.doesNotThrow(() => keepForReload({ setItem: () => { throw new DOMException("full", "QuotaExceededError"); } }, S));
});

const HTML = readFileSync(new URL("../android.html", import.meta.url), "utf8");

/**
 * android.html's first script run in a vm context: `location` is https://wasmdroid.dev/v7/?wisp=x with `hash`, and
 * sessionStorage holds `stored` under SHARE_GET_KEY (`throws`: each call throws; `blocked`: reading sessionStorage
 * throws; `full`: only setItem throws). The context (`window` is the context), its replaceState calls, its storage
 * calls, and its window.stop() and location.replace() calls in their order (`nav`).
 */
function firstScript(hash: string, stored: string | null, o: { throws?: boolean; blocked?: boolean; full?: boolean } = {}) {
	const at = HTML.indexOf("<script>");
	const code = HTML.slice(at + "<script>".length, HTML.indexOf("</script>", at));
	const replaced: unknown[][] = [], storage: string[][] = [], nav: string[][] = [], state = { page: 1 };
	const call = (c: string[]) => {
		storage.push(c);
		if (o.throws || (o.full && c[0] === "setItem")) throw new DOMException("denied", "SecurityError");
	};
	const store = {
		getItem: (key: string) => (call(["getItem", key]), key === SHARE_GET_KEY ? stored : null),
		removeItem: (key: string) => call(["removeItem", key]),
		setItem: (key: string, value: string) => call(["setItem", key, value]),
	};
	const location = { hash, origin: "https://wasmdroid.dev", pathname: "/v7/", search: "?wisp=x", replace: (u: string) => void nav.push(["replace", u]) };
	const ctx: Record<string, unknown> = { location, history: { state, replaceState: (...a: unknown[]) => void replaced.push(a) }, stop: () => void nav.push(["stop"]) };
	if (o.blocked) Object.defineProperty(ctx, "sessionStorage", { enumerable: true, get: () => { throw new DOMException("denied", "SecurityError"); } });
	else ctx.sessionStorage = store;
	ctx.window = ctx;
	runInNewContext(code, ctx);
	noSecretInStatics(() => runInContext("[RegExp.input, RegExp.lastMatch, RegExp.$1].join(' ')", ctx));
	return { ctx, replaced, storage, nav, state, take: ctx[SHARE_TAKE] as (() => string | null) | undefined };
}

test("android.html's first script", () => {
	const at = HTML.indexOf("<script");
	assert.ok(at > 0 && at < HTML.indexOf("<link"), "the first <script comes before the first <link");
	assert.equal(HTML.slice(at, at + 8), "<script>", "a classic inline script");
	assert.match(HTML, /<meta charset="UTF-8" \/>\s*<script>/, "the first element after <meta charset>");

	// A link: the hop. The secret is kept for the next load, this load stops (nothing else of the page runs) and the
	// same URL loads again without the fragment, so the browser's copies of the opening URL never hold it.
	const a = firstScript(`#get=${S}`, null);
	assert.deepEqual(a.replaced, [[a.state, "", "/v7/?wisp=x"]], "out of the address bar at once");
	assert.deepEqual(a.storage, [["setItem", SHARE_GET_KEY, S]], "kept, not removed");
	assert.deepEqual(a.nav, [["stop"], ["replace", "https://wasmdroid.dev/v7/?wisp=x"]], "stopped, then the URL without its fragment");
	assert.equal(SHARE_TAKE in a.ctx, false, "this load hands nothing over");
	assert.equal(Object.values(a.ctx).includes(S), false);

	// The load after the hop takes it from sessionStorage, removes it, and hops no more.
	const b = firstScript("", a.storage[0]![2]!);
	assert.deepEqual([b.replaced, b.nav], [[], []]);
	assert.equal(b.take?.(), S);
	assert.deepEqual(b.storage, [["getItem", SHARE_GET_KEY], ["removeItem", SHARE_GET_KEY]]);
	assert.equal(b.ctx[SHARE_TAKE], undefined);
	assert.equal(b.take!(), null);
	assert.equal(Object.values(b.ctx).includes(S), false);

	for (const [hash, stored] of [["#other", null], ["#get=x", "x"], [`#got=${S}`, null]] as const) {
		const c = firstScript(hash, stored);
		assert.deepEqual([c.replaced, c.nav], [[], []], hash);
		assert.equal(SHARE_TAKE in c.ctx, false, hash);
		assert.equal((c.ctx.location as { hash: string }).hash, hash);
		assert.deepEqual(c.storage, [["getItem", SHARE_GET_KEY], ["removeItem", SHARE_GET_KEY]], hash);
	}

	// Storage that refuses the write: no hop; the secret leaves the address bar and this load hands it over.
	for (const o of [{ throws: true }, { blocked: true }, { full: true }]) {
		const d = firstScript(`#get=${S}`, null, o);
		assert.deepEqual(d.nav, [], JSON.stringify(o));
		assert.deepEqual(d.replaced, [[d.state, "", "/v7/?wisp=x"]], JSON.stringify(o));
		assert.equal(Object.keys(d.ctx).includes(SHARE_TAKE), false);
		assert.equal(d.take?.(), S, JSON.stringify(o));
		assert.equal(Object.values(Object.getOwnPropertyDescriptors(d.ctx)).some((x) => x.value === S), false);
		if (!o.full) assert.equal(firstScript("", S, o).take, undefined, JSON.stringify(o));
	}
});

test("usedRooms: the room ids of links this browser opened, a day each; a store that refuses keeps none", () => {
	const kept = new Map<string, string>();
	const store = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
	let now = 1_800_000_000_000;
	const used = usedRooms(store, () => now);
	const a = "ab".repeat(16), b = "cd".repeat(16);
	assert.equal(used.has(a), false);
	used.add(a);
	now += USED_MS - 1;
	used.add(b);
	assert.deepEqual([used.has(a), used.has(b)], [true, true]);
	now += 1;
	assert.deepEqual([used.has(a), used.has(b)], [false, true], "a day later");
	used.add(b);
	assert.deepEqual(Object.keys(JSON.parse(kept.get(SHARE_USED_KEY)!)), [b], "old ones dropped at the next write");
	assert.ok(!kept.get(SHARE_USED_KEY)!.includes(S));
	for (const bad of ["[1]", "{nope", JSON.stringify({ [a]: "x", nothex: now, ["AB".repeat(16)]: now })]) {
		kept.set(SHARE_USED_KEY, bad);
		assert.equal(used.has(a) || used.has("AB".repeat(16)), false, bad);
	}
	const refusing = usedRooms({ getItem: () => { throw new Error("denied"); }, setItem: () => { throw new Error("denied"); } });
	refusing.add(a);
	assert.equal(refusing.has(a), false);
});
