// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// One .wasmdroid file (src/wasmdroid-file.ts): a save's parts as one file and back (fileOfSave, readFile), the file's
// refusals (not a wasmdroid file, cut short, a manifest too big or not JSON, parts outside the file or
// overlapping, a manifest the save's own rules refuse), its name, a save kept in Blobs (blobSave), the replace rule
// (askToReplace), and a load (loadFile) that replaces the browser's saved phone only once every part's SHA-256 is
// right, after the replace question when the browser holds another save; a file of another Android version goes into
// that version's saved phone, its replace question about that one, and one on another version's data disk is refused.
//
//   node --test web/test/wasmdroid-file.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { NotRestored, type SaveManifest, type Served } from "../src/android-manifest.ts";
import { savedPhone } from "../src/saved-phone.ts";
import { FILE_MAGIC, OnRelease, askToReplace, blobSave, fileName, fileOfSave, isSaveFile, loadFile, readFile } from "../src/wasmdroid-file.ts";
import { servedBuild, type PageBuilds, type Release } from "../src/releases.ts";
import { fileOnRelease } from "../src/wasmdroid-text.ts";
import { fakeOpfs } from "./fake-opfs.ts";
import { fakeSave, saveManifest, savedIn } from "./save-manifest.ts";

const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
/** Android 17's saved phone, the one a load replaces here. */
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

