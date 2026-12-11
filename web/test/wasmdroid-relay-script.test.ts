// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The local relay scripts (public/relay.sh for macOS and Linux, public/relay.ps1 for Windows; the site serves them at
// /relay.sh and /relay.ps1): what they print is the page's copy, both pin the same server files, both run the same
// launcher (the relay's rules: one page's origin, the refused addresses), and the link they print is one the page's
// ?wisp= rule takes.
//
//   node --test web/test/wasmdroid-relay-script.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { OURS, relayFor } from "../src/wasmdroid-relay.ts";
import { RELAY_LOCAL, RELAY_SCRIPT_SAYS, relayCommand, relayLink, relayScriptUrl } from "../src/wasmdroid-text.ts";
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

/** relay.sh's launcher (LAUNCH='...'), the Python it writes into the relay's folder and runs. */
const shLauncher = (text: string) => one(text, /^LAUNCH='([^']*)'$/, "LAUNCH");
/** relay.ps1's ($Launch = @'...'@, a here-string taken as written). */
const ps1Launcher = (text: string) => one(text.replace(/\r\n/g, "\n"), /^\t\$Launch = @'\n([^]*?)\n'@$/, "$Launch");

/**
 * Runs the launcher's text under `python3 -I` with stand-ins for the server's modules (wisp.server's cli, http and net,
 * net.parse_ip as the server has it) and for psutil (`ifaces`, then `later` after the first round), and returns what it
 * set: the origins given to http.serve, and each address of `cases` (then `laterCases`) refused or allowed by
 * net.validate_ip. Null where no Python 3.9 or newer runs here.
 */
const HARNESS = String.raw`
import ipaddress, json, socket, sys, types
spec = json.loads(sys.argv[1])
src = sys.stdin.read()
ifaces = {}
FAMILY = {"4": socket.AF_INET, "6": socket.AF_INET6, "link": -1}
class Addr:
    def __init__(self, family, address, netmask):
        self.family, self.address, self.netmask = FAMILY[family], address, netmask
def load(d):
    ifaces.clear()
    ifaces.update({name: [Addr(*a) for a in addrs] for name, addrs in d.items()})
def parse_ip(addr_str):
    ip_addr = ipaddress.ip_address(addr_str)
    if ip_addr.version == 6 and ip_addr.ipv4_mapped:
        ip_addr = ip_addr.ipv4_mapped
    return ip_addr
psutil = types.ModuleType("psutil")
psutil.net_if_addrs = lambda: ifaces
net = types.ModuleType("wisp.server.net")
net.parse_ip = parse_ip
net.reuse_port_supported = lambda: True
http = types.ModuleType("wisp.server.http")
http.serve = lambda *a, **k: None
cli = types.ModuleType("wisp.server.cli")
cli.main = lambda: None
server = types.ModuleType("wisp.server")
server.cli, server.http, server.net = cli, http, net
wisp = types.ModuleType("wisp")
wisp.server = server
sys.modules.update({"psutil": psutil, "wisp": wisp, "wisp.server": server, "wisp.server.cli": cli, "wisp.server.http": http, "wisp.server.net": net})
load(spec["ifaces"])
exec(compile(src, "launch.py", "exec"), {"__name__": "__main__"})
def verdict(a):
    try:
        net.validate_ip(a)
        return "allowed"
    except TypeError:
        return "refused"
out = {"origins": http.serve.keywords.get("origins"), "reusePort": net.reuse_port_supported()}
out["cases"] = {a: verdict(a) for a in spec["cases"]}
load(spec["later"])
out["laterCases"] = {a: verdict(a) for a in spec["laterCases"]}
print(json.dumps(out))
`;
const PYTHON = spawnSync("python3", ["-I", "-c", "import sys; sys.exit(sys.version_info < (3, 9))"]).status === 0;
type Iface = Array<[family: "4" | "6" | "link", address: string, netmask: string | null]>;
function runLauncher(o: { origin?: string; ifaces?: Record<string, Iface>; cases?: string[]; later?: Record<string, Iface>; laterCases?: string[] }) {
	const env: NodeJS.ProcessEnv = { ...process.env };
	delete env.WASMDROID_RELAY_ORIGIN;
	if (o.origin !== undefined) env.WASMDROID_RELAY_ORIGIN = o.origin;
	const spec = { ifaces: o.ifaces ?? {}, cases: o.cases ?? [], later: o.later ?? {}, laterCases: o.laterCases ?? [] };
	const r = spawnSync("python3", ["-I", "-c", HARNESS, JSON.stringify(spec)], { input: shLauncher(readFileSync(SH, "utf8")), env, encoding: "utf8" });
	assert.equal(r.status, 0, r.stderr);
	return JSON.parse(r.stdout) as { origins: string[]; reusePort: boolean; cases: Record<string, string>; laterCases: Record<string, string> };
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

test("the guide's commands, script links and printed link are the ones each script names", () => {
	assert.ok(readFileSync(SH, "utf8").includes(`#   ${RUN_SH}\n`));
	assert.ok(readFileSync(PS1, "utf8").includes(`#   ${RUN_PS1}\n`));
	assert.equal(relayCommand("unix", "wasmdroid.dev"), RUN_SH);
	assert.equal(relayCommand("windows", "wasmdroid.dev"), RUN_PS1);
	assert.ok(RUN_SH.includes(relayScriptUrl("unix", "wasmdroid.dev")));
	assert.ok(RUN_PS1.includes(relayScriptUrl("windows", "wasmdroid.dev")));
	assert.equal(`Open this link to use it: ${relayLink("wasmdroid.dev")}`, RELAY_SCRIPT_SAYS[1]);
});

test("both scripts write the same launcher into the relay's folder and run it from there, no code on the command line", () => {
	const sh = readFileSync(SH, "utf8"), ps1 = readFileSync(PS1, "utf8");
	assert.equal(ps1Launcher(ps1), shLauncher(sh));
	assert.match(sh, /^\tprintf '%s\\n' "\$LAUNCH" >"\$venv\/launch\.py" \|\|/m);
	assert.match(sh, /^\t"\$relay" -I "\$venv\/launch\.py" --host 127\.0\.0\.1 --port "\$PORT" --log-level critical <\/dev\/null &$/m);
	assert.match(ps1, /^\t\$LaunchFile = Join-Path \$Venv 'launch\.py'$/m);
	// A launcher that cannot be written stops both scripts, with the same words (an older launch.py must not run).
	assert.match(sh, /"\$venv\/launch\.py" \|\| fail "Could not write the relay's launcher into \$venv\."$/m);
	assert.match(ps1, /^\ttry \{\n\t\t\[IO\.File\]::WriteAllText\(\$LaunchFile, \$Launch\)\n\t\} catch \{\n\t\tWrite-Host "Could not write the relay's launcher into \$Venv\."\n\t\treturn\n\t\}$/m);
	assert.match(ps1, /-ArgumentList "-I `"\$LaunchFile`" --host 127\.0\.0\.1 --port \$Port --log-level critical"/);
	for (const t of [sh, ps1]) assert.doesNotMatch(t, / -c ["`]*\$(LAUNCH|Launch)\b/, "the launcher is a file, not a quoted -c");
});

