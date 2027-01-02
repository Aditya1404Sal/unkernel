// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
// .desktop files (the freedesktop.org Desktop Entry Specification), as a
// launcher needs them: parseDesktopEntry() reads the [Desktop Entry] group,
// execArgv() makes the program's arguments out of Exec and the files it is
// opened on. Pure: nothing here runs anything, and Exec never reaches a
// shell as text (execArgv() gives words).

export interface DesktopEntry {
	type: "Application" | "Link" | "Directory";
	name: string;
	comment: string;
	/** An icon's name in the icon themes, or an absolute path; "" for none. */
	icon: string;
	exec: string;
	/** The program that must exist for the entry to count (a name in PATH, or a path); "" for none. */
	tryExec: string;
	/** The working directory; "" for the home directory. */
	path: string;
	terminal: boolean;
	/** NoDisplay or Hidden: not listed among the apps. */
	hidden: boolean;
	mimeTypes: string[];
	categories: string[];
	/** A Link's. */
	url: string;
}

/** The escapes of a string value: \s \n \t \r \\. */
const unescape = (s: string): string => s.replace(/\\([sntr\\])/g, (_, c: string) => ({ s: " ", n: "\n", t: "\t", r: "\r" })[c] ?? "\\");
const list = (s: string | undefined): string[] => (s ?? "").split(";").map((x) => x.trim()).filter(Boolean);

/** The [Desktop Entry] group of a file's text, its names in `locale` ("de_DE") where it has them; null when it is no such file. */
export function parseDesktopEntry(text: string, locale = ""): DesktopEntry | null {
	const keys = new Map<string, string>();
	let inside = false, seen = false;
	for (const raw of text.split(/\r?\n/)) {
		const line = raw.trim();
		if (!line || line.startsWith("#")) continue;
		if (line.startsWith("[")) {
			inside = line === "[Desktop Entry]" && !seen;
			seen ||= inside;
			continue;
		}
		const eq = line.indexOf("=");
		if (!inside || eq < 1) continue;
		const k = line.slice(0, eq).trim();
		if (!keys.has(k)) keys.set(k, line.slice(eq + 1).trim());
	}
	if (!seen) return null;
	const lang = locale.replace("-", "_"), short = lang.split("_")[0];
	const local = (k: string) => unescape((lang && (keys.get(`${k}[${lang}]`) ?? keys.get(`${k}[${short}]`))) || keys.get(k) || "");
	const yes = (k: string) => keys.get(k) === "true";
	const type = keys.get("Type") ?? "Application";
	const name = local("Name");
	if (!name || (type !== "Application" && type !== "Link" && type !== "Directory")) return null;
	return {
		type, name, comment: local("Comment"), icon: local("Icon"),
		// Exec has its own quoting on top of the string escapes (execArgv()).
		exec: unescape(keys.get("Exec") ?? ""), tryExec: unescape(keys.get("TryExec") ?? ""), path: unescape(keys.get("Path") ?? ""),
		terminal: yes("Terminal"), hidden: yes("NoDisplay") || yes("Hidden"),
		mimeTypes: list(keys.get("MimeType")), categories: list(keys.get("Categories")), url: unescape(keys.get("URL") ?? ""),
	};
}

/** Exec's words: split at spaces, "quoted" ones whole, with \" \` \$ \\ in them. Null when a quote is not closed. */
function words(exec: string): { text: string; quoted: boolean }[] | null {
	const out: { text: string; quoted: boolean }[] = [];
	let i = 0;
	while (i < exec.length) {
		if (/\s/.test(exec[i]!)) { i++; continue; }
		let text = "", quoted = false;
		while (i < exec.length && !/\s/.test(exec[i]!)) {
			if (exec[i] !== '"') { text += exec[i++]; continue; }
			quoted = true;
			for (i++; exec[i] !== '"'; i++) {
				if (i >= exec.length) return null;
				if (exec[i] === "\\" && /["`$\\]/.test(exec[i + 1] ?? "")) i++;
				text += exec[i];
			}
			i++;
		}
		out.push({ text, quoted });
	}
	return out;
}

const fileUri = (path: string): string => `file://${path.split("/").map(encodeURIComponent).join("/")}`;

/**
 * The command lines an entry's Exec gives for `files` (absolute paths): one,
 * or one per file when it takes a single one (%f, %u). Files an Exec takes
 * no field for are added at its end when `append` is set (Open With an app
 * that declares none). `self`: the .desktop file's own path (%k). Null for
 * an Exec that is empty or malformed.
 */
export function execArgv(entry: DesktopEntry, files: readonly string[] = [], { self = "", append = false }: { self?: string; append?: boolean } = {}): string[][] | null {
	const ws = words(entry.exec);
	if (!ws?.length) return null;
	const has = (re: RegExp) => ws.some((w) => !w.quoted && re.test(w.text.replaceAll("%%", "")));
	const one = (set: readonly string[], more: readonly string[]): string[] => {
		const argv: string[] = [];
		for (const w of ws) {
			if (!w.quoted) {
				if (w.text === "%F") { argv.push(...set); continue; }
				if (w.text === "%U") { argv.push(...set.map(fileUri)); continue; }
				if (w.text === "%i") { if (entry.icon) argv.push("--icon", entry.icon); continue; }
				// A field with nothing to put there is no argument at all.
				if ((w.text === "%f" || w.text === "%u") && !set.length) continue;
			}
			const text = w.quoted ? w.text.replaceAll("%%", "%") : w.text.replace(/%(.)/g, (_, c: string) => {
				switch (c) {
					case "%": return "%";
					case "f": return set[0] ?? "";
					case "u": return set[0] ? fileUri(set[0]) : "";
					case "c": return entry.name;
					case "k": return self;
					default: return ""; // deprecated or unknown: nothing
				}
			});
			if (text || w.quoted) argv.push(text);
		}
		return [...argv, ...more];
	};
	if (!files.length || has(/%[FU]/)) return [one(files, [])];
	if (has(/%[fu]/)) return files.map((f) => one([f], []));
	return [one([], append ? files : [])];
}
