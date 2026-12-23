// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the agent's screenshots (src/agent-shot.ts): the picture's size, and a shot from a fake canvas that
// records its draws and its encoding.
//
//   node --test web/test/agent-shot.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { shotSize, takeShot } from "../src/agent-shot.ts";

test("shot: the long side is at most max and never larger than the canvas", () => {
	assert.deepEqual(shotSize(1080, 1920, 1024), { w: 576, h: 1024, scale: 1024 / 1920 });
	assert.deepEqual(shotSize(1920, 1080, 1024), { w: 1024, h: 576, scale: 1024 / 1920 });
	assert.deepEqual(shotSize(1440, 2560, 1600), { w: 900, h: 1600, scale: 1600 / 2560 });
	assert.deepEqual(shotSize(480, 854, 1600), { w: 480, h: 854, scale: 1 }, "a small screen is never made larger");
	assert.deepEqual(shotSize(720, 1280, 1280), { w: 720, h: 1280, scale: 1 });
	assert.deepEqual(shotSize(1000, 1000, 256), { w: 256, h: 256, scale: 0.256 });
	for (const [w, h, max] of [[1080, 1920, 1000], [1440, 2560, 257], [480, 854, 300], [1081, 1921, 1023]] as const) {
		const s = shotSize(w, h, max);
		assert.ok(Math.max(s.w, s.h) <= max && s.w <= w && s.h <= h && s.w >= 1 && s.h >= 1, `${w}x${h} at ${max}: ${s.w}x${s.h}`);
		assert.equal(Math.max(s.w, s.h), max);
	}
});

/** A canvas of w x h whose context, scaled copies and encoding are recorded in `log`. */
function fakeCanvas(w: number, h: number, log: string[], bytes = new Uint8Array([137, 80, 78, 71, 0, 255, 1])) {
	const made = (cw: number, ch: number, name: string): Record<string, unknown> => {
		const c: Record<string, unknown> = {
			width: cw, height: ch,
			getContext: () => ({ drawImage: (_src: unknown, x: number, y: number, dw: number, dh: number) => log.push(`${name} drawImage ${x} ${y} ${dw} ${dh}`) }),
			toBlob: (cb: (b: Blob | null) => void, mime: string, q?: number) => {
				log.push(`${name} toBlob ${c.width}x${c.height} ${mime}${q === undefined ? "" : ` ${q}`}`);
				queueMicrotask(() => cb(new Blob([bytes], { type: mime })));
			},
			ownerDocument: { createElement: (tag: string) => (log.push(`createElement ${tag}`), made(0, 0, "copy")) },
		};
		return c;
	};
	return made(w, h, "canvas") as unknown as HTMLCanvasElement;
}

test("shot: a frame is drawn with force before the read, and age_ms is the time since the last new picture", async () => {
	const log: string[] = [];
	let now = 5000, changed = 3200;
	const draw = (force: boolean) => {
		log.push(`draw ${force}`);
		return true;
	};
	const canvas = fakeCanvas(1080, 1920, log);
	const s = await takeShot({ draw, canvas, max: 1024, format: "png", now: () => now, changed: () => changed });
	assert.deepEqual(log, ["draw true", "createElement canvas", "copy drawImage 0 0 576 1024", "copy toBlob 576x1024 image/png"]);
	assert.deepEqual({ ...s, base64: undefined }, { base64: undefined, mime: "image/png", width: 576, height: 1024, scale: 1024 / 1920, age_ms: 1800 });
	assert.equal(s.base64, Buffer.from([137, 80, 78, 71, 0, 255, 1]).toString("base64"));
	// At its own size the canvas is encoded as it is; JPEG with its quality. A draw that brings a new picture makes it 0 ms old.
	log.length = 0;
	const small = fakeCanvas(480, 854, log);
	const j = await takeShot({ draw: (f) => { log.push(`draw ${f}`); changed = now; return true; }, canvas: small, max: 1024, format: "jpeg", now: () => now, changed: () => changed });
	assert.deepEqual(log, ["draw true", "canvas toBlob 480x854 image/jpeg 0.8"]);
	assert.deepEqual([j.mime, j.width, j.height, j.scale, j.age_ms], ["image/jpeg", 480, 854, 1, 0]);
	// No scanout yet (null) still shows what the canvas holds; a canvas that cannot encode is an error.
	now = 9000;
	const none = await takeShot({ draw: () => null, canvas: fakeCanvas(480, 854, []), max: 512, format: "png", now: () => now, changed: () => 8000 });
	assert.deepEqual([none.width, none.height, none.age_ms], [288, 512, 1000]);
	const broken = fakeCanvas(480, 854, []) as unknown as { toBlob: (cb: (b: Blob | null) => void) => void };
	broken.toBlob = (cb) => cb(null);
	await assert.rejects(takeShot({ draw: () => false, canvas: broken as unknown as HTMLCanvasElement, max: 1024, format: "png", now: () => now, changed: () => now }), /could not be encoded/);
});
