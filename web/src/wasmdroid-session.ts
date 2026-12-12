// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The visitor's session with the site's Worker: the captcha's token is posted to /session, which answers with the
// cookie (`wd`, 12 hours) that the big files need (a local run posts the local token instead of the human check's: sessionTokens); and a request that meets an expired cookie renews it once and
// goes again.

import { LOCAL_SESSION_TOKEN } from "./wasmdroid.ts";
import { answerKind, type Answer } from "./wasmdroid-visit.ts";

/** POST /session with the Turnstile `token`: the Worker's answer read as answerKind reads it (ok: the cookie is set). */
export async function startSession(token: string, f: typeof fetch = fetch): Promise<Answer> {
	try {
		const r = await f("/session", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token }) });
		// Cloudflare's daily-limit page is told by its body (error 1027) when its status is not 429.
		const foreign = !r.ok && r.status !== 429 && r.headers.get("x-wasmdroid") !== "1";
		return answerKind(r, foreign ? await r.text().catch(() => "") : "");
	} catch (e) {
		return answerKind(e instanceof Error ? e : new Error(String(e)));
	}
}

/** The page's source of session tokens: a local run posts the local token every time and never makes the human check (`captcha` is not called). */
export function sessionTokens(local: boolean, captcha: () => { token(): Promise<string> }): { token(): Promise<string> } {
	if (local) return { token: async () => LOCAL_SESSION_TOKEN };
	return captcha();
}

/** A new session: `run` gives a fresh Turnstile token (it throws when the check cannot run). */
export async function renewSession(run: () => Promise<string>, f: typeof fetch = fetch): Promise<Answer> {
	return startSession(await run(), f);
}

/**
 * `url` fetched; the Worker's 403 (an expired or missing cookie) renews the session once (`renew`) and asks again
 * once, and a second 403 is the answer. An answer that is not the Worker's (no marker: the daily limit) is never
 * retried, nor one whose renewal was not ok.
 */
export async function fetchGated(url: URL, init: RequestInit, renew: () => Promise<Answer>, f: typeof fetch = fetch): Promise<Response> {
	const first = await f(url, init);
	if (first.status !== 403 || answerKind(first) !== "forbidden") return first;
	if ((await renew()) !== "ok") return first;
	return f(url, init);
}

/** The cookie lasts 12 hours (the Worker's Max-Age); the page renews it when under 30 minutes of it remain. */
const SESSION_LIFE_MS = 12 * 3600000, SESSION_MARGIN_MS = 30 * 60000;

/** How long a session lives and how long before its end it is renewed; ?renew=SECONDS shrinks both (a check with a short cookie). */
export function sessionTiming(renewSeconds?: number): { lifeMs: number; marginMs: number } {
	if (!(renewSeconds && renewSeconds > 0)) return { lifeMs: SESSION_LIFE_MS, marginMs: SESSION_MARGIN_MS };
	const renewMs = renewSeconds * 1000, lifeMs = renewMs * SESSION_LIFE_MS / (SESSION_LIFE_MS - SESSION_MARGIN_MS);
	return { lifeMs, marginMs: lifeMs - renewMs };
}

/** Whether a session that ends at `expiresAt` (wall clock, ms; 0: none yet) is within `marginMs` of its end at `now`. */
export const renewalDue = (expiresAt: number, now: number, marginMs: number): boolean => now >= expiresAt - marginMs;

/**
 * The answer to a refused image range (HttpBaseOptions.onRefused): a 403 renews the session and says whether to ask
 * again; a 429 is the daily limit, noted once through `resting`, and never asked again.
 */
export function refusalHandler(on: { renew: () => Promise<Answer>; resting: () => void }): (status: number) => Promise<boolean> {
	return async (status) => {
		if (status === 429) {
			on.resting();
			return false;
		}
		return status === 403 && (await on.renew()) === "ok";
	};
}
