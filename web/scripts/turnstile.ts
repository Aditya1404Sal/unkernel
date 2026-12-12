// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The Turnstile site key a build of the android page holds (vite.config.ts define __KW_TURNSTILE__): KW_TURNSTILE_SITE_KEY.
// Cloudflare's always-passing test key is for the dev server and local runs; a production build refuses it, and
// refuses to go without a key, unless KW_TURNSTILE_TEST=1 says the test key is meant.

/** Cloudflare's always-passing site key (its matching secret accepts any token). */
export const TURNSTILE_TEST_KEY = "1x00000000000000000000AA";

/** The key for a build: `dev` (the dev server), a build without the android page (`android` false) and a local run (`local`, which never loads the human check) take the test key by default. */
export function turnstileKeyFor(env: Record<string, string | undefined>, dev: boolean, android = true, local = false): string {
	const given = env.KW_TURNSTILE_SITE_KEY?.trim();
	const testOk = env.KW_TURNSTILE_TEST === "1";
	if (dev || !android || local) return given || TURNSTILE_TEST_KEY;
	if (!given) {
		if (testOk) return TURNSTILE_TEST_KEY;
		throw new Error("KW_TURNSTILE_SITE_KEY is not set: a production build of the android page needs its Turnstile site key (KW_TURNSTILE_TEST=1 builds with Cloudflare's test key, for a local site)");
	}
	if (given === TURNSTILE_TEST_KEY && !testOk) throw new Error("KW_TURNSTILE_SITE_KEY is Cloudflare's test key, which lets every request through: use the real key, or set KW_TURNSTILE_TEST=1 for a local site");
	return given;
}
