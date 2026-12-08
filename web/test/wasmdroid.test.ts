// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the wasmdroid site's start rules (src/wasmdroid.ts) without a DOM: what a visit restores, whether
// whether Start is pressed by itself, the boot-fresh link, and which failed downloads get the daily-limit hint.
//
//   node --test web/test/wasmdroid.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { TURNSTILE_TEST_KEY, turnstileKeyFor } from "../scripts/turnstile.ts";
import { DAILY_LIMIT_HINT, DEFAULT_SET, SITE, TEST_SITE, freshHref, isWorkerRoute, limitHintFor, limitHintIn, phoneDoor, phoneRefused, siteStart } from "../src/wasmdroid.ts";

test("siteStart: no parameters restores the set and restores the 1080 set", () => {
	assert.deepEqual(siteStart(new URLSearchParams("")), { restore: "/lineage/v5/1080/set.json", auto: false });
});
test("siteStart: ?restore= wins, ?fresh=1 boots fresh, ?start=1 presses Start by itself", () => {
	assert.deepEqual(siteStart(new URLSearchParams("restore=/x/manifest.json")), { restore: "/x/manifest.json", auto: false });
	assert.deepEqual(siteStart(new URLSearchParams("fresh=1")), { restore: null, auto: false });
	assert.deepEqual(siteStart(new URLSearchParams("start=1&cpus=8")), { restore: "/lineage/v5/1080/set.json", auto: true });
});
test("freshHref: the boot-fresh link boots fresh on a site that restores by default", () => {
	const u = new URL(freshHref(new URL("https://wasmdroid.dev/?restore=/lineage/set.json&cpus=8")));
	assert.equal(u.searchParams.get("restore"), null);
	assert.equal(u.searchParams.get("fresh"), "1");
	assert.equal(u.searchParams.get("cpus"), "8");
	assert.equal(u.searchParams.get("start"), "1");
	assert.equal(siteStart(u.searchParams).auto, true);
	assert.deepEqual(siteStart(u.searchParams).restore, null);
});
test("limitHintFor: only the site's own Worker routes get the daily-limit hint", () => {
	const page = new URL("https://wasmdroid.dev/?cpus=8");
	assert.equal(limitHintFor("/lineage/dark/home.kwsnap.gz", page), DAILY_LIMIT_HINT);
	assert.equal(limitHintFor("https://wasmdroid.dev/files/distros/android.erofs", page), DAILY_LIMIT_HINT);
	assert.equal(limitHintFor("/_android/unkernel.wasm", page), null);
	assert.equal(limitHintFor("https://example.org/lineage/x", page), null);
});
test("limitHintIn: a failure text that names one of the Worker's routes gets the hint", () => {
	const page = new URL("https://wasmdroid.dev/");
	assert.equal(limitHintIn("the restore failed (/lineage/set.json: HTTP 429)", page), DAILY_LIMIT_HINT);
	assert.equal(limitHintIn("the manifest's snapshot /lineage/4/dark/snapshot.kwsnap.gz: HTTP 404", page), DAILY_LIMIT_HINT);
	assert.equal(limitHintIn("read /files/distros/android.erofs failed", page), DAILY_LIMIT_HINT);
	assert.equal(limitHintIn("/_android/unkernel.wasm: HTTP 429", page), null);
	assert.equal(limitHintIn("the kernel worker died", page), null);
});
test("SITE: the name, the contact and the source links", () => {
	assert.equal(SITE.name, "wasmdroid");
	assert.equal(SITE.contact, "contact@wasmdroid.dev");
	assert.equal(SITE.source[0].href, "https://github.com/Aditya1404Sal/wasmdroid");
	for (const l of SITE.source.slice(1)) assert.match(l.href, /^https:\/\/github\.com\/Aditya1404Sal\/unkernel\/tree\/wasmdroid\/v3/);
	assert.ok(SITE.source.every((l) => !l.href.includes("wasmdroid/v2")));
});
test("phoneRefused: an Android phone is let through and an iPhone or iPad is refused, unless the test site's door (phoneDoor) is open", () => {
	const android = "Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Mobile Safari/537.36";
	const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1";
	const ipad = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15";
	const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36";
	const luneos = "Mozilla/5.0 (X11; Linux aarch64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.8127.36 Safari/537.36";
	assert.equal(phoneRefused(true, android, false, 5), false);
	assert.equal(phoneRefused(true, iphone, false, 5), true);
	assert.equal(phoneRefused(true, ipad, false, 5), true); // iPadOS says Macintosh; its touch points give it away
	assert.equal(phoneRefused(true, iphone, true, 5), false);
	assert.equal(phoneRefused(false, mac, false, 0), false);
	assert.equal(phoneRefused(false, mac, true, 0), false);
	assert.equal(phoneRefused(true, luneos, false, 5), false); // a touch-only Linux phone is not iOS; the capability checks judge it
	assert.equal(phoneRefused(true, mac, false, 0), false); // a Macintosh user agent without touch points is a Mac
	assert.equal(TEST_SITE, false, "a build without KW_WASMDROID_TEST=1 is the live site");
});
test("phoneDoor: only the test site with ?iphone=1 lets an iPhone through", () => {
	assert.equal(phoneDoor(true, new URLSearchParams("iphone=1")), true);
	assert.equal(phoneDoor(true, new URLSearchParams("start=1&iphone=1")), true);
	assert.equal(phoneDoor(true, new URLSearchParams("")), false, "the test site refuses an iPhone before the download, as the live site does");
	assert.equal(phoneDoor(true, new URLSearchParams("iphone=0")), false);
	assert.equal(phoneDoor(false, new URLSearchParams("iphone=1")), false, "the live site has no door");
});
test("SITE: the licences page and the source of the Android image (guest/distro/android/pins.sh)", () => {
	assert.equal(SITE.licenses, "/licenses.md");
	assert.equal(SITE.lineage.source, "https://github.com/LineageOS");
	assert.equal(SITE.lineage.build, "https://github.com/jqssun/android-lineage-qemu/releases/tag/v2026.11.29");
});

