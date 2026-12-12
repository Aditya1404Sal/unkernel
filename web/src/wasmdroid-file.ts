// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// One .wasmdroid file: a saved phone (the browser's, saved-phone.ts PhoneSlot.file, or one kept in Blobs: blobSave, for a
// browser with no room) as one file to download, and such a file, untrusted, read back into the browser's saved phone
// (loadFile). Its layout: FILE_MAGIC, the manifest's length (a u32, little-endian, at most 1 MiB), the manifest (a
// SaveManifest as JSON whose head, pieces and data each carry `offset`: bytes from the file's start), then the files:
// the head, the pieces in order, the data disk. A file is made of the parts as given and read as slices of itself:
// only its header and manifest are read into memory, then one part at a time for its SHA-256. A loaded file, or a
// share's save, replaces the browser's saved phone only by askToReplace's rule; a file goes into the saved phone of its
// own Android version (its build's: versionOfImage), whatever version the visit runs.

import { NotRestored, checkSaveManifest, diskMismatch, memoryRefusal, pageBuildMismatch, sha256Hex, short, type ManifestFile, type SaveManifest } from "./android-manifest.ts";
import { ANDROID_VERSIONS, DEFAULT_ANDROID, VERSIONS, type AndroidVersion } from "./android-versions.ts";
import { saveChoice, versionOfImage, type PageBuilds, type Release } from "./releases.ts";
import { isSaved, type PhoneSlot, type SaveWriter, type Saved } from "./saved-phone.ts";
import { dayOf, fileGone, fileOnRelease } from "./wasmdroid-text.ts";

export const FILE_MAGIC = "WASMDROID SAVE 1\n";
export const FILE_EXT = ".wasmdroid";
const MAGIC = new TextEncoder().encode(FILE_MAGIC);
const HEADER = MAGIC.length + 4;
/** A save's manifest at most, as JSON (a file's, a share's). */
export const MANIFEST_MAX = 1048576;

/** A file's manifest: a SaveManifest whose files carry their offsets in the file (checkSaveManifest ignores them). */
type Placed<F> = F & { offset: number };
export type FileManifest = Omit<SaveManifest, "head" | "pieces" | "data"> & {
	head: Placed<SaveManifest["head"]>; pieces: Array<Placed<SaveManifest["pieces"][number]>>; data: Placed<SaveManifest["data"]>;
};

/** A save's files in the file's order (a share's too), each with what a refusal calls it. */
export const partsOf = (m: SaveManifest) => [{ what: "head", f: m.head as ManifestFile }, ...m.pieces.map((f, i) => ({ what: `piece ${i}`, f })), { what: "data disk", f: m.data }];

/** A file name a saved phone's file has: any case of FILE_EXT at its end. */
export const isSaveFile = (name: string) => name.toLowerCase().endsWith(FILE_EXT);

/**
 * wasmdroid-<release>-<YYYY-MM-DD>.wasmdroid: the save's day in `tz` (default this browser's), the release as a plain
 * name; a save of another version than 17 (its data disk's) has -a<version> after the release, so 17's names stay.
 */
export function fileName(m: SaveManifest, tz?: string): string {
	const made = new Date(m.made);
	const day = Number.isNaN(made.getTime()) ? "undated" : dayOf(made, tz);
	const v = ANDROID_VERSIONS.find((x) => VERSIONS[x].disk.name === m.data.name && VERSIONS[x].disk.version === m.data.version);
	const of = v && v !== DEFAULT_ANDROID ? `-a${v}` : "";
	return `wasmdroid-${m.release.replace(/[^\w.-]+/g, "-").slice(0, 32)}${of}-${day}${FILE_EXT}`;
}

/**
 * The save `m` as one file, of its files as `part` gives them (OPFS Files, or Blobs): nothing is read into memory.
 * Rejects when a part is not the size its manifest says.
 */
export async function fileOfSave(m: SaveManifest, part: (name: string) => Promise<Blob>): Promise<Blob> {
	const blobs: Blob[] = [];
	for (const { what, f } of partsOf(m)) {
		const b = await part(f.file);
		if (b.size !== f.size) throw new Error(`the save's ${what} (${f.file}) is ${b.size} bytes, its manifest says ${f.size}`);
		blobs.push(b);
	}
	// The offsets follow the manifest, whose length depends on them: tried until it holds (a try's offsets are never
	// shorter than the last's), a shorter last try padded with spaces.
	let json = new Uint8Array(0);
	for (let len = 0; ; len = json.length) {
		let at = HEADER + len;
		const placed = <F extends ManifestFile>(f: F): Placed<F> => {
			const p = { ...f, offset: at };
			at += f.size;
			return p;
		};
		const fm: FileManifest = { ...m, head: placed(m.head), pieces: m.pieces.map((p) => placed(p)), data: placed(m.data) };
		json = new TextEncoder().encode(JSON.stringify(fm));
		if (json.length > MANIFEST_MAX) throw new Error(`the save's manifest is over 1 MiB (${json.length} bytes)`);
		if (json.length === len) break;
		if (json.length < len) {
			const padded = new Uint8Array(len).fill(0x20);
			padded.set(json);
			json = padded;
			break;
		}
	}
	const n = new Uint8Array(4);
	new DataView(n.buffer).setUint32(0, json.length, true);
	return new Blob([MAGIC, n, json, ...blobs], { type: "application/octet-stream" });
}

