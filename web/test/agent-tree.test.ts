// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the element tree (src/agent-tree.ts): roles, names, the snapshot text and its refs, locators and
// find's errors, on made-up trees in the ui helper's line format (test/agent-trees.ts).
//
//   node --test web/test/agent-tree.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { AgentError, type AgentCode } from "../src/agent-error.ts";
import { matches, parseTree, Refs, SHOWN_MAX, type Locator, type Role, type ShownNode, type UiTree } from "../src/agent-tree.ts";
import { F, FENNEC_FORM_TREE, LOGIN_TREE, ON, PERMISSION_TREE, SETTINGS_TREE, TAP, treeLine, type LineNode } from "./agent-trees.ts";

const W = "android.widget.";
const tree = (nodes: LineNode[]) => parseTree(treeLine(nodes));
const names = (ns: Array<{ name: string }>) => ns.map((n) => n.name);
const box = (k: number): LineNode["b"] => [0, 100 * k, 1080, 100 * k + 100];

/** find() must throw this code; its error is returned for more checks. */
function fails(f: () => unknown, code: AgentCode): AgentError {
	try {
		f();
	} catch (e) {
		assert.ok(e instanceof AgentError, String(e));
		assert.equal(e.code, code, e.message);
		return e;
	}
	assert.fail(`no ${code}`);
}

/** The tree's line with one node's text set, as after a fill. */
function withText(line: string, pick: (n: LineNode) => boolean, text: string): string {
	const raw = JSON.parse(line) as { nodes: LineNode[] };
	raw.nodes.find(pick)!.t = text;
	return JSON.stringify(raw);
}

/** The tree's line with nodes put in at one place (k nodes removed there first). */
function edited(line: string, at: number, remove: number, add: LineNode[] = []): UiTree {
	const raw = JSON.parse(line) as { nodes: LineNode[] };
	raw.nodes.splice(at, remove, ...add);
	return parseTree(JSON.stringify(raw));
}

test("tree: roles from class and flags", () => {
	const table: Array<[string, number, Pick<LineNode, "t" | "e">, Role]> = [
		[W + "Button", TAP, {}, "button"],
		[W + "ImageButton", TAP, {}, "button"],
		[W + "FrameLayout", TAP, {}, "button"],
		[W + "EditText", TAP | F.editable, {}, "textbox"],
		[W + "EditText", ON, {}, "textbox"],
		["android.view.View", TAP | F.editable, {}, "textbox"],
		["android.view.View", TAP | F.password, {}, "textbox"],
		[W + "Switch", TAP | F.checkable, {}, "switch"],
		[W + "ToggleButton", TAP | F.checkable, {}, "switch"],
		[W + "CheckBox", TAP | F.checkable, {}, "checkbox"],
		[W + "CheckedTextView", TAP | F.checkable, { t: "Chime" }, "checkbox"],
		[W + "RadioButton", TAP | F.checkable, {}, "radio"],
		[W + "SeekBar", ON, {}, "slider"],
		[W + "Spinner", TAP, {}, "combobox"],
		["androidx.recyclerview.widget.RecyclerView", ON | F.scroll, {}, "list"],
		[W + "ScrollView", ON | F.scroll, {}, "list"],
		["android.webkit.WebView", ON | F.scroll, {}, "web"],
		[W + "ImageView", ON, { e: "Logo" }, "image"],
		[W + "TextView", ON, { t: "Hello" }, "text"],
		[W + "TextView", TAP, { t: "Forgot it?" }, "text"],
		["android.view.View", ON, { t: "A paragraph" }, "text"],
		["androidx.appcompat.app.ActionBar$Tab", TAP | F.selected, {}, "tab"],
		["com.google.android.material.tabs.TabLayout$TabView", TAP | F.selected, {}, "tab"],
		["com.google.android.material.tabs.TabLayout$TabView", TAP, { t: "Albums" }, "tab"],
		// Containers and decorations: group.
		["androidx.recyclerview.widget.RecyclerView", ON, {}, "group"],
		[W + "ImageView", ON, {}, "group"],
		[W + "LinearLayout", ON, {}, "group"],
		["", ON, {}, "group"],
	];
	const t = tree(table.map(([c, f, s], k) => ({ d: 0, c, f, b: box(k % 19), ...s })));
	assert.deepEqual(t.nodes.map((n) => n.role), table.map((r) => r[3]));
	// An ImageView without a description that takes a tap is a button.
	assert.equal(tree([{ d: 0, c: W + "ImageView", f: TAP, b: box(0) }]).nodes[0]!.role, "button");
});

