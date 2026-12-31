// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the wasmdroid site's start rules (src/wasmdroid.ts) without a DOM: what a visit restores, whether
// whether Start is pressed by itself, the boot-fresh link, and which failed downloads get the daily-limit hint.
//
//   node --test web/test/wasmdroid.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { TURNSTILE_TEST_KEY, turnstileKeyFor } from "../scripts/turnstile.ts";
import { readFileSync } from "node:fs";
import { localBuildFor, localMemoryFor } from "../scripts/local-build.ts";
import { defaultRestore } from "../src/wasmdroid-visit.ts";
import { DAILY_LIMIT_HINT, LOCAL_RUN, LOCAL_SESSION_TOKEN, localRelayHost, PAGE_BASE, SITE, TEST_SITE, copyLink, freshHref, inAppBrowser, isWorkerRoute, limitHintFor, limitHintIn, phoneDoor, phoneRefused, siteStart, visitMemory } from "../src/wasmdroid.ts";

test("only a local build can set a default guest memory", () => {
	assert.equal(localMemoryFor({}, true), undefined);
	assert.equal(localMemoryFor({}, false), undefined);
	for (const mib of ["2048", "3072", "4096"]) {
		assert.equal(localMemoryFor({ KW_WASMDROID_MEMORY_MIB: mib }, true), Number(mib));
		assert.throws(() => localMemoryFor({ KW_WASMDROID_MEMORY_MIB: mib }, false), /KW_WASMDROID_LOCAL/);
	}
	for (const mib of ["", "1024", "4096.0", "8192"]) {
		assert.throws(() => localMemoryFor({ KW_WASMDROID_MEMORY_MIB: mib }, true), /2048, 3072 or 4096/);
	}
});
test("a local visit can override the build default, and rejects ambiguous or unsupported sizes", () => {
	assert.equal(visitMemory(new URLSearchParams(), true), 2048);
	assert.equal(visitMemory(new URLSearchParams(), true, 4096), 4096);
	assert.equal(visitMemory(new URLSearchParams("memory=2048"), true, 4096), 2048);
	assert.equal(visitMemory(new URLSearchParams("memory=4096"), true), 4096);
	for (const q of ["memory=", "memory=4096MiB", "memory=8192", "memory=2048&memory=4096"]) {
		assert.equal(visitMemory(new URLSearchParams(q), true), null);
		assert.equal(visitMemory(new URLSearchParams(q), false), 2048);
	}
});
test("3072 MiB overrides the build default and skips bundled sets only on local pages", () => {
	const q = new URLSearchParams("memory=3072&start=1");
	assert.equal(visitMemory(q, true, 4096), 3072);
	assert.equal(visitMemory(q, false), 2048);
	assert.deepEqual(siteStart(q, "1080", "17", 4, "full", true), { restore: null, auto: true });
	assert.equal(siteStart(q, "1080", "17", 4, "full", false).restore, defaultRestore("17", "1080", 4));
});
test("only a larger local phone skips the bundled snapshot, preserving Start and explicit restore links", () => {
	const q = new URLSearchParams("memory=4096&start=1");
	assert.equal(siteStart(q, "480", "17", 4, "lite", true).restore, defaultRestore("17", "480", 4, "lite"));
	assert.deepEqual(siteStart(q, "1080", "17", 4, "full", true), { restore: null, auto: true });
	assert.equal(siteStart(q, "1080", "17", 4, "full", false).restore, defaultRestore("17", "1080", 4));
	q.set("restore", "/large/manifest.json");
	assert.equal(siteStart(q, "1080", "17", 4, "full", true).restore, "/large/manifest.json");
	q.delete("restore");
	q.set("memory", "2048");
	assert.equal(siteStart(q, "1080", "17", 4, "full", true).restore, defaultRestore("17", "1080", 4));
});

