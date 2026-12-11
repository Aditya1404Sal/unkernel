// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The page's side of the local relay script: the link the relay prints is one the page's ?wisp= rule takes, and the
// guide's commands and links name the scripts. The scripts and the program they run live in the wasmdroid repo's
// relay/ (the site serves them at /relay.sh, /relay.ps1 and /relay/); its relay/scripts.test.mjs checks them against
// RELAY_SCRIPT_SAYS and relayCommand here.
//
//   node --test web/test/wasmdroid-relay-script.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { OURS, relayFor } from "../src/wasmdroid-relay.ts";
import { RELAY_LOCAL, RELAY_SCRIPT_SAYS, relayCommand, relayLink, relayScriptUrl } from "../src/wasmdroid-text.ts";
import { wispServersFor } from "../src/wasmdroid-wisp.ts";

const RUN_SH = "curl -fsSL https://wasmdroid.dev/relay.sh | sh";
const RUN_PS1 = "irm https://wasmdroid.dev/relay.ps1 | iex";

test("the link the relay prints is one the page's ?wisp= rule takes, as the person's own relay for that visit", () => {
	const link = RELAY_SCRIPT_SAYS[1]!.replace(/^Open this link to use it: /, "");
	const u = new URL(link);
	assert.equal(u.origin, "https://wasmdroid.dev");
	const param = u.searchParams.get("wisp");
	assert.equal(param, RELAY_LOCAL);
	const builtIn = ["wss://wasmdroid.dev/wisp/"];
	assert.deepEqual(wispServersFor(param, builtIn, "wasmdroid.dev", false), [RELAY_LOCAL]);
	const r = relayFor({ param, choice: OURS, builtIn, pageHost: "wasmdroid.dev", open: false, local: false });
	assert.deepEqual(r.servers, [RELAY_LOCAL]);
	assert.deepEqual(r.use, { kind: "own", url: RELAY_LOCAL, host: "127.0.0.1:6001", loopback: true, typed: false });
});

test("the guide's commands, script links and printed link", () => {
	assert.equal(relayCommand("unix", "wasmdroid.dev"), RUN_SH);
	assert.equal(relayCommand("windows", "wasmdroid.dev"), RUN_PS1);
	assert.ok(RUN_SH.includes(relayScriptUrl("unix", "wasmdroid.dev")));
	assert.ok(RUN_PS1.includes(relayScriptUrl("windows", "wasmdroid.dev")));
	assert.equal(`Open this link to use it: ${relayLink("wasmdroid.dev")}`, RELAY_SCRIPT_SAYS[1]);
});
