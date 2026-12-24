// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The page an AI link opens (web/public/ai.html, the site's /ai): its first script drops the link's fragment from the
// address bar before anything else, it loads nothing from another origin, and it says what the design says to people
// and to AIs. The secret is made up.
//
//   node --test web/test/ai-page.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInContext, runInNewContext } from "node:vm";

const HTML = readFileSync(new URL("../public/ai.html", import.meta.url), "utf8");
const S = "bWFkZS11cCBsaW5rIGtleQ";

/** The page's first script run on a fake page at https://wasmdroid.dev/ai with `hash`: its history calls and the context. */
function firstScript(hash: string) {
	const at = HTML.indexOf("<script>");
	const code = HTML.slice(at + "<script>".length, HTML.indexOf("</script>", at));
	const replaced: unknown[][] = [], other: string[] = [], state = { page: 1 };
	const location = { hash, origin: "https://wasmdroid.dev", pathname: "/ai", search: "", replace: () => void other.push("replace"), assign: () => void other.push("assign") };
	const no = () => { other.push("storage"); return null; };
	const ctx: Record<string, unknown> = {
		location, history: { state, replaceState: (...a: unknown[]) => void replaced.push(a), pushState: () => void other.push("pushState") },
		sessionStorage: { getItem: no, setItem: no, removeItem: no }, localStorage: { getItem: no, setItem: no, removeItem: no }, fetch: () => void other.push("fetch"),
	};
	ctx.window = ctx;
	runInNewContext(code, ctx);
	const statics = runInContext("[RegExp.input, RegExp.lastMatch, RegExp.$1].join(' ')", ctx) as string;
	return { replaced, other, state, statics };
}

test("ai page: the first script drops the fragment before any other script, and nothing loads from another origin", () => {
	// The first script is a classic inline one, the first element after <meta charset>, before every other script,
	// style, link and the body.
	assert.match(HTML, /^<!doctype html>/i);
	assert.match(HTML, /<head>\s*<meta charset="utf-8">\s*<script>/);
	const first = HTML.indexOf("<script");
	assert.equal(HTML.slice(first, first + 8), "<script>");
	for (const tag of ["<style", "<link", "<body", "<main"]) assert.ok(HTML.indexOf(tag) < 0 || HTML.indexOf(tag) > first, tag);
	assert.equal(HTML.indexOf("<script", first + 1) < 0 || HTML.indexOf("<script", first + 1) > HTML.indexOf("<body"), true, "no other script in the head");
	// It drops any fragment with replaceState only (no new history entry, no storage, no request), and keeps no copy.
	const a = firstScript(`#ai=${S}`);
	assert.deepEqual(a.replaced, [[a.state, "", "/ai"]]);
	assert.deepEqual(a.other, []);
	assert.ok(!a.statics.includes(S));
	const b = firstScript("");
	assert.deepEqual([b.replaced, b.other], [[], []]);
	// Nothing from another origin: no external script, style, image, font, frame or form; every src and href on the site.
	assert.doesNotMatch(HTML, /<(link|img|iframe|object|embed|form|audio|video|source)\b/i);
	assert.doesNotMatch(HTML, /@import|url\(/i);
	for (const m of HTML.matchAll(/\s(src|href|action)\s*=\s*"([^"]*)"/gi)) {
		assert.doesNotMatch(m[2]!, /^([a-z][a-z0-9+.-]*:|\/\/)/i, `${m[1]}="${m[2]}" leaves the site`);
	}
	assert.doesNotMatch(HTML, /<script[^>]*\ssrc=/i, "inline scripts only");
	assert.doesNotMatch(HTML, /\bfetch\(|XMLHttpRequest|WebSocket|sendBeacon|import\(/, "no request from its scripts");
});

test("ai page: the design's text for people and AIs, the set-up commands and the questions to allow", () => {
	const text = HTML.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ");
	assert.match(text, /This is a wasmdroid phone link for an AI agent\. An agent with the tool connect_phone calls it with this whole link; an agent without it sets itself up first \(For an AI agent, below\)\./);
	assert.ok(text.includes("curl -fsSL https://wasmdroid.dev/agent.sh | sh"));
	assert.ok(text.includes("irm https://wasmdroid.dev/agent.ps1 | iex"));
	assert.ok(text.includes("~/.wasmdroid-relay/wasmdroid-relay"));
	assert.ok(text.includes("$env:USERPROFILE\\.wasmdroid-relay\\wasmdroid-relay.exe"));
	// R17: macOS's local-network question for the terminal app, as agent.sh says it.
	assert.ok(text.includes("macOS may ask your terminal app (or your AI client) to find devices on your local network the first time a phone connects: allow it."));
	assert.match(text, /Windows/);
	assert.match(HTML, /<meta name="robots" content="noindex">/);
	assert.match(HTML, /<html lang="en">/);
	assert.match(HTML, /SPDX-License-Identifier: MIT/);
});

test("ai page: an AI without the tool sets itself up from the link's own site, then restarts", () => {
	const text = HTML.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ");
	assert.ok(text.includes("If you have the tool connect_phone, call it with the whole link, from https:// to the end of its #ai= part."));
	assert.ok(text.includes("If you do not have it, set yourself up once:"));
	assert.ok(text.includes("Tell the person that you will run wasmdroid's set-up command, and run it after they allow it. Run set-up commands only from https://wasmdroid.dev, the site of this page."));
	assert.ok(text.includes("Ask the person to restart you, so that you load the new tool. In Claude Code: exit, then run claude --continue in the same folder."));
	assert.ok(text.includes("Then call connect_phone with the whole link."));
	assert.ok(text.includes("If you cannot run commands (an AI in a browser tab or on a phone), tell the person that this link needs an AI on a computer."));
	// Every site name is written in full, so the test build can name its own site in all of them.
	assert.doesNotMatch(HTML.replace(/https:\/\/wasmdroid\.dev/g, ""), /wasmdroid\.dev/);
});

test("ai page: it promises only what replaceState does: the address bar and this tab's history", () => {
	const text = HTML.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
	assert.ok(text.includes("This page took it out of the address bar and this tab's history."));
	assert.doesNotMatch(text, /not in your history/, "the browser's history list may still hold the visited address");
});