test("the launcher serves only wasmdroid's page and refuses this computer, its current networks and the listed ranges, by an explicit list", () => {
	const l = shLauncher(readFileSync(SH, "utf8"));
	assert.match(l, /^ORIGIN = \(os\.environ\.get\("WASMDROID_RELAY_ORIGIN"\) or ""\)\.strip\(\)\.rstrip\("\/"\)\.lower\(\) or "https:\/\/wasmdroid\.dev"$/m);
	assert.match(l, /^http\.serve = functools\.partial\(http\.serve, origins=\[ORIGIN\]\)$/m);
	const ranges = [
		"0.0.0.0/8", "240.0.0.0/4", "::/128", "127.0.0.0/8", "::1/128", "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16",
		"169.254.0.0/16", "fe80::/10", "fc00::/7", "100.64.0.0/10", "224.0.0.0/4", "ff00::/8", "198.18.0.0/15", "192.0.0.0/29",
		"192.0.2.0/24", "198.51.100.0/24", "203.0.113.0/24", "2001:db8::/32", "2002::/16",
	];
	const refused = l.slice(l.indexOf("REFUSED = ["), l.indexOf(")]", l.indexOf("REFUSED = [")));
	assert.deepEqual([...refused.matchAll(/"([0-9a-f.:]+\/\d+)"/g)].map((m) => m[1]), ranges);
	assert.match(l, /^NAT64 = ipaddress\.ip_network\("64:ff9b::\/96"\)$/m, "NAT64: the IPv4 address inside is checked");
	// This computer's interface addresses and their networks, read at each connect.
	assert.match(l, /psutil\.net_if_addrs\(\)/);
	assert.match(l, /\ndef validate_ip\(addr\):\n[^]*?REFUSED \+ own_networks\(\)[^]*?\n\n/);
	assert.equal(l.match(/own_networks\(\)/g)?.length, 2, "defined once, called once (in validate_ip)");
	assert.match(l, /^net\.validate_ip = validate_ip$/m, "checked after the name lookup, for TCP and UDP (the server's one check)");
	assert.match(l, /^net\.reuse_port_supported = lambda: False$/m);
	assert.doesNotMatch(l, /is_private|is_loopback|is_global|is_reserved/, "Python's own table differs between versions");
	assert.match(l, /\ncli\.main\(\)$/);
	// relay.sh holds it in single quotes; relay.ps1's here-string ends at a line that starts with '@.
	assert.doesNotMatch(l, /'/);
	assert.doesNotMatch(l, /^'@/m);
});

test("relay.sh stops the relay on Ctrl+C, Ctrl+\\, hang-up and TERM", () => {
	const sh = readFileSync(SH, "utf8");
	for (const [sig, code] of [["INT", 130], ["QUIT", 131], ["TERM", 143], ["HUP", 129]] as const)
		assert.match(sh, new RegExp(`^\\ttrap 'stop ${code}' ${sig}$`, "m"), sig);
	assert.match(sh, /^\ttrap - INT QUIT TERM HUP$/m);
});

test("the launcher's origin: wasmdroid.dev by default; WASMDROID_RELAY_ORIGIN as a browser sends it (lower case, no trailing /)", { skip: !PYTHON && "no Python 3.9 or newer" }, () => {
	assert.deepEqual(runLauncher({}).origins, ["https://wasmdroid.dev"]);
	assert.equal(runLauncher({}).reusePort, false, "one process");
	assert.deepEqual(runLauncher({ origin: "https://test.wasmdroid.dev" }).origins, ["https://test.wasmdroid.dev"]);
	assert.deepEqual(runLauncher({ origin: " HTTPS://Test.Wasmdroid.dev/ " }).origins, ["https://test.wasmdroid.dev"]);
	// An empty origin would let websockets take a request with no Origin at all.
	for (const origin of ["", " ", "/"]) assert.deepEqual(runLauncher({ origin }).origins, ["https://wasmdroid.dev"], `${JSON.stringify(origin)} is the default`);
});

test("the launcher refuses its ranges and this computer's networks, read again at each connect", { skip: !PYTHON && "no Python 3.9 or newer" }, () => {
	const refused = [
		// this computer: an IPv6 address with a /128 netmask (Linux DHCPv6) covers its /64, one without a netmask too;
		// an IPv4 one without a netmask is itself
		"2a01:4f8:c0c:1::10", "2a01:4f8:c0c:1::99", "2a02:2e0:3fe:1001::77", "81.2.69.160", "192.168.1.4",
		// special ranges
		"0.0.0.0", "240.0.0.1", "255.255.255.255", "::", "127.0.0.1", "::1", "::ffff:10.0.0.1", "10.0.0.1", "172.16.0.1",
		"192.168.1.1", "169.254.169.254", "fe80::1", "fe80::1%en0", "fd00::1", "100.64.0.1", "224.0.0.251", "ff02::fb",
		"198.18.0.1", "198.19.255.254", "192.0.0.1", "192.0.0.7", "192.0.2.1", "198.51.100.1", "203.0.113.1", "2001:db8::1",
		// 6to4, and NAT64 to a refused IPv4 address
		"2002:c0a8:101::1", "2002:5db8:d822::1", "64:ff9b::a00:1", "64:ff9b::c0a8:104",
	];
	const allowed = ["1.1.1.1", "93.184.215.14", "81.2.69.161", "192.0.0.8", "2606:4700:4700::1111", "2a01:4f8:c0c:2::1", "64:ff9b::808:808"];
	const r = runLauncher({
		ifaces: {
			en0: [["4", "192.168.1.4", "255.255.255.0"], ["6", "2a01:4f8:c0c:1::10", "ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff"], ["6", "fe80::1c%en0", "ffff:ffff:ffff:ffff::"], ["link", "aa:bb:cc:dd:ee:ff", null]],
			wan: [["4", "81.2.69.160", null]],
			win: [["6", "2a02:2e0:3fe:1001::5", null]],
		},
		cases: [...refused, ...allowed],
		// Another network comes up while the relay runs; the first one is gone.
		later: { en0: [["6", "2a01:4f8:c0c:2::20", "ffff:ffff:ffff:ffff::"]] },
		laterCases: ["2a01:4f8:c0c:2::1", "2a01:4f8:c0c:1::99", "81.2.69.160"],
	});
	assert.deepEqual(r.cases, Object.fromEntries([...refused.map((a) => [a, "refused"]), ...allowed.map((a) => [a, "allowed"])]));
	assert.deepEqual(r.laterCases, { "2a01:4f8:c0c:2::1": "refused", "2a01:4f8:c0c:1::99": "allowed", "81.2.69.160": "allowed" });
});

test("no other project is named in the scripts", () => {
	for (const t of [readFileSync(SH, "utf8"), readFileSync(PS1, "utf8")]) assert.doesNotMatch(t, /tailscale/i);
});
