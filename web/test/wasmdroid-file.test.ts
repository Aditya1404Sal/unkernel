// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// One .wasmdroid file (src/wasmdroid-file.ts): a save's parts as one file and back (fileOfSave, readFile), the file's
// refusals (not a wasmdroid file, cut short, a manifest too big or not JSON, parts outside the file or
// overlapping, a manifest the save's own rules refuse), its name, a save kept in Blobs (blobSave), and a load
// (loadFile) that adds the file as a new saved phone of its own version only once every
// part's SHA-256 is right, with no question and nothing replaced; one on another version's data disk is refused.
//
//   node --test web/test/wasmdroid-file.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { NotRestored, type SaveManifest, type Served } from "../src/android-manifest.ts";
import type { AndroidVersion } from "../src/android-versions.ts";
import { isSaved, savedPhone } from "../src/saved-phone.ts";
import { LEGACY, addPhone, listPhones, newPhoneId, phoneSlot } from "../src/saved-phones.ts";
import { FILE_MAGIC, OnRelease, blobSave, fileName, fileOfSave, isSaveFile, loadFile, readFile, type LoadContext } from "../src/wasmdroid-file.ts";
import { pageKinds, servedBuild, type PageBuilds, type Release } from "../src/releases.ts";
import { fileOnRelease } from "../src/wasmdroid-text.ts";
import { fakeLocks } from "./fake-locks.ts";
import { fakeOpfs } from "./fake-opfs.ts";
import { fakeSave, saveManifest, savedIn } from "./save-manifest.ts";

const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
/** Android 17's saved phone (the one saved before v11), which a load leaves as it is. */
const P17 = savedPhone("17");
const { begin: beginSave, read: readSaved, file: savedFile } = P17;
const HEADER = FILE_MAGIC.length + 4;

/** What this page serves, of the build saveManifest names. */
const SERVED = {
	kernel: { url: "/_android/unkernel.wasm", size: 5, sha256: "f".repeat(64), buildId: "6d76af28e3c0" },
	distro: { url: "/distros/android.erofs", size: 6, sha256: "a".repeat(64), imageSha256: "a".repeat(64), imageId: null, front: null, pieces: [], remap: null, trace: false },
	gl: { virgl: { file: "virgl.wasm", size: 7, sha256: "1".repeat(64) }, glue: { file: "virgl.mjs", sha256: "2".repeat(64) } },
} satisfies Served;
/** The builds this page serves: SERVED's for 17, and 16's, which differs by its image (B16, on 16's data disk D16). */
const B17 = servedBuild(SERVED), B16 = { ...B17, image: "6".repeat(64) };
const BUILDS: PageBuilds = { "16": B16, "17": B17 };
const D16 = { ...saveManifest().data, name: "android16" };
/** The guest memory this page runs: saveManifest()'s save's. */
const MIB = 64;

const refusedWith = (re: RegExp) => (e: unknown) => e instanceof NotRestored && e.kind === "manifest" && re.test(e.message);

/** A file with `manifest` as its manifest (its JSON padded to 4096 bytes, so its parts start at START) and `body` after it. */
const PAD = 4096, START = HEADER + PAD;
function rawFile(manifest: unknown, body: BlobPart = new Uint8Array(0), length?: number): Blob {
	const json = JSON.stringify(manifest).padEnd(PAD, " ");
	const n = new Uint8Array(4);
	new DataView(n.buffer).setUint32(0, length ?? json.length, true);
	return new Blob([FILE_MAGIC, n, json, body]);
}
/** `m` with offsets: its parts one after another from START, or at `at`. */
function placed(m: SaveManifest, at?: number[]) {
	let o = START;
	const next = (size: number, i: number) => {
		const offset = at?.[i] ?? o;
		o += size;
		return offset;
	};
	return { ...m, head: { ...m.head, offset: next(m.head.size, 0) }, pieces: m.pieces.map((p, i) => ({ ...p, offset: next(p.size, i + 1) })), data: { ...m.data, offset: next(m.data.size, m.pieces.length + 1) } };
}

