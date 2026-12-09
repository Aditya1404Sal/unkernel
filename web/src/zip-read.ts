// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The page's own zip reader, for app bundles (.apks, .xapk, .apkm) that can be several GB. It reads through
// Blob.slice only: the end record and directory from the end of the file, then one entry at a time as a stream
// (stored, or deflate through DecompressionStream). Sizes come from the directory, never from data descriptors, and
// there is no CRC check (Android checks the APK signatures). Names are returned as they are: no zip path is a path.

export interface ZipEntry {
	readonly name: string;
	readonly method: number;
	readonly flags: number;
	readonly compressedSize: number;
	readonly size: number;
	readonly localOffset: number;
}

export class ZipDamaged extends Error {}
export const NOT_ZIP = "it is not a zip file";
export const BROKEN = "its zip directory is broken";
export const LOCKED = "a part is locked with a password";
export const PACKED = "a part is packed in a way wasmdroid cannot read";

const MAX_COMMENT = 65535;
const EOCD_LEN = 22;
const MAX_DIRECTORY = 64 << 20;

const broken = () => new ZipDamaged(BROKEN);

const read = async (file: Blob, from: number, to: number) => new DataView(await file.slice(from, to).arrayBuffer());

/** A u64 as a number; one that is not exact is a broken directory. */
function u64(v: DataView, at: number): number {
	const n = v.getBigUint64(at, true);
	if (n > BigInt(Number.MAX_SAFE_INTEGER)) throw broken();
	return Number(n);
}

/** The entries (folders left out) of the zip file, read from its end record and directory. */
export async function zipDirectory(file: Blob): Promise<ZipEntry[]> {
	if (file.size < EOCD_LEN || (await read(file, 0, 4)).getUint32(0, true) !== 0x04034b50) throw new ZipDamaged(NOT_ZIP);
	const tailAt = Math.max(0, file.size - (EOCD_LEN + MAX_COMMENT));
	const tail = await read(file, tailAt, file.size);
	let e = tail.byteLength - EOCD_LEN;
	// The end record is the last signature whose comment length reaches the file's end (the comment may hold the signature).
	while (e >= 0 && !(tail.getUint32(e, true) === 0x06054b50 && e + EOCD_LEN + tail.getUint16(e + 20, true) === tail.byteLength)) e--;
	if (e < 0 || tail.getUint16(e + 4, true) !== 0 || tail.getUint16(e + 6, true) !== 0) throw broken();
	const eocdAt = tailAt + e;
	let count = tail.getUint16(e + 10, true), size = tail.getUint32(e + 12, true), offset = tail.getUint32(e + 16, true);
	if (count === 0xffff || size === 0xffffffff || offset === 0xffffffff) {
		if (e < 20 || tail.getUint32(e - 20, true) !== 0x07064b50) throw broken();
		const recAt = u64(tail, e - 20 + 8);
		if (recAt + 56 > eocdAt) throw broken();
		const rec = await read(file, recAt, recAt + 56);
		if (rec.getUint32(0, true) !== 0x06064b50) throw broken();
		count = u64(rec, 32);
		size = u64(rec, 40);
		offset = u64(rec, 48);
	}
	if (size > MAX_DIRECTORY || offset + size > eocdAt) throw broken();
	const dir = await read(file, offset, offset + size);
	if (dir.byteLength !== size) throw broken();
	const utf8 = new TextDecoder();
	const out: ZipEntry[] = [];
	let p = 0;
	for (let n = 0; n < count; n++) {
		if (p + 46 > size || dir.getUint32(p, true) !== 0x02014b50) throw broken();
		const flags = dir.getUint16(p + 8, true), method = dir.getUint16(p + 10, true);
		let compressedSize = dir.getUint32(p + 20, true), usize = dir.getUint32(p + 24, true), localOffset = dir.getUint32(p + 42, true);
		const nameLen = dir.getUint16(p + 28, true), extraLen = dir.getUint16(p + 30, true), commentLen = dir.getUint16(p + 32, true);
		const nameAt = p + 46, extraAt = nameAt + nameLen;
		p = extraAt + extraLen + commentLen;
		if (p > size) throw broken();
		const name = utf8.decode(new Uint8Array(dir.buffer, nameAt, nameLen));
		// The extra field is read only when a size or the offset points into it (zip64).
		const needsExtra = usize === 0xffffffff || compressedSize === 0xffffffff || localOffset === 0xffffffff;
		for (let x = extraAt; needsExtra && x + 4 <= extraAt + extraLen; ) {
			const id = dir.getUint16(x, true), len = dir.getUint16(x + 2, true);
			if (x + 4 + len > extraAt + extraLen) throw broken();
			if (id === 1) {
				let f = x + 4;
				const next = () => { if (f + 8 > x + 4 + len) throw broken(); const v = u64(dir, f); f += 8; return v; };
				if (usize === 0xffffffff) usize = next();
				if (compressedSize === 0xffffffff) compressedSize = next();
				if (localOffset === 0xffffffff) localOffset = next();
			}
			x += 4 + len;
		}
		if (usize === 0xffffffff || compressedSize === 0xffffffff || localOffset === 0xffffffff) throw broken();
		if (localOffset + 30 + compressedSize > offset) throw broken();
		if (!name.endsWith("/")) out.push({ name, method, flags, compressedSize, size: usize, localOffset });
	}
	if (p !== size) throw broken();
	return out;
}

/** Why the part cannot be read (LOCKED, PACKED or BROKEN), or null when it can. */
export function entryProblem(e: ZipEntry): string | null {
	if (e.flags & 1) return LOCKED;
	if (e.method !== 0 && e.method !== 8) return PACKED;
	if (e.method === 0 && e.size !== e.compressedSize) return BROKEN;
	return null;
}

/** The uncompressed bytes of one entry, as a stream. A deflate part that does not inflate errors the stream. */
export async function zipEntryStream(file: Blob, e: ZipEntry): Promise<ReadableStream<Uint8Array>> {
	const problem = entryProblem(e);
	if (problem) throw new ZipDamaged(problem);
	const local = await read(file, e.localOffset, e.localOffset + 30);
	if (local.byteLength !== 30 || local.getUint32(0, true) !== 0x04034b50) throw broken();
	const start = e.localOffset + 30 + local.getUint16(26, true) + local.getUint16(28, true);
	if (start + e.compressedSize > file.size) throw broken();
	const data = file.slice(start, start + e.compressedSize).stream() as ReadableStream<Uint8Array>;
	return e.method === 0 ? data : data.pipeThrough(new DecompressionStream("deflate-raw") as unknown as ReadableWritablePair<Uint8Array, Uint8Array>);
}

/** One entry as UTF-8 text; more than `max` bytes of it is BROKEN. */
export async function zipEntryText(file: Blob, e: ZipEntry, max: number): Promise<string> {
	if (e.size > max) throw broken();
	const reader = (await zipEntryStream(file, e)).getReader();
	const chunks: Uint8Array[] = [];
	let total = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		total += value.length;
		if (total > max) { await reader.cancel(); throw broken(); }
		chunks.push(value);
	}
	const all = new Uint8Array(total);
	let at = 0;
	for (const c of chunks) { all.set(c, at); at += c.length; }
	return new TextDecoder().decode(all);
}
