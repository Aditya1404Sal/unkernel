// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the badge over the stage (src/agent-badge.ts): its row and buttons in each state, the hand-over card
// and the accept card, the ring and the dim, the strip, the tab's title, the status bar's AI part and the tap mark; and
// how the components draw them (AgentBadge.tsx, AgentAsk.tsx, AgentAccept.tsx inside #left, android.css's strip rules).
// Every name, word and step is made up.
//
//   node --test web/test/agent-badge.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { agentAct, onTap, type ActPhone } from "../src/agent-act.ts";
import { TAP_MARK_MS, agentTitle, badgeOf, badgeStrip, cardDescribedBy, statusAi, type Badge, type BadgeOpts } from "../src/agent-badge.ts";
import { Refs } from "../src/agent-tree.ts";
import type { AgentLink, LinkUi } from "../src/agent-link.ts";
import type { AgentApi } from "../src/android-agent.ts";
import { AGENT_NONE, agentDot, agentStop, agentSwitch, agentTile, androidUi, setAgentApi, setAgentLinkApi, uiAgent, uiAgentHuman, type AgentUi } from "../src/android-ui.ts";
import {
	ACCEPT_ADDR, ACCEPT_NET, ACCEPT_REFUSE_NOTE, ACCEPT_WORDS_NOTE, ASK_MINE_NOTE, STATUS_AI_DRIVING, STATUS_AI_TURN, askLet, askLetNote,
} from "../src/wasmdroid-text.ts";
import { compareSpecificity, specificity } from "./fake-element.ts";
import { fakeClock } from "./fake-clock.ts";
import { loadTsx } from "./load-tsx.ts";
import { findAll, runHooks } from "./run-hooks.ts";

const O: BadgeOpts = { name: "made-up-phone-7", hidden: false, viewer: false };
const link = (state: LinkUi["state"], more: Partial<LinkUi> = {}): LinkUi => ({ on: state !== "off", state, shown: null, words: null, who: null, path: null, ...more });
const ui = (more: Partial<AgentUi>): AgentUi => ({ ...AGENT_NONE, ...more });
const PASSWORD = { kind: "password" as const, reason: "Type the password for Made-up Shop" };
const PAYMENT = { kind: "payment" as const, reason: "Pay €18.40 to Made-up Shop for 6 items, delivered tomorrow 9:00 to 11:00" };
const on = link("connected", { path: "direct", who: "made-up-client" });
const row = (b: Badge | null) => b && [b.text, b.buttons];
const src = (name: string) => readFileSync(new URL(`../src/components/android/${name}`, import.meta.url), "utf8");

// android.css as text, comments out: the declarations of its one rule with exactly the selector `sel` (spaces collapsed).
const CSS = readFileSync(new URL("../src/android.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const BENCH = readFileSync(new URL("../src/bench.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
type Rule = { sel: string; decls: Record<string, string> };
const rulesOf = (css: string): Rule[] => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
	sel: m[1]!.trim().replace(/\s+/g, " "),
	decls: Object.fromEntries(m[2]!.split(";").map((d) => d.trim()).filter(Boolean).map((d) => [d.slice(0, d.indexOf(":")).trim(), d.slice(d.indexOf(":") + 1).trim()])),
}));
const RULES = rulesOf(CSS), BENCH_RULES = rulesOf(BENCH);
/** The first rule with exactly the selector `sel` (a reduced-motion block's comes after it). */
function rule(sel: string, from: Rule[] = RULES): Record<string, string> {
	const found = from.find((r) => r.sel === sel);
	assert.ok(found, `a rule ${sel}`);
	return found.decls;
}

/** AgentBadge.tsx's markup for AI state `a` on a running phone named O.name; the store is put back after. */
async function drawn(a: AgentUi): Promise<string> {
	const { AgentBadge } = await loadTsx(new URL("../src/components/android/AgentBadge.tsx", import.meta.url));
	const was = androidUi.get();
	const g = globalThis as { document?: unknown };
	const doc = g.document;
	// Its full screen check reads document.fullscreenElement once; a server draw has no #android for the accept sheet.
	g.document = { fullscreenElement: null, getElementById: () => null };
	try {
		androidUi.set({ phase: "phone", runningSince: 1, ended: false, tab: { n: 1, v: "17", id: "made-up-id", name: O.name, saved: false } });
		uiAgent(androidUi.get().agent.phone, () => a);
		return renderToStaticMarkup(createElement(AgentBadge as () => null));
	} finally {
		androidUi.set({ phase: was.phase, runningSince: was.runningSince, ended: was.ended, tab: was.tab, agent: was.agent });
		g.document = doc;
	}
}
/** The badge's section tag, and its buttons in order: their classes and their words (tags out). */
function parts(html: string) {
	const section = /<section [^>]*>/.exec(html)?.[0] ?? "";
	const buttons = [...html.matchAll(/<button ([^>]*)>([\s\S]*?)<\/button>/g)].map((m) => ({
		cls: /class="([^"]*)"/.exec(m[1]!)?.[1] ?? "", main: /\sdata-main="true"/.test(m[1]!), text: m[2]!.replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'"), html: m[2]!,
	}));
	return { section, cls: /class="([^"]*)"/.exec(section)?.[1] ?? "", buttons };
}
const has = (cls: string, c: string) => cls.split(" ").includes(c);