test("file round-trip", async () => {
	const { m, parts, part } = fakeSave();
	const f = await fileOfSave(m, part);
	assert.equal(await f.slice(0, FILE_MAGIC.length).text(), FILE_MAGIC);
	assert.equal(FILE_MAGIC, "WASMDROID SAVE 1\n");
	const len = new DataView(await f.slice(FILE_MAGIC.length, HEADER).arrayBuffer()).getUint32(0, true);
	assert.equal(f.size, HEADER + len + m.bytes, "the header, the manifest, then the files and nothing else");
	// The manifest gives each part's offset from the file's start: the head, the pieces and the data disk, in that order.
	const fm = JSON.parse(await f.slice(HEADER, HEADER + len).text());
	assert.deepEqual([fm.head, ...fm.pieces, fm.data].map((p: { offset: number }) => p.offset), [0, 10, 30, 60].map((o) => HEADER + len + o));
	const r = await readFile(f);
	assert.deepEqual(r.manifest, m, "the same manifest, without the offsets");
	for (const [name, b] of parts) assert.deepEqual(new Uint8Array(await r.part(name).arrayBuffer()), b, name);
	assert.throws(() => r.part("other.bin"), /other\.bin/);
	// A part of another size than its manifest's is refused.
	await assert.rejects(fileOfSave(m, async (n) => (n === "p1.bin" ? new Blob([new Uint8Array(3)]) : part(n))), /p1\.bin/);
});

test("file round-trip: a save of many pieces, whose offsets need more digits", async () => {
	// 64 pieces of 16 chunks (1 GiB of 64 KiB chunks), each 100000 bytes: offsets up to 6.5 MB.
	const pieces = Array.from({ length: 64 }, (_, i) => ({ file: `piece-${String(i).padStart(3, "0")}.gz`, size: 100000, sha256: "c".repeat(64), first: i * 256, end: (i + 1) * 256, rawSize: 1 }));
	const m = saveManifest({ memoryMiB: 1024, pieces, bytes: 10 + 64 * 100000 + 40 });
	const zeros = new Blob([new Uint8Array(100000)]);
	const f = await fileOfSave(m, async (n) => (n === m.head.file ? new Blob([new Uint8Array(10)]) : n === m.data.file ? new Blob([new Uint8Array(40)]) : zeros));
	const r = await readFile(f);
	assert.deepEqual(r.manifest, m);
	assert.equal(r.part("piece-063.gz").size, 100000);
});