test("tree: a name is the text, else the description, else the hint, else the short id", () => {
	const i = "com.example.app:id/send_button";
	const t = tree([
		{ d: 0, c: W + "Button", t: "Send", e: "Send it", n: "Message", i, f: TAP, b: box(0) },
		{ d: 0, c: W + "Button", e: "Send it", n: "Message", i, f: TAP, b: box(1) },
		{ d: 0, c: W + "TextView", n: "Message", i, f: ON, b: box(2) },
		{ d: 0, c: W + "Button", i, f: TAP, b: box(3) },
		{ d: 0, c: W + "Button", i: "send_button", f: TAP, b: box(4) },
		{ d: 0, c: W + "Button", f: TAP, b: box(5) },
	]);
	assert.deepEqual(names(t.nodes), ["Send", "Send it", "Message", "send_button", "send_button", ""]);
	assert.deepEqual(t.nodes.map((n) => [n.text, n.desc, n.hint, n.id]).slice(0, 2), [["Send", "Send it", "Message", i], ["", "Send it", "Message", i]]);
});

test("tree: a textbox is named by its hint, else its description, else its short id, else its text", () => {
	const i = "com.example.app:id/email";
	const t = tree([
		{ d: 0, c: W + "EditText", t: "a@b.c", e: "Your address", n: "Email", i, f: TAP | F.editable, b: box(0) },
		{ d: 0, c: W + "EditText", t: "a@b.c", e: "Your address", i, f: TAP | F.editable, b: box(1) },
		{ d: 0, c: W + "EditText", t: "a@b.c", i, f: TAP | F.editable, b: box(2) },
		{ d: 0, c: W + "EditText", t: "a@b.c", f: TAP | F.editable, b: box(3) },
		{ d: 0, c: "android.view.View", t: "a@b.c", n: "Email", f: TAP | F.editable, b: box(4) },
		{ d: 0, c: W + "EditText", f: TAP | F.editable, b: box(5) },
	]);
	assert.deepEqual(names(t.nodes), ["Email", "Your address", "email", "a@b.c", "Email", ""]);
	assert.deepEqual(t.nodes.map((n) => n.text), ["a@b.c", "a@b.c", "a@b.c", "a@b.c", "a@b.c", ""]);
});

test("snapshot: one shown node a line, indented, as '- button \"Sign in\" [e12]' and '- switch \"Wi-Fi\" [e4] checked'", () => {
	const t = tree([
		{ d: 0, c: W + "FrameLayout", f: ON, b: [0, 0, 1080, 1920] },
		{ d: 1, c: "androidx.recyclerview.widget.RecyclerView", i: "com.android.settings:id/list", f: ON | F.scroll, b: [0, 200, 1080, 1920] },
		{ d: 2, c: W + "LinearLayout", f: TAP, b: [0, 200, 1080, 389] },
		{ d: 3, c: W + "TextView", t: "Internet", f: ON, b: [63, 232, 800, 294] },
		{ d: 3, c: W + "Switch", t: "Wi-Fi", f: TAP | F.checkable | F.checked, b: [912, 263, 1048, 326] },
	]);
	const snap = new Refs().snapshot(t, "interactive");
	assert.equal(snap.text, ['- list "list" [e1]', "  - button [e2]", '    - text "Internet" [e3]', '    - switch "Wi-Fi" [e4] checked'].join("\n"));
	assert.deepEqual(snap.nodes[3], { ref: "e4", role: "switch", name: "Wi-Fi", id: "", bounds: [912, 263, 1048, 326], flags: { clickable: true, checkable: true, checked: true } });

	const login = new Refs().snapshot(parseTree(LOGIN_TREE), "interactive");
	assert.equal(login.text, [
		'- button "Navigate up" [e1]',
		'- text "Lumen Mail" [e2]',
		'- button "Help" [e3]',
		'- list "scroll" [e4]',
		'  - image "Lumen Mail logo" [e5]',
		'  - text "Sign in to Lumen Mail" [e6]',
		'  - textbox "Email" [e7] focused',
		'  - textbox "Password" [e8] password',
		'  - button "Show password" [e9]',
		'  - text "Forgot password?" [e10]',
		'  - checkbox "Keep me signed in" [e11]',
		'  - button "Sign in" [e12]',
		'  - button "Sign in with a passkey" [e13]',
		'  - text "or" [e14]',
		"  - button [e15]",
		'    - text "Continue with a security key" [e16]',
	].join("\n"));
	assert.deepEqual(login.nodes.map((n) => n.ref), login.text.split("\n").map((l) => /\[(e\d+)\]/.exec(l)![1]));
	assert.equal(login.nodes[11]!.id, "com.example.lumen:id/sign_in");
});