test("badge: the text and buttons of each state are the design's table with its approved words", () => {
	const rows: Array<[string, AgentUi, string, readonly string[]]> = [
		["link on, no AI yet", ui({ link: link("waiting") }), "AI link on · waiting for an AI", []],
		["an AI asks to connect", ui({ link: link("asking", { words: ["maple", "river"], who: "made-up-client" }) }), "An AI wants to use this phone", ["accept", "refuse"]],
		["connecting", ui({ link: link("connecting") }), "AI connecting…", ["stop"]],
		["connection lost", ui({ state: "driving", step: 'Tap "Sign in"', link: link("lost") }), "AI connection lost · trying again", ["stop"]],
		["driving", ui({ state: "driving", step: 'Tap "Sign in"', link: on }), 'AI · Tap "Sign in"', ["stop"]],
		["paused by the person", ui({ state: "paused", step: 'Tap "Sign in"', link: on }), "AI paused: you touched the phone", ["resume", "stop"]],
		["asks for a password", ui({ state: "asking", ask: PASSWORD, link: on }), "The AI needs you", ["mine", "ai", "stop"]],
		["asks for a payment", ui({ state: "asking", ask: PAYMENT, link: on }), "The AI needs you", ["mine", "ai", "stop"]],
		["the person's turn", ui({ state: "person", ask: PASSWORD, link: on }), "Your turn: Type the password for Made-up Shop", ["back"]],
		["stopped, the person's phone", ui({ state: "stopped", link: link("off"), linked: true }), "AI stopped · the link is off", ["show_switch", "dismiss"]],
		["stopped, a phone the AI opened", ui({ by: "agent", state: "stopped", link: on }), "AI stopped", ["go_on"]],
		["saving", ui({ state: "saving", link: on }), "AI waits while the phone saves", ["stop"]],
	];
	for (const [name, a, text, buttons] of rows) assert.deepEqual(row(badgeOf(a, O)), [text, buttons], name);
	// The bold start of each row, as the approved design sets it.
	const heads = rows.map(([, a]) => badgeOf(a, O)!.head);
	assert.deepEqual(heads, ["AI link on", "An AI wants to use this phone", "AI connecting…", "AI connection lost", "AI", "AI paused:", "The AI needs you", "The AI needs you", "Your turn:", "AI stopped", "AI stopped", "AI waits"]);
	for (const [name, a] of rows) assert.ok(badgeOf(a, O)!.text.startsWith(badgeOf(a, O)!.head), name);
	// The cards: the hand-over's kind and reason (the AI's words), the second choice by kind; the accept card's words.
	const pw = badgeOf(rows[6]![1], O)!, pay = badgeOf(rows[7]![1], O)!;
	assert.deepEqual([pw.card, pw.kind, pw.quote, pw.which], ["ask", "password", PASSWORD.reason, O.name]);
	assert.deepEqual([pay.card, pay.kind, pay.quote], ["ask", "payment", PAYMENT.reason]);
	assert.deepEqual([askLet("password"), askLet("code"), askLet("payment"), askLet("captcha"), askLet("confirm"), askLet("other")],
		["Let the AI type it", "Let the AI type it", "Let the AI do it", "Let the AI do it", "Let the AI do it", "Let the AI do it"]);
	assert.equal(ASK_MINE_NOTE, "The AI sees nothing of this phone until you hand back.");
	assert.equal(askLetNote("password"), "The AI will ask in its own chat. What it is given there, it sees. Choose this only if you are the one talking to it.");
	assert.equal(askLetNote("payment"), "The AI pays. If it needs a card number, it asks in its own chat. What it is given there, it sees. Choose this only if you are the one talking to it.");
	assert.equal(badgeOf(rows[8]![1], O)!.note, "The AI sees nothing now.");
	// An AI connected that has not acted yet, or acts with no step: its own row, Stop last.
	assert.deepEqual(row(badgeOf(ui({ state: "accepted", link: on }), O)), ["AI connected", ["stop"]]);
	assert.deepEqual(row(badgeOf(ui({ state: "driving", step: null, link: on }), O)), ["AI connected", ["stop"]]);
	// After no path, an older program, Refuse or the AI leaving, the link stays on and waits for an AI again.
	for (const s of ["no_path", "old", "ended"] as const) assert.deepEqual(row(badgeOf(ui({ link: link(s) }), O)), ["AI link on · waiting for an AI", []], s);
});

test("badge: a tab the AI opened says what it waits for, with no button, and connects with no card", () => {
	const wait = badgeOf(ui({ by: "agent", note: "Press Allow in Chrome's question." }), O)!;
	assert.deepEqual([wait.row, wait.head, wait.text, wait.buttons, wait.card], ["tabwait", "The AI opened this phone.", "The AI opened this phone. Press Allow in Chrome's question.", [], null]);
	assert.equal(badgeOf(ui({ by: "agent", note: "Finish the human check below." }), O)!.text, "The AI opened this phone. Finish the human check below.");
	assert.deepEqual(row(badgeOf(ui({ by: "agent", link: link("connecting") }), O)), ["AI connecting…", []], "nothing runs yet: no Stop");
	assert.deepEqual(row(badgeOf(ui({ by: "agent", state: "driving", step: "Swipe up", link: on }), O)), ["AI · Swipe up", ["stop"]]);
	assert.equal(badgeOf(ui({ by: "agent", link: link("asking", { words: ["maple", "river"] }) }), O)?.card ?? null, null, "no accept card");
	assert.equal(badgeOf(ui({ by: "agent" }), O), null);
});

test("badge: Stop is last in every state that has it", () => {
	const states: AgentUi["state"][] = ["off", "accepted", "driving", "paused", "asking", "person", "stopped", "saving"];
	const links: Array<LinkUi | null> = [null, link("off"), link("waiting"), link("asking", { words: ["maple", "river"] }), link("connecting"), on, link("lost"), link("no_path"), link("ended"), link("old")];
	let withStop = 0;
	for (const by of ["person", "agent"] as const) {
		for (const state of states) {
			for (const l of links) {
				for (const ask of [null, PASSWORD]) {
					const b = badgeOf(ui({ by, state, link: l, ask, step: "Swipe up" }), O);
					if (!b?.buttons.includes("stop")) continue;
					withStop++;
					assert.equal(b.buttons.at(-1), "stop", JSON.stringify({ by, state, l: l?.state, ask: !!ask }));
				}
			}
		}
	}
	assert.ok(withStop > 50, `${withStop} states with Stop`);
});

test("badge: a step with markup and line breaks shows as one line of plain text", () => {
	const step = "<b>Tap</b>\n\"Sign\u2028in\"\r\n\t<a href='https://example.test'>here</a>\u202e now";
	const b = badgeOf(ui({ state: "driving", step, link: on }), O)!;
	assert.equal(b.text, "AI · <b>Tap</b> \"Sign in\" <a href='https://example.test'>here</a> now");
	assert.ok(!/[\n\r\t\u2028\u202e]/.test(b.text));
	// At most 80 characters of a step, and 120 of a reason.
	assert.equal([...badgeOf(ui({ state: "driving", step: "é".repeat(200), link: on }), O)!.text].length, "AI · ".length + 80);
	const long = badgeOf(ui({ state: "asking", ask: { kind: "other", reason: "line one\nline two ".repeat(20) }, link: on }), O)!;
	assert.equal([...long.quote!].length, 120);
	assert.ok(!long.quote!.includes("\n"));
	// The components draw the texts as text: none sets HTML.
	for (const f of ["AgentBadge.tsx", "AgentAsk.tsx", "AgentAccept.tsx"]) assert.ok(!src(f).includes("dangerouslySetInnerHTML"), f);
});

