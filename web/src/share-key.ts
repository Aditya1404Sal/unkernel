// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// A share link's secret and what both phones derive from it: 16 random bytes in the link's fragment (`#get=`, which no
// request carries), then by HKDF-SHA-256 the room id, the MAC key (the hellos' fingerprints, the commitment, each SDP)
// and the check words' key. android.html's first script takes the secret out of the address bar and hands it over once
// (takeShareSecret); it is never a global value, and in sessionStorage only across the page's own reload.

import { CHECK_WORDS } from "./share-words.ts";

/** The sessionStorage key that carries the secret across the page's own reload, and nothing else (keepForReload). */
export const SHARE_GET_KEY = "wasmdroid.share-get";
/** The function android.html's first script defines when the page has a secret: it returns it once and deletes itself. */
export const SHARE_TAKE = "__wasmdroidTakeShare";
/** A link secret: 16 bytes in base64url without padding. */
export const SECRET_RE = /^[A-Za-z0-9_-]{22}$/;
/** A certificate's SHA-256 fingerprint as SDP writes it (after normFp). */
export const FP_RE = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/;
const GET_RE = /^#get=([A-Za-z0-9_-]{22})$/;
const MAC_RE = /^[A-Za-z0-9_-]{43}$/;

/** shareKeys' result: the room id (32 lower-case hex digits) and two HMAC-SHA-256 keys no script can read. */
export type ShareKeys = { room: string; mac: CryptoKey; words: CryptoKey };
export type ShareSide = "send" | "get";
export type SdpKind = "offer" | "answer";

const enc = new TextEncoder();

/** `v`, after an empty match: RegExp's legacy statics ($1, lastMatch, input) then keep no secret a match just saw. */
function forget<T>(v: T): T {
	/^/.exec("");
	return v;
}

const isSecret = (v: unknown): v is string => forget(typeof v === "string" && SECRET_RE.test(v));
const hexOf = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

// base64url without padding, by string replaces only (a regular expression would leave the secret in RegExp's statics).
function b64url(b: Uint8Array): string {
	return btoa(String.fromCharCode(...b)).slice(0, Math.ceil((b.length * 4) / 3)).replaceAll("+", "-").replaceAll("/", "_");
}
function unb64url(s: string): Uint8Array<ArrayBuffer> {
	return Uint8Array.from(atob(s.replaceAll("-", "+").replaceAll("_", "/") + "==".slice(0, (4 - (s.length % 4)) % 4)), (c) => c.charCodeAt(0));
}

/** A new link secret: 16 random bytes (`rand` fills them), base64url without padding. */
export function newSecret(rand: (b: Uint8Array<ArrayBuffer>) => unknown = (b) => crypto.getRandomValues(b)): string {
	const b = new Uint8Array(16);
	rand(b);
	return b64url(b);
}

/** The link that gets a share: the page at `origin` + `base` with the secret in its fragment. */
export function shareLink(origin: string, base: string, secret: string): string {
	return `${origin}${base}#get=${secret}`;
}

/** The secret of a fragment that is `#get=` and a secret and nothing else, else null. */
export function secretOf(hash: string): string | null {
	return forget(GET_RE.exec(hash)?.[1] ?? null);
}

/** The secret android.html's first script kept (`g[SHARE_TAKE]()`, once), or null: no function, no secret, a throw. */
export function takeShareSecret(g: object): string | null {
	try {
		const take = (g as Record<string, unknown>)[SHARE_TAKE];
		const s: unknown = typeof take === "function" ? take() : null;
		return isSecret(s) ? s : null;
	} catch {
		return null;
	}
}

/**
 * Keeps the secret for the next load's first script, which reads and removes it: only on the line right before the
 * page's own `location.reload()`. Never throws (a refused write loses the share, not the reload).
 */
export function keepForReload(store: Pick<Storage, "setItem">, secret: string): void {
	try {
		store.setItem(SHARE_GET_KEY, secret);
	} catch {}
}

const hkdf = (info: string): HkdfParams => ({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(0), info: enc.encode(info) });

/**
 * HKDF-SHA-256 over the secret's 16 bytes, salt empty: `wasmdroid share room 1` gives the room id (16 bytes as hex),
 * `wasmdroid share mac 1` and `wasmdroid share words 1` the two HMAC keys (32 bytes each, not extractable).
 */
export async function shareKeys(secret: string): Promise<ShareKeys> {
	if (!isSecret(secret)) throw new TypeError("a share secret is 22 base64url characters");
	const base = await crypto.subtle.importKey("raw", unb64url(secret), "HKDF", false, ["deriveBits", "deriveKey"]);
	const hmacKey = (info: string, uses: KeyUsage[]) => crypto.subtle.deriveKey(hkdf(info), base, { name: "HMAC", hash: "SHA-256", length: 256 }, false, uses);
	const room = hexOf(new Uint8Array(await crypto.subtle.deriveBits(hkdf("wasmdroid share room 1"), base, 128)));
	return { room, mac: await hmacKey("wasmdroid share mac 1", ["sign", "verify"]), words: await hmacKey("wasmdroid share words 1", ["sign"]) };
}

async function sign(key: CryptoKey, text: string): Promise<string> {
	return b64url(new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(text))));
}

async function verify(key: CryptoKey, text: string, mac: unknown): Promise<boolean> {
	if (typeof mac !== "string" || !MAC_RE.test(mac)) return false;
	return crypto.subtle.verify("HMAC", key, unb64url(mac), enc.encode(text));
}

/** The hello's MAC of a side's fingerprint: `${side}\n${fp}`, base64url. */
export function fpMac(k: ShareKeys, side: ShareSide, fp: string): Promise<string> {
	return sign(k.mac, `${side}\n${fp}`);
}

/** Whether `mac` is fpMac's for this side and fingerprint (crypto.subtle.verify; false for a mac that is not base64url). */
export function fpMacOk(k: ShareKeys, side: ShareSide, fp: string, mac: string): Promise<boolean> {
	return verify(k.mac, `${side}\n${fp}`, mac);
}

/** The commitment to a fingerprint: the MAC of `commit\n${fp}`, base64url. */
export function commitOf(k: ShareKeys, fp: string): Promise<string> {
	return sign(k.mac, `commit\n${fp}`);
}

/** An SDP's MAC: `sdp\n${kind}\n${sdp}`, the whole text as sent, base64url. */
export function sdpMac(k: ShareKeys, kind: SdpKind, sdp: string): Promise<string> {
	return sign(k.mac, `sdp\n${kind}\n${sdp}`);
}

/** Whether `mac` is sdpMac's for this kind and text (crypto.subtle.verify; false for a mac that is not base64url). */
export function sdpMacOk(k: ShareKeys, kind: SdpKind, sdp: string, mac: string): Promise<boolean> {
	return verify(k.mac, `sdp\n${kind}\n${sdp}`, mac);
}

/** The two check words both phones show: CHECK_WORDS at bytes 0 and 1 of the words key's HMAC of `${sendFp}\n${getFp}`. */
export async function checkWords(k: ShareKeys, sendFp: string, getFp: string): Promise<[string, string]> {
	const h = new Uint8Array(await crypto.subtle.sign("HMAC", k.words, enc.encode(`${sendFp}\n${getFp}`)));
	return [CHECK_WORDS[h[0]!]!, CHECK_WORDS[h[1]!]!];
}

/** A fingerprint as FP_RE and the MACs take it: trimmed, upper case. */
export function normFp(fp: string): string {
	return fp.trim().toUpperCase();
}