test("siteStart: no parameters restores 17's 1080 set", () => {
	assert.deepEqual(siteStart(new URLSearchParams(""), "1080", "17", 4), { restore: "/lineage/v12/17/1080/set.json", auto: false });
});
test("siteStart: ?restore= wins, ?fresh=1 boots fresh, ?start=1 presses Start by itself", () => {
	assert.deepEqual(siteStart(new URLSearchParams("restore=/x/manifest.json"), "1080", "17", 4), { restore: "/x/manifest.json", auto: false });
	assert.deepEqual(siteStart(new URLSearchParams("fresh=1"), "1080", "17", 4), { restore: null, auto: false });
	assert.deepEqual(siteStart(new URLSearchParams("start=1&cpus=8"), "1080", "17", 8), { restore: "/lineage/v12/17/1080/set.json", auto: true });
});
test("freshHref: the boot-fresh link boots fresh on a site that restores by default", () => {
	const u = new URL(freshHref(new URL("https://wasmdroid.dev/?restore=/lineage/set.json&cpus=8")));
	assert.equal(u.searchParams.get("restore"), null);
	assert.equal(u.searchParams.get("fresh"), "1");
	assert.equal(u.searchParams.get("cpus"), "8");
	assert.equal(u.searchParams.get("start"), "1");
	assert.equal(siteStart(u.searchParams, "1080", "17", 8).auto, true);
	assert.deepEqual(siteStart(u.searchParams, "1080", "17", 8).restore, null);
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
	assert.equal(SITE.source[1].href, SITE.relaySource);
	assert.equal(SITE.relaySource, "https://github.com/Aditya1404Sal/wasmdroid/tree/main/relay");
	assert.ok(SITE.source.every((l) => !l.href.includes("wasmdroid/v2")));
});
test("the Android port's links, on the page and in legal.html, name the fork's branch wasmdroid/main", () => {
	const tree = "https://github.com/Aditya1404Sal/unkernel/tree/wasmdroid/main";
	const hrefs = [tree, `${tree}/guest/distro/android`];
	assert.deepEqual(SITE.source.slice(2).map((l) => l.href), hrefs);
	const legal = readFileSync(new URL("../public/legal.html", import.meta.url), "utf8");
	assert.deepEqual([...legal.matchAll(/href="([^"]*\/unkernel\/tree\/[^"]*)"/g)].map((m) => m[1]), hrefs);
	for (const f of ["../src/wasmdroid.ts", "../public/legal.html"]) assert.ok(!readFileSync(new URL(f, import.meta.url), "utf8").includes("wasmdroid/v3"), f);
});
test("phoneRefused: only a real iPhone or iPad is refused, unless the test site's door (phoneDoor) is open", () => {
	const android = "Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Mobile Safari/537.36";
	const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1";
	const ipad = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15";
	const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36";
	// A touch-only Linux device: no "Android", no "Macintosh" either, just a coarse pointer (issue #3).
	const linuxTouch = "Mozilla/5.0 (X11; Linux aarch64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.8127.36 Safari/537.36";
	assert.equal(phoneRefused(android, 5, false), false);
	assert.equal(phoneRefused(iphone, 5, false), true);
	assert.equal(phoneRefused(ipad, 5, false), true); // iPadOS says Macintosh; its touch points tell it apart from a desktop Mac
	assert.equal(phoneRefused(ipad, 1, false), false, "a single touch point is not enough to call it an iPad");
	assert.equal(phoneRefused(iphone, 5, true), false);
	assert.equal(phoneRefused(mac, 0, false), false);
	assert.equal(phoneRefused(mac, 0, true), false);
	assert.equal(phoneRefused(linuxTouch, 5, false), false, "a touch-only Linux device is not iOS and should not get the iPhone/iPad card");
	assert.equal(TEST_SITE, false, "a build without KW_WASMDROID_TEST=1 is the live site");
});
test("phoneDoor: only the test site with ?iphone=1 lets an iPhone or iPad through", () => {
	assert.equal(phoneDoor(true, new URLSearchParams("iphone=1")), true);
	assert.equal(phoneDoor(true, new URLSearchParams("start=1&iphone=1")), true);
	assert.equal(phoneDoor(true, new URLSearchParams("")), false, "the test site refuses an iPhone before the download, as the live site does");
	assert.equal(phoneDoor(true, new URLSearchParams("iphone=0")), false);
	assert.equal(phoneDoor(false, new URLSearchParams("iphone=1")), false, "the live site has no door");
});
test("SITE: the licences page and the source of the Android image (guest/distro/android/versions/17/version.sh)", () => {
	// The release's own licences page: a build for /v7/ links /v7/licenses.md, from / as from /v7/.
	assert.equal(PAGE_BASE, "/", "a build without KW_BASE (and the tests) is at the site's root");
	assert.equal(SITE.licenses, "/licenses.md");
	assert.equal(SITE.lineage.source, "https://github.com/LineageOS");
	assert.equal(SITE.lineage.build, "https://github.com/jqssun/android-lineage-qemu/releases/tag/v2026.11.29");
});

