// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// An in-memory OPFS root with nested directories, for the tests of the stores that live in it.

const notFound = () => Object.assign(new Error("not found"), { name: "NotFoundError" });

type Node = Uint8Array<ArrayBuffer> | Map<string, Node>;

export interface FakeRoot { root: FileSystemDirectoryHandle; tree: Map<string, Node> }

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
			};
		},
		async removeEntry(name: string) {
			if (!tree.delete(name)) throw notFound();
		},
		async *keys() { yield* [...tree.keys()]; },
	} as unknown as FileSystemDirectoryHandle;
}

export function fakeOpfs(): FakeRoot {
	const tree = new Map<string, Node>();
	return { root: dirOf(tree), tree };
}
