// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// A share link's secret and what both phones derive from it: 16 random bytes in the link's fragment (`#get=`, which no
// request carries), then by HKDF-SHA-256 the room id, the MAC key (the hellos' fingerprints, the commitment, each SDP,
// an answer bound to its offer) and the check words' key. android.html's first script takes the secret out of the
// address bar and hands it over once (takeShareSecret); it is never a global value, and in sessionStorage only across
// the page's own reload. A receiving browser keeps the room ids (never the secrets) of links it opened for a day.
// An AI link derives its keys the same way under its own names (LINK_NAMES).

import type { AndroidVersion } from "./android-versions.ts";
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

/** The link that gets a share: the page at `origin` + `base` on the phone's Android version, with the secret in its fragment. */
export function shareLink(origin: string, base: string, secret: string, android: AndroidVersion): string {
	return `${origin}${base}?android=${android}#get=${secret}`;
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

/** The HKDF infos of the room id, the MAC key and the words key. */
export interface KeyNames { room: string; mac: string; words: string }
/** A share's names, and an AI link's: one secret gives each its own keys, so the two never meet. */
export const SHARE_NAMES: KeyNames = Object.freeze({ room: "wasmdroid share room 1", mac: "wasmdroid share mac 1", words: "wasmdroid share words 1" });
export const LINK_NAMES: KeyNames = Object.freeze({ room: "wasmdroid ai room 1", mac: "wasmdroid ai mac 1", words: "wasmdroid ai words 1" });

/**
 * HKDF-SHA-256 over the secret's 16 bytes, salt empty: `names.room` gives the room id (16 bytes as hex), `names.mac` and
 * `names.words` the two HMAC keys (32 bytes each, not extractable).
 */
export async function shareKeys(secret: string, names: KeyNames = SHARE_NAMES): Promise<ShareKeys> {
	if (!isSecret(secret)) throw new TypeError("a share secret is 22 base64url characters");
	const base = await crypto.subtle.importKey("raw", unb64url(secret), "HKDF", false, ["deriveBits", "deriveKey"]);
	const hmacKey = (info: string, uses: KeyUsage[]) => crypto.subtle.deriveKey(hkdf(info), base, { name: "HMAC", hash: "SHA-256", length: 256 }, false, uses);
	const room = hexOf(new Uint8Array(await crypto.subtle.deriveBits(hkdf(names.room), base, 128)));
	return { room, mac: await hmacKey(names.mac, ["sign", "verify"]), words: await hmacKey(names.words, ["sign"]) };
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

/** An AI link agent's hello: its fingerprint and its client's name under one MAC, `${side}\n${fp}\n${who}`, base64url. */
export function helloMac(k: ShareKeys, side: ShareSide, fp: string, who: string): Promise<string> {
	return sign(k.mac, `${side}\n${fp}\n${who}`);
}

/** Whether `mac` is helloMac's for this side, fingerprint and name (false for a mac that is not base64url). */
export function helloMacOk(k: ShareKeys, side: ShareSide, fp: string, who: string, mac: string): Promise<boolean> {
	return verify(k.mac, `${side}\n${fp}\n${who}`, mac);
}

/** The commitment to a fingerprint: the MAC of `commit\n${fp}`, base64url. */
export function commitOf(k: ShareKeys, fp: string): Promise<string> {
	return sign(k.mac, `commit\n${fp}`);
}

/** What an SDP's MAC covers: `sdp\n${kind}\n${sdp}`; an answer's also names the offer it answers by its SHA-256 (base64url). */
async function sdpText(kind: SdpKind, sdp: string, offer?: string): Promise<string> {
	if (kind === "offer") return `sdp\noffer\n${sdp}`;
	if (offer === undefined) throw new TypeError("an answer's MAC names the offer it answers");
	return `sdp\nanswer\n${b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(offer))))}\n${sdp}`;
}

/** An SDP's MAC (sdpText's, the whole text as sent; an answer's `offer`: the offer's text), base64url. */
export async function sdpMac(k: ShareKeys, kind: SdpKind, sdp: string, offer?: string): Promise<string> {
	return sign(k.mac, await sdpText(kind, sdp, offer));
}

/** Whether `mac` is sdpMac's for this kind, text and (an answer's) offer (crypto.subtle.verify; false for a mac that is not base64url). */
export async function sdpMacOk(k: ShareKeys, kind: SdpKind, sdp: string, mac: string, offer?: string): Promise<boolean> {
	return verify(k.mac, await sdpText(kind, sdp, offer), mac);
}

/** The localStorage key of the room ids of links this browser's receives opened, with when (usedRooms). */
export const SHARE_USED_KEY = "wasmdroid.share-used";
/** A link stays used this long in the browser that opened it. */
export const USED_MS = 86400000;
const ROOM_RE = /^[0-9a-f]{32}$/;

/**
 * A link works once: the room ids (never the secrets) of links this browser's receives opened, each kept USED_MS in
 * `store` (localStorage). A store that refuses a read or a write keeps none.
 */
export function usedRooms(store: Pick<Storage, "getItem" | "setItem">, now: () => number = Date.now) {
	const read = (): Record<string, number> => {
		const out: Record<string, number> = {};
		try {
			const v: unknown = JSON.parse(store.getItem(SHARE_USED_KEY) ?? "{}");
			if (v === null || typeof v !== "object" || Array.isArray(v)) return out;
			for (const [room, at] of Object.entries(v)) if (ROOM_RE.test(room) && typeof at === "number" && now() - at < USED_MS) out[room] = at;
		} catch {}
		return out;
	};
	return {
		has: (room: string) => Object.hasOwn(read(), room),
		add(room: string) {
			const all = read();
			all[room] = now();
			try {
				store.setItem(SHARE_USED_KEY, JSON.stringify(all));
			} catch {}
		},
	};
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