const unplaced = <F extends ManifestFile>(p: Placed<F>): F => {
	const f: Partial<Placed<F>> = { ...p };
	delete f.offset;
	return f as unknown as F;
};

/**
 * A .wasmdroid file read: its manifest (checkSaveManifest's rules, without the offsets) and its parts as slices of it.
 * Refused (NotRestored "manifest", a plain reason) when it is not a wasmdroid file, its manifest is over 1 MiB, not
 * JSON or refused, or a part has no offset, overlaps the manifest or another part, or lies outside the file (a file cut
 * short). Reads the header and the manifest only.
 */
export async function readFile(f: Blob): Promise<{ manifest: SaveManifest; part(name: string): Blob }> {
	const bad = (why: string): never => { throw new NotRestored("manifest", why); };
	const head = f.size >= HEADER ? new Uint8Array(await f.slice(0, HEADER).arrayBuffer()) : null;
	if (!head || MAGIC.some((b, i) => head[i] !== b)) return bad("it is not a wasmdroid file");
	const len = new DataView(head.buffer).getUint32(MAGIC.length, true);
	if (len > MANIFEST_MAX) bad("its manifest is over 1 MiB");
	const start = HEADER + len;
	if (start > f.size) bad("its manifest lies outside the file");
	let json: unknown;
	try {
		json = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(await f.slice(HEADER, start).arrayBuffer()));
	} catch {
		return bad("its manifest is not JSON");
	}
	const m = checkSaveManifest(json) as unknown as FileManifest;
	const at = new Map<string, { offset: number; size: number }>();
	const spans = partsOf(m as unknown as SaveManifest).map(({ what, f: p }) => {
		const offset = (p as Placed<ManifestFile>).offset;
		if (!Number.isSafeInteger(offset) || offset < 0) bad(`its ${what} has no offset`);
		if (offset < start) bad(`its ${what} overlaps the file's manifest`);
		if (offset + p.size > f.size) bad(`its ${what} lies outside the file`);
		at.set(p.file, { offset, size: p.size });
		return { what, offset, end: offset + p.size };
	});
	spans.sort((a, b) => a.offset - b.offset);
	for (let i = 1; i < spans.length; i++) if (spans[i]!.offset < spans[i - 1]!.end) bad(`its ${spans[i - 1]!.what} and ${spans[i]!.what} overlap`);
	const manifest: SaveManifest = { ...m, head: unplaced(m.head), pieces: m.pieces.map((p) => unplaced(p)), data: unplaced(m.data) };
	return {
		manifest,
		part(name) {
			const p = at.get(name);
			if (!p) throw new Error(`the file has no part ${JSON.stringify(name)}`);
			return f.slice(p.offset, p.offset + p.size);
		},
	};
}

/**
 * A save kept in Blobs, with PhoneSlot.begin's put, commit and abort (savePhone writes through it): for a download when the
 * browser has no room. file() gives the committed save as one file.
 */
export function blobSave(): SaveWriter & { file(): Promise<Blob> } {
	const files = new Map<string, Blob>();
	let done: SaveManifest | null = null;
	return {
		async put(name, bytes) {
			files.set(name, bytes instanceof Blob ? bytes : new Blob([bytes as Uint8Array<ArrayBuffer>]));
		},
		async commit(m) {
			const checked = checkSaveManifest(m);
			for (const { f } of partsOf(checked)) if (files.get(f.file)?.size !== f.size) throw new Error("the save is incomplete: a file its manifest names is missing or of another size");
			done = checked;
		},
		async abort() {
			files.clear();
			done = null;
		},
		file() {
			if (!done) return Promise.reject(new Error("no save was made"));
			return fileOfSave(done, async (name) => files.get(name)!);
		},
	};
}

