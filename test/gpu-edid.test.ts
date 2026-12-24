// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The EDID's pixel clock (js/core/virtio-gpu.ts makeEdid): rounded down where rounding would give a refresh over
// 60.001 Hz (Android 15 and 16 refuse such a mode), unchanged for the other sizes.
//
//   node --test test/gpu-edid.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { fitGpuSize, makeEdid } from "../js/core/virtio-gpu.ts";

/** The detailed timing's clock (10 kHz units) and refresh in Hz, read from the EDID's bytes. */
function timing(width: number, height: number, dpi: number) {
	const e = makeEdid(fitGpuSize({ width, height, dpi }));
	const clock = e[54]! | (e[55]! << 8);
	const hactive = e[56]! | ((e[58]! >> 4) << 8), hblank = e[57]! | ((e[58]! & 15) << 8);
	const vactive = e[59]! | ((e[61]! >> 4) << 8), vblank = e[60]! | ((e[61]! & 15) << 8);
	return { clock, hactive, vactive, hz: (clock * 10000) / ((hactive + hblank) * (vactive + vblank)) };
}

test("720x1280's clock is rounded down and its refresh is at most 60.001 Hz", () => {
	const t = timing(720, 1280, 320);
	assert.equal(t.hactive, 720);
	assert.equal(t.vactive, 1280);
	assert.equal(t.clock, 6953);
	assert.ok(t.hz <= 60.001, `${t.hz} Hz`);
});

test("the other sizes keep their EDID clocks", () => {
	assert.equal(timing(480, 854, 213).clock, 3375);
	assert.equal(timing(1080, 1920, 480).clock, 14694);
	assert.equal(timing(1440, 2560, 640).clock, 25277);
});
