// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The local relay scripts (public/relay.sh for macOS and Linux, public/relay.ps1 for Windows; the site serves them at
// /relay.sh and /relay.ps1): what they print is the page's copy, both pin the same server files, both keep the relay's
// rules, and the link they print is one the page's ?wisp= rule takes.
//
//   node --test web/test/wasmdroid-relay-script.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { OURS, relayFor } from "../src/wasmdroid-relay.ts";
import { RELAY_HOWTO, RELAY_LOCAL, RELAY_SCRIPT_SAYS } from "../src/wasmdroid-text.ts";
import { wispServersFor } from "../src/wasmdroid-wisp.ts";

const SH = new URL("../public/relay.sh", import.meta.url);
const PS1 = new URL("../public/relay.ps1", import.meta.url);
const RUN_SH = "curl -fsSL https://wasmdroid.dev/relay.sh | sh";
const RUN_PS1 = "irm https://wasmdroid.dev/relay.ps1 | iex";

/** The one value of `re`'s first group in `text`. */
function one(text: string, re: RegExp, what: string): string {
	const all = [...text.matchAll(new RegExp(re.source, "gm"))];
	assert.equal(all.length, 1, `${what}: ${all.length} matches of ${re}`);
	return all[0]![1]!;
}

/** relay.sh's server, version, default port, path and the three lines it prints, its port and path filled in. */
function shScript(text: string) {
	const port = one(text, /^PORT=\$\{WASMDROID_RELAY_PORT:-(\d+)\}$/, "PORT");
	const path = one(text, /^WISP_PATH=(\S+)$/, "WISP_PATH");
	const fill = (s: string) => s.replace("$PORT$WISP_PATH", `${port}${path}`);
	const line = (name: string) => fill(one(text, new RegExp(`^${name}="([^"\`\\\\]*)"$`), name));
	assert.match(text, /\n\tsay "\$SAY_RUNS"\n\tsay "\$SAY_LINK"\n\tsay "\$SAY_ALLOW"\n/, "printed in this order, one after the other");
	return {
		server: one(text, /^SERVER=(\S+)$/, "SERVER"),
		version: one(text, /^VERSION=(\S+)$/, "VERSION"),
		port, path,
		says: [line("SAY_RUNS"), line("SAY_LINK"), line("SAY_ALLOW")],
	};
}

/** relay.ps1's, the same. */
function ps1Script(text: string) {
	const port = one(text, /^\t\$Port = if \(\$env:WASMDROID_RELAY_PORT\) \{ \$env:WASMDROID_RELAY_PORT \} else \{ '(\d+)' \}$/, "$Port");
	const path = one(text, /^\t\$WispPath = '(\S+)'$/, "$WispPath");
	const fill = (s: string) => s.replace("$Port$WispPath", `${port}${path}`);
	const single = (name: string) => one(text, new RegExp(`^\\t\\$${name} = '([^']*)'$`), name);
	assert.match(text, /\n\t\tWrite-Host \$SayRuns\n\t\tWrite-Host \$SayLink\n\t\tWrite-Host \$SayAllow\n/, "printed in this order, one after the other");
	return {
		server: single("Server"),
		version: single("Version"),
		port, path,
		says: [single("SayRuns"), fill(one(text, /^\t\$SayLink = "([^"`]*)"$/, "SayLink")), single("SayAllow")],
	};
}

/** The pinned requirement lines: name==version and each --hash. */
const pinned = (text: string) => text.split(/\r?\n/).filter((l) => /^[a-z][a-z0-9-]*==\S+ --hash=sha256:[0-9a-f]{64}/.test(l));

test("both scripts are in the page's public folder, so the site serves them at /relay.sh and /relay.ps1", () => {
	assert.ok(existsSync(SH), "web/public/relay.sh");
	assert.ok(existsSync(PS1), "web/public/relay.ps1");
});

test("what each script prints once its relay answers is the page's RELAY_SCRIPT_SAYS, at RELAY_LOCAL", () => {
	for (const s of [shScript(readFileSync(SH, "utf8")), ps1Script(readFileSync(PS1, "utf8"))]) {
		assert.deepEqual(s.says, RELAY_SCRIPT_SAYS);
		assert.equal(`ws://127.0.0.1:${s.port}${s.path}`, RELAY_LOCAL);
	}
});

test("both scripts run one server at one pinned version, the same files with their SHA-256", () => {
	const sh = readFileSync(SH, "utf8"), ps1 = readFileSync(PS1, "utf8");
	const a = shScript(sh), b = ps1Script(ps1);
	assert.equal(a.server, "wisp-server-python");
	assert.equal(b.server, a.server);
	assert.match(a.version, /^\d+\.\d+\.\d+$/);
	assert.equal(b.version, a.version);
	const files = pinned(sh);
	assert.deepEqual(pinned(ps1), files);
	assert.ok(files.some((l) => l.startsWith(`wisp-python==${a.version} --hash=sha256:`)), "the server's own wheel at VERSION");
	for (const l of files) assert.match(l, /^[a-z][a-z0-9-]*==\d[\w.]* (--hash=sha256:[0-9a-f]{64} ?)+$/, l);
	// pip installs only these files, each checked against its hash, never a build from source.
	for (const t of [sh, ps1]) {
		assert.match(t, /--no-deps --only-binary '?:all:'? --require-hashes -r /);
		assert.match(t, /-m pip install --isolated --no-cache-dir /);
	}
});

test("both scripts keep the relay's rules: this computer only, no local network, UDP on", () => {
	for (const t of [readFileSync(SH, "utf8"), readFileSync(PS1, "utf8")]) {
		assert.match(t, /--host 127\.0\.0\.1 --port /);
		// The server refuses loopback and private targets unless told otherwise, and carries UDP unless told otherwise.
		assert.doesNotMatch(t, /--allow-loopback|--allow-private|--block-udp|--proxy|--static/);
		// Windows PowerShell 5.1 reads a file without a BOM as ANSI: ASCII only.
		assert.match(t, /^[\t\n\r\x20-\x7e]*$/);
	}
});

test("the link each script prints is one the page's ?wisp= rule takes, as the person's own relay for that visit", () => {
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

test("the how-to's commands are the ones each script names", () => {
	assert.ok(readFileSync(SH, "utf8").includes(`#   ${RUN_SH}\n`));
	assert.ok(readFileSync(PS1, "utf8").includes(`#   ${RUN_PS1}\n`));
	assert.ok(RELAY_HOWTO[1]!.includes(`\`${RUN_SH}\``));
	assert.ok(RELAY_HOWTO[1]!.includes(`\`${RUN_PS1}\``));
	assert.ok(RELAY_HOWTO[1]!.includes("wasmdroid.dev/relay.sh or wasmdroid.dev/relay.ps1"));
});

test("relay.sh stops the relay on Ctrl+C, Ctrl+\\, hang-up and TERM", () => {
	const sh = readFileSync(SH, "utf8");
	for (const [sig, code] of [["INT", 130], ["QUIT", 131], ["TERM", 143], ["HUP", 129]] as const)
		assert.match(sh, new RegExp(`^\\ttrap 'stop ${code}' ${sig}$`, "m"), sig);
	assert.match(sh, /^\ttrap - INT QUIT TERM HUP$/m);
});
