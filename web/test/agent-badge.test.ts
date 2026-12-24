// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the badge over the stage (src/agent-badge.ts): its row and buttons in each state, the hand-over card
// and the accept card, the ring and the dim, the strip, the tab's title; and where the components put them
// (AgentBadge.tsx, AgentAsk.tsx, AgentAccept.tsx inside #left). Every name, word and step is made up.
//
//   node --test web/test/agent-badge.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { agentTitle, badgeFloats, badgeOf, badgeStrip, cardDescribedBy, type Badge, type BadgeOpts } from "../src/agent-badge.ts";
import { FLOAT_MAX, FLOAT_SIDE, FLOAT_TOP } from "../src/android-layout.ts";
import type { AgentLink, LinkUi } from "../src/agent-link.ts";
import type { AgentApi } from "../src/android-agent.ts";
import { AGENT_NONE, agentStop, agentSwitch, androidUi, setAgentApi, setAgentLinkApi, uiAgent, uiAgentHuman, type AgentUi } from "../src/android-ui.ts";
import { ACCEPT_ADDR, ACCEPT_NET, ACCEPT_REFUSE_NOTE, ACCEPT_WORDS_NOTE, ASK_MINE_NOTE, askLet, askLetNote } from "../src/wasmdroid-text.ts";

const O: BadgeOpts = { name: "made-up-phone-7", hidden: false, viewer: false };
const link = (state: LinkUi["state"], more: Partial<LinkUi> = {}): LinkUi => ({ on: state !== "off", state, shown: null, words: null, who: null, path: null, ...more });
const ui = (more: Partial<AgentUi>): AgentUi => ({ ...AGENT_NONE, ...more });
const PASSWORD = { kind: "password" as const, reason: "Type the password for Made-up Shop" };
const PAYMENT = { kind: "payment" as const, reason: "Pay €18.40 to Made-up Shop for 6 items, delivered tomorrow 9:00 to 11:00" };
const on = link("connected", { path: "direct", who: "made-up-client" });
const row = (b: Badge | null) => b && [b.text, b.buttons];
const src = (name: string) => readFileSync(new URL(`../src/components/android/${name}`, import.meta.url), "utf8");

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

test("badge: Stop's square is filled, on its button, the stopped row and the Steps' Stop rows", () => {
	const icons = readFileSync(new URL("../src/components/icons.tsx", import.meta.url), "utf8");
	assert.match(icons, /export const StopFillIcon = \(p: P\) => <Icon \{\.\.\.p\}><rect x="6\.5" y="6\.5" width="11" height="11" rx="1\.5" fill="currentColor" \/><\/Icon>;/);
	const badge = src("AgentBadge.tsx");
	assert.match(badge, /className="ai-act ai-stop" onClick=\{go\}><StopFillIcon size=\{14\} \/>\{BADGE_STOP\}/);
	assert.match(badge, /stopped: StopFillIcon,/);
	assert.ok(!/\bStopIcon\b/.test(badge), "no outlined square in the badge");
	assert.match(src("AgentPanel.tsx"), /if \(t\.startsWith\("Stop "\)\) return <StopFillIcon size=\{14\} \/>;/);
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

test("full screen: the badge and both cards are inside #left", () => {
	const phone = src("Phone.tsx");
	const left = phone.slice(phone.indexOf('<main id="left"'), phone.indexOf("</main>"));
	assert.ok(left.includes("<AgentBadge />"), "the badge in #left, which Full screen shows");
	assert.ok(phone.indexOf("<PhoneName />") < phone.indexOf("<AgentBadge />"), "after the name label");
	const badge = src("AgentBadge.tsx");
	const bar = badge.slice(badge.indexOf('className="ai-bar"'));
	assert.ok(bar.includes("<AgentAsk ") && bar.includes("<AgentAccept "), "both cards grow out of the badge");
	// Full screen places it beside the phone on a wide window, else over its top edge.
	const css = readFileSync(new URL("../src/android.css", import.meta.url), "utf8");
	assert.ok(css.includes("#android #left:fullscreen .ai-top {"), "its place in full screen");
	assert.match(css, /@media \(min-aspect-ratio: 1\/1\) \{\n\t#android #left:fullscreen \.ai-top \{ top: 20px; left: calc\(50% \+ 50cqh \* var\(--pw\) \/ var\(--ph\) \+ 20px\); right: 20px;/);
});

test("float: on a stacked page, outside full screen, the badge leaves #left for the window's top while its place scrolled away", () => {
	assert.equal(badgeFloats({ stack: true, full: false, above: true }), true);
	assert.equal(badgeFloats({ stack: true, full: false, above: false }), false, "its place in view: on the stage");
	assert.equal(badgeFloats({ stack: true, full: true, above: true }), false, "full screen shows #left alone");
	assert.equal(badgeFloats({ stack: false, full: false, above: true }), false, "a wide page's stage does not scroll");
	// The slot: fixed, outside #left (whose size containment holds a fixed child), 6 px from the top, 8 px sides, 440 px at most.
	assert.deepEqual([FLOAT_TOP, FLOAT_SIDE, FLOAT_MAX], [6, 8, 440]);
	const css = readFileSync(new URL("../src/android.css", import.meta.url), "utf8");
	assert.match(css, /\n\.ai-float \{ position: fixed; z-index: 45; top: max\(6px, var\(--st\)\); left: 8px; right: 8px; max-width: 440px; margin-inline: auto; \}/);
	assert.match(css, /\n\.ai-mark \{ position: absolute; top: 0; left: 0; width: 1px; height: 1px; pointer-events: none; visibility: hidden; \}/);
	const badge = src("AgentBadge.tsx");
	// A 1 px mark at the badge's place in #left, watched against the window's top less 6 px.
	assert.match(badge, /<div className="ai-top"><i className="ai-mark" ref=\{mark\} aria-hidden="true" \/>\{!floatIn && section\}<\/div>/);
	assert.match(badge, /\{floatIn && createPortal\(<div className="ai-float">\{section\}<\/div>, floatIn\)\}/);
	assert.match(badge, /new IntersectionObserver\(/);
	assert.match(badge, /rootMargin: `-\$\{FLOAT_TOP\}px 0px 0px 0px`/);
	assert.match(badge, /badgeFloats\(\{ stack, full, above: !e\.isIntersecting && e\.boundingClientRect\.top < \(e\.rootBounds\?\.top \?\? FLOAT_TOP\) \}\)/);
	// Its host is #android, so the float is out of the stage but in the page; the focus stays where it was across the move.
	assert.match(badge, /el\.closest<HTMLElement>\("#android"\)/);
	assert.match(badge, /useLayoutEffect\(\(\) => \{\n\t\tconst at = moved\.current;/);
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
