// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
// Files without a DOM or a kernel: the core's folder view, paths, types and
// .desktop files (src/core/), and the guest's scripts (src/files/guest.ts)
// on this machine's sh, in a directory of the test's own.
//
//   node --test web/test/files.test.ts
import { describe, test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
	archiveStem, badName, classOf, createFolderView, describe as describeEntry, execArgv, mimeOf, opensMime, parseDesktopEntry, resolvePath, sortEntries, stemEnd,
	type FileEntry, type FileSystem,
} from "../src/core/index.ts";
import {
	compressFiles, deleteFiles, emptyTrash, extractArchive, fileDetails, folderStamps, GuestFileError, listApps, listFolder, makeFile, NOT_FOUND, readPlaces, renameFile,
	restoreFiles, startProgram, transfer, trashedFrom, trashFiles, type GuestExec,
} from "../src/files/guest.ts";

const entry = (p: string, more: Partial<FileEntry> = {}): FileEntry =>
	({ name: p.slice(p.lastIndexOf("/") + 1), path: p, kind: "file", link: false, size: 0, mtime: 0, mode: 0o644, owner: "user", group: "user", exec: false, ...more });
const names = (es: readonly FileEntry[]) => es.map((e) => e.name);

describe("paths and types", () => {
	test("resolvePath", () => {
		assert.equal(resolvePath("a/../b//c/.", "/home/u", "/home/u"), "/home/u/b/c");
		assert.equal(resolvePath("~/x", "/", "/home/u"), "/home/u/x");
		assert.equal(resolvePath("/../.."), "/");
		assert.equal(resolvePath("~x", "/tmp", "/home/u"), "/tmp/~x");
	});
	test("names and their stems", () => {
		assert.equal(badName("a b"), null);
		for (const n of ["", " ", ".", "..", "a/b", "é".repeat(128)]) assert.ok(badName(n), JSON.stringify(n));
		assert.equal(stemEnd("a.tar.gz"), 1);
		assert.equal(stemEnd(".bashrc"), 7);
		assert.equal(stemEnd("a.b.txt"), 3);
	});
	test("classes, types, what an app opens", () => {
		assert.equal(classOf(entry("/x.PNG")), "image");
		assert.equal(classOf(entry("/Makefile")), "text");
		assert.equal(classOf(entry("/ls", { exec: true })), "program");
		assert.equal(classOf(entry("/x.png", { kind: "dir" })), "folder");
		assert.equal(describeEntry(entry("/x.png")), "PNG image");
		assert.equal(mimeOf("a.json"), "application/json");
		assert.equal(mimeOf(".png"), "application/octet-stream");
		assert.equal(archiveStem("x.tar.xz"), "x");
		assert.equal(archiveStem("x.gz"), null);
		assert.ok(opensMime(["text/plain"], "application/json"));
		assert.ok(opensMime(["image/*"], "image/png"));
		assert.ok(!opensMime(["text/html"], "text/plain"));
	});
	test("order: fixed places, folders, then numbers as numbers", () => {
		const es = [entry("/f10"), entry("/f2"), entry("/d", { kind: "dir" }), entry("place:b", { fixed: true }), entry("place:a", { fixed: true })];
		assert.deepEqual(names(sortEntries(es, { key: "name", desc: false })), ["place:b", "place:a", "d", "f2", "f10"]);
		assert.deepEqual(names(sortEntries(es, { key: "name", desc: true })), ["place:b", "place:a", "d", "f10", "f2"]);
	});
});