test("refusals", async () => {
	const { m, part } = fakeSave();
	const f = await fileOfSave(m, part);
	// Not a wasmdroid file: another magic, an APK (a zip), a file shorter than the header, an empty one.
	await assert.rejects(readFile(new Blob(["WASMDROID SAVE 2\n", f.slice(FILE_MAGIC.length)])), refusedWith(/not a wasmdroid file/));
	await assert.rejects(readFile(new Blob(["PK\x03\x04", new Uint8Array(64)])), refusedWith(/not a wasmdroid file/));
	await assert.rejects(readFile(f.slice(0, HEADER - 1)), refusedWith(/not a wasmdroid file/));
	await assert.rejects(readFile(new Blob([])), refusedWith(/not a wasmdroid file/));
	// Cut short: by one byte (the data disk ends past the file), or inside the manifest.
	await assert.rejects(readFile(f.slice(0, f.size - 1)), refusedWith(/outside the file/));
	await assert.rejects(readFile(f.slice(0, HEADER + 10)), refusedWith(/outside the file/));
	// A manifest of 2 MiB is refused before it is read; one that is not JSON, or not UTF-8.
	await assert.rejects(readFile(rawFile({}, new Uint8Array(2 << 20), 2 << 20)), refusedWith(/manifest is over 1 MiB/));
	await assert.rejects(readFile(new Blob([FILE_MAGIC, Uint8Array.of(9, 0, 0, 0), "{not json"])), refusedWith(/manifest is not JSON/));
	await assert.rejects(readFile(new Blob([FILE_MAGIC, Uint8Array.of(2, 0, 0, 0), Uint8Array.of(0xc3, 0x28)])), refusedWith(/manifest is not JSON/));
	// The parts as laid out are accepted (the check of the helpers); then two parts overlapping, a part inside the header,
	// a part without an offset, and a part past the file's end.
	const body = new Uint8Array(m.bytes);
	assert.deepEqual((await readFile(rawFile(placed(m), body))).manifest, m);
	await assert.rejects(readFile(rawFile(placed(m, [START, START + 5]), body)), refusedWith(/its head and piece 0 overlap/));
	await assert.rejects(readFile(rawFile(placed(m, [START + 10, START]), body)), refusedWith(/overlap/));
	await assert.rejects(readFile(rawFile(placed(m, [HEADER]), body)), refusedWith(/its head overlaps the file's manifest/));
	const none = placed(m) as any;
	delete none.pieces[1].offset;
	await assert.rejects(readFile(rawFile(none, body)), refusedWith(/its piece 1 has no offset/));
	await assert.rejects(readFile(rawFile(placed(m, [START, START + 10, START + 30, START + m.bytes]), body)), refusedWith(/its data disk lies outside the file/));
	await assert.rejects(readFile(rawFile(placed(m, [-1]), body)), refusedWith(/its head has no offset/));
	// A manifest the save's own rules refuse: format 1, with checkSaveManifest's text.
	await assert.rejects(readFile(rawFile(placed({ ...m, format: "unkernel-android-snapshot 1" as SaveManifest["format"] }), body)),
		refusedWith(/^the saved phone's manifest is refused: its format is "unkernel-android-snapshot 1", not "unkernel-android-snapshot 2"$/));
	await assert.rejects(readFile(rawFile([1, 2], body)), refusedWith(/not an object/));
});

test("name", () => {
	assert.equal(fileName(saveManifest({ release: "v7", made: "2026-12-09T10:42:00Z" }), "UTC"), "wasmdroid-v7-2026-12-09.wasmdroid");
	assert.equal(fileName(saveManifest({ release: "v7", made: "2026-12-09T10:42:00Z" }), "Asia/Kolkata"), "wasmdroid-v7-2026-12-09.wasmdroid");
	// The save's day where the visitor is.
	assert.equal(fileName(saveManifest({ release: "v7", made: "2026-12-09T10:42:00Z" }), "Pacific/Pago_Pago"), "wasmdroid-v7-2026-12-08.wasmdroid");
	assert.match(fileName(saveManifest({ release: "v7", made: "2026-12-09T10:42:00Z" })), /^wasmdroid-v7-2026-12-0[89]\.wasmdroid$/);
	// A release of a loaded file names nothing but a plain name.
	assert.equal(fileName(saveManifest({ release: "../v 8/x", made: "2026-12-09T10:42:00Z" }), "UTC"), "wasmdroid-..-v-8-x-2026-12-09.wasmdroid");
	// Another version's save says its version after the release (its data disk's); 17's names stay as they were.
	assert.equal(fileName(saveManifest({ release: "v10", made: "2026-12-13T10:42:00Z", data: D16 }), "UTC"), "wasmdroid-v10-a16-2026-12-13.wasmdroid");
	assert.equal(fileName(saveManifest({ release: "v10", made: "2026-12-13T10:42:00Z", data: { ...D16, name: "android15" } }), "UTC"), "wasmdroid-v10-a15-2026-12-13.wasmdroid");
	assert.equal(fileName(saveManifest({ release: "v10", made: "2026-12-13T10:42:00Z" }), "UTC"), "wasmdroid-v10-2026-12-13.wasmdroid");
	assert.equal(fileName(saveManifest({ release: "v10", made: "2026-12-13T10:42:00Z", data: { ...D16, version: "gpu2" } }), "UTC"), "wasmdroid-v10-2026-12-13.wasmdroid", "a disk of no version: no tag");
	assert.equal(isSaveFile("wasmdroid-v7-2026-12-09.wasmdroid"), true);
	assert.equal(isSaveFile("Phone.WASMDROID"), true);
	assert.equal(isSaveFile("app.apk"), false);
	assert.equal(isSaveFile("x.wasmdroid.apk"), false);
});

test("blobSave keeps a save's files in Blobs and gives them as one file once committed", async () => {
	const { m, parts } = fakeSave();
	const s = blobSave();
	await assert.rejects(s.file(), /no save/);
	for (const [name, b] of parts) await s.put(name, name === "p0.bin" ? new Blob([b]) : b);
	await assert.rejects(s.commit({ ...m, data: { ...m.data, size: 41 }, bytes: 101 }), /incomplete/);
	await s.commit(m);
	const r = await readFile(await s.file());
	assert.deepEqual(r.manifest, m);
	for (const [name, b] of parts) assert.deepEqual(new Uint8Array(await r.part(name).arrayBuffer()), b, name);
	await s.abort();
	await assert.rejects(s.file(), /no save/);
});

/** The browser's saved phone: `save`'s files put and committed in `root`. */
async function saveInBrowser(root: FileSystemDirectoryHandle, save: ReturnType<typeof fakeSave>) {
	const s = await beginSave(root);
	for (const [name, b] of save.parts) await s.put(name, b);
	await s.commit(save.m);
}

/** Every file of the browser's saved phone, with its SHA-256. */
async function slotHashes(root: FileSystemDirectoryHandle) {
	const saved = (await savedIn(root));
	const out: Record<string, string> = {};
	for (const f of [saved.manifest.head, ...saved.manifest.pieces, saved.manifest.data])
		out[f.file] = sha256(new Uint8Array(await (await savedFile(saved.slot, f.file, root)).arrayBuffer()));
	return { saved, out };
}

/** loadFile's context on this page (its builds, its phones' memory, or `over`'s), adding as the page does: a new id each time (addPhone in `root`); `added` names each add's version. */
function loading(root: FileSystemDirectoryHandle, over: Partial<LoadContext> = {}) {
	const added: AndroidVersion[] = [];
	const ctx: LoadContext = { builds: BUILDS, kinds: { full: MIB }, add: (v, m, put) => (added.push(v), addPhone(v, m, put, { id: newPhoneId(), root })), ...over };
	return { ctx, added };
}

/** Whether `root` has any v11 phone folder. */
const anyPhones = (tree: Map<string, unknown>) => [...tree.keys()].some((k) => k.startsWith("wasmdroid-phones"));

test("a damaged part is refused before anything is written", async () => {
	const { root, tree } = fakeOpfs();
	await saveInBrowser(root, fakeSave({ phoneId: "A" }));
	const before = await slotHashes(root);
	const b = fakeSave({ phoneId: "B" });
	const damaged = b.parts.get("p1.bin")!.slice();
	damaged[7]! ^= 1;
	const f = await fileOfSave(b.m, async (n) => (n === "p1.bin" ? new Blob([damaged]) : b.part(n)));
	const { ctx, added } = loading(root);
	await assert.rejects(loadFile(f, ctx), refusedWith(/^its piece 1 \(p1\.bin\) has sha256 [0-9a-f]{12}…, its manifest says [0-9a-f]{12}…$/));
	// A file cut short and a file of another build are refused the same way, before anything is written.
	await assert.rejects(loadFile(f.slice(0, f.size - 1), ctx), refusedWith(/outside the file/));
	const other = fakeSave({ phoneId: "C", build: { ...b.m.build, kernel: "0badc0de" } });
	await assert.rejects(loadFile(await fileOfSave(other.m, other.part), ctx),
		(e: unknown) => e instanceof NotRestored && e.kind === "mismatch" && /^the snapshot is of kernel build #0badc0de, this page serves #6d76af28e3c0$/.test(e.message));
	assert.deepEqual(added, [], "no phone added");
	assert.equal(anyPhones(tree as Map<string, unknown>), false);
	assert.deepEqual(await slotHashes(root), before, "the browser's saved phone is unchanged");
});

test("loadFile: adds the file as a new phone of its version, with no question", async () => {
	const { root, tree } = fakeOpfs();
	const stages: string[] = [];
	// The phone saved before v11 stays as it is.
	await saveInBrowser(root, fakeSave({ phoneId: "L" }));
	const before = await slotHashes(root);
	const a = fakeSave({ phoneId: "A", name: "work phone" });
	const fa = new File([await fileOfSave(a.m, a.part)], "wasmdroid-7.0.0-2026-12-09.wasmdroid");
	const { ctx, added } = loading(root, { stage: (w) => void stages.push(w) });
	const got = await loadFile(fa, ctx);
	assert.deepEqual(added, ["17"]);
	assert.equal(got.android, "17");
	assert.equal(got.key.v, "17");
	assert.match(got.key.id, /^[0-9a-f]{16}$/);
	assert.equal(got.name, "work phone");
	assert.deepEqual(got.saved.manifest, a.m, "the stored manifest has no offsets");
	const slot = phoneSlot(got.key, root);
	for (const [name, bytes] of a.parts) assert.deepEqual(new Uint8Array(await (await slot.file(got.saved.slot, name)).arrayBuffer()), bytes, name);
	assert.ok(stages.some((s) => /^checking the file: part 4 of 4$/.test(s)), stages.join("\n"));
	assert.ok(stages.includes("writing it into this browser"));
	assert.deepEqual(await slotHashes(root), before);
	// The same file again, and another phone's: each is one more phone, the taken name with -2; none replaced.
	const again = await loadFile(fa, ctx);
	assert.notEqual(again.key.id, got.key.id);
	assert.equal(again.name, "work phone-2");
	const b = fakeSave({ phoneId: "B" });
	const third = await loadFile(await fileOfSave(b.m, b.part), ctx);
	assert.match(third.name, /^[a-z]+-[a-z]+-\d\d$/, "a file with no name gets a made-up one");
	const list = await listPhones("17", { root, locks: fakeLocks() });
	assert.deepEqual(list.map((p) => p.key.id).sort(), [got.key.id, again.key.id, third.key.id, LEGACY].sort());
	assert.ok(((tree as Map<string, any>).get("wasmdroid-phones-17") as Map<string, unknown>).has(got.key.id));
	assert.deepEqual(await slotHashes(root), before, "the phone saved before stays");
});

test("a file this page cannot run (fits refuses it) is refused before the hashes and any write", async () => {
	const { root, tree } = fakeOpfs();
	const b = fakeSave({ phoneId: "B" });
	const stages: string[] = [];
	const fits = async (m: SaveManifest) => {
		if (m.cpus === 4) throw new NotRestored("mismatch", "this device's GPU cannot run the saved phone: capset 1 differs (SwiftShader)");
	};
	const { ctx, added } = loading(root, { fits, stage: (w) => void stages.push(w) });
	await assert.rejects(loadFile(await fileOfSave(b.m, b.part), ctx), (e: unknown) => e instanceof NotRestored && e.kind === "mismatch" && /GPU cannot run/.test(e.message));
	assert.deepEqual(added, []);
	assert.equal(stages.some((s) => s.startsWith("checking the file")), false, "refused before the hashes");
	assert.equal(anyPhones(tree as Map<string, unknown>), false);
	// One it can run goes on.
	const ok = await loadFile(await fileOfSave(b.m, b.part), loading(root, { fits: async () => {} }).ctx);
	assert.equal(ok.saved.manifest.phoneId, "B");
});

test("a file of another build: that release's page when a kept release runs it, else that none does; nothing written", async () => {
	const { root, tree } = fakeOpfs();
	const build = { kernel: "0badc0de", image: "b".repeat(64), virgl: "3".repeat(64), glue: "4".repeat(64) };
	const other = fakeSave({ phoneId: "C", release: "v7", build });
	const f = await fileOfSave(other.m, other.part);
	const v7: Release = { id: "v7", path: "/v7/", date: "2026-12-09", build, images: {}, memoryMiB: MIB, changes: ["Saves."] };
	const v8: Release = { id: "v8", path: "/v8/", date: "2027-01-10", build: { kernel: SERVED.kernel.buildId, image: "a".repeat(64), virgl: "1".repeat(64), glue: "2".repeat(64) }, images: {}, memoryMiB: MIB, changes: ["Newer."] };
	const stages: string[] = [];
	let fitted = 0, lists = 0;
	const added: AndroidVersion[] = [];
	const ctx = (releases?: () => Promise<Release[]>) => {
		const l = loading(root, { ...(releases ? { releases } : {}), fits: async () => void fitted++, stage: (w: string) => void stages.push(w) });
		return { ...l.ctx, add: (...a: Parameters<LoadContext["add"]>) => (added.push(a[0]), l.ctx.add(...a)) };
	};
	// A kept release runs it: OnRelease names that release (its page loads the file).
	await assert.rejects(loadFile(f, ctx(async () => (lists++, [v7, v8]))),
		(e: unknown) => e instanceof OnRelease && e.release === v7 && e.message === "its phone runs on v7; open v7 and load it there");
	// None does: the plain refusal, with the release the file names.
	await assert.rejects(loadFile(f, ctx(async () => (lists++, [v8]))),
		(e: unknown) => e instanceof NotRestored && e.kind === "mismatch" && e.message === "its phone is on v7, which this site no longer runs");
	// The list cannot be read, or the page has none: the build's own refusal.
	for (const releases of [async () => { lists++; throw new Error("/releases.json answered 404"); }, undefined]) {
		await assert.rejects(loadFile(f, ctx(releases)),
			(e: unknown) => e instanceof NotRestored && e.kind === "mismatch" && /^the snapshot is of kernel build #0badc0de, this page serves #6d76af28e3c0$/.test(e.message));
	}
	assert.equal(lists, 3);
	assert.deepEqual([added, fitted], [[], 0], "refused before the fits check and any add");
	assert.equal(stages.some((s) => s.startsWith("checking the file")), false, "refused before the hashes");
	assert.equal(anyPhones(tree as Map<string, unknown>), false);
	// This page's build never asks for the list.
	const mine = fakeSave({ phoneId: "D", release: "v6" });
	const ok = await loadFile(await fileOfSave(mine.m, mine.part), ctx(async () => assert.fail("the list was read")));
	assert.equal(ok.saved.manifest.phoneId, "D");
});

test("a loaded v7 file of 2048 MiB on a 1536 page is refused with fileOnRelease(\"v7\")", async () => {
	const { root, tree } = fakeOpfs();
	// The page's own build at 2048 MiB: 64 pieces of 512 chunks.
	const pieces = Array.from({ length: 64 }, (_, i) => ({ file: `piece-${String(i).padStart(3, "0")}.gz`, size: 8, sha256: "c".repeat(64), first: i * 512, end: (i + 1) * 512, rawSize: 1 }));
	const old = fakeSave({ phoneId: "C", release: "v7", memoryMiB: 2048, pieces });
	const f = await fileOfSave(old.m, old.part);
	const build = { kernel: SERVED.kernel.buildId, image: "a".repeat(64), virgl: "1".repeat(64), glue: "2".repeat(64) };
	const v7: Release = { id: "v7", path: "/v7/", date: "2026-12-09", build, images: {}, memoryMiB: 2048, changes: ["Saves."] };
	const v9: Release = { id: "v9", path: "/v9/", date: "2026-12-12", build, images: {}, memoryMiB: 1536, changes: ["Lighter."] };
	const page = (releases?: () => Promise<Release[]>) =>
		loading(root, { kinds: { full: 1536 }, ...(releases ? { releases } : {}), fits: async () => assert.fail("fits ran"), add: async () => assert.fail("added") }).ctx;
	await assert.rejects(loadFile(f, page(async () => [v7, v9])),
		(e: unknown) => e instanceof OnRelease && e.release === v7 && e.message === fileOnRelease("v7"));
	// No kept release of its memory: gone; no list: the memory's own refusal.
	await assert.rejects(loadFile(f, page(async () => [v9])),
		(e: unknown) => e instanceof NotRestored && e.kind === "mismatch" && e.message === "its phone is on v7, which this site no longer runs");
	await assert.rejects(loadFile(f, page()), refusedWith(/^the saved phone has 2048 MiB of memory: this page runs 1536 MiB$/));
	assert.equal(anyPhones(tree as Map<string, unknown>), false);
	// On v7's page (2048 MiB) it loads, without the list.
	const ok = await loadFile(f, loading(root, { kinds: { full: 2048 }, releases: async () => assert.fail("the list was read") }).ctx);
	assert.equal(ok.saved.manifest.memoryMiB, 2048);
});

test("a larger Full file loads locally at its original size and is refused before writing on a hosted page", async () => {
	const { root, tree } = fakeOpfs();
	for (const memoryMiB of [3072, 4096]) {
		const pieces = Array.from({ length: memoryMiB / 32 }, (_, i) => ({ file: `p${i}.gz`, size: 8, sha256: "c".repeat(64), first: i * 512, end: (i + 1) * 512, rawSize: 1 }));
		const { m, part } = fakeSave({ memoryMiB, pieces });
		const file = await fileOfSave(m, part);
		const hosted = loading(root, { kinds: pageKinds(false) });
		await assert.rejects(loadFile(file, hosted.ctx), refusedWith(/this page runs 2048 MiB/));
		assert.deepEqual(hosted.added, []);
		const got = await loadFile(file, loading(root, { kinds: pageKinds(true) }).ctx);
		assert.equal(got.saved.manifest.memoryMiB, memoryMiB);
	}
	assert.ok(anyPhones(tree as Map<string, unknown>));
});

test("file and share: a lite phone's file is loaded as lite", async () => {
	const { root, tree } = fakeOpfs();
	// saveManifest()'s 64 MiB as a lite phone's (Android 17 at 480p on 4 CPUs), on a page of lite 64 MiB phones beside full 128 MiB ones.
	const lite = fakeSave({ phoneId: "L", variant: "lite", display: { width: 480, height: 854, dpi: 213 } });
	const f = await fileOfSave(lite.m, lite.part);
	const got = await loadFile(f, loading(root, { kinds: { full: 128, lite: MIB } }).ctx);
	assert.equal(got.saved.manifest.variant, "lite");
	assert.deepEqual(got.saved.manifest, lite.m);
	const list = await listPhones("17", { root, locks: fakeLocks() });
	const listed = list.find((e) => e.key.id === got.key.id)!.saved;
	assert.ok(isSaved(listed) && listed.manifest.variant === "lite", "the phone listed is lite");
	// A page that runs no lite phone, or full ones of its memory only, refuses it before any write.
	const before = [...(tree as Map<string, any>).get("wasmdroid-phones-17").keys()];
	await assert.rejects(loadFile(f, loading(root, { kinds: { full: MIB }, add: async () => assert.fail("added") }).ctx),
		refusedWith(/^the saved lite phone has 64 MiB of memory: this page runs no lite phones$/));
	await assert.rejects(loadFile(f, loading(root, { kinds: { full: 128, lite: 32 }, add: async () => assert.fail("added") }).ctx),
		refusedWith(/^the saved lite phone has 64 MiB of memory: this page runs lite phones of 32 MiB$/));
	assert.deepEqual([...(tree as Map<string, any>).get("wasmdroid-phones-17").keys()], before);
});

test("file: a lite phone's file is refused unless it is Android 17 at 480p on 4 CPUs, before any write", async () => {
	const { root, tree } = fakeOpfs();
	const at480 = { width: 480, height: 854, dpi: 213 };
	const cases: Array<[Partial<SaveManifest>, string]> = [
		[{ display: { width: 1080, height: 1920, dpi: 480 } }, "Android 17 at 1080x1920 on 4 CPUs"],
		[{ display: at480, cpus: 8 }, "Android 17 at 480x854 on 8 CPUs"],
		[{ display: at480, build: B16, data: D16 }, "Android 16 at 480x854 on 4 CPUs"],
	];
	for (const [over, is] of cases) {
		const lite = fakeSave({ phoneId: "L", variant: "lite", ...over });
		const ctx = loading(root, { kinds: { full: 128, lite: MIB }, fits: async () => assert.fail("fits ran"), add: async () => assert.fail("added") }).ctx;
		await assert.rejects(loadFile(await fileOfSave(lite.m, lite.part), ctx), refusedWith(new RegExp(`^the saved lite phone is ${is}: a lite phone is Android 17 at 480x854 on 4 CPUs$`)), is);
	}
	assert.equal(anyPhones(tree as Map<string, unknown>), false);
});

test("a saved phone this page cannot read stays; a loaded file is added beside it", async () => {
	const { root, tree } = fakeOpfs();
	await saveInBrowser(root, fakeSave({ phoneId: "A" }));
	// A newer release's save: another format, which this page's rules refuse.
	const slot = (await savedIn(root)).slot, dir = (tree as Map<string, any>).get("wasmdroid-saved").get(slot);
	const newer = { ...JSON.parse(new TextDecoder().decode(dir.get("manifest.json"))), format: "unkernel-android-snapshot 3", release: "v8" };
	dir.set("manifest.json", new TextEncoder().encode(JSON.stringify(newer)));
	const was = await readSaved(root);
	const b = fakeSave({ phoneId: "B" });
	const loaded = await loadFile(await fileOfSave(b.m, b.part), loading(root).ctx);
	assert.equal(loaded.saved.manifest.phoneId, "B");
	assert.deepEqual(await readSaved(root), was, "kept as it was");
});

test("a 16 file loaded on a 17 visit is added as a phone of 16, in wasmdroid-phones-16; every saved phone stays", async () => {
	const { root, tree } = fakeOpfs();
	// The 17 visit's saved phone and 16's, which the 16 file leaves as they are.
	await saveInBrowser(root, fakeSave({ phoneId: "A" }));
	const before = await slotHashes(root);
	const p16 = savedPhone("16");
	const old = fakeSave({ phoneId: "C", made: "2026-12-05T08:00:00Z", build: B16, data: D16 });
	const s = await p16.begin(root);
	for (const [name, bytes] of old.parts) await s.put(name, bytes);
	await s.commit(old.m);
	const b = fakeSave({ phoneId: "B", build: B16, data: D16 });
	const { ctx, added } = loading(root);
	const got = await loadFile(await fileOfSave(b.m, b.part), ctx);
	assert.deepEqual(added, ["16"]);
	assert.equal(got.android, "16");
	assert.deepEqual(got.key, { v: "16", id: got.key.id });
	assert.deepEqual(got.saved.manifest, b.m);
	assert.ok((tree as Map<string, any>).get("wasmdroid-phones-16").has(got.key.id));
	for (const [name, bytes] of b.parts) assert.deepEqual(new Uint8Array(await (await phoneSlot(got.key, root).file(got.saved.slot, name)).arrayBuffer()), bytes, name);
	assert.deepEqual(await slotHashes(root), before, "17's saved phone stays");
	assert.equal((await savedIn(root, "16")).manifest.phoneId, "C", "16's saved phone stays");
	assert.equal((tree as Map<string, unknown>).has("wasmdroid-phones-17"), false);
});

test("a 16 file with kwdisk:android is refused before any write", async () => {
	const { root, tree } = fakeOpfs();
	await saveInBrowser(root, fakeSave({ phoneId: "A" }));
	const before = await slotHashes(root);
	const b = fakeSave({ phoneId: "B", build: B16 });
	const stages: string[] = [];
	let fitted = 0;
	const { ctx, added } = loading(root, { fits: async () => void fitted++, stage: (w) => void stages.push(w) });
	await assert.rejects(loadFile(await fileOfSave(b.m, b.part), ctx), refusedWith(/^the saved phone's data disk is kwdisk:android-gpu1, not Android 16's kwdisk:android16-gpu1$/));
	assert.deepEqual([added, fitted], [[], 0]);
	assert.equal(stages.some((s) => s.startsWith("checking the file")), false, "refused before the hashes");
	assert.equal((tree as Map<string, unknown>).has("wasmdroid-saved-16"), false);
	assert.equal(anyPhones(tree as Map<string, unknown>), false);
	assert.deepEqual(await slotHashes(root), before);
});

test("fileName: wasmdroid-<name with dashes>-<release>[-a<v>]-<day>.wasmdroid; a save without a name keeps v10.1's form", () => {
	const m = { release: "v10", made: "2026-12-13T10:42:00Z" };
	assert.equal(fileName(saveManifest({ ...m, name: "hallowing-woods-23" }), "UTC"), "wasmdroid-hallowing-woods-23-v10-2026-12-13.wasmdroid");
	assert.equal(fileName(saveManifest({ ...m, name: "game host" }), "UTC"), "wasmdroid-game-host-v10-2026-12-13.wasmdroid");
	assert.equal(fileName(saveManifest({ ...m, name: "game host", data: D16 }), "UTC"), "wasmdroid-game-host-v10-a16-2026-12-13.wasmdroid");
	assert.equal(fileName(saveManifest(m), "UTC"), "wasmdroid-v10-2026-12-13.wasmdroid");
});
