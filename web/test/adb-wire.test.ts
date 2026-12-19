// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the frames between the page and the person's relay on /adb/ (src/adb-wire.ts): the vectors the
// relay's Go tests share (the wasmdroid repo's relay/adb_test.go), the refusals, and each phone's adb port.
//
//   node --test web/test/adb-wire.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { ADB_BASE_PORT, ADB_PHONES, ADB_WINDOW, AdbWireError, adbPortOf, decodeAdbFrame, encodeAdbFrame, type AdbFrame } from "../src/adb-wire.ts";

const hex = (b: Uint8Array) => Buffer.from(b).toString("hex");
const bytes = (h: string) => new Uint8Array(Buffer.from(h, "hex"));

const VECTORS: Array<[AdbFrame, string]> = [
	[{ op: "offer", phone: 0 }, "010000000000"],
	[{ op: "offer", phone: 1 }, "010100000000"],
	[{ op: "offer", phone: 7 }, "010700000000"],
	[{ op: "withdraw", phone: 0 }, "020000000000"],
	[{ op: "listening", phone: 0, port: 15555 }, "030000000000c33c"],
	[{ op: "busy", phone: 0 }, "040000000000"],
	[{ op: "open", phone: 0, conn: 1 }, "050001000000"],
	[{ op: "data", phone: 0, conn: 1, bytes: new TextEncoder().encode("OK") }, "0600010000004f4b"],
	[{ op: "credit", phone: 0, conn: 1, bytes: 65536 }, "07000100000000000100"],
	[{ op: "close", phone: 0, conn: 1 }, "080001000000"],
];

test("adbWire: the vectors encode and decode", () => {
	for (const [f, h] of VECTORS) {
		assert.equal(hex(encodeAdbFrame(f)), h, f.op);
		assert.deepEqual(decodeAdbFrame(bytes(h)), f, h);
	}
	// A frame inside a larger buffer decodes from its own bytes.
	const inside = bytes("ff0600010000004f4bff").subarray(1, 9);
	assert.deepEqual(decodeAdbFrame(inside), VECTORS[7]![0]);
});

test("adbWire: short frames and unknown ops are refused", () => {
	for (const h of ["", "01", "0100000000", "0300000000003c", "070001000000000001", "000000000000", "090000000000", "ff0000000000"]) {
		assert.throws(() => decodeAdbFrame(bytes(h)), AdbWireError, h);
	}
});

test("adbWire: a field out of its range is refused, not wrapped", () => {
	for (const f of [
		{ op: "offer", phone: 256 },
		{ op: "offer", phone: -1 },
		{ op: "offer", phone: 1.5 },
		{ op: "listening", phone: 0, port: 65536 },
		{ op: "open", phone: 0, conn: 2 ** 32 },
		{ op: "credit", phone: 0, conn: 1, bytes: -1 },
		{ op: "data", phone: 0, conn: 1, bytes: new Uint8Array(ADB_WINDOW + 1) },
		{ op: "nope", phone: 0 },
	] as unknown as AdbFrame[]) {
		assert.throws(() => encodeAdbFrame(f), AdbWireError, `${f.op} ${Object.keys(f)}`);
	}
});

test("adbPortOf: phone 0 is 15555, phone 1 is 15557, phone 7 is 15569", () => {
	assert.equal(ADB_BASE_PORT, 15555);
	assert.equal(ADB_PHONES, 8);
	assert.equal(adbPortOf(0), 15555);
	assert.equal(adbPortOf(1), 15557);
	assert.equal(adbPortOf(7), 15569);
	assert.equal(adbPortOf(1, 15575), 15577);
});