test("a damaged part leaves the save", async () => {
	const { root } = fakeOpfs();
	await saveInBrowser(root, fakeSave({ phoneId: "A" }));
	const before = await slotHashes(root);
	const b = fakeSave({ phoneId: "B" });
	const damaged = b.parts.get("p1.bin")!.slice();
	damaged[7]! ^= 1;
	const f = await fileOfSave(b.m, async (n) => (n === "p1.bin" ? new Blob([damaged]) : b.part(n)));
	let asked = 0;
	await assert.rejects(loadFile(f, { builds: BUILDS, phone: savedPhone, memoryMiB: MIB, replace: async () => (asked++, true) }, { root }),
		refusedWith(/^its piece 1 \(p1\.bin\) has sha256 [0-9a-f]{12}…, its manifest says [0-9a-f]{12}…$/));
	assert.equal(asked, 0, "refused before the replace question");
	assert.deepEqual(await slotHashes(root), before, "the browser's saved phone is unchanged");
	// A file cut short and a file of another build are refused the same way, before anything is written.
	await assert.rejects(loadFile(f.slice(0, f.size - 1), { builds: BUILDS, phone: savedPhone, memoryMiB: MIB, replace: async () => true }, { root }), refusedWith(/outside the file/));
	const other = fakeSave({ phoneId: "C", build: { ...b.m.build, kernel: "0badc0de" } });
	await assert.rejects(loadFile(await fileOfSave(other.m, other.part), { builds: BUILDS, phone: savedPhone, memoryMiB: MIB, replace: async () => true }, { root }),
		(e: unknown) => e instanceof NotRestored && e.kind === "mismatch" && /^the snapshot is of kernel build #0badc0de, this page serves #6d76af28e3c0$/.test(e.message));
	assert.deepEqual(await slotHashes(root), before);
	assert.equal(asked, 0);
});

test("a loaded file becomes the browser's saved phone, after the replace question when the browser holds another save", async () => {
	const { root } = fakeOpfs();
	const stages: string[] = [];
	// No save in the browser: no question.
	const a = fakeSave({ phoneId: "A" });
	const fa = new File([await fileOfSave(a.m, a.part)], "wasmdroid-7.0.0-2026-12-09.wasmdroid");
	const got = await loadFile(fa, { builds: BUILDS, phone: savedPhone, memoryMiB: MIB, replace: async () => assert.fail("asked"), stage: (w) => void stages.push(w) }, { root });
	assert.notEqual(got, "cancelled");
	assert.deepEqual(got !== "cancelled" && got.saved.manifest, a.m, "the stored manifest has no offsets");
	assert.equal(got !== "cancelled" && got.android, "17");
	assert.deepEqual((await savedIn(root)).manifest, a.m);
	for (const [name, bytes] of a.parts) assert.deepEqual(new Uint8Array(await (await savedFile((await savedIn(root)).slot, name, root)).arrayBuffer()), bytes, name);
	assert.ok(stages.some((s) => /^checking the file: part 4 of 4$/.test(s)), stages.join("\n"));
	// The same save again: no question.
	await loadFile(fa, { builds: BUILDS, phone: savedPhone, memoryMiB: MIB, replace: async () => assert.fail("asked") }, { root });
	// Another phone's save, or another save of the same phone: the question, with the browser's save; Cancel keeps it.
	const b = fakeSave({ phoneId: "B" });
	const fb = await fileOfSave(b.m, b.part);
	const asked: string[] = [];
	const ask = async (made: string | null) => (asked.push(String(made)), false);
	assert.equal(await loadFile(fb, { builds: BUILDS, phone: savedPhone, memoryMiB: MIB, replace: ask }, { root }), "cancelled");
	assert.equal((await savedIn(root)).manifest.phoneId, "A");
	const later = fakeSave({ phoneId: "A", made: "2026-12-10T08:00:00Z" });
	assert.equal(await loadFile(await fileOfSave(later.m, later.part), { builds: BUILDS, phone: savedPhone, memoryMiB: MIB, replace: ask }, { root }), "cancelled");
	assert.deepEqual(asked, ["2026-12-09T10:00:00Z", "2026-12-09T10:00:00Z"], "the question names when the browser's save was made");
	// Replace: B is the browser's saved phone.
	const loaded = await loadFile(fb, { builds: BUILDS, phone: savedPhone, memoryMiB: MIB, replace: async () => true }, { root });
	assert.deepEqual(loaded !== "cancelled" && loaded.saved.manifest, b.m);
	assert.equal((await savedIn(root)).manifest.phoneId, "B");
});

test("a file this page cannot run (fits refuses it) is refused before the hashes, the question and any write", async () => {
	const { root } = fakeOpfs();
	await saveInBrowser(root, fakeSave({ phoneId: "A" }));
	const before = await slotHashes(root);
	const b = fakeSave({ phoneId: "B" });
	const stages: string[] = [];
	let asked = 0;
	const fits = async (m: SaveManifest) => {
		if (m.cpus === 4) throw new NotRestored("mismatch", "this device's GPU cannot run the saved phone: capset 1 differs (SwiftShader)");
	};
	await assert.rejects(loadFile(await fileOfSave(b.m, b.part), { builds: BUILDS, phone: savedPhone, memoryMiB: MIB, fits, replace: async () => (asked++, true), stage: (w) => void stages.push(w) }, { root }),
		(e: unknown) => e instanceof NotRestored && e.kind === "mismatch" && /GPU cannot run/.test(e.message));
	assert.equal(asked, 0);
	assert.equal(stages.some((s) => s.startsWith("checking the file")), false, "refused before the hashes");
	assert.deepEqual(await slotHashes(root), before);
	// One it can run goes on.
	const ok = await loadFile(await fileOfSave(b.m, b.part), { builds: BUILDS, phone: savedPhone, memoryMiB: MIB, fits: async () => {}, replace: async () => true }, { root });
	assert.equal(ok !== "cancelled" && ok.saved.manifest.phoneId, "B");
});

test("a file of another build: that release's page when a kept release runs it, else that none does; nothing written", async () => {
	const { root } = fakeOpfs();
	await saveInBrowser(root, fakeSave({ phoneId: "A" }));
	const before = await slotHashes(root);
	const build = { kernel: "0badc0de", image: "b".repeat(64), virgl: "3".repeat(64), glue: "4".repeat(64) };
	const other = fakeSave({ phoneId: "C", release: "v7", build });
	const f = await fileOfSave(other.m, other.part);
	const v7: Release = { id: "v7", path: "/v7/", date: "2026-12-09", build, images: {}, memoryMiB: MIB, changes: ["Saves."] };
	const v8: Release = { id: "v8", path: "/v8/", date: "2027-01-10", build: { kernel: SERVED.kernel.buildId, image: "a".repeat(64), virgl: "1".repeat(64), glue: "2".repeat(64) }, images: {}, memoryMiB: MIB, changes: ["Newer."] };
	const stages: string[] = [];
	let asked = 0, fitted = 0, lists = 0;
	const ctx = (releases?: () => Promise<Release[]>) => ({
		builds: BUILDS, phone: savedPhone, memoryMiB: MIB, releases, fits: async () => void fitted++, replace: async () => (asked++, true), stage: (w: string) => void stages.push(w),
	});
	// A kept release runs it: OnRelease names that release (its page loads the file).
	await assert.rejects(loadFile(f, ctx(async () => (lists++, [v7, v8])), { root }),
		(e: unknown) => e instanceof OnRelease && e.release === v7 && e.message === "its phone runs on v7; open v7 and load it there");
	// None does: the plain refusal, with the release the file names.
	await assert.rejects(loadFile(f, ctx(async () => (lists++, [v8])), { root }),
		(e: unknown) => e instanceof NotRestored && e.kind === "mismatch" && e.message === "its phone is on v7, which this site no longer runs");
	// The list cannot be read, or the page has none: the build's own refusal.
	for (const releases of [async () => { lists++; throw new Error("/releases.json answered 404"); }, undefined]) {
		await assert.rejects(loadFile(f, ctx(releases), { root }),
			(e: unknown) => e instanceof NotRestored && e.kind === "mismatch" && /^the snapshot is of kernel build #0badc0de, this page serves #6d76af28e3c0$/.test(e.message));
	}
	assert.equal(lists, 3);
	assert.deepEqual([asked, fitted], [0, 0], "refused before the fits check and the question");
	assert.equal(stages.some((s) => s.startsWith("checking the file")), false, "refused before the hashes");
	assert.deepEqual(await slotHashes(root), before, "the browser's saved phone is unchanged");
	// This page's build never asks for the list.
	const mine = fakeSave({ phoneId: "D", release: "v6" });
	const ok = await loadFile(await fileOfSave(mine.m, mine.part), ctx(async () => assert.fail("the list was read")), { root });
	assert.equal(ok !== "cancelled" && ok.saved.manifest.phoneId, "D");
});

test("a loaded v7 file of 2048 MiB on a 1536 page is refused with fileOnRelease(\"v7\")", async () => {
	const { root } = fakeOpfs();
	await saveInBrowser(root, fakeSave({ phoneId: "A" }));
	const before = await slotHashes(root);
	// The page's own build at 2048 MiB: 64 pieces of 512 chunks.
	const pieces = Array.from({ length: 64 }, (_, i) => ({ file: `piece-${String(i).padStart(3, "0")}.gz`, size: 8, sha256: "c".repeat(64), first: i * 512, end: (i + 1) * 512, rawSize: 1 }));
	const old = fakeSave({ phoneId: "C", release: "v7", memoryMiB: 2048, pieces });
	const f = await fileOfSave(old.m, old.part);
	const build = { kernel: SERVED.kernel.buildId, image: "a".repeat(64), virgl: "1".repeat(64), glue: "2".repeat(64) };
	const v7: Release = { id: "v7", path: "/v7/", date: "2026-12-09", build, images: {}, memoryMiB: 2048, changes: ["Saves."] };
	const v9: Release = { id: "v9", path: "/v9/", date: "2026-12-12", build, images: {}, memoryMiB: 1536, changes: ["Lighter."] };
	const page = (releases?: () => Promise<Release[]>) => ({
		builds: BUILDS, phone: savedPhone, memoryMiB: 1536, releases, fits: async () => assert.fail("fits ran"), replace: async () => assert.fail("asked"),
	});
	await assert.rejects(loadFile(f, page(async () => [v7, v9]), { root }),
		(e: unknown) => e instanceof OnRelease && e.release === v7 && e.message === fileOnRelease("v7"));
	// No kept release of its memory: gone; no list: the memory's own refusal.
	await assert.rejects(loadFile(f, page(async () => [v9]), { root }),
		(e: unknown) => e instanceof NotRestored && e.kind === "mismatch" && e.message === "its phone is on v7, which this site no longer runs");
	await assert.rejects(loadFile(f, page(), { root }), refusedWith(/^the saved phone has 2048 MiB of memory: this page runs 1536 MiB$/));
	assert.deepEqual(await slotHashes(root), before, "the browser's saved phone is unchanged");
	// On v7's page (2048 MiB) it loads, without the list.
	const ok = await loadFile(f, { builds: BUILDS, phone: savedPhone, memoryMiB: 2048, releases: async () => assert.fail("the list was read"), replace: async () => true }, { root });
	assert.equal(ok !== "cancelled" && ok.saved.manifest.memoryMiB, 2048);
});

test("a saved phone this page cannot read is replaced by a loaded file only after the question", async () => {
	const { root, tree } = fakeOpfs();
	await saveInBrowser(root, fakeSave({ phoneId: "A" }));
	// A newer release's save: another format, which this page's rules refuse; its time and release can still be read.
	const slot = (await savedIn(root)).slot, dir = (tree as Map<string, any>).get("wasmdroid-saved").get(slot);
	const newer = { ...JSON.parse(new TextDecoder().decode(dir.get("manifest.json"))), format: "unkernel-android-snapshot 3", release: "v8" };
	dir.set("manifest.json", new TextEncoder().encode(JSON.stringify(newer)));
	const was = await readSaved(root);
	assert.deepEqual(was && "unreadable" in was && { release: was.release, made: was.made }, { release: "v8", made: "2026-12-09T10:00:00Z" });
	const b = fakeSave({ phoneId: "B" });
	const fb = await fileOfSave(b.m, b.part);
	const asked: Array<string | null> = [];
	const no = async (made: string | null) => (asked.push(made), false);
	assert.equal(await loadFile(fb, { builds: BUILDS, phone: savedPhone, memoryMiB: MIB, replace: no }, { root }), "cancelled");
	assert.deepEqual(asked, ["2026-12-09T10:00:00Z"]);
	assert.deepEqual(await readSaved(root), was, "kept as it was");
	// Its manifest unreadable even as JSON: the question without a time.
	dir.set("manifest.json", new TextEncoder().encode("{ not json"));
	assert.equal(await loadFile(fb, { builds: BUILDS, phone: savedPhone, memoryMiB: MIB, replace: no }, { root }), "cancelled");
	assert.deepEqual(asked, ["2026-12-09T10:00:00Z", null]);
	const loaded = await loadFile(fb, { builds: BUILDS, phone: savedPhone, memoryMiB: MIB, replace: async () => true }, { root });
	assert.equal(loaded !== "cancelled" && loaded.saved.manifest.phoneId, "B");
});

test("askToReplace: no save → true without a question; the same save → true; another → the answer", async () => {
	const { root } = fakeOpfs();
	const never = async () => assert.fail("asked");
	const a = fakeSave({ phoneId: "A" });
	assert.equal(await askToReplace(a.m, never, P17, root), true, "no save in the browser");
	await saveInBrowser(root, a);
	assert.equal(await askToReplace(a.m, never, P17, root), true, "the same save (phoneId and made)");
	const asked: Array<string | null> = [];
	const answer = (yes: boolean) => async (made: string | null) => (asked.push(made), yes);
	// Another phone's save, or another save of the same phone: the question, with when the browser's save was made.
	assert.equal(await askToReplace(fakeSave({ phoneId: "B" }).m, answer(false), P17, root), false);
	assert.equal(await askToReplace(fakeSave({ phoneId: "B" }).m, answer(true), P17, root), true);
	assert.equal(await askToReplace(fakeSave({ phoneId: "A", made: "2026-12-10T08:00:00Z" }).m, answer(false), P17, root), false);
	assert.deepEqual(asked, ["2026-12-09T10:00:00Z", "2026-12-09T10:00:00Z", "2026-12-09T10:00:00Z"]);
	assert.equal((await savedIn(root)).manifest.phoneId, "A", "the question writes nothing");
});

test("a 16 file loaded on a 17 visit goes into wasmdroid-saved-16 and returns android 16", async () => {
	const { root, tree } = fakeOpfs();
	// The 17 visit's saved phone, which the 16 file leaves as it is.
	await saveInBrowser(root, fakeSave({ phoneId: "A" }));
	const before = await slotHashes(root);
	const b = fakeSave({ phoneId: "B", build: B16, data: D16 });
	const got = await loadFile(await fileOfSave(b.m, b.part), { builds: BUILDS, phone: savedPhone, memoryMiB: MIB, replace: async () => assert.fail("asked") }, { root });
	assert.ok(got !== "cancelled");
	assert.equal(got.android, "16");
	assert.deepEqual(got.saved.manifest, b.m);
	assert.ok((tree as Map<string, unknown>).has("wasmdroid-saved-16"));
	assert.deepEqual((await savedIn(root, "16")).manifest, b.m);
	for (const [name, bytes] of b.parts) assert.deepEqual(new Uint8Array(await (await savedPhone("16").file(got.saved.slot, name, root)).arrayBuffer()), bytes, name);
	assert.deepEqual(await slotHashes(root), before, "17's saved phone stays");
});

test("its replace question is about 16's saved phone", async () => {
	const { root } = fakeOpfs();
	await saveInBrowser(root, fakeSave({ phoneId: "A", made: "2026-12-01T08:00:00Z" }));
	const p16 = savedPhone("16");
	const old = fakeSave({ phoneId: "C", made: "2026-12-05T08:00:00Z", build: B16, data: D16 });
	const s = await p16.begin(root);
	for (const [name, bytes] of old.parts) await s.put(name, bytes);
	await s.commit(old.m);
	const b = fakeSave({ phoneId: "B", build: B16, data: D16 });
	const f = await fileOfSave(b.m, b.part);
	const asked: string[] = [];
	assert.equal(await loadFile(f, { builds: BUILDS, phone: savedPhone, memoryMiB: MIB, replace: async (made, v) => (asked.push(`${made} ${v}`), false) }, { root }), "cancelled");
	assert.deepEqual(asked, ["2026-12-05T08:00:00Z 16"], "16's save, not 17's, and the question knows it is 16's");
	assert.equal((await savedIn(root, "16")).manifest.phoneId, "C");
	const yes = await loadFile(f, { builds: BUILDS, phone: savedPhone, memoryMiB: MIB, replace: async () => true }, { root });
	assert.equal(yes !== "cancelled" && yes.android, "16");
	assert.equal((await savedIn(root, "16")).manifest.phoneId, "B");
	assert.equal((await savedIn(root, "17")).manifest.phoneId, "A");
});

test("a 16 file with kwdisk:android is refused before any write", async () => {
	const { root, tree } = fakeOpfs();
	await saveInBrowser(root, fakeSave({ phoneId: "A" }));
	const before = await slotHashes(root);
	const b = fakeSave({ phoneId: "B", build: B16 });
	const stages: string[] = [];
	let asked = 0, fitted = 0;
	await assert.rejects(loadFile(await fileOfSave(b.m, b.part), {
		builds: BUILDS, phone: savedPhone, memoryMiB: MIB, fits: async () => void fitted++, replace: async () => (asked++, true), stage: (w) => void stages.push(w),
	}, { root }), refusedWith(/^the saved phone's data disk is kwdisk:android-gpu1, not Android 16's kwdisk:android16-gpu1$/));
	assert.deepEqual([asked, fitted], [0, 0]);
	assert.equal(stages.some((s) => s.startsWith("checking the file")), false, "refused before the hashes");
	assert.equal((tree as Map<string, unknown>).has("wasmdroid-saved-16"), false);
	assert.deepEqual(await slotHashes(root), before);
});
