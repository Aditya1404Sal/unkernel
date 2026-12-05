// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the wasmdroid site's start rules (src/wasmdroid.ts) without a DOM: what a visit restores, whether
// the start card shows, the boot-fresh link, and which failed downloads get the daily-limit hint.
//
//   node --test web/test/wasmdroid.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { DAILY_LIMIT_HINT, SITE, freshHref, limitHintFor, limitHintIn, siteStart } from "../src/wasmdroid.ts";

test("siteStart: no parameters restores the set and shows the card", () => {
	assert.deepEqual(siteStart(new URLSearchParams("")), { restore: "/lineage/set.json", card: true });
});
test("siteStart: ?restore= wins, ?fresh=1 boots fresh, ?start=1 skips the card", () => {
	assert.deepEqual(siteStart(new URLSearchParams("restore=/x/manifest.json")), { restore: "/x/manifest.json", card: true });
	assert.deepEqual(siteStart(new URLSearchParams("fresh=1")), { restore: null, card: true });
	assert.deepEqual(siteStart(new URLSearchParams("start=1&cpus=8")), { restore: "/lineage/set.json", card: false });
});
test("freshHref: the boot-fresh link boots fresh on a site that restores by default", () => {
	const u = new URL(freshHref(new URL("https://wasmdroid.dev/?restore=/lineage/set.json&cpus=8")));
	assert.equal(u.searchParams.get("restore"), null);
	assert.equal(u.searchParams.get("fresh"), "1");
	assert.equal(u.searchParams.get("cpus"), "8");
	assert.equal(u.searchParams.get("start"), "1");
	assert.equal(siteStart(u.searchParams).card, false);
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
	for (const l of SITE.source) assert.match(l.href, /^https:\/\/github\.com\/Aditya1404Sal\/unkernel\/tree\/wasmdroid\/v1/);
});