test("card: the accept card shows the words, the quoted name (plain text, at most 40 characters) and both notes, takes the focus, and does not dim the phone", () => {
	const who = "Made-up \u202eclient\u2066\n" + "x".repeat(60);
	const b = badgeOf(ui({ link: link("asking", { words: ["maple", "river"], who }) }), O)!;
	assert.deepEqual([b.card, b.words, b.which, b.dim, b.ring], ["accept", ["maple", "river"], O.name, false, false]);
	assert.equal([...b.quote!].length, 40);
	assert.ok(!/[\u202a-\u202e\u2066-\u2069\p{Cc}]/u.test(b.quote!), "no control or direction character");
	assert.equal(badgeOf(ui({ link: link("asking", { words: ["maple", "river"], who: null }) }), O)!.quote, null, "no name: no quote");
	const card = src("AgentAccept.tsx");
	// The name in quotes as its own words, isolated from the text around it; the words large; the notes and choices.
	assert.match(card, /<q className="ai-own"><bdi>\{b\.quote\}<\/bdi><\/q>/);
	assert.match(card, /<span>\{w\[0\]\}<\/span><i aria-hidden="true">·<\/i><span>\{w\[1\]\}<\/span>/);
	for (const t of ["ACCEPT_WORDS_NOTE", "ACCEPT_NET", "ACCEPT_ADDR", "ACCEPT_REFUSE_NOTE", "ACCEPT_LABEL", "REFUSE_LABEL"]) assert.ok(card.includes(`{${t}}`), t);
	assert.equal(ACCEPT_WORDS_NOTE, "The AI shows two words too. Accept only if they are the same. Someone else's AI? Ask them for its words.");
	assert.equal(ACCEPT_NET, "While it is connected, this phone's internet goes through its computer. Apps' secure connections stay private, but that computer sees which sites this phone connects to.");
	assert.equal(ACCEPT_ADDR, "Your browser and its computer also see each other's internet address.");
	assert.equal(ACCEPT_REFUSE_NOTE, "Not an AI you expect? Refuse, or turn the link off and nobody can use it.");
	// Accept is the main choice, Refuse beside it.
	assert.ok(/data-main[^>]*onClick=\{\(\) => press\("accept"\)\}/.test(card) || /onClick=\{\(\) => press\("accept"\)\}[^>]*data-main/.test(card));
	// Its description names only the parts it shows: no name, no ai-who.
	assert.equal(cardDescribedBy(b), "ai-who ai-words ai-words-note");
	assert.equal(cardDescribedBy(badgeOf(ui({ link: link("asking", { words: ["maple", "river"], who: null }) }), O)!), "ai-words ai-words-note");
	assert.equal(cardDescribedBy(badgeOf(ui({ link: link("asking", { words: null, who: null }) }), O)!), "ai-words-note");
	assert.equal(cardDescribedBy(badgeOf(ui({ state: "asking", ask: { kind: "password", reason: "made-up reason" }, link: on }), O)!), "ai-ask-reason");
	assert.equal(cardDescribedBy(badgeOf(ui({ state: "driving", step: "Swipe up", link: on }), O)!), undefined, "no card");
	// The badge's section is the card: an alert dialog with the focus on it, assertive.
	const badge = src("AgentBadge.tsx");
	assert.match(badge, /aria-describedby=\{cardDescribedBy\(b\)\}/);
	assert.match(badge, /role=\{b\.card \? "alertdialog" : undefined\}/);
	assert.match(badge, /aria-live=\{b\.card \? "assertive" : undefined\}/);
	assert.match(badge, /tabIndex=\{b\.card \? -1 : undefined\}/);
});

test("badge: Stop's square is filled, 9 px on the badge's Stop and 11 px on the hand-over card's", () => {
	const icons = readFileSync(new URL("../src/components/icons.tsx", import.meta.url), "utf8");
	assert.match(icons, /export const StopFillIcon = \(p: P\) => <Icon \{\.\.\.p\}><rect x="6\.5" y="6\.5" width="11" height="11" rx="1\.5" fill="currentColor" \/><\/Icon>;/);
	assert.match(src("AgentBadge.tsx"), /className="ai-act ai-stop" onClick=\{go\}><StopFillIcon size=\{9\} \/>\{BADGE_STOP\}/);
	assert.match(src("AgentAsk.tsx"), /<StopFillIcon size=\{11\} \/>\{BADGE_STOP\}/);
	for (const f of ["AgentBadge.tsx", "AgentAsk.tsx"]) assert.ok(!/\bStopIcon\b/.test(src(f)), `${f}: no outlined square`);
});

// The states the badge draws a pill for, one each: Stop's states, the person's turn, the link's own rows, AI stopped.
const PILLS: Array<[string, AgentUi]> = [
	["driving", ui({ state: "driving", step: 'Tap "Sign in"', link: on })], ["connected", ui({ state: "accepted", link: on })],
	["connecting", ui({ link: link("connecting") })], ["lost", ui({ state: "driving", step: "Swipe up", link: link("lost") })],
	["paused", ui({ state: "paused", link: on })], ["saving", ui({ state: "saving", link: on })], ["turn", ui({ state: "person", ask: PASSWORD, link: on })],
	["linkon", ui({ link: link("waiting") })], ["stopped", ui({ state: "stopped", link: link("off"), linked: true })], ["stopped", ui({ by: "agent", state: "stopped", link: on })],
	["tabwait", ui({ by: "agent", note: "Press Allow in Chrome's question." })],
];