describe(".desktop files", () => {
	const text = "#x\n[Desktop Entry]\nType=Application\nName=Files\nName[de]=Dateien\nExec=app --t \"a \\\\\"b\" %U %i\nIcon=ic\nTerminal=true\nMimeType=text/plain;image/png;\n[Desktop Action new]\nName=New\nExec=bad\n";
	test("the main group only, localized", () => {
		const e = parseDesktopEntry(text, "de-AT")!;
		assert.equal(e.name, "Dateien");
		assert.equal(parseDesktopEntry(text)!.name, "Files");
		assert.equal(e.terminal, true);
		assert.deepEqual(e.mimeTypes, ["text/plain", "image/png"]);
		assert.equal(parseDesktopEntry("Name=x"), null);
		assert.equal(parseDesktopEntry("[Desktop Entry]\nType=Application\n"), null);
	});
	test("Exec's arguments are words, never a shell's text", () => {
		const e = parseDesktopEntry(text)!;
		assert.deepEqual(execArgv(e), [["app", "--t", 'a "b', "--icon", "ic"]]);
		assert.deepEqual(execArgv(e, ["/a b", "/$(c)"]), [["app", "--t", 'a "b', "file:///a%20b", "file:///%24(c)", "--icon", "ic"]]);
		const of = (exec: string) => ({ ...e, exec });
		assert.deepEqual(execArgv(of("v %f"), ["/a", "/b"]), [["v", "/a"], ["v", "/b"]]);
		assert.deepEqual(execArgv(of("v %f")), [["v"]]);
		assert.deepEqual(execArgv(of("v 100%% --n=%c")), [["v", "100%", "--n=Files"]]);
		assert.deepEqual(execArgv(of("v"), ["/a"]), [["v"]]);
		assert.deepEqual(execArgv(of("v"), ["/a"], { append: true }), [["v", "/a"]]);
		assert.equal(execArgv(of('v "x')), null);
		assert.equal(execArgv(of("")), null);
	});
});

describe("a folder view", () => {
	const tree: Record<string, FileEntry[]> = {
		"/": [entry("/home", { kind: "dir" })],
		"/home": [entry("/home/b"), entry("/home/a"), entry("/home/.c"), entry("/home/d", { kind: "dir" })],
		"/home/d": [],
	};
	const fs: FileSystem = { list: async (p) => { if (!tree[p]) throw new Error(`There is no ${p}`); return tree[p]; } };

	test("navigation, history, and up selects where it came from", async () => {
		const v = createFolderView(fs, { path: "/home" });
		await v.refresh();
		assert.deepEqual(names(v.state$.get().entries), ["d", "a", "b"]);
		await v.go("/home/d");
		await v.up();
		assert.deepEqual([v.state$.get().path, [...v.state$.get().selected]], ["/home", ["/home/d"]]);
		await v.back();
		assert.equal(v.state$.get().path, "/home/d");
		assert.equal(v.state$.get().canForward, true);
		await v.go("/nope");
		assert.equal(v.state$.get().error, "There is no /nope");
		assert.equal(v.state$.get().canForward, false);
	});
	test("selection: only, toggle, range, steps, type-ahead", async () => {
		const v = createFolderView(fs, { path: "/home", hidden: true });
		await v.refresh();
		const sel = () => names(v.selection());
		v.select("/home/d");
		v.select("/home/a", "range");
		assert.deepEqual(sel(), ["d", ".c", "a"]);
		v.select("/home/.c", "toggle");
		assert.deepEqual(sel(), ["d", "a"]);
		v.step(1, true);
		assert.deepEqual(sel(), [".c", "a"]);
		v.step(Infinity);
		assert.deepEqual(sel(), ["b"]);
		assert.ok(v.typeAhead("d"));
		assert.deepEqual(sel(), ["d"]);
		assert.ok(!v.typeAhead("z"));
		v.setHidden(false);
		v.selectAll();
		assert.deepEqual(sel(), ["d", "a", "b"]);
		v.setFilter("a");
		assert.deepEqual(sel(), ["a"]);
	});
	test("a refresh without a change keeps the state; a late listing of another folder is dropped", async () => {
		const v = createFolderView(fs, { path: "/home" });
		await v.refresh();
		const before = v.state$.get();
		await v.refresh();
		assert.equal(v.state$.get(), before);
		const waits: (() => void)[] = [];
		const slow = createFolderView({ list: (p) => new Promise((r) => waits.push(() => r(tree[p]!))) }, { path: "/" });
		const a = slow.refresh(), b = slow.go("/home");
		waits[1]!();
		await b;
		waits[0]!();
		await a;
		assert.equal(slow.state$.get().path, "/home");
		assert.equal(slow.state$.get().entries.length, 3);
	});
});

