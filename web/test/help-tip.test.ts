// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
//   node --test web/test/help-tip.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { helpBlocked, helpPlace, helpSpend } from "../src/help-tip.ts";

const view = { width: 1000, height: 800 };
const tip = { width: 290, height: 80 };

test("a tip that fits above goes above, centred on the tile", () => {
	const p = helpPlace({ left: 400, top: 300, width: 100, height: 40 }, tip, view);
	assert.deepEqual(p, { x: 305, y: 300 - 10 - 80, side: "top", arrowX: 145 });
});

test("no room above: below the tile", () => {
	const p = helpPlace({ left: 400, top: 60, width: 100, height: 40 }, tip, view);
	assert.equal(p.side, "bottom");
	assert.equal(p.y, 60 + 40 + 10);
	// exactly enough room above still goes above
	assert.equal(helpPlace({ left: 400, top: 98, width: 100, height: 40 }, tip, view).side, "top");
	assert.equal(helpPlace({ left: 400, top: 97, width: 100, height: 40 }, tip, view).side, "bottom");
});

test("x stays inside the window and the arrow keeps pointing at the tile", () => {
	const l = helpPlace({ left: 0, top: 300, width: 40, height: 40 }, tip, view);
	assert.equal(l.x, 8);
	assert.equal(l.arrowX, 12);
	const r = helpPlace({ left: 960, top: 300, width: 40, height: 40 }, tip, view);
	assert.equal(r.x, 1000 - 8 - 290);
	assert.equal(r.arrowX, 278);
	assert.equal(helpPlace({ left: 990, top: 300, width: 10, height: 40 }, tip, view).arrowX, 278);
});

test("a press or click on the shown tile closes it and the same tile does not reopen until left", () => {
	const a = { id: "a" };
	const b = { id: "b" };
	let spent = helpSpend<object>(null, "close", a);
	assert.ok(helpBlocked(spent, a));
	assert.ok(!helpBlocked(spent, b));
	// a pointerover inside the same tile while spent stays blocked; leaving another tile changes nothing
	spent = helpSpend(spent, "leave", b);
	assert.ok(helpBlocked(spent, a));
	// leaving the tile clears it
	spent = helpSpend(spent, "leave", a);
	assert.equal(spent, null);
	assert.ok(!helpBlocked(spent, a));
});

test("a press outside any tile keeps the earlier spent tile", () => {
	const a = { id: "a" };
	assert.equal(helpSpend<object>(a, "close", null), a);
});
