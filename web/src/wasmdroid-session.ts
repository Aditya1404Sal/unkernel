// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The visitor's session with the site's Worker: the captcha's token is posted to /session, which answers with the
// cookie (`wd`, 12 hours) that the big files need; and a request that meets an expired cookie renews it once and
// goes again.

import { answerKind, type Answer } from "./wasmdroid-visit.ts";

/** POST /session with the Turnstile `token`: the Worker's answer read as answerKind reads it (ok: the cookie is set). */
export async function startSession(token: string, f: typeof fetch = fetch): Promise<Answer> {
	try {
		return answerKind(await f("/session", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token }) }));
	} catch (e) {
		return answerKind(e instanceof Error ? e : new Error(String(e)));
	}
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