/**
 * What loadFile needs of the page: the build of each version it serves (releases.ts pageBuilds) and the guest memory
 * it runs (GUEST_MEMORY_MIB: a save of other memory is another release's), the site's kept releases (for a file of
 * another build or memory: releases.ts fetchReleases), whether it can run the save (`fits`: rejects when this computer
 * or page cannot, as a continue would: its CPUs, its memory, its screen, this device's GPU), the replace question (with
 * when the browser's saved phone was made; null for one this page cannot read and whose time it cannot read either),
 * and its stages. `phone`: a version's saved phone (saved-phone.ts savedPhone), the file's version's being replaced.
 */
export interface LoadContext {
	builds: PageBuilds;
	phone: (v: AndroidVersion) => PhoneSlot;
	memoryMiB: number;
	releases?: () => Promise<Release[]>;
	fits?: (m: SaveManifest) => Promise<void>;
	/** The replace question, with the version whose saved phone it replaces (the file's). */
	replace: (made: string | null, android: AndroidVersion) => Promise<boolean>;
	stage?: (what: string) => void;
}

/** A loaded file of another kept release's build: that release's page loads it (the save slot links to it). */
export class OnRelease extends Error {
	readonly release: Release;
	constructor(release: Release) {
		super(fileOnRelease(release.id));
		this.name = "OnRelease";
		this.release = release;
	}
}

/**
 * Whether save `m` may become `phone`'s saved phone: true when it holds no save or this same save (its
 * phoneId and made), else the replace question's answer (`replace`, with when the browser's save was made; null for
 * one this page cannot read and whose time it cannot read either). Writes nothing.
 */
export async function askToReplace(m: SaveManifest, replace: (made: string | null) => Promise<boolean>, phone: Pick<PhoneSlot, "read">, root?: FileSystemDirectoryHandle): Promise<boolean> {
	const saved = await phone.read(root);
	if (!saved || (isSaved(saved) && saved.manifest.phoneId === m.phoneId && saved.manifest.made === m.made)) return true;
	return replace(isSaved(saved) ? saved.manifest.made : saved.made ?? null);
}

/**
 * Load from file: the .wasmdroid file `f` made the browser's saved phone of its version. Its header and manifest
 * (readFile), its build and memory (one of this page's versions' builds, which is the file's version: versionOfImage,
 * pageBuildMismatch, memoryRefusal; another kept release's is OnRelease, one that no kept release runs says so, and
 * without the releases list the build's or memory's own refusal stands), its data disk (its version's: diskMismatch),
 * whether the page can run it (ctx.fits) and every part's SHA-256 (one part read at a time) are checked first; then the
 * replace question when askToReplace asks it of that version's saved phone (it holds another phone's save, another
 * save of it, or one this page cannot read); then the parts are written beside that saved phone and committed
 * (ctx.phone(version).begin). Any refusal or failure leaves every saved phone as it was. Resolves to the new saved phone
 * (its read) and its version, or "cancelled" at the question. The caller holds the lock of the file's version.
 */
export async function loadFile(f: Blob, ctx: LoadContext, seams: { root?: FileSystemDirectoryHandle } = {}): Promise<{ saved: Saved; android: AndroidVersion } | "cancelled"> {
	const stage = ctx.stage ?? (() => {});
	stage("reading the file");
	const { manifest: m, part } = await readFile(f);
	const other = pageBuildMismatch(m, ctx.builds) ?? memoryRefusal(m, ctx.memoryMiB);
	if (other) {
		const list = await ctx.releases?.().catch(() => null);
		const c = list ? saveChoice(m, ctx.builds, list, ctx.memoryMiB) : null;
		throw c?.kind === "update" ? new OnRelease(c.old) : c?.kind === "gone" ? new NotRestored("mismatch", fileGone(c.old)) : other;
	}
	// One of the page's builds (pageBuildMismatch passed), so one version's.
	const android = versionOfImage(ctx.builds, m.build)!;
	const disk = diskMismatch(m, android);
	if (disk) throw disk;
	await ctx.fits?.(m);
	const parts = partsOf(m);
	for (const [i, { what, f: p }] of parts.entries()) {
		stage(`checking the file: part ${i + 1} of ${parts.length}`);
		const got = await sha256Hex(part(p.file));
		if (got !== p.sha256) throw new NotRestored("manifest", `its ${what} (${p.file}) has sha256 ${short(got)}, its manifest says ${short(p.sha256)}`);
	}
	const phone = ctx.phone(android);
	if (!(await askToReplace(m, (made) => ctx.replace(made, android), phone, seams.root))) return "cancelled";
	stage("writing it into this browser");
	const save = await phone.begin(seams.root);
	try {
		for (const { f: p } of parts) await save.put(p.file, part(p.file));
		await save.commit(m);
	} catch (e) {
		await save.abort().catch(() => {});
		throw e;
	}
	const loaded = await phone.read(seams.root);
	if (!isSaved(loaded)) throw new Error("the loaded phone could not be read back from this browser");
	return { saved: loaded, android };
}
