// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// A test helper, not a test: builds zip files in memory for web/test/zip-read.test.ts, with the oddities the reader
// must handle (zip64, data descriptors, a long comment, locked or unknown-method parts, a directory that lies).
import zlib from "node:zlib";

export interface FixtureEntry { name: string; data: Uint8Array | string; method?: 0 | 8 | 12; flags?: number; descriptor?: boolean; size?: number; extra?: Uint8Array }
export interface FixtureOptions { zip64?: boolean; comment?: number }

const enc = new TextEncoder();

export function makeZip(entries: FixtureEntry[], o: FixtureOptions = {}): Uint8Array<ArrayBuffer> {
	const parts: Uint8Array[] = [];
	let pos = 0;
	const push = (b: Uint8Array) => { parts.push(b); pos += b.length; };
	const dir: Uint8Array[] = [];
	for (const e of entries) {
		const raw = typeof e.data === "string" ? enc.encode(e.data) : e.data;
		const method = e.method ?? 8;
		const packed = method === 8 ? new Uint8Array(zlib.deflateRawSync(raw)) : raw;
		const crc = zlib.crc32(raw);
		const name = enc.encode(e.name);
		const flags = (e.flags ?? 0) | (e.descriptor ? 8 : 0);
		const offset = pos;
		const lh = new DataView(new ArrayBuffer(30));
		lh.setUint32(0, 0x04034b50, true);
		lh.setUint16(4, 20, true);
		lh.setUint16(6, flags, true);
		lh.setUint16(8, method, true);
		if (!e.descriptor) {
			lh.setUint32(14, crc, true);
			lh.setUint32(18, packed.length, true);
			lh.setUint32(22, raw.length, true);
		}
		lh.setUint16(26, name.length, true);
		push(new Uint8Array(lh.buffer));
		push(name);
		push(packed);
		if (e.descriptor) {
			const dd = new DataView(new ArrayBuffer(16));
			dd.setUint32(0, 0x08074b50, true);
			dd.setUint32(4, crc, true);
			dd.setUint32(8, packed.length, true);
			dd.setUint32(12, raw.length, true);
			push(new Uint8Array(dd.buffer));
		}
		const size = e.size ?? raw.length;
		const extra = o.zip64 ? new DataView(new ArrayBuffer(28)) : new DataView(new ArrayBuffer(0));
		if (o.zip64) {
			extra.setUint16(0, 1, true);
			extra.setUint16(2, 24, true);
			extra.setBigUint64(4, BigInt(size), true);
			extra.setBigUint64(12, BigInt(packed.length), true);
			extra.setBigUint64(20, BigInt(offset), true);
		}
		const cd = new DataView(new ArrayBuffer(46));
		cd.setUint32(0, 0x02014b50, true);
		cd.setUint16(4, 20, true);
		cd.setUint16(6, 20, true);
		cd.setUint16(8, flags, true);
		cd.setUint16(10, method, true);
		cd.setUint32(16, crc, true);
		cd.setUint32(20, o.zip64 ? 0xffffffff : packed.length, true);
		cd.setUint32(24, o.zip64 ? 0xffffffff : size, true);
		cd.setUint16(28, name.length, true);
		const extraBytes = o.zip64 ? new Uint8Array(extra.buffer) : e.extra ?? new Uint8Array(0);
		cd.setUint16(30, extraBytes.length, true);
		cd.setUint32(42, o.zip64 ? 0xffffffff : offset, true);
		dir.push(new Uint8Array(cd.buffer), name, extraBytes);
	}
	const dirOffset = pos;
	for (const d of dir) push(d);
	const dirSize = pos - dirOffset;
	if (o.zip64) {
		const rec = new DataView(new ArrayBuffer(56));
		rec.setUint32(0, 0x06064b50, true);
		rec.setBigUint64(4, 44n, true);
		rec.setUint16(12, 45, true);
		rec.setUint16(14, 45, true);
		rec.setBigUint64(24, BigInt(entries.length), true);
		rec.setBigUint64(32, BigInt(entries.length), true);
		rec.setBigUint64(40, BigInt(dirSize), true);
		rec.setBigUint64(48, BigInt(dirOffset), true);
		const recAt = pos;
		push(new Uint8Array(rec.buffer));
		const loc = new DataView(new ArrayBuffer(20));
		loc.setUint32(0, 0x07064b50, true);
		loc.setBigUint64(8, BigInt(recAt), true);
		loc.setUint32(16, 1, true);
		push(new Uint8Array(loc.buffer));
	}
	const eocd = new DataView(new ArrayBuffer(22));
	eocd.setUint32(0, 0x06054b50, true);
	eocd.setUint16(8, o.zip64 ? 0xffff : entries.length, true);
	eocd.setUint16(10, o.zip64 ? 0xffff : entries.length, true);
	eocd.setUint32(12, o.zip64 ? 0xffffffff : dirSize, true);
	eocd.setUint32(16, o.zip64 ? 0xffffffff : dirOffset, true);
	eocd.setUint16(20, o.comment ?? 0, true);
	push(new Uint8Array(eocd.buffer));
	push(new Uint8Array(o.comment ?? 0).fill(0x78));
	const out = new Uint8Array(pos);
	let at = 0;
	for (const p of parts) { out.set(p, at); at += p.length; }
	return out;
}

export const zipFile = (name: string, entries: FixtureEntry[], o?: FixtureOptions) => new File([makeZip(entries, o)], name);
