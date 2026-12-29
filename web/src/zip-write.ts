// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The page's stored zip writer, for "Save all": method 0, UTF-8 names, no zip64. The result is a Blob of small header
// buffers and the entries' own Blobs (no copy); each entry is streamed once for its CRC-32 and byte count.

export interface ZipInput {
	readonly name: string;
	readonly blob: Blob;
	readonly mtime: Date;
}

export class ZipRefused extends Error {}

// The values web/src/zip-read.ts treats as zip64 markers: reaching them is refused.
const MAX_ENTRIES = 0xffff;
/** The most files one zip holds. */
export const ZIP_MAX_ENTRIES = MAX_ENTRIES - 1;
const MAX_ARCHIVE = 0xffffffff;
const LOCAL_LEN = 30, CENTRAL_LEN = 46, END_LEN = 22;

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
	let c = n;
	for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
	return c >>> 0;
});

export function crc32(data: Uint8Array, crc = 0): number {
	let c = ~crc;
	for (let i = 0; i < data.length; i++) c = TABLE[(c ^ data[i]!) & 255]! ^ (c >>> 8);
	return ~c >>> 0;
}

const badName = (n: string) => n === "" || n.startsWith("/") || n.includes("\\") || n.split("/").some((s) => s === "." || s === "..");

function dosStamp(d: Date): [number, number] {
	if (d.getFullYear() < 1980) return [0, (0 << 9) | (1 << 5) | 1];
	return [(d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()];
}

async function crcOf(blob: Blob): Promise<number> {
	let crc = 0, n = 0;
	const reader = blob.stream().getReader();
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		crc = crc32(value, crc);
		n += value.length;
	}
	if (n !== blob.size) throw new ZipRefused("a file changed while it was read");
	return crc;
}

export async function storedZip(entries: readonly ZipInput[]): Promise<Blob> {
	if (entries.length > ZIP_MAX_ENTRIES) throw new ZipRefused("too many files for one zip");
	const names = entries.map((e) => {
		if (badName(e.name)) throw new ZipRefused(`a name the zip cannot hold: ${e.name}`);
		const b = new TextEncoder().encode(e.name);
		if (b.length > 0xffff) throw new ZipRefused("a name is too long");
		return b;
	});
	let total = END_LEN;
	entries.forEach((e, i) => { total += LOCAL_LEN + CENTRAL_LEN + 2 * names[i]!.length + e.blob.size; });
	if (total >= MAX_ARCHIVE) throw new ZipRefused("the files are too large for one zip");

	const parts: BlobPart[] = [], central: Uint8Array<ArrayBuffer>[] = [];
	let offset = 0;
	for (const [i, e] of entries.entries()) {
		const crc = await crcOf(e.blob), name = names[i]!, size = e.blob.size, [time, date] = dosStamp(e.mtime);
		const local = new DataView(new ArrayBuffer(LOCAL_LEN + name.length));
		local.setUint32(0, 0x04034b50, true);
		local.setUint16(4, 20, true);
		local.setUint16(6, 0x800, true);
		local.setUint16(10, time, true);
		local.setUint16(12, date, true);
		local.setUint32(14, crc, true);
		local.setUint32(18, size, true);
		local.setUint32(22, size, true);
		local.setUint16(26, name.length, true);
		new Uint8Array(local.buffer).set(name, LOCAL_LEN);
		const c = new DataView(new ArrayBuffer(CENTRAL_LEN + name.length));
		c.setUint32(0, 0x02014b50, true);
		c.setUint16(4, 20, true);
		c.setUint16(6, 20, true);
		c.setUint16(8, 0x800, true);
		c.setUint16(12, time, true);
		c.setUint16(14, date, true);
		c.setUint32(16, crc, true);
		c.setUint32(20, size, true);
		c.setUint32(24, size, true);
		c.setUint16(28, name.length, true);
		c.setUint32(42, offset, true);
		new Uint8Array(c.buffer).set(name, CENTRAL_LEN);
		central.push(new Uint8Array(c.buffer as ArrayBuffer));
		parts.push(new Uint8Array(local.buffer as ArrayBuffer), e.blob);
		offset += LOCAL_LEN + name.length + size;
	}
	const cdSize = central.reduce((n, c) => n + c.length, 0);
	const end = new DataView(new ArrayBuffer(END_LEN));
	end.setUint32(0, 0x06054b50, true);
	end.setUint16(8, entries.length, true);
	end.setUint16(10, entries.length, true);
	end.setUint32(12, cdSize, true);
	end.setUint32(16, offset, true);
	parts.push(...central, new Uint8Array(end.buffer as ArrayBuffer));
	return new Blob(parts, { type: "application/zip" });
}