test("DEFAULT_SET follows the resolution", () => {
	assert.equal(DEFAULT_SET["1080"], "/lineage/v5/1080/set.json");
	assert.equal(DEFAULT_SET["1440"], "/lineage/v5/1440/set.json");
	assert.deepEqual(siteStart(new URLSearchParams(""), "1440"), { restore: "/lineage/v5/1440/set.json", auto: false });
	assert.deepEqual(siteStart(new URLSearchParams("restore=/x/manifest.json"), "1440"), { restore: "/x/manifest.json", auto: false });
});
test("isWorkerRoute: the gated big files and snapshots, not the static kernel", () => {
	const page = new URL("https://wasmdroid.dev/");
	assert.equal(isWorkerRoute(new URL("/files/distros/android.erofs", page), page), true);
	assert.equal(isWorkerRoute(new URL("/lineage/1080/dark/x.gz", page), page), true);
	assert.equal(isWorkerRoute(new URL("/_android/unkernel.wasm", page), page), false);
	assert.equal(isWorkerRoute(new URL("https://example.org/files/x"), page), false);
});

test("turnstileKeyFor: a production android build needs KW_TURNSTILE_SITE_KEY, and not Cloudflare's test key unless KW_TURNSTILE_TEST=1", () => {
	assert.equal(turnstileKeyFor({}, true), TURNSTILE_TEST_KEY);
	assert.equal(turnstileKeyFor({ KW_TURNSTILE_SITE_KEY: "0x4AAAA" }, true), "0x4AAAA");
	assert.equal(turnstileKeyFor({}, false, false), TURNSTILE_TEST_KEY);   // a build without the android page has no use for it
	assert.throws(() => turnstileKeyFor({}, false), /KW_TURNSTILE_SITE_KEY is not set/);
	assert.throws(() => turnstileKeyFor({ KW_TURNSTILE_SITE_KEY: TURNSTILE_TEST_KEY }, false), /Cloudflare's test key.*KW_TURNSTILE_TEST=1/);
	assert.equal(turnstileKeyFor({ KW_TURNSTILE_SITE_KEY: TURNSTILE_TEST_KEY, KW_TURNSTILE_TEST: "1" }, false), TURNSTILE_TEST_KEY);
	assert.equal(turnstileKeyFor({ KW_TURNSTILE_TEST: "1" }, false), TURNSTILE_TEST_KEY);
	assert.equal(turnstileKeyFor({ KW_TURNSTILE_SITE_KEY: "0x4AAAA" }, false), "0x4AAAA");
	assert.throws(() => turnstileKeyFor({ KW_TURNSTILE_SITE_KEY: "  " }, false), /KW_TURNSTILE_SITE_KEY is not set/);
});