/** A machine whose exec() runs the host's programs, with a home of its own. */
function host(t: TestContext): { vm: GuestExec; home: string; trash: string } {
	const home = mkdtempSync(path.join(tmpdir(), "kw-files-"));
	t.after(() => rmSync(home, { recursive: true, force: true }));
	const exec = (file: string, args: string[]) => new Promise((resolve, reject) => {
		const p = spawn(file, args, { cwd: home, env: { PATH: process.env.PATH, HOME: home, DBUS_SESSION_BUS_ADDRESS: "none" }, stdio: ["ignore", "pipe", "pipe"] });
		const out: Buffer[] = [], err: Buffer[] = [];
		p.stdout.on("data", (d) => out.push(d));
		p.stderr.on("data", (d) => err.push(d));
		p.on("error", reject);
		p.on("close", (code) => resolve({ stdout: Buffer.concat(out).toString(), stderr: Buffer.concat(err).toString(), exitCode: code, signal: null }));
	});
	return { vm: { exec } as unknown as GuestExec, home, trash: path.join(home, ".local/share/Trash") };
}

describe("the guest's scripts", { skip: process.platform !== "linux" }, () => {
	const ODD = ["-rf", "a b", "new\nline", "quote'\"$(x)`y`", "é", "*", "..x", ".hid"];

	test("a listing has every name as it is, links followed, apps read", async (t) => {
		const { vm, home } = host(t);
		const dir = path.join(home, "l");
		mkdirSync(path.join(dir, "sub"), { recursive: true });
		for (const n of ODD) writeFileSync(path.join(dir, n), "xyz");
		symlinkSync("sub", path.join(dir, "tosub"));
		symlinkSync("nowhere", path.join(dir, "broken"));
		writeFileSync(path.join(dir, "e.desktop"), "[Desktop Entry]\nName=An App\nExec=true\n");
		const es = new Map((await listFolder(vm, dir)).map((e) => [e.name, e]));
		assert.deepEqual([...es.keys()].sort(), [...ODD, "sub", "tosub", "broken", "e.desktop"].sort());
		assert.equal(es.get("-rf")!.size, 3);
		assert.deepEqual([es.get("tosub")!.kind, es.get("tosub")!.link], ["dir", true]);
		assert.equal(es.get("broken")!.kind, "broken");
		assert.equal(es.get("e.desktop")!.label, "An App");
		assert.deepEqual(await listFolder(vm, path.join(dir, "sub")), []);
		await assert.rejects(listFolder(vm, path.join(dir, "gone")), (e: GuestFileError) => e.code === NOT_FOUND);
		await assert.rejects(listFolder(vm, path.join(dir, "é")), /not a folder/);
		assert.equal((await fileDetails(vm, path.join(dir, "tosub"))).target, "sub");
	});

	test("copies and moves keep both, replace through the trash, and go on past a failure", async (t) => {
		const { vm, home, trash } = host(t);
		const a = path.join(home, "a"), b = path.join(home, "b");
		mkdirSync(path.join(a, "d.x"), { recursive: true });
		mkdirSync(b);
		for (const n of ODD) writeFileSync(path.join(a, n), n);
		const all = ODD.map((n) => path.join(a, n));
		assert.ok((await transfer(vm, "copy", all, b, { trash })).every((r) => r.path && !r.error));
		for (const n of ODD) assert.equal(readFileSync(path.join(b, n), "utf8"), n);

		writeFileSync(path.join(a, "t.tar.gz"), "1");
		const again = await transfer(vm, "copy", [path.join(a, "t.tar.gz"), path.join(a, "gone"), path.join(a, "d.x")], a, { trash });
		assert.deepEqual(again.map((r) => r.path && path.basename(r.path)), ["t (2).tar.gz", undefined, "d.x (2)"]);
		assert.ok(again[1]!.error);

		writeFileSync(path.join(a, "é"), "new");
		const [rep] = await transfer(vm, "move", [path.join(a, "é")], b, { trash, replace: true });
		assert.equal(rep!.path, path.join(b, "é"));
		assert.equal(readFileSync(path.join(b, "é"), "utf8"), "new");
		assert.equal(readFileSync(path.join(trash, "files/é"), "utf8"), "é");

		const [into] = await transfer(vm, "move", [a], path.join(a, "d.x"), { trash });
		assert.match(into!.error!, /into itself/);
		mkdirSync(path.join(b, "a"));
		mkdirSync(path.join(b, "a/a"));
		const [inner] = await transfer(vm, "move", [path.join(b, "a/a")], b, { trash, replace: true });
		assert.ok(inner!.error, "a folder does not replace the one it is in");
		assert.ok(existsSync(path.join(b, "a/a")));
		const [stay] = await transfer(vm, "move", [path.join(a, "a b")], a, { trash });
		assert.equal(stay!.path, path.join(a, "a b"));
		const [link] = await transfer(vm, "link", [path.join(a, "d.x")], b, { trash });
		assert.ok(lstatSync(link!.path!).isSymbolicLink());
	});

	test("the trash: in, back (beside what took the name), deleted, emptied", async (t) => {
		const { vm, home, trash } = host(t);
		const f = ODD.map((n) => path.join(home, n));
		for (const p of f) writeFileSync(p, p);
		const inTrash = (await trashFiles(vm, f, trash)).map((r) => r.path!);
		assert.ok(f.every((p) => !existsSync(p)));
		ODD.forEach((n) => assert.equal(trashedFrom(readFileSync(path.join(trash, `info/${n}.trashinfo`), "utf8")), path.join(home, n)));
		writeFileSync(f[1]!, "other");
		const back = await restoreFiles(vm, inTrash, trash);
		assert.deepEqual(back.map((r) => r.path), f.map((p, i) => (i === 1 ? `${p} (2)` : p)));
		assert.equal(readFileSync(f[2]!, "utf8"), f[2]);
		assert.deepEqual(readdirSync(path.join(trash, "info")), []);

		const [one, two] = (await trashFiles(vm, [f[0]!, f[1]!], trash)).map((r) => r.path!);
		assert.ok((await deleteFiles(vm, [one!], trash))[0]!.path);
		assert.deepEqual(readdirSync(path.join(trash, "info")), [`${path.basename(two!)}.trashinfo`]);
		await emptyTrash(vm, trash);
		assert.equal(existsSync(two!), false);
	});

	test("new, rename, pack and unpack", async (t) => {
		const { vm, home } = host(t);
		assert.equal(await makeFile(vm, "folder", home, "New Folder"), path.join(home, "New Folder"));
		assert.equal(await makeFile(vm, "folder", home, "New Folder"), path.join(home, "New Folder (2)"));
		const f = await makeFile(vm, "file", home, "-a.txt");
		await renameFile(vm, f, path.join(home, "b.txt"));
		await assert.rejects(renameFile(vm, path.join(home, "b.txt"), path.join(home, "New Folder")), /already/);
		const tgz = await compressFiles(vm, home, "x.tar.gz", ["b.txt", "New Folder"]);
		assert.deepEqual(readdirSync(await extractArchive(vm, tgz, "x")).sort(), ["New Folder", "b.txt"]);
		writeFileSync(path.join(home, "bad.tar"), "nope");
		await assert.rejects(extractArchive(vm, path.join(home, "bad.tar"), "bad"));
		assert.equal(existsSync(path.join(home, "bad")), false);
	});

	test("places, apps, stamps, starting a program", async (t) => {
		const { vm, home, trash } = host(t);
		mkdirSync(path.join(home, ".config"));
		writeFileSync(path.join(home, ".config/user-dirs.dirs"), 'XDG_DESKTOP_DIR="$HOME/Schreibtisch"\n');
		const p = await readPlaces(vm);
		assert.deepEqual([p.home, p.desktop, p.downloads, p.trash], [home, path.join(home, "Schreibtisch"), path.join(home, "Downloads"), trash]);
		const apps = path.join(home, ".local/share/applications");
		mkdirSync(apps, { recursive: true });
		writeFileSync(path.join(apps, "kw-test.desktop"), "[Desktop Entry]\nName=Mine\nExec=x\n");
		writeFileSync(path.join(apps, "kw-not.desktop"), "[Desktop Entry]\nName=Not\nExec=x\nNoDisplay=true\n");
		const found = names(await listApps(vm)).filter((n) => n.startsWith("kw-"));
		assert.deepEqual(found, ["kw-test.desktop"]);
		const [s1, none] = await folderStamps(vm, [home, path.join(home, "no")]);
		assert.equal(none, "-");
		await new Promise((r) => setTimeout(r, 20));
		writeFileSync(path.join(home, "n"), "");
		assert.notEqual((await folderStamps(vm, [home]))[0], s1);
		await startProgram(vm, ["true"]);
		await assert.rejects(startProgram(vm, ["sh", "-c", "echo why >&2; exit 3"]), /why/);
		await assert.rejects(startProgram(vm, ["kw-no-such"]), /not installed/);
	});
});