test("badge: a pill of 12 px text with a 7 px LED, and Stop a small dark pill, last in every state that has it", async () => {
	// The pill: 12 px words, 5 px above and below, 11 px at its ends (6 px right of its buttons), a 1 px line and a soft shadow.
	assert.equal(rule(".ai-bar").font, "12px/1.45 var(--font-sans)");
	const pill = rule(".ai-pill");
	assert.deepEqual([pill.display, pill["border-radius"], pill.padding, pill.border, pill.background, pill["box-shadow"], pill["max-width"]],
		["inline-flex", "999px", "5px 11px", "1px solid var(--line)", "var(--panel)", "0 6px 18px -10px rgba(20,38,68,.35)", "100%"]);
	assert.equal(rule(".ai-acts")["margin-right"], "-5px");
	// Its buttons are small pills of 11.5 px; Stop is the dark one (the light theme's ink, the dark theme's white).
	const act = rule(".ai-pill .ai-act");
	assert.deepEqual([act["border-radius"], act.padding, act.font], ["999px", "3px 9px", "500 11.5px/1.25 var(--font-sans)"]);
	const stop = rule(".ai-pill .ai-stop");
	assert.deepEqual([stop.background, stop.color], ["#18181b", "#fff"]);
	assert.deepEqual([rule(':root[data-theme="dark"] .ai-pill .ai-stop').background, rule(':root[data-theme="dark"] .ai-pill .ai-stop').color], ["linear-gradient(#fafafa,#e5e5e5)", "#0a0a0a"]);
	// A hover shows on both themes' Stop: the light one lighter, the dark one greyer.
	assert.equal(rule(".ai-pill .ai-stop:hover").background, "#3f3f46");
	assert.equal(rule(':root[data-theme="dark"] .ai-pill .ai-stop:hover').background, "#d4d4d8");
	// Drawn: a pill (no card, no dialog), the LED bench.css's 7 px .b-led, Stop the last button wherever it shows.
	let stops = 0;
	for (const [name, a] of PILLS) {
		const b = badgeOf(a, O)!;
		assert.equal(b.row, name);
		const { section, cls, buttons } = parts(await drawn(a));
		assert.ok(has(cls, "ai-pill") && !has(cls, "ai-card") && !/role=/.test(section), `${name}: ${section}`);
		assert.deepEqual(buttons.filter((x) => has(x.cls, "ai-act")).length, b.buttons.length, `${name}: one pill per button`);
		if (!b.buttons.includes("stop")) continue;
		stops++;
		const last = buttons.at(-1)!;
		assert.ok(has(last.cls, "ai-stop") && last.text === "Stop", `${name}: Stop is last`);
		assert.match(last.html, /<svg [^>]*width="9" height="9"/, `${name}: its 9 px square`);
	}
	assert.equal(stops, 6);
	assert.deepEqual([rule("#android .b-led", BENCH_RULES).width, rule("#android .b-led", BENCH_RULES).height], ["7px", "7px"]);
});

