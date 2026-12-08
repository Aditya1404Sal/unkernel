// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the android page's layout rule (src/android-layout.ts): wide or stacked, and the column width.
//
//   node --test web/test/android-layout.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { chooseLayout, nativeSize, stackedPhoneHeight, widePhoneHeight } from "../src/android-layout.ts";

const S = { w: 1080, h: 1920 };
const S2 = { w: 1440, h: 2560 };

test("a roomy landscape window is wide with the widest column", () => {
	assert.deepEqual(chooseLayout({ w: 1440, h: 900 }, S), { layout: "wide", column: 420 });
});

test("common laptop windows are wide", () => {
	assert.equal(chooseLayout({ w: 1280, h: 720 }, S).layout, "wide");
	assert.equal(chooseLayout({ w: 1366, h: 768 }, S).layout, "wide");
});

test("a narrow or portrait window stacks", () => {
	assert.deepEqual(chooseLayout({ w: 901, h: 800 }, S), { layout: "stack", column: 0 });
	assert.equal(chooseLayout({ w: 800, h: 1200 }, S).layout, "stack");
});

test("the 1440x2560 screen gets the same layouts", () => {
	for (const win of [{ w: 1440, h: 900 }, { w: 1280, h: 720 }, { w: 1366, h: 768 }, { w: 901, h: 800 }, { w: 800, h: 1200 }]) {
		assert.equal(chooseLayout(win, S2).layout, chooseLayout(win, S).layout, JSON.stringify(win));
	}
});

test("the chosen column is the widest that keeps the phone as large as stacked", () => {
	for (let w = 640; w <= 2000; w += 10) {
		for (let h = 500; h <= 1200; h += 50) {
			const win = { w, h };
			const stacked = stackedPhoneHeight(win, S);
			const { layout, column } = chooseLayout(win, S);
			const at = JSON.stringify(win);
			if (layout === "wide") {
				assert.ok(column >= 340 && column <= 420, at);
				assert.ok(widePhoneHeight(win, S, column) >= stacked, at);
				if (column < 420) assert.ok(widePhoneHeight(win, S, column + 1) < stacked, at);
			} else {
				assert.equal(column, 0, at);
				assert.ok(widePhoneHeight(win, S, 340) < stacked, at);
			}
		}
	}
});

test("nativeSize: a screen's native size in CSS px is its device pixels over the device pixel ratio", () => {
	assert.deepEqual(nativeSize({ w: 1080, h: 1920 }, 2), { w: 540, h: 960 });
	assert.deepEqual(nativeSize({ w: 1440, h: 2560 }, 1), { w: 1440, h: 2560 });
	assert.deepEqual(nativeSize({ w: 1080, h: 1920 }, 1.5), { w: 720, h: 1280 });
	for (const bad of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, undefined]) assert.deepEqual(nativeSize({ w: 1080, h: 1920 }, bad), { w: 1080, h: 1920 }, `ratio ${bad}`);
});

test("on a tall 2x window the native cap lets the column beside the phone (the stacked phone is no larger)", () => {
	const win = { w: 1200, h: 1400 };
	assert.equal(chooseLayout(win, S).layout, "stack", "in device px the stacked phone looks larger");
	assert.deepEqual(chooseLayout(win, nativeSize(S, 2)), { layout: "wide", column: 420 });
});