test("defaultRestore follows the resolution", () => {
	assert.equal(defaultRestore("17", "1080", 4), "/lineage/v12/17/1080/set.json");
	assert.equal(defaultRestore("17", "1440", 4), "/lineage/v12/17/1440/set.json");
	assert.deepEqual(siteStart(new URLSearchParams(""), "1440", "17", 4), { restore: "/lineage/v12/17/1440/set.json", auto: false });
	assert.deepEqual(siteStart(new URLSearchParams("restore=/x/manifest.json"), "1440", "17", 4), { restore: "/x/manifest.json", auto: false });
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

test("copyLink: true once the clipboard has the link; false without a clipboard or when it refuses, so the page shows the link", async () => {
	const href = "https://wasmdroid.dev/";
	const wrote: string[] = [];
	assert.equal(await copyLink(href, { writeText: async (t) => { wrote.push(t); } }), true);
	assert.deepEqual(wrote, [href]);
	assert.equal(await copyLink(href, undefined), false, "no navigator.clipboard (an in-app browser, plain http)");
	assert.equal(await copyLink(href, { writeText: () => Promise.reject(new DOMException("Write permission denied.", "NotAllowedError")) }), false);
	assert.equal(await copyLink(href, { writeText: () => { throw new TypeError("not a function"); } }), false, "a clipboard that throws at once");
});
test("inAppBrowser: an app's built-in browser (Android WebView, Instagram, X) is told apart from a real browser", () => {
	const x = "Mozilla/5.0 (Linux; Android 12; CPH2127 Build/RKQ1.211119.001; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/158.0.8127.92 Mobile Safari/537.36 TwitterAndroid/12.48.1-prod.01 (312481001-r-01) CPH2127/12 (OPPO;CPH2127;OPPO;CPH2127T2;0;;1;2015)";
	const ig = "Mozilla/5.0 (Linux; Android 16; V2437 Build/BP2A.250605.031.A3_V000L1; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/159.0.8154.74 Mobile Safari/537.36 Instagram 458.0.0.48.163 Android (36/16; 440dpi; 1080x2408; vivo; V2437; V2437; mt6878; en_US; 1132946455; IABMV/1)";
	assert.equal(inAppBrowser(x), true);
	assert.equal(inAppBrowser(ig), true);
	for (const ua of ["FBAN/FB4A;FBAV/450.0", "Mozilla/5.0 Safari Line/14.0", "Mozilla/5.0 Snapchat/12", "Mozilla/5.0 LinkedInApp"]) assert.equal(inAppBrowser(ua), true, ua);
	assert.equal(inAppBrowser("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36"), false);
	assert.equal(inAppBrowser("Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Mobile Safari/537.36"), false);
	assert.equal(inAppBrowser("Mozilla/5.0 (Android 14; Mobile; rv:130.0) Gecko/130.0 Firefox/130.0"), false);
	assert.equal(inAppBrowser("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36 Edg/158.0.0.0"), false);
	assert.equal(inAppBrowser("Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36"), false);
});

test("localBuildFor: KW_WASMDROID_LOCAL=1 needs a relay on this computer, and is not the test site", () => {
	assert.equal(localBuildFor({}), false);
	assert.equal(localBuildFor({ KW_WASMDROID_LOCAL: "0", KW_WISP: "wss://wasmdroid.dev/wisp/" }), false);
	for (const w of ["ws://127.0.0.1:8497/wisp/", "ws://localhost:8497/wisp/", "/wisp/"]) assert.equal(localBuildFor({ KW_WASMDROID_LOCAL: "1", KW_WISP: w }), true, w);
	for (const w of [undefined, "", "wss://wasmdroid.dev/wisp/", "ws://192.168.1.5:8497/wisp/", "ws://127.0.0.1:8497/wisp/,wss://wasmdroid.dev/wisp/", "//wasmdroid.dev/wisp/", "//[", "/\\evil.example/wisp/", "/\t/evil.example/wisp/"])
		assert.throws(() => localBuildFor({ KW_WASMDROID_LOCAL: "1", KW_WISP: w }), /KW_WISP/, String(w));
	assert.throws(() => localBuildFor({ KW_WASMDROID_LOCAL: "1", KW_WISP: "/wisp/", KW_WASMDROID_TEST: "1" }), /KW_WASMDROID_TEST/);
	for (const v of ["true", "yes", "1 ", ""]) assert.throws(() => localBuildFor({ KW_WASMDROID_LOCAL: v, KW_WISP: "/wisp/" }), /KW_WASMDROID_LOCAL/, JSON.stringify(v));
});
test("a local build needs no human-check site key", () => {
	assert.equal(turnstileKeyFor({}, false, true, true), TURNSTILE_TEST_KEY);
	assert.equal(turnstileKeyFor({ KW_TURNSTILE_SITE_KEY: "0x4AAAA" }, false, true, true), "0x4AAAA");
	assert.throws(() => turnstileKeyFor({}, false, true, false), /KW_TURNSTILE_SITE_KEY is not set/);
});
test("vite.config.ts guards the build with localBuildFor and defines __KW_WASMDROID_LOCAL__ from it", () => {
	const config = readFileSync(new URL("../vite.config.ts", import.meta.url), "utf8");
	assert.match(config, /const wasmdroidLocal = localBuildFor\(process\.env\)/);
	assert.match(config, /__KW_WASMDROID_LOCAL__: JSON\.stringify\(wasmdroidLocal\)/);
	assert.match(config, /turnstileKeyFor\(process\.env, command === "serve", android, wasmdroidLocal\)/);
});
test("LOCAL_RUN: a build without KW_WASMDROID_LOCAL=1 is not a local run", () => assert.equal(LOCAL_RUN, false));
test("LOCAL_SESSION_TOKEN is the test key's token, which the local server accepts", () => assert.equal(LOCAL_SESSION_TOKEN, "XXXX.DUMMY.TOKEN.XXXX"));
test("a local run gets no daily-limit hint", () => {
	const page = new URL("https://wasmdroid.dev/");
	const text = "GET /lineage/v6/1080/home.kwsnap.gz answered 429";
	assert.equal(limitHintFor("/files/distros/android.erofs", page, true), null);
	assert.equal(limitHintIn(text, page, true), null);
	assert.equal(limitHintIn(text, page, false), DAILY_LIMIT_HINT);
});
test("localRelayHost: the host of the build's first relay; a relative one is on the page's host", () => {
	assert.equal(localRelayHost(["ws://127.0.0.1:8497/wisp/"], "127.0.0.1:8497"), "127.0.0.1:8497");
	assert.equal(localRelayHost(["/wisp/"], "127.0.0.1:9000"), "127.0.0.1:9000");
	assert.equal(localRelayHost([], "127.0.0.1:9000"), "127.0.0.1:9000");
});
