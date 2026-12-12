// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for a share link's keys (src/share-key.ts) and check words (src/share-words.ts): the secret and its link,
// the room id, the MACs and the check words against node:crypto's HKDF and HMAC, the hand-over of the secret, and
// android.html's first script run on a fake page. RegExp's legacy statics must not keep the secret either.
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
	FP_RE, SECRET_RE, SHARE_GET_KEY, SHARE_TAKE, SHARE_USED_KEY, USED_MS, checkWords, commitOf, fpMac, fpMacOk, keepForReload, newSecret, normFp,
	sdpMac, sdpMacOk, secretOf, shareKeys, shareLink, takeShareSecret, usedRooms,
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
