// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The frames between the page and the person's relay on its /adb/ WebSocket: [op u8][phone u8][conn u32 LE][payload].
// While the page offers phone n, the relay listens on 127.0.0.1:adbPortOf(n) (the wasmdroid repo's relay/adb.go).

/** The WebSocket subprotocol, at path /adb/. */
export const ADB_PROTOCOL = "wasmdroid-adb.1";
/** Phone 0's adb port on 127.0.0.1 (the relay's -adb-port); phone n's is adbPortOf(n). */
export const ADB_BASE_PORT = 15555;
/** Relay-to-page bytes in flight per connection, freed by credit. */
export const ADB_WINDOW = 1 << 20;
/** Phones 0..7: the browser's phone numbers, one per tab. */
export const ADB_PHONES = 8;
export const adbPortOf = (phone: number, base = ADB_BASE_PORT) => base + 2 * phone;

/**
 * Page to relay: offer, withdraw, data (at most ADB_WINDOW bytes), credit (bytes passed on to the phone), close. Relay
 * to page: listening (its port), busy (another page's phone, a taken port, or not below ADB_PHONES), open, data, close.
 */
export type AdbFrame =
	| { op: "offer" | "withdraw" | "busy"; phone: number }
	| { op: "listening"; phone: number; port: number }
	| { op: "open" | "close"; phone: number; conn: number }
	| { op: "data"; phone: number; conn: number; bytes: Uint8Array }
	| { op: "credit"; phone: number; conn: number; bytes: number };

/** A frame shorter than its op needs, an unknown op, or a field out of its range. */
export class AdbWireError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "AdbWireError";
	}
}

/** The ops in code order: offer is 1, close is 8. */
const OPS = ["offer", "withdraw", "listening", "busy", "open", "data", "credit", "close"] as const;
const HEAD = 6;

function field(v: number, max: number, name: string): number {
	if (!Number.isInteger(v) || v < 0 || v > max) throw new AdbWireError(`${name} ${v} is not a whole number from 0 to ${max}`);
	return v;
}

export function encodeAdbFrame(f: AdbFrame): Uint8Array<ArrayBuffer> {
	const code = OPS.indexOf(f.op) + 1;
	if (code === 0) throw new AdbWireError(`unknown op ${String(f.op)}`);
	const tail = f.op === "listening" ? 2 : f.op === "credit" ? 4 : f.op === "data" ? field(f.bytes.length, ADB_WINDOW, "data length") : 0;
	const b = new Uint8Array(HEAD + tail);
	const v = new DataView(b.buffer);
	b[0] = code;
	b[1] = field(f.phone, 0xff, "phone");
	v.setUint32(2, "conn" in f ? field(f.conn, 0xffffffff, "conn") : 0, true);
	if (f.op === "listening") v.setUint16(HEAD, field(f.port, 0xffff, "port"), true);
	else if (f.op === "credit") v.setUint32(HEAD, field(f.bytes, 0xffffffff, "credit"), true);
	else if (f.op === "data") b.set(f.bytes, HEAD);
	return b;
}

/** A frame from its bytes; data's bytes are a view into b. Throws AdbWireError on a short frame or an unknown op. */
export function decodeAdbFrame(b: Uint8Array): AdbFrame {
	if (b.length < HEAD) throw new AdbWireError(`a frame of ${b.length} bytes, shorter than its ${HEAD}-byte head`);
	const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
	const op = OPS[b[0]! - 1], phone = b[1]!, conn = v.getUint32(2, true);
	const need = (n: number) => {
		if (b.length < HEAD + n) throw new AdbWireError(`a ${op} frame of ${b.length} bytes, shorter than ${HEAD + n}`);
	};
	switch (op) {
		case "offer":
		case "withdraw":
		case "busy":
			return { op, phone };
		case "listening":
			need(2);
			return { op, phone, port: v.getUint16(HEAD, true) };
		case "open":
		case "close":
			return { op, phone, conn };
		case "data":
			return { op, phone, conn, bytes: b.subarray(HEAD) };
		case "credit":
			need(4);
			return { op, phone, conn, bytes: v.getUint32(HEAD, true) };
		default:
			throw new AdbWireError(`unknown op ${b[0]}`);
	}
}