test("snapshot: interactive shows a permission dialog's message and its buttons", () => {
	const t = parseTree(PERMISSION_TREE);
	const few = new Refs().snapshot(t, "interactive");
	assert.deepEqual(few.text.split("\n").slice(0, 5), [
		'- text "Allow Shutter to take pictures and record video?" [e1]',
		'- button "While using the app" [e2]',
		'- button "Only this time" [e3]',
		"- button \"Don't allow\" [e4]",
		'- text "Shutter" [e5]',
	]);
	assert.ok(few.text.includes('\n  - button [e15]\n    - image "Photo taken on 1 May" [e16]\n'), few.text);
	assert.ok(!few.text.includes("- group"));
	// "all" adds the groups that have something to show: a description, or an action of their own.
	const g = tree([
		{ d: 0, c: W + "FrameLayout", e: "Camera preview", f: ON, b: box(0) },
		{ d: 1, c: W + "TextView", t: "Ready", f: ON, b: box(0) },
		{ d: 0, c: W + "LinearLayout", f: ON | F.longClick, b: box(1) },
		{ d: 0, c: W + "LinearLayout", i: "com.example.app:id/empty", f: ON, b: box(2) },
	]);
	assert.equal(new Refs().snapshot(g, "interactive").text, '- text "Ready" [e1]');
	assert.equal(new Refs().snapshot(g, "all").text, ['- group "Camera preview" [e1]', '  - text "Ready" [e2]', "- group [e3]"].join("\n"));
});

test("snapshot: a textbox shows its value after a colon, a password field shows none", () => {
	const email = (n: LineNode) => n.i === "com.example.lumen:id/email";
	const password = (n: LineNode) => n.i === "com.example.lumen:id/password";
	const line = withText(withText(LOGIN_TREE, email, "mira.holt@lumen.example"), password, "made-up-secret-7");
	const snap = new Refs().snapshot(parseTree(line), "interactive");
	const lines = snap.text.split("\n");
	assert.equal(lines[6], '  - textbox "Email" [e7] focused: mira.holt@lumen.example');
	assert.equal(lines[7], '  - textbox "Password" [e8] password');
	assert.ok(!snap.text.includes("made-up-secret"));
	// A value that would break the line, or starts with a quote or a space, is quoted; a name that is the text is not repeated.
	const t = tree([
		{ d: 0, c: W + "EditText", t: "line one\nline two", n: "Note", f: TAP | F.editable, b: box(0) },
		{ d: 0, c: W + "EditText", t: ' "quoted"', n: "Title", f: TAP | F.editable, b: box(1) },
		{ d: 0, c: W + "EditText", t: "Only text", f: TAP | F.editable, b: box(2) },
	]);
	assert.equal(new Refs().snapshot(t, "interactive").text, ['- textbox "Note" [e1]: "line one\\nline two"', '- textbox "Title" [e2]: " \\"quoted\\""', '- textbox "Only text" [e3]'].join("\n"));
});

