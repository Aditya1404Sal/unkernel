// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// An in-memory OPFS root with nested directories, for the tests of the stores that live in it. A file's sync access
// handle locks it until closed: another handle, or removing it, is refused (NoModificationAllowedError).

const notFound = () => Object.assign(new Error("not found"), { name: "NotFoundError" });
const inUse = () => Object.assign(new Error("open in a sync access handle"), { name: "NoModificationAllowedError" });

type Node = Uint8Array<ArrayBuffer> | Map<string, Node>;

export interface FakeRoot { root: FileSystemDirectoryHandle; tree: Map<string, Node> }

/** The files of each directory a sync access handle holds (locked, as a browser locks them). */
const held = new WeakMap<Map<string, Node>, Set<string>>();

/** A FileSystemSyncAccessHandle over file `name` of `tree`. */
function syncHandle(tree: Map<string, Node>, name: string) {
	const locks = held.get(tree) ?? held.set(tree, new Set()).get(tree)!;
	if (locks.has(name)) throw inUse();
	locks.add(name);
	let open = true;
	const data = () => {
		if (!open) throw Object.assign(new Error("the handle is closed"), { name: "InvalidStateError" });
		const d = tree.get(name);
		if (!(d instanceof Uint8Array)) throw notFound();
		return d;
	};
	const resize = (d: Uint8Array<ArrayBuffer>, n: number) => {
		const out = new Uint8Array(n);
		out.set(d.subarray(0, Math.min(n, d.length)));
		tree.set(name, out);
		return out;
	};
	return {
		read(into: Uint8Array, o?: { at?: number }) {
			const d = data(), at = o?.at ?? 0, n = Math.max(0, Math.min(into.length, d.length - at));
			into.set(d.subarray(at, at + n));
			return n;
		},
		write(from: Uint8Array, o?: { at?: number }) {
			let d = data();
			const at = o?.at ?? 0;
			if (at + from.length > d.length) d = resize(d, at + from.length);
			d.set(from, at);
			return from.length;
		},
		truncate(n: number) {
			resize(data(), n);
		},
		getSize: () => data().length,
		flush() {
			data();
		},
		close() {
			if (open) locks.delete(name);
			open = false;
		},
	};
}

function dirOf(tree: Map<string, Node>): FileSystemDirectoryHandle {
	return {
		kind: "directory",
		async getDirectoryHandle(name: string, o?: { create?: boolean }) {
			let n = tree.get(name);
			if (n === undefined) {
				if (!o?.create) throw notFound();
				tree.set(name, (n = new Map()));
			}
			if (!(n instanceof Map)) throw Object.assign(new Error("not a directory"), { name: "TypeMismatchError" });
			return dirOf(n);
		},
		async getFileHandle(name: string, o?: { create?: boolean }) {
			if (!tree.has(name)) {
				if (!o?.create) throw notFound();
				tree.set(name, new Uint8Array(0));
			}
			if (tree.get(name) instanceof Map) throw Object.assign(new Error("not a file"), { name: "TypeMismatchError" });
			return {
				kind: "file",
				name,
				async getFile() {
					const d = tree.get(name);
					if (!(d instanceof Uint8Array)) throw notFound();
					return new File([d], name);
				},
				async createWritable() {
					const parts: Uint8Array<ArrayBuffer>[] = [];
					return {
						async write(d: Uint8Array<ArrayBuffer> | Blob | string) {
							parts.push(typeof d === "string" ? new TextEncoder().encode(d) : d instanceof Blob ? new Uint8Array(await d.arrayBuffer()) : d.slice());
						},
						async close() { tree.set(name, new Uint8Array(await new Blob(parts).arrayBuffer())); },
						async abort() {},
					};
				},
				async createSyncAccessHandle() {
					return syncHandle(tree, name);
				},
			};
		},
		async removeEntry(name: string) {
			if (held.get(tree)?.has(name)) throw inUse();
			if (!tree.delete(name)) throw notFound();
		},
		async *keys() { yield* [...tree.keys()]; },
	} as unknown as FileSystemDirectoryHandle;
}

export function fakeOpfs(): FakeRoot {
	const tree = new Map<string, Node>();
	return { root: dirOf(tree), tree };
}
