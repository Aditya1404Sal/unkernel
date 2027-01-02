// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
// What a file is, by its name: its MIME type (what the apps' .desktop files
// say they open), the class a UI picks an icon and a viewer by, and a word
// for it. A name says too little for some files: those are "unknown" here,
// and a viewer looks at their content.
import { stemEnd, type FileEntry } from "./files.ts";

/** An entry's class: its icon, and how the page opens it. */
export type FileClass = "folder" | "text" | "code" | "image" | "audio" | "video" | "archive" | "pdf" | "app" | "program" | "link" | "unknown";

/** Extensions by class, each with its MIME type where it has one of its own. */
const TYPES: [FileClass, Record<string, string>][] = [
	["text", {
		txt: "text/plain", md: "text/markdown", markdown: "text/markdown", log: "text/plain", csv: "text/csv", tsv: "text/tab-separated-values", rst: "text/x-rst",
		conf: "text/plain", cfg: "text/plain", ini: "text/plain", env: "text/plain", list: "text/plain", nfo: "text/plain", diff: "text/x-patch", patch: "text/x-patch",
	}],
	["code", {
		html: "text/html", htm: "text/html", css: "text/css", js: "text/javascript", mjs: "text/javascript", cjs: "text/javascript", ts: "text/x-typescript", tsx: "text/x-typescript",
		jsx: "text/javascript", json: "application/json", jsonc: "application/json", xml: "application/xml", yaml: "application/yaml", yml: "application/yaml", toml: "application/toml",
		sh: "application/x-shellscript", bash: "application/x-shellscript", zsh: "application/x-shellscript", py: "text/x-python", rb: "application/x-ruby", pl: "application/x-perl",
		lua: "text/x-lua", go: "text/x-go", rs: "text/rust", c: "text/x-csrc", h: "text/x-chdr", cpp: "text/x-c++src", cc: "text/x-c++src", hpp: "text/x-c++hdr", zig: "text/x-zig",
		java: "text/x-java", kt: "text/x-kotlin", swift: "text/x-swift", php: "application/x-php", sql: "application/sql", vue: "text/x-vue", vim: "text/x-vim", nix: "text/x-nix",
		service: "text/plain", mk: "text/x-makefile", cmake: "text/x-cmake", dockerfile: "text/x-dockerfile",
	}],
	["image", {
		png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", avif: "image/avif", svg: "image/svg+xml", bmp: "image/bmp", ico: "image/vnd.microsoft.icon",
	}],
	["audio", { mp3: "audio/mpeg", ogg: "audio/ogg", oga: "audio/ogg", opus: "audio/ogg", flac: "audio/flac", wav: "audio/wav", m4a: "audio/mp4", aac: "audio/aac" }],
	["video", { mp4: "video/mp4", m4v: "video/mp4", webm: "video/webm", mkv: "video/x-matroska", mov: "video/quicktime", ogv: "video/ogg", avi: "video/x-msvideo" }],
	["archive", {
		zip: "application/zip", tar: "application/x-tar", gz: "application/gzip", tgz: "application/x-compressed-tar", xz: "application/x-xz", txz: "application/x-xz-compressed-tar",
		bz2: "application/x-bzip2", tbz2: "application/x-bzip2-compressed-tar", zst: "application/zstd", "7z": "application/x-7z-compressed", deb: "application/vnd.debian.binary-package", apk: "application/vnd.alpine.apk",
	}],
	["pdf", { pdf: "application/pdf" }],
	["app", { desktop: "application/x-desktop" }],
];
const BY_EXT = new Map(TYPES.flatMap(([cls, exts]) => Object.entries(exts).map(([ext, mime]) => [ext, { cls, mime }] as const)));
/** Text files known by their whole name. */
const TEXT_NAMES = new Set(["readme", "license", "copying", "changelog", "authors", "makefile", "dockerfile", "hosts", "fstab", "passwd", "group", "profile", "motd"]);

const extOf = (name: string): string => name.slice(name.lastIndexOf(".") + 1).toLowerCase();
const known = (name: string) => (name.lastIndexOf(".") > 0 ? BY_EXT.get(extOf(name)) : undefined);

/** A file's MIME type by its name ("application/octet-stream" when that does not say). */
export function mimeOf(name: string): string {
	return known(name)?.mime ?? (TEXT_NAMES.has(name.toLowerCase()) ? "text/plain" : "application/octet-stream");
}

/** An entry's class. */
export function classOf(e: Pick<FileEntry, "name" | "kind" | "exec">): FileClass {
	if (e.kind === "dir") return "folder";
	if (e.kind === "broken") return "link";
	if (e.kind !== "file") return "unknown";
	return known(e.name)?.cls ?? (TEXT_NAMES.has(e.name.toLowerCase()) ? "text" : e.exec ? "program" : "unknown");
}

const WORDS: Record<FileClass, string> = {
	folder: "Folder", text: "Text", code: "Source code", image: "Image", audio: "Audio", video: "Video", archive: "Archive", pdf: "PDF document",
	app: "Application", program: "Program", link: "Broken link", unknown: "File",
};
/** An entry's kind in words: "Folder", "PNG image", "Program". */
export function describe(e: Pick<FileEntry, "name" | "kind" | "exec">): string {
	const cls = classOf(e);
	return cls === "image" || cls === "audio" || cls === "video" || cls === "archive" ? `${extOf(e.name).toUpperCase()} ${WORDS[cls].toLowerCase()}` : WORDS[cls];
}

/** An archive Extract can unpack, and the folder name it goes in; null for another file. */
export function archiveStem(name: string): string | null {
	return /\.(tar(\.(gz|xz|bz2|zst))?|tgz|txz|tbz2|zip)$/i.test(name) ? name.slice(0, stemEnd(name)) : null;
}

/** An app that says it opens `want` can open `mime`: the same type, any of its kind (image/*), or any text for a text file. */
export function opensMime(mimeTypes: readonly string[], mime: string): boolean {
	const text = /^text\/|^application\/(json|xml|yaml|toml|sql|x-(shellscript|ruby|perl|php))$/.test(mime);
	return mimeTypes.some((m) => m === mime || (m.endsWith("/*") && mime.startsWith(m.slice(0, -1))) || (text && m === "text/plain"));
}