test("badge: blue is the only tone; no amber, green or red ring; every focus ring in the workbench is the ink", async () => {
	// The LED is agentDot's (the rail's dot): blue while the AI is connected and acts, amber while it needs the person or
	// lost its link, none while paused, on the person's turn, stopped or waiting for an AI.
	const want: Record<string, "ai" | "warn" | null> = { driving: "ai", connected: "ai", connecting: "ai", saving: "ai", lost: "warn", paused: null, turn: null, linkon: null, stopped: null, tabwait: null };
	const cards: Array<[string, AgentUi]> = [["asks", ui({ state: "asking", ask: PASSWORD, link: on })], ["accept", ui({ link: link("asking", { words: ["maple", "orbit"] }) })]];
	for (const [name, a] of [...PILLS, ...cards]) {
		const b = badgeOf(a, O)!;
		assert.equal(b.led, agentDot(agentTile(a)), `${name}: the rail's map`);
		assert.equal(b.led, name in want ? want[name] : "warn", name);
		const leds = [...(await drawn(a)).matchAll(/<i class="b-led( [a-z]+)?"/g)].map((m) => m[1]?.trim() ?? "off");
		assert.deepEqual(leds, b.led ? [b.led] : [], `${name}: ${leds}`);
	}
	// The strip's rules paint no state in a colour: no tone, no warning, success or error colour, no coloured ring; no
	// accent (its focus rings are the ink); the AI's blue only for the ring round the phone and the tap mark.
	const strip = /\.ai-(top|float|bar|pill|card|say|text|turn|acts|act|stop|go|x|which|kind|reason|who|own|words|note|btns|tap)\b|#left\[data-(ring|dim)\]/;
	const mine = RULES.filter((r) => strip.test(r.sel));
	assert.ok(mine.length > 30, String(mine.length));
	for (const r of mine) {
		const v = Object.values(r.decls).join(";");
		assert.ok(!/var\(--(color-warn|color-ok|color-err|warn|warn-text|ok|ok-text|err|tone)\)|--tone:/.test(v), `${r.sel}: ${v}`);
		assert.ok(!v.includes("var(--color-accent)"), `${r.sel}: no second blue`);
		if (/:focus-visible$/.test(r.sel)) assert.match(r.decls.outline ?? "", /^2px solid var\(--ink\)$/, `${r.sel}: the focus ring is the ink`);
		if (v.includes("var(--ai)")) assert.ok(/\.ai-tap$|data-ring/.test(r.sel), `${r.sel}: blue only for the ring and the tap`);
		if (/\.ai-(pill|card)$/.test(r.sel) && r.decls["box-shadow"]) assert.ok(!/var\(/.test(r.decls["box-shadow"]), `${r.sel}: a shadow, no coloured ring`);
	}
	// So is every focus ring in the workbench (android.css and bench.css, both themes' rules): the ink, never the accent,
	// the AI's blue or a colour of its own. style.css's ring and its fields' (the accent) turn the ink under #android only.
	// Over the phone's picture and on Full screen's black a ring is the ink between two bands of the paper, so it reads
	// on any colour in both themes: one rule for everything in Full screen and the HUD's button on the screen, and the
	// screen's own ring drawn inside its edge (the screen clips what is outside it).
	const TWO_TONE = "#android #left:fullscreen :focus-visible, #android .android-screen > button.files-hud:focus-visible";
	assert.deepEqual(rule(TWO_TONE), { outline: "2px solid var(--ink)", "outline-offset": "2px", "box-shadow": "0 0 0 6px var(--paper)" });
	assert.deepEqual(rule("#android #left #fb:focus-visible"), { outline: "none", "box-shadow": "none" });
	assert.deepEqual(rule("#android .android-screen:has(> #fb:focus-visible)::before"), {
		content: '""', position: "absolute", inset: "0", "z-index": "4", "border-radius": "inherit", "pointer-events": "none",
		"box-shadow": "inset 0 0 0 2px var(--paper), inset 0 0 0 4px var(--ink), inset 0 0 0 6px var(--paper)",
	});
	const rings = [...RULES, ...BENCH_RULES].filter((r) => r.sel.includes(":focus-visible"));
	assert.ok(rings.length >= 15, String(rings.length));
	for (const r of rings) {
		const v = Object.values(r.decls).join(";");
		assert.ok(!/var\(--(color-accent|ai|ai-fill)\)|#[0-9a-f]{3,8}\b|rgba?\(/i.test(v), `${r.sel}: ${v}`);
		for (const k of ["outline", "outline-color", "border-color", "box-shadow"]) {
			if (!r.decls[k] || r.decls[k] === "none" || (k === "box-shadow" && r.sel === TWO_TONE)) continue;
			assert.match(r.decls[k], /var\(--ink\)/, `${r.sel}: its ${k} is the ink`);
		}
	}
	// The two-tone rule outranks every other ring (a state counts as a class), so nothing in Full screen keeps a plain one.
	const spec = (sel: string) => specificity(sel.replace(/:has\(/g, ":is(").replace(/:(?!is\(|not\(|where\()[a-z-]+(?!:)/g, "[data-x]").replace(/\[data-x\]:(before|after)/, "::$1"));
	const top = spec("#android #left:fullscreen :focus-visible");
	for (const r of rings.filter((x) => x.sel !== TWO_TONE && !x.sel.startsWith("#android #left #fb") && !x.sel.includes("::before"))) {
		for (const alt of r.sel.split(/,(?![^()]*\))/).map((x) => x.trim())) assert.ok(compareSpecificity(top, spec(alt)) > 0, `${alt} outranks the two-tone ring`);
	}
	assert.deepEqual(rule("#android :focus-visible", BENCH_RULES), { "outline-color": "var(--ink)" });
	assert.deepEqual(rule("#android .field:focus-visible", BENCH_RULES), {
		"border-color": "color-mix(in srgb, var(--ink) 70%, transparent)", "box-shadow": "0 0 0 3px color-mix(in srgb, var(--ink) 25%, transparent)",
	});
	const site = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
	assert.match(site, /\n\t:focus-visible \{ outline: 2px solid var\(--color-accent\); outline-offset: 2px; \}/, "the site's own ring");
	assert.match(site, /&:focus-visible \{ @apply border-accent\/70 outline-none ring-3 ring-accent\/25; \}/, "the site's fields'");
	assert.deepEqual([rule("#android", BENCH_RULES)["--ink"], rule(':root[data-theme="dark"] #android', BENCH_RULES)["--ink"]], ["#171717", "#ededed"]);
	// The pill and the cards carry no tone of their own: their state is a data attribute that no rule colours.
	for (const r of mine) assert.ok(!/data-state/.test(r.sel), `${r.sel}: no rule by state`);
	// The rail's dot, the AI panel's state line and the cards' heads take the same map (Rail.tsx, AgentPanel.tsx).
	assert.match(src("Rail.tsx"), /const dot = useAndroidUi\(\(s\) => agentDot\(agentTile\(agentOf\(s\)\)\)\);/);
	assert.match(src("AgentPanel.tsx"), /const dot = agentDot\(agentTile\(agent\)\);/);
	// The panel's LED is that dot except the link's own error and warning (android-ui.test.ts draws each).
	assert.match(src("AgentPanel.tsx"), /const tone = link\.state === "no_path" \? "err" : link\.state === "old" \? "warn" : dot;/);
});

test("card: the accept card is its own 300 px card, the check words in Jersey 10 at 32 px with a dashed border, Accept primary and Refuse", async () => {
	const card = rule(".ai-card");
	assert.deepEqual([card.width, card["border-radius"], card.padding, card.gap, card.border, card.background],
		["min(300px, 100%)", "16px", "14px", "8px", "1px solid var(--line)", "var(--panel)"]);
	assert.equal(card["box-shadow"], "0 22px 48px -22px rgba(20,38,68,.55), 0 2px 4px rgba(20,38,68,.06)");
	assert.equal(rule(".ai-card-head").font, "600 14px/1.3 var(--font-sans)");
	const words = rule(".ai-words");
	assert.deepEqual([words.font, words.border, words["border-radius"], words.background, words["text-align"]],
		['400 32px/1 "kw-wordmark", var(--font-mono)', "1px dashed var(--line)", "10px", "var(--sub)", "center"]);
	// The AI panel's state line shows the same words in the same face, 24 px to fit its line.
	assert.equal(rule(".ai-line .ai-words")["font-size"], "24px");
	// Its buttons are the bench's raised ones, 34 px high, two in a row.
	assert.equal(rule("#android .ai-card .b-btn").height, "34px");
	assert.equal(rule(".ai-btns")["grid-template-columns"], "repeat(2, minmax(0, 1fr))");
	// Drawn: its own card (not the pill grown), an alert dialog headed by its question with the amber LED; the words;
	// Accept the primary, then Refuse, and no other button.
	const html = await drawn(ui({ link: link("asking", { words: ["maple", "orbit"], who: "made-up-client" }) }));
	const { section, cls, buttons } = parts(html);
	assert.ok(has(cls, "ai-card") && !has(cls, "ai-pill") && / role="alertdialog"/.test(section), section);
	assert.match(html, /<h2 class="ai-card-head" id="ai-acc-title"><i class="b-led warn" aria-hidden="true"><\/i>An AI wants to use this phone<\/h2>/);
	assert.match(html, /<p class="ai-words" id="ai-words"><span class="sr-only">The check words: <\/span><span>maple<\/span><i aria-hidden="true">·<\/i><span>orbit<\/span><\/p>/);
	assert.deepEqual(buttons.map((x) => [x.text, x.main, has(x.cls, "b-btn"), has(x.cls, "primary")]), [["Accept", true, true, true], ["Refuse", false, true, false]]);
});

test("card: the hand-over card has Stop as a third button", async () => {
	const html = await drawn(ui({ state: "asking", ask: PASSWORD, link: on }));
	const { section, cls, buttons } = parts(html);
	assert.ok(has(cls, "ai-card") && / role="alertdialog"/.test(section), section);
	assert.match(html, /<h2 class="ai-card-head" id="ai-ask-title"><i class="b-led warn" aria-hidden="true"><\/i>The AI needs you<\/h2>/);
	// I'll do it (the main one), Let the AI type it, then Stop: three raised buttons in one row.
	assert.deepEqual(buttons.map((x) => [x.text, x.main, has(x.cls, "primary")]), [["I'll do it", true, true], ["Let the AI type it", false, false], ["Stop", false, false]]);
	assert.ok(buttons.every((x) => has(x.cls, "b-btn")));
	assert.ok(has(buttons[2]!.cls, "ai-stop"));
	assert.match(html, /<div class="ai-btns ai-btns3">/);
	// Its two choices share the row, each at least as wide as its words, Stop as wide as its word (the grid is
	// .ai-btns's); 8 px sides leave "Let the AI type it" room inside its border in the 300 px card.
	assert.equal(rule(".ai-btns3")["grid-template-columns"], "minmax(min-content, 1fr) minmax(min-content, 1fr) auto");
	assert.equal(rule("#android .ai-btns3 > .b-btn")["padding-inline"], "8px");
	assert.equal(rule(".ai-btns").display, "grid");
	// Its kind a neutral chip (mono 10.5 px, the line's border), the reason in the AI's own words.
	assert.match(html, /<p class="ai-kind"><svg [^>]*>[\s\S]*?<\/svg>Password<\/p>/);
	const kind = rule(".ai-kind");
	assert.deepEqual([kind.font, kind.border, kind.color], ["500 10.5px/1.4 var(--font-mono)", "1px solid var(--line)", "var(--muted)"]);
	assert.match(html, /<p class="ai-reason" id="ai-ask-reason"><bdi>Type the password for Made-up Shop<\/bdi><\/p>/);
	// What each choice means stays on the card, under them.
	assert.ok(html.includes(ASK_MINE_NOTE) && html.includes(askLetNote("password")));
	// Stop on the card is the session's Stop, and leaves the focus in the badge, as on the pill.
	assert.match(src("AgentAsk.tsx"), /onClick=\{\(\) => press\("stop"\)\}/);
});

test("ring: 2 px blue with a 2 px gap while the AI acts", () => {
	// Wide: round the bezel, a 2 px gap of the paper, then 2 px of the AI's blue; the frame keeps its own shadows.
	const wide = rule('#android[data-layout="wide"] #left[data-ring]:not(:fullscreen) .android-frame');
	assert.equal(wide["box-shadow"], "inset 0 0 0 1px rgb(255 255 255 / 8%), 0 0 0 2px var(--paper), 0 0 0 4px var(--ai), 0 18px 40px -10px rgb(0 0 0 / 80%)");
	assert.equal(rule(".android-frame")["box-shadow"], "inset 0 0 0 1px rgb(255 255 255 / 8%), 0 18px 40px -10px rgb(0 0 0 / 80%)", "the same shadows without it");
	// Edge to edge (stacked) or filling the screen: 2 px of blue on the screen's own edge.
	const edge = rule(':is(#android[data-layout="stack"] #left[data-ring], #android #left[data-ring]:fullscreen) .android-screen::after');
	assert.equal(edge.border, "2px solid var(--ai)");
	assert.ok(!RULES.some((r) => /data-ring/.test(r.sel) && "outline" in r.decls), "no outline ring");
	// Phone.tsx sets it from the badge, which rings only while the AI drives (the ring test above).
	assert.match(src("Phone.tsx"), /data-ring=\{b\?\.ring \|\| undefined\}/);
});

/** A phone the AI taps on: a screenshot of 1080 x 1920 to point at, every touch recorded. */
function tapPhone() {
	const touches: string[] = [];
	const phone: ActPhone = {
		tree: () => Promise.reject(new Error("no tree here")),
		setText: () => Promise.reject(new Error("no text here")),
		touch: { tablet: (x, y) => void touches.push(`at ${x} ${y}`), finger: (d) => void touches.push(d ? "down" : "up"), back: () => void touches.push("back") },
		key: () => {},
		allApps: () => Promise.resolve(),
		draw: () => false,
		shot: () => ({ w: 1080, h: 1920 }),
	};
	return { phone, touches };
}

test("tap: a tap of the AI draws one mark at its place for 600 ms", async (t) => {
	const { TapMark } = await loadTsx(new URL("../src/components/android/AgentBadge.tsx", import.meta.url));
	// The mark's own timer only (the agent's clock is the fake one); loaded first, as the loader waits on real timers.
	t.mock.timers.enable({ apis: ["setTimeout"] });
	const mark = runHooks(TapMark as () => null, {});
	t.after(() => mark.unmount());
	const marks = () => findAll(mark.render(), (e) => e.props.className === "ai-tap");
	assert.equal(marks().length, 0, "no mark before a tap");
	// The AI taps a quarter across and three quarters down a 1080 x 1920 screenshot; onTap gives the place as a share.
	const c = fakeClock();
	const { phone, touches } = tapPhone();
	const act = agentAct(phone, new Refs(), c.clock);
	const seen: Array<{ x: number; y: number }> = [];
	const off = onTap((p) => void seen.push(p));
	await c.run(act.tap({ x: 270, y: 1440 }, {}, new AbortController().signal));
	off();
	assert.deepEqual(seen, [{ x: 0.25, y: 0.75 }]);
	assert.deepEqual(touches, ["at 0.25 0.75", "down", "up"]);
	const [m] = marks();
	assert.equal(marks().length, 1);
	assert.deepEqual([m!.props.style, m!.props["aria-hidden"]], [{ left: "25%", top: "75%" }, "true"]);
	assert.equal(TAP_MARK_MS, 600);
	t.mock.timers.tick(599);
	assert.equal(marks().length, 1, "still there at 599 ms");
	t.mock.timers.tick(1);
	assert.equal(marks().length, 0, "gone at 600 ms");
	// Two taps in a row: one mark, at the second's place, for 600 ms from it.
	await c.run(act.tap({ x: 540, y: 960 }, {}, new AbortController().signal));
	t.mock.timers.tick(300);
	await c.run(act.tap({ x: 108, y: 192 }, { long: true }, new AbortController().signal));
	assert.deepEqual(marks().map((x) => x.props.style), [{ left: "10%", top: "10%" }]);
	t.mock.timers.tick(599);
	assert.equal(marks().length, 1);
	t.mock.timers.tick(1);
	assert.equal(marks().length, 0);
	// Unmounted, it marks no more.
	mark.unmount();
	await c.run(act.tap({ x: 540, y: 960 }, {}, new AbortController().signal));
	assert.equal(findAll(mark.out, (e) => e.props.className === "ai-tap").length, 0);
	// Its look: an 18 px ring of 2 px blue with an 18 % fill, centred on the place; it fades in 600 ms, and under
	// reduced motion it is a still dot for its 600 ms.
	const tap = rule(".ai-tap");
	assert.deepEqual([tap.width, tap.height, tap.border, tap["border-radius"], tap.background, tap.translate, tap["pointer-events"]],
		["18px", "18px", "2px solid var(--ai)", "50%", "color-mix(in srgb, var(--ai) 18%, transparent)", "-50% -50%", "none"]);
	assert.equal(tap.animation, "ai-tap .6s ease-out both");
	const still = CSS.indexOf("@media (prefers-reduced-motion: reduce) {", CSS.indexOf(".ai-tap {"));
	assert.ok(still > 0);
	const dot = rulesOf(CSS.slice(still, CSS.indexOf("\n}", still) + 2)).find((r) => r.sel === ".ai-tap")?.decls ?? {};
	assert.deepEqual([dot.width, dot.height, dot.border, dot.background, dot.animation], ["10px", "10px", "0", "var(--ai)", "none"], "a still dot");
	// Phone.tsx draws it on the screen, inside #left (so full screen shows it too).
	const phoneSrc = src("Phone.tsx");
	const screen = phoneSrc.slice(phoneSrc.indexOf('<div className="android-screen">'), phoneSrc.indexOf("<AgentBadge />"));
	assert.ok(screen.includes("<TapMark />"), "on the screen");
});

test("status: AI driving on blue while the AI acts, AI paused · your turn in grey while it waits for the person", async () => {
	const cases: Array<[AgentUi, "driving" | "turn" | null]> = [
		[ui({ state: "driving", step: "Swipe up", link: on }), "driving"], [ui({ state: "driving", step: null, link: on }), "driving"],
		[ui({ state: "paused", link: on }), "turn"], [ui({ state: "asking", ask: PASSWORD, link: on }), "turn"], [ui({ state: "person", ask: PASSWORD, link: on }), "turn"],
		[ui({ state: "accepted", link: on }), null], [ui({ state: "saving", link: on }), null], [ui({ state: "driving", step: "Swipe up", link: link("lost") }), null],
		[ui({ link: link("asking", { words: ["maple", "orbit"] }) }), null], [ui({ link: link("waiting") }), null], [ui({ state: "stopped", link: link("off"), linked: true }), null],
	];
	for (const [a, want] of cases) assert.equal(statusAi(badgeOf(a, O)), want, `${a.state} ${a.link?.state}`);
	assert.equal(statusAi(null), null);
	assert.deepEqual([STATUS_AI_DRIVING, STATUS_AI_TURN], ["AI driving", "AI paused · your turn"]);
	// StatusBar.tsx draws it right after the phone's box; bench.css paints it.
	assert.match(src("StatusBar.tsx"), /\{ai && <span className="b-status-ai" data-tone=\{ai\}>\{ai === "driving" \? STATUS_AI_DRIVING : STATUS_AI_TURN\}<\/span>\}/);
	const bar = src("StatusBar.tsx");
	assert.ok(bar.indexOf('id="status-box"') < bar.indexOf('className="b-status-ai"') && bar.indexOf('className="b-status-ai"') < bar.indexOf("b-status-facts"));
	const blue = rule("#android .b-status-ai", BENCH_RULES);
	assert.deepEqual([blue.background, blue.color], ["var(--ai-fill)", "#fff"], "the AI's blue made for white words");
	const grey = rule('#android .b-status-ai[data-tone="turn"]', BENCH_RULES);
	assert.deepEqual([grey.background, grey.color], ["var(--muted)", "var(--paper)"]);
});

test("badge: the ring only while driving, the dim only while it asks for the person", () => {
	const cases: Array<[AgentUi, boolean, boolean]> = [
		[ui({ state: "driving", step: "Swipe up", link: on }), true, false],
		[ui({ state: "driving", step: null, link: on }), true, false],
		[ui({ state: "accepted", link: on }), false, false],
		[ui({ state: "paused", link: on }), false, false],
		[ui({ state: "asking", ask: PASSWORD, link: on }), false, true],
		[ui({ state: "person", ask: PASSWORD, link: on }), false, false],
		[ui({ state: "saving", link: on }), false, false],
		[ui({ state: "driving", step: "Swipe up", link: link("lost") }), false, false],
		[ui({ link: link("asking", { words: ["maple", "river"] }) }), false, false],
		[ui({ link: link("connecting") }), false, false],
		[ui({ link: link("waiting") }), false, false],
		[ui({ state: "stopped", link: link("off") }), false, false],
	];
	for (const [a, ring, dim] of cases) {
		const b = badgeOf(a, O)!;
		assert.deepEqual([b.ring, b.dim], [ring, dim], `${a.state} ${a.link?.state}`);
	}
});

test("badge: nothing shows in state off with the mode off on a person's phone or for a share viewer", () => {
	assert.equal(badgeOf(AGENT_NONE, O), null);
	assert.equal(badgeOf(ui({ link: link("off") }), O), null);
	assert.equal(badgeOf(ui({ link: link("off"), linked: true }), O), null, "after the mode went off");
	assert.equal(badgeStrip(ui({ link: link("off") }), O), false);
	// A share viewer, and a phone whose session ended, show nothing in any state.
	for (const a of [ui({ link: link("waiting") }), ui({ state: "driving", step: "Swipe up", link: on }), ui({ state: "stopped", link: link("off") }), ui({ by: "agent", note: "Press Allow in Chrome's question." })]) {
		assert.equal(badgeOf(a, { ...O, viewer: true }), null);
		assert.equal(badgeOf(a, { ...O, hidden: true }), null);
		assert.equal(badgeStrip(a, { hidden: false, viewer: true }), false);
	}
});

test("badge: a person's phone after Stop shows AI stopped with the switch off", () => {
	const stopped = ui({ state: "stopped", link: link("off"), linked: true, steps: [{ id: 1, at: 0, text: "You stopped the AI", by: "person" }] });
	const b = badgeOf(stopped, O)!;
	assert.deepEqual([b.row, b.text, b.buttons], ["stopped", "AI stopped · the link is off", ["show_switch", "dismiss"]]);
	assert.equal(badgeStrip(stopped, O), true, "the strip stays while it shows");
	// The mode on again: the link's own row (a new link waits); the cross (dismiss: the state off): nothing.
	assert.deepEqual(row(badgeOf({ ...stopped, link: link("waiting") }, O)), ["AI link on · waiting for an AI", []]);
	assert.equal(badgeOf({ ...stopped, state: "off" }, O), null);
	assert.equal(badgeStrip({ ...stopped, state: "off" }, O), false);
	// A new AI's card while stopped (the mode on again): the accept card.
	assert.equal(badgeOf({ ...stopped, link: link("asking", { words: ["maple", "river"] }) }, O)!.card, "accept");
});

test("badge: Stop stops an AI that holds the phone, else turns the person's link off; the mode on again ends AI stopped", async (t) => {
	const calls: string[] = [];
	const before = androidUi.get().agent;
	setAgentApi({ stop: () => void calls.push("stop"), goOn: () => void calls.push("go on") } as unknown as AgentApi);
	setAgentLinkApi({ off: (why: string) => void calls.push(`off ${why}`), on: async () => void calls.push("on") } as unknown as AgentLink);
	t.after(() => {
		setAgentApi(null);
		setAgentLinkApi(null);
		androidUi.set({ agent: before });
	});
	const phone = androidUi.get().agent.phone;
	for (const state of ["accepted", "driving", "paused", "asking", "person", "saving"] as const) {
		uiAgent(phone, () => ({ state, link: on }));
		agentStop();
	}
	assert.deepEqual(calls.splice(0), Array(6).fill("stop"));
	// Connecting after Accept: nothing holds the phone yet; the session's Stop shows AI stopped and turns the link off.
	uiAgent(phone, () => ({ state: "off", link: link("connecting") }));
	agentStop();
	assert.deepEqual(calls.splice(0), ["stop"]);
	// Stopped with a link on (the mode on again, connecting): the link goes off.
	uiAgent(phone, () => ({ state: "stopped", link: link("connecting") }));
	agentStop();
	assert.deepEqual(calls.splice(0), ["off stop"]);
	// After Stop the mode on again: the stopped row ends (goOn with no AI held is its cross), then a new link.
	uiAgent(phone, () => ({ state: "stopped", link: link("off"), linked: true }));
	uiAgentHuman();
	await agentSwitch(true);
	assert.deepEqual(calls.splice(0), ["go on", "on"]);
});

test("title: the agent's phone, the asking phone and the accept card", () => {
	assert.equal(agentTitle("made-up-phone-7", "17", AGENT_NONE), "made-up-phone-7 · Android 17");
	assert.equal(agentTitle("made-up-phone-7", "17", ui({ state: "driving", step: "Swipe up", link: on })), "made-up-phone-7 · Android 17");
	assert.equal(agentTitle("shopping", "17", ui({ by: "agent", state: "driving", step: "Swipe up", link: on })), "shopping · Android 17 · AI");
	assert.equal(agentTitle("shopping", "16", ui({ by: "agent" })), "shopping · Android 16 · AI");
	assert.equal(agentTitle("made-up-phone-7", "17", ui({ state: "asking", ask: PASSWORD, link: on })), "The AI needs you · made-up-phone-7");
	assert.equal(agentTitle("shopping", "17", ui({ by: "agent", state: "asking", ask: PAYMENT, link: on })), "The AI needs you · shopping");
	assert.equal(agentTitle("made-up-phone-7", "17", ui({ link: link("asking", { words: ["maple", "river"] }) })), "An AI wants to use this phone · made-up-phone-7");
	// The person's turn and the end of the card: the phone's own title again.
	assert.equal(agentTitle("made-up-phone-7", "17", ui({ state: "person", ask: PASSWORD, link: on })), "made-up-phone-7 · Android 17");
	assert.equal(agentTitle("made-up-phone-7", "17", ui({ link: link("connecting") })), "made-up-phone-7 · Android 17");
	// android.ts titles the tab with it.
	assert.ok(/const title = t \? agentTitle\(t\.name, version, agentOf\(s\)\) : "wasmdroid";/.test(readFileSync(new URL("../src/android.ts", import.meta.url), "utf8")), "android.ts's title");
});

test("full screen: the strip and cards are inside #left", () => {
	const phone = src("Phone.tsx");
	const left = phone.slice(phone.indexOf('<main id="left"'), phone.indexOf("</main>"));
	assert.ok(left.includes("<AgentBadge />") && left.includes("<TapMark />"), "the strip and the tap mark in #left, which Full screen shows");
	const badge = src("AgentBadge.tsx");
	const bar = badge.slice(badge.indexOf('className={b.card ? "ai-bar ai-card" : "ai-bar ai-pill"}'));
	assert.ok(bar.length < badge.length && bar.includes("<AgentAsk ") && bar.includes("<AgentAccept "), "both cards in the strip's section");
	// Full screen places it beside the phone on a wide window, else over its top edge.
	const css = readFileSync(new URL("../src/android.css", import.meta.url), "utf8");
	assert.ok(css.includes("#android #left:fullscreen .ai-top {"), "its place in full screen");
	assert.match(css, /@media \(min-aspect-ratio: 1\/1\) \{\n\t#android #left:fullscreen \.ai-top \{ top: 20px; left: calc\(50% \+ 50cqh \* var\(--pw\) \/ var\(--ph\) \+ 20px\); right: 20px;/);
});

test("cards: the accept card and the hand-over card say Android 17 Lite for a lite running phone, from the phone's own kind", () => {
	for (const f of ["AgentAccept.tsx", "AgentAsk.tsx"]) {
		const s = src(f);
		assert.ok(s.includes("const lite = useAndroidUi((s) => s.kind === \"lite\");"), `${f}: the running phone's kind`);
		assert.ok(s.includes("cardAndroid(android, lite)"), f);
	}
	const a = readFileSync(new URL("../src/android.ts", import.meta.url), "utf8");
	assert.ok(a.includes("uiKind(variant);"), "the store's kind is the running phone's (enterPhone)");
});