test("snapshot: containers with nothing to show are left out, and the tree stops at 400 nodes with a note", () => {
	const items: LineNode[] = Array.from({ length: 450 }, (_, k) => ({ d: 3, c: W + "Button", t: `Item ${k + 1}`, f: TAP, b: [0, 4 * k, 1080, 4 * k + 4] }));
	const t = tree([
		{ d: 0, c: W + "FrameLayout", f: ON, b: [0, 0, 1080, 1920] },
		{ d: 1, c: W + "LinearLayout", i: "android:id/content", f: ON, b: [0, 0, 1080, 1920] },
		{ d: 2, c: W + "FrameLayout", f: ON, b: [0, 0, 1080, 1920] },
		...items,
		{ d: 0, c: W + "FrameLayout", f: ON, b: [0, 1800, 1080, 1920] },
		{ d: 1, c: W + "ImageView", f: ON, b: [0, 1800, 1080, 1920] },
	]);
	for (const filter of ["interactive", "all"] as const) {
		const snap = new Refs().snapshot(t, filter);
		const lines = snap.text.split("\n");
		assert.equal(snap.nodes.length, SHOWN_MAX);
		assert.equal(lines.length, SHOWN_MAX + 1);
		assert.equal(lines[0], '- button "Item 1" [e1]');
		assert.equal(lines[399], '- button "Item 400" [e400]');
		assert.match(lines[400]!, /^\(50 more not shown: .*400/);
	}
	const small = new Refs().snapshot(tree([{ d: 0, c: W + "FrameLayout", f: ON, b: box(0) }, { d: 1, c: W + "Button", t: "OK", f: TAP, b: box(0) }]), "all");
	assert.equal(small.text, '- button "OK" [e1]');
});

test("snapshot: a name with quotes and line breaks stays on one line", () => {
	const t = tree([{ d: 0, c: W + "Button", t: 'He said "go"\nthen\r\nleft\u2028ok\\', f: TAP, b: box(0) }]);
	const snap = new Refs().snapshot(t, "interactive");
	assert.equal(snap.text, '- button "He said \\"go\\"\\nthen\\r\\nleft\\u2028ok\\\\" [e1]');
	assert.equal(snap.nodes[0]!.name, 'He said "go"\nthen\r\nleft\u2028ok\\');
});

test("locator: every field is ANDed; name is a substring, case ignored; exact and nth", () => {
	const t = parseTree(LOGIN_TREE);
	const m = (l: Locator) => names(matches(t, l));
	assert.deepEqual(m({ name: "sign in" }), ["Sign in to Lumen Mail", "Sign in", "Sign in with a passkey"]);
	assert.deepEqual(m({ role: "button", name: "SIGN IN" }), ["Sign in", "Sign in with a passkey"]);
	assert.deepEqual(m({ role: "button", name: "Sign in", exact: true }), ["Sign in"]);
	assert.deepEqual(m({ role: "button", name: "sign in", exact: true }), []);
	assert.deepEqual(m({ role: "button", name: "sign in", nth: 1 }), ["Sign in with a passkey"]);
	assert.deepEqual(m({ role: "button", name: "sign in", nth: 2 }), []);
	assert.deepEqual(m({ role: "textbox", id: "password" }), ["Password"]);
	assert.deepEqual(m({ id: "com.example.lumen:id/password" }), ["Password"]);
	assert.deepEqual(m({ role: "button", id: "password" }), []);
	assert.deepEqual(m({ text: "FORGOT" }), ["Forgot password?"]);
	assert.deepEqual(m({ desc: "show password", role: "button" }), ["Show password"]);
	assert.deepEqual(m({ desc: "show password", role: "checkbox" }), []);
	assert.deepEqual(m({ role: "textbox" }), ["Email", "Password"]);
});

test("locator: name matches a textbox's hint, not its value", () => {
	const t = parseTree(withText(FENNEC_FORM_TREE, (n) => n.c === W + "EditText" && n.n === "Full name", "Ana Ruiz"));
	assert.deepEqual(matches(t, { name: "ana" }), []);
	assert.deepEqual(matches(t, { role: "textbox", name: "full name" }).map((n) => n.text), ["Ana Ruiz"]);
	assert.deepEqual(matches(t, { text: "ana" }).map((n) => n.role), ["textbox"]);
	// The page's label and the field it names.
	assert.deepEqual(matches(t, { name: "full name" }).map((n) => n.role), ["text", "textbox"]);
});

test("locator: within finds only descendants", () => {
	const t = parseTree(PERMISSION_TREE);
	assert.deepEqual(names(matches(t, { role: "button", within: { id: "button_group" } })), ["While using the app", "Only this time", "Don't allow"]);
	assert.ok(names(matches(t, { role: "button" })).includes("Take a photo"));
	assert.deepEqual(matches(t, { id: "button_group", within: { id: "button_group" } }), []);

	const lists = tree([
		{ d: 0, c: W + "ScrollView", i: "outer", f: ON | F.scroll, b: [0, 0, 1080, 1920] },
		{ d: 1, c: W + "TextView", t: "Row A", f: ON, b: box(1) },
		{ d: 1, c: W + "ListView", i: "inner", f: ON | F.scroll, b: [0, 300, 1080, 900] },
		{ d: 2, c: W + "TextView", t: "Row A", f: ON, b: box(4) },
		{ d: 0, c: W + "TextView", t: "Row A", f: ON, b: box(12) },
	]);
	assert.deepEqual(matches(lists, { role: "list", within: { role: "list" } }).map((n) => n.id), ["inner"]);
	assert.deepEqual(matches(lists, { name: "Row A", within: { id: "inner" } }).map((n) => n.index), [3]);
	assert.deepEqual(matches(lists, { name: "Row A", within: { id: "outer" } }).map((n) => n.index), [1, 3]);
	assert.deepEqual(matches(lists, { name: "Row A", within: { role: "list", nth: 1 } }).map((n) => n.index), [3]);
});

test("locator: a node off screen does not match", () => {
	const t = parseTree(FENNEC_FORM_TREE);
	const seats = t.nodes.filter((n) => n.name === "Reserve a seat");
	assert.equal(seats.length, 10);
	assert.deepEqual(matches(t, { name: "Reserve a seat" }), []);
	// The visible bit alone is not enough: its bounds are below the screen.
	const contact = t.nodes.find((n) => n.name === "Contact us")!;
	assert.equal(contact.visible, false);
	assert.deepEqual(matches(t, { name: "Contact us" }), []);
	// Half on screen is on screen.
	assert.deepEqual(matches(t, { role: "button", name: "Join the club" }).map((n) => n.bounds), [[63, 1827, 1017, 1953]]);
	fails(() => new Refs().find(t, { locator: { name: "Reserve a seat" } }), "not_found");

	const hidden = tree([
		{ d: 0, c: W + "Button", t: "Hidden", f: F.enabled | F.click, b: box(1) },
		{ d: 0, c: W + "Button", t: "Left of it", f: TAP, b: [-500, 0, -100, 100] },
		{ d: 0, c: W + "Button", t: "Flat", f: TAP, b: [0, 100, 1080, 100] },
		{ d: 0, c: W + "Button", t: "Edge", f: TAP, b: [1000, 1800, 1200, 2000] },
	]);
	assert.deepEqual(names(matches(hidden, {})), ["Edge"]);
	assert.deepEqual(names(new Refs().snapshot(hidden, "all").nodes), ["Edge"]);
});

test("find: two matches without nth answer ambiguous with both refs", () => {
	const t = tree([
		{ d: 0, c: W + "FrameLayout", f: ON, b: [0, 0, 1080, 400] },
		{ d: 1, c: W + "Button", t: "OK", f: TAP, b: [0, 0, 540, 100] },
		{ d: 1, c: W + "Button", t: "OK", f: TAP, b: [540, 0, 1080, 100] },
		{ d: 1, c: W + "Button", t: "Cancel", f: TAP, b: [0, 100, 540, 200] },
	]);
	const refs = new Refs();
	const e = fails(() => refs.find(t, { locator: { role: "button", name: "ok" } }), "ambiguous");
	const listed = e.data!.matches as ShownNode[];
	assert.deepEqual(listed.map((s) => s.ref), ["e1", "e2"]);
	assert.equal(e.data!.count, 2);
	assert.ok(e.message.includes('- button "OK" [e1]\n- button "OK" [e2]'), e.message);
	assert.deepEqual(listed.map((s) => refs.find(t, { ref: s.ref }).index), [1, 2]);
	assert.equal(refs.find(t, { locator: { role: "button", name: "ok", nth: 1 } }).index, 2);

	// After a snapshot, ambiguous names the snapshot's own refs.
	const login = parseTree(LOGIN_TREE);
	const l = new Refs();
	l.snapshot(login, "interactive");
	const both = fails(() => l.find(login, { locator: { role: "button", name: "sign in" } }), "ambiguous");
	assert.deepEqual((both.data!.matches as ShownNode[]).map((s) => s.ref), ["e12", "e13"]);
});

test("find: no match names up to five near ones", () => {
	const t = parseTree(LOGIN_TREE);
	const refs = new Refs();
	const e = fails(() => refs.find(t, { locator: { role: "button", name: "Sign on" } }), "not_found");
	const near = e.data!.near as ShownNode[];
	assert.deepEqual(names(near), ["Sign in", "Sign in with a passkey", "Navigate up", "Help", "Sign in to Lumen Mail"]);
	for (const s of near) assert.equal(refs.find(t, { ref: s.ref }).name, s.name);
	assert.ok(e.message.includes(`- button "Sign in" [${near[0]!.ref}]`), e.message);

	const none = fails(() => refs.find(t, { locator: { role: "slider" } }), "not_found");
	assert.deepEqual(none.data!.near, []);
	assert.ok(!none.message.includes("- "), none.message);
});

test("refs: a ref to a textbox still finds it after its text changes", () => {
	const refs = new Refs();
	const snap = refs.snapshot(parseTree(LOGIN_TREE), "interactive");
	const email = snap.nodes.find((s) => s.role === "textbox" && s.name === "Email")!;
	const filled = parseTree(withText(LOGIN_TREE, (n) => n.i === "com.example.lumen:id/email", "mira.holt@lumen.example"));
	const found = refs.find(filled, { ref: email.ref });
	assert.equal(found.id, "com.example.lumen:id/email");
	assert.equal(found.text, "mira.holt@lumen.example");
});

test("refs: ref gives a node the ref it has, or a new one that find knows until the next snapshot", () => {
	const t = parseTree(SETTINGS_TREE);
	const refs = new Refs();
	const snap = refs.snapshot(t, "interactive");
	const vpn = t.nodes.find((n) => n.name === "VPN")!;
	assert.equal(refs.ref(t, vpn), snap.nodes.find((s) => s.name === "VPN")!.ref);
	const group = t.nodes.find((n) => n.role === "group" && n.visible)!;
	const fresh = refs.ref(t, group);
	assert.equal(fresh, `e${snap.nodes.length + 1}`);
	assert.equal(refs.ref(t, group), fresh);
	assert.equal(refs.find(t, { ref: fresh }), group);
	refs.snapshot(t, "interactive");
	fails(() => refs.find(t, { ref: fresh }), "stale_ref");
});

test("find: an old ref finds its node after a line was added above it", () => {
	const t = parseTree(SETTINGS_TREE);
	const refs = new Refs();
	const snap = refs.snapshot(t, "interactive");
	const offs = snap.nodes.filter((s) => s.name === "Off");
	assert.equal(offs.length, 2, "Hotspot & tethering and Data Saver both say Off");
	const list = t.nodes.find((n) => n.role === "list")!;
	const added: LineNode = { d: list.depth + 1, o: 0, c: W + "TextView", t: "Mobile network", f: ON, b: [0, 431, 1080, 500] };
	const t2 = edited(SETTINGS_TREE, list.index + 1, 0, [added]);
	const second = refs.find(t2, { ref: offs[1]!.ref });
	const saver = t2.nodes.find((n) => n.name === "Data Saver")!;
	assert.equal(second.index, saver.index + 1, "the Off under Data Saver");
	assert.equal(refs.find(t2, { ref: snap.nodes.find((s) => s.name === "Data Saver")!.ref }), saver);
});

test("find: an old ref whose node is gone is stale_ref", () => {
	const t = parseTree(SETTINGS_TREE);
	const refs = new Refs();
	const snap = refs.snapshot(t, "interactive");
	const vpn = snap.nodes.find((s) => s.name === "VPN")!;
	const row = t.nodes[t.nodes.find((n) => n.name === "VPN")!.parent]!.parent;
	const size = t.nodes.slice(row + 1).findIndex((n) => n.depth <= t.nodes[row]!.depth) + 1;
	const gone = fails(() => refs.find(edited(SETTINGS_TREE, row, size), { ref: vpn.ref }), "stale_ref");
	assert.deepEqual(gone.data, { ref: vpn.ref });
	fails(() => refs.find(t, { ref: "e999" }), "stale_ref");
	// A new snapshot gives new refs: the old ones are no longer good, even for nodes still there.
	const again = refs.snapshot(t, "interactive");
	assert.equal(again.nodes[0]!.ref, `e${snap.nodes.length + 1}`);
	fails(() => refs.find(t, { ref: vpn.ref }), "stale_ref");
	assert.equal(refs.find(t, { ref: again.nodes.find((s) => s.name === "VPN")!.ref }).name, "VPN");
});

test("parseTree: a line that is not a tree throws, an empty tree has no nodes", () => {
	const node = { d: 0, o: 0, c: W + "Button", t: "", e: "", i: "", n: "", b: [0, 0, 10, 10], f: 0 };
	const line = (o: Record<string, unknown>) => JSON.stringify({ gen: 1, w: 1080, h: 1920, pkg: "p", nodes: [node], ...o });
	const bad = [
		"", "tree", "[]", "null", '"x"', '{"gen":1}', line({ nodes: {} }), line({ gen: -1 }), line({ w: 0 }), line({ h: 1.5 }), line({ pkg: 3 }),
		line({ nodes: [null] }), line({ nodes: [{ ...node, d: 1 }] }), line({ nodes: [node, { ...node, d: 2 }] }), line({ nodes: [{ ...node, c: 1 }] }),
		line({ nodes: [{ ...node, t: 5 }] }), line({ nodes: [{ ...node, t: 5, f: 128 }] }), line({ nodes: [{ ...node, b: [0, 0, 10] }] }), line({ nodes: [{ ...node, b: [0, 0, 10, "x"] }] }),
		line({ nodes: [{ ...node, f: -1 }] }), line({ nodes: [{ ...node, f: 1.5 }] }), line({ nodes: [{ ...node, d: undefined }] }),
		line({ nodes: [{ ...node, o: undefined }] }), line({ nodes: [{ ...node, o: -1 }] }), line({ nodes: [{ ...node, o: 0.5 }] }), line({ nodes: [{ ...node, o: "0" }] }),
	];
	for (const l of bad) assert.throws(() => parseTree(l), Error, l);

	const empty = parseTree('{"gen":3,"w":1080,"h":1920,"pkg":"com.android.launcher3","nodes":[]}');
	assert.deepEqual(empty, { gen: 3, w: 1080, h: 1920, pkg: "com.android.launcher3", nodes: [] });
	assert.deepEqual(new Refs().snapshot(empty, "all"), { text: "", nodes: [] });

	const t = parseTree(line({ nodes: [node, { ...node, d: 1 }, { ...node, d: 2 }, { ...node, d: 1 }, node] }));
	assert.deepEqual(t.nodes.map((n) => [n.index, n.parent, n.depth]), [[0, -1, 0], [1, 0, 1], [2, 1, 2], [3, 0, 1], [4, -1, 0]]);
	// Missing text fields are empty; the fixtures are trees of a real screen's size.
	assert.equal(parseTree(line({ nodes: [{ d: 0, o: 0, c: W + "View", b: [0, 0, 1, 1], f: 0 }] })).nodes[0]!.name, "");
	for (const fixture of [SETTINGS_TREE, FENNEC_FORM_TREE, PERMISSION_TREE, LOGIN_TREE]) {
		const n = parseTree(fixture).nodes.length;
		assert.ok(n >= 78 && n <= 174, `${n} nodes`);
	}
});

test("parseTree: each node keeps its window's place o, 0 for the window drawn on top", () => {
	const t = parseTree(PERMISSION_TREE);
	assert.deepEqual(t.nodes.filter((n) => n.parent < 0).map((n) => [n.index, n.o]), [[0, 0], [10, 1]]);
	// Every node has its window root's place.
	const rootOf = (i: number): number => (t.nodes[i]!.parent < 0 ? i : rootOf(t.nodes[i]!.parent));
	for (const n of t.nodes) assert.equal(n.o, t.nodes[rootOf(n.index)]!.o, `node ${n.index}`);
	assert.equal(t.nodes.find((n) => n.name === "Take a photo")!.o, 1);
	assert.equal(t.nodes.find((n) => n.name === "Don't allow")!.o, 0);
});

test("snapshot: a password field shows no text, only its name and \"password\"", () => {
	const secret = "made-up-secret-7";
	const t = tree([{ d: 0, c: W + "EditText", t: secret, n: "Password", i: "com.example.app:id/pw", f: TAP | F.editable | F.password, b: box(2) }]);
	assert.equal(t.nodes[0]!.text, "");
	assert.equal(t.nodes[0]!.name, "Password");
	for (const filter of ["interactive", "all"] as const) {
		const snap = new Refs().snapshot(t, filter);
		assert.equal(snap.text, '- textbox "Password" [e1] password');
		assert.ok(!JSON.stringify(snap).includes(secret));
	}
	assert.deepEqual(matches(t, { text: "made-up" }), []);
	// Without a hint or description, the short id names it.
	assert.equal(tree([{ d: 0, c: W + "EditText", t: secret, i: "com.example.app:id/pw", f: TAP | F.password, b: box(2) }]).nodes[0]!.name, "pw");
	assert.ok(new Refs().snapshot(parseTree(LOGIN_TREE), "all").text.includes('  - textbox "Password" [e'));
});
