// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
// The guest's files, for the page's file manager and its desktop: each
// operation is one vm.exec() of a POSIX sh script (dash on Debian, busybox
// ash on Alpine and the base shell) as the guest's default user, or as root
// where the user said so.
// - Names are data: they go in as arguments and come back ended by "/\n" or
//   NUL, which no name holds, so a name with spaces, newlines or a leading
//   dash is a name like any other.
// - Operations on several files go on past one that fails and say for each
//   how it went (ItemResult), so a retry as root takes only what is left.
// - Nothing is overwritten: a new name that is taken becomes "name (2)", and
//   Replace moves what was there to the trash first.
// - The trash is the freedesktop.org one (~/.local/share/Trash: files/ and
//   info/), the same the guest's own file managers use. It is the home's
//   only: files of another file system are copied there.
// - A .desktop file's entry carries what it says (FileEntry.app) and shows
//   under its Name.
// Only types and the core are imported, so Node can run this module as it is
// (test/files.test.ts runs the scripts on the host's sh).
import type { ExecResult, KernelHandle } from "../sdk.ts";
import { parseDesktopEntry, type DesktopEntry } from "../core/desktopentry.ts";
import { baseName, joinPath, type FileEntry, type FileKind } from "../core/files.ts";

/** What these need of the machine. */
export type GuestExec = Pick<KernelHandle, "exec">;

/** Where the user's folders are. */
export interface Places {
	home: string;
	desktop: string;
	documents: string;
	downloads: string;
	pictures: string;
	music: string;
	videos: string;
	/** The trash's directory (files/ and info/ in it). */
	trash: string;
}

/** How an operation went for one file: where it is now, or why it failed. */
export interface ItemResult {
	src: string;
	path?: string;
	error?: string;
}

/** An error with the script's exit code. */
export class GuestFileError extends Error {
	readonly code: number | null;
	constructor(message: string, code: number | null) {
		super(message);
		this.name = "GuestFileError";
		this.code = code;
	}
}
/** LIST_SH's exit code for a path that is not there. */
export const NOT_FOUND = 2;

async function run(vm: GuestExec, script: string, args: readonly string[], opts: { root?: boolean; signal?: AbortSignal } = {}): Promise<string> {
	const r: ExecResult = await vm.exec("/bin/sh", ["-c", script, "sh", ...args], { ...(opts.root ? { user: "root" } : {}), ...(opts.signal ? { signal: opts.signal } : {}) });
	if (r.exitCode === 0) return r.stdout;
	throw new GuestFileError(r.stderr.trim().split("\n").pop() || `it failed (${r.exitCode === null ? `signal ${r.signal}` : `exit ${r.exitCode}`})`, r.exitCode);
}

// ---- places -------------------------------------------------------------------

// The user's folders: what xdg-user-dirs wrote, else the usual names.
const PLACES_SH = `[ -r "\${XDG_CONFIG_HOME:-$HOME/.config}/user-dirs.dirs" ] && . "\${XDG_CONFIG_HOME:-$HOME/.config}/user-dirs.dirs" >/dev/null 2>&1
printf '%s\\0' "$HOME" "\${XDG_DESKTOP_DIR:-$HOME/Desktop}" "\${XDG_DOCUMENTS_DIR:-$HOME/Documents}" "\${XDG_DOWNLOAD_DIR:-$HOME/Downloads}" \\
	"\${XDG_PICTURES_DIR:-$HOME/Pictures}" "\${XDG_MUSIC_DIR:-$HOME/Music}" "\${XDG_VIDEOS_DIR:-$HOME/Videos}" "\${XDG_DATA_HOME:-$HOME/.local/share}/Trash"`;

export async function readPlaces(vm: GuestExec): Promise<Places> {
	const [home = "/", desktop = "", documents = "", downloads = "", pictures = "", music = "", videos = "", trash = ""] = (await run(vm, PLACES_SH, [])).split("\0");
	return { home, desktop, documents, downloads, pictures, music, videos, trash };
}

// ---- listing --------------------------------------------------------------------

// The folder $1: its entries' own stat, NUL, their targets', NUL, then each
// .desktop file's name and text, NUL after each. xargs: a folder may hold
// more names than one command line.
const LIST_SH = `[ -e "$1" ] || { echo "There is no $1" >&2; exit ${NOT_FOUND}; }
[ -d "$1" ] || { echo "$1 is not a folder" >&2; exit 3; }
[ -r "$1" ] && cd "$1" 2>/dev/null || { echo "You are not allowed to see what is in $1" >&2; exit 4; }
all() { printf '%s\\0' ./* ./.[!.]* ./..?*; }
all | xargs -0 stat -c '%f %s %Y %U %G %n/' 2>/dev/null
printf '\\0'
all | xargs -0 stat -L -c '%f %n/' 2>/dev/null
printf '\\0'
for f in ./*.desktop; do
	[ -f "$f" ] && [ -r "$f" ] || continue
	printf '%s/\\n' "$f"
	head -c 32768 "$f" | tr -d '\\000'
	printf '\\0'
done
exit 0`;

const FMT = 0o170000, DIR = 0o040000, REG = 0o100000, LNK = 0o120000;
const kindOf = (mode: number | undefined): FileKind => (mode === undefined ? "broken" : (mode & FMT) === DIR ? "dir" : (mode & FMT) === REG ? "file" : "other");

/** LIST_SH's output as entries of `dir`. */
export function parseListing(dir: string, out: string, locale = ""): FileEntry[] {
	const [own = "", followed = "", ...desktop] = out.split("\0");
	const target = new Map<string, number>();
	for (const m of followed.matchAll(/([0-9a-f]+) \.\/([^/]*)\/\n/g)) target.set(m[2]!, parseInt(m[1]!, 16));
	const apps = new Map<string, DesktopEntry>();
	for (const d of desktop) {
		const m = /^\.\/([^/]*)\/\n/.exec(d);
		const app = m && parseDesktopEntry(d.slice(m[0].length), locale);
		if (app) apps.set(m[1]!, app);
	}
	const entries: FileEntry[] = [];
	for (const m of own.matchAll(/([0-9a-f]+) (\d+) (-?\d+) (\S+) (\S+) \.\/([^/]*)\/\n/g)) {
		const name = m[6]!, mode = parseInt(m[1]!, 16), to = target.get(name), app = apps.get(name);
		const kind = kindOf(to);
		entries.push({
			name, path: joinPath(dir, name), kind, link: (mode & FMT) === LNK, size: Number(m[2]), mtime: Number(m[3]) * 1000,
			mode: mode & 0o7777, owner: m[4]!, group: m[5]!, exec: kind === "file" && ((to ?? 0) & 0o111) !== 0,
			...(app ? { app, label: app.name } : {}),
		});
	}
	return entries;
}

const locale = (): string => (typeof navigator === "object" && navigator.language) || "";

export async function listFolder(vm: GuestExec, path: string, signal?: AbortSignal): Promise<FileEntry[]> {
	return parseListing(path, await run(vm, LIST_SH, [path], { signal }), locale());
}

// Every application's .desktop file; the first of a name counts (the user's own before the system's).
const APPS_SH = `for a in "\${XDG_DATA_HOME:-$HOME/.local/share}" /usr/local/share /usr/share; do
	for f in "$a"/applications/*.desktop; do
		[ -f "$f" ] && [ -r "$f" ] || continue
		printf '%s\\n' "$f"
		head -c 32768 "$f" | tr -d '\\000'
		printf '\\0'
	done
done`;

/** The guest's applications (not those that ask not to be listed), as entries. */
export async function listApps(vm: GuestExec, signal?: AbortSignal): Promise<FileEntry[]> {
	const seen = new Set<string>(), out: FileEntry[] = [];
	for (const d of (await run(vm, APPS_SH, [], { signal })).split("\0")) {
		const nl = d.indexOf("\n");
		if (nl < 1) continue;
		const path = d.slice(0, nl), name = baseName(path);
		if (seen.has(name)) continue;
		seen.add(name);
		const app = parseDesktopEntry(d.slice(nl + 1), locale());
		if (!app || app.hidden || app.type !== "Application") continue;
		out.push({ name, path, kind: "file", link: false, size: d.length - nl - 1, mtime: 0, mode: 0o644, owner: "", group: "", exec: false, app, label: app.name });
	}
	return out;
}

// A line per folder that changes when an entry comes, goes or is renamed ("-": not there).
const STAMPS_SH = `for p; do stat -L -c '%i %z' "$p" 2>/dev/null || echo -; done`;

/** Each folder's stamp, in order: another one means it is to be listed again. */
export async function folderStamps(vm: GuestExec, paths: readonly string[], signal?: AbortSignal): Promise<string[]> {
	return (await run(vm, STAMPS_SH, paths, { signal })).split("\n").slice(0, paths.length);
}

// ---- operations -----------------------------------------------------------------

// What the scripts share. Results go in variables: $(...) would drop a name's last newlines.
// - here P: something is at P, a broken link too;
// - free DIR NAME [whole]: $n, NAME or the first "NAME (i)" free in DIR (the
//   number goes before the extension, but for a folder's name: whole);
// - ok SRC PATH, no SRC WHY: an item's result;
// - trash P: P into the trash $T; $err says why not.
const LIB_SH = `here() { [ -e "$1" ] || [ -L "$1" ]; }
free() {
	n=$2
	here "$1/$n" || return 0
	s=$2 e=
	[ "$3" ] || case "$2" in
		?*.tar.*) s=\${2%.tar.*} e=.tar.\${2##*.tar.} ;;
		?*.*) s=\${2%.*} e=.\${2##*.} ;;
	esac
	i=2
	while n="$s ($i)$e"; here "$1/$n"; do i=$((i + 1)); done
}
ok() { printf 'ok\\0%s\\0%s\\0' "$1" "$2"; }
no() { printf 'no\\0%s\\0%s\\0' "$1" "$2"; }
trash() {
	err=$( { (umask 077; mkdir -p "$T/files" "$T/info"); } 2>&1) || return 1
	[ -w "$T/files" ] && [ -w "$T/info" ] || { err="$T: Permission denied"; return 1; }
	tn=\${1##*/} ti=2
	until ! here "$T/files/$tn" && (set -C; : >"$T/info/$tn.trashinfo") 2>/dev/null; do
		[ "$ti" -lt 9999 ] || { err="no free name in the trash"; return 1; }
		tn="\${1##*/}.$ti" ti=$((ti + 1))
	done
	enc=$(printf %s "$1" | od -An -v -tx1 | tr -d '\\n' | sed 's/ 2f/\\//g;s/ \\(..\\)/%\\1/g')
	printf '[Trash Info]\\nPath=%s\\nDeletionDate=%s\\n' "$enc" "$(date +%Y-%m-%dT%H:%M:%S)" >"$T/info/$tn.trashinfo"
	err=$(mv -- "$1" "$T/files/$tn" 2>&1) && return 0
	rm -f -- "$T/info/$tn.trashinfo"
	return 1
}
`;

// $1 copy, move or link; $2 the folder; $3 keep (both) or replace; $4 the trash; then the files.
const TRANSFER_SH = `${LIB_SH}op=$1 dir=\${2%/} how=$3 T=$4
shift 4
for src; do
	base=\${src##*/} from=\${src%/*} n=
	here "$src" || { no "$src" "It is not there any more"; continue; }
	if [ "$op" != link ]; then case "$dir/" in "$src"/*) no "$src" "A folder cannot go into itself"; continue ;; esac; fi
	if [ "$from" = "$dir" ]; then
		[ "$op" = move ] && { ok "$src" "$src"; continue; }
	elif [ "$how" = replace ] && here "$dir/$base"; then
		case "$src/" in "$dir/$base"/*) no "$src" "It is in the folder it would replace"; continue ;; esac
		trash "$dir/$base" || { no "$src" "$err"; continue; }
	fi
	whole=
	[ -d "$src" ] && [ ! -L "$src" ] && whole=1
	free "$dir" "$base" $whole
	dst=$dir/$n
	case $op in
		copy) err=$(cp -a -- "$src" "$dst" 2>&1) || { rm -rf -- "$dst" 2>/dev/null; no "$src" "$err"; continue; } ;;
		move) err=$(mv -- "$src" "$dst" 2>&1) || { no "$src" "$err"; continue; } ;;
		link) err=$(ln -s -- "$src" "$dst" 2>&1) || { no "$src" "$err"; continue; } ;;
	esac
	ok "$src" "$dst"
done`;

const TRASH_SH = `${LIB_SH}T=$1
shift
for src; do
	if trash "$src"; then ok "$src" "$T/files/$tn"; else no "$src" "$err"; fi
done`;

// $1 the trash: a file deleted in it takes its .trashinfo along.
const DELETE_SH = `${LIB_SH}T=$1
shift
for src; do
	if err=$(rm -rf -- "$src" 2>&1); then
		[ "\${src%/*}" = "$T/files" ] && rm -f -- "$T/info/\${src##*/}.trashinfo"
		ok "$src" "$src"
	else no "$src" "$err"; fi
done`;

const EMPTY_SH = `[ -d "$1" ] || exit 0
cd "$1" && rm -rf -- files info`;

// The trash $1's .trashinfo of each name after it, NUL after each.
const TRASHINFO_SH = `T=$1
shift
for n; do cat "$T/info/$n.trashinfo" 2>/dev/null; printf '\\0'; done`;

// The trash $1, then pairs: a file in it, and where it goes back to.
const RESTORE_SH = `${LIB_SH}T=$1
shift
while [ $# -ge 2 ]; do
	src=$1 to=$2
	shift 2
	dir=\${to%/*}
	err=$(mkdir -p -- "\${dir:-/}" 2>&1) || { no "$src" "$err"; continue; }
	whole=
	[ -d "$src" ] && [ ! -L "$src" ] && whole=1
	free "$dir" "\${to##*/}" $whole
	err=$(mv -- "$src" "$dir/$n" 2>&1) || { no "$src" "$err"; continue; }
	rm -f -- "$T/info/\${src##*/}.trashinfo"
	ok "$src" "$dir/$n"
done`;

const RENAME_SH = `${LIB_SH}here "$2" && { echo "There is a \${2##*/} here already" >&2; exit 1; }
mv -- "$1" "$2"`;

// $1 folder or file; $2 the folder it goes in; $3 its name.
const MAKE_SH = `${LIB_SH}dir=\${2%/}
free "$dir" "$3" \${1#file}
if [ "$1" = folder ]; then mkdir -- "$dir/$n"; else (set -C; : >"$dir/$n"); fi || exit 1
printf '%s' "$dir/$n"`;

// $1 the archive, $2 the folder to make beside it: unpacked there, or nothing is left.
const EXTRACT_SH = `${LIB_SH}dir=\${1%/*}
free "$dir" "$2" whole
out=$dir/$n
case $1 in
	*.[zZ][iI][pP]) command -v unzip >/dev/null || { echo "unzip is not installed in the guest" >&2; exit 1; } ;;
esac
mkdir -- "$out" || exit 1
case $1 in
	*.[zZ][iI][pP]) unzip -q "$1" -d "$out" </dev/null >&2 ;;
	*) tar -xf "$1" -C "$out" ;;
esac || { rm -rf -- "$out"; exit 1; }
printf '%s' "$out"`;

// $1 the folder, $2 the archive's name; then names in the folder.
const COMPRESS_SH = `${LIB_SH}dir=\${1%/}
free "$dir" "$2"
shift 2
cd "$dir/" || exit 1
for f; do shift; set -- "$@" "./$f"; done
tar -czf "$dir/$n" "$@" || { rm -f -- "$dir/$n"; exit 1; }
printf '%s' "$dir/$n"`;

const CHMOD_SH = `chmod -- "$1" "$2"`;

// A link's target, NUL, the KiB a folder holds (what can be read of it), NUL.
const DETAILS_SH = `[ -L "$1" ] && printf '%s' "$(readlink "$1")"
printf '\\0'
[ -d "$1" ] && [ ! -L "$1" ] && du -sk "$1" 2>/dev/null | { read -r k _; printf '%s' "$k"; }
printf '\\0'`;

const SPACE_SH = `df -Pk "$1" 2>/dev/null | { read -r _; read -r _ size _ free _; printf '%s %s' "$size" "$free"; }`;

function results(out: string): ItemResult[] {
	const f = out.split("\0"), items: ItemResult[] = [];
	for (let i = 0; i + 2 < f.length; i += 3) items.push(f[i] === "ok" ? { src: f[i + 1]!, path: f[i + 2]! } : { src: f[i + 1]!, error: reason(f[i + 2]!) });
	return items;
}
/** The last of a program's messages, without its name. */
const reason = (err: string): string => (err.trim().split("\n").pop() ?? "").replace(/^(cp|mv|rm|ln|mkdir): /, "") || "it failed";
/** A failure that root would not have. */
export const isDenied = (e: string): boolean => /permission denied|operation not permitted/i.test(e);

interface Opts { root?: boolean }

/** Copy, move or link files into the folder `dir`. */
export const transfer = async (vm: GuestExec, op: "copy" | "move" | "link", srcs: readonly string[], dir: string, o: Opts & { replace?: boolean; trash: string }): Promise<ItemResult[]> =>
	results(await run(vm, TRANSFER_SH, [op, dir, o.replace ? "replace" : "keep", o.trash, ...srcs], o));
/** Move files to the trash. */
export const trashFiles = async (vm: GuestExec, srcs: readonly string[], trash: string, o: Opts = {}): Promise<ItemResult[]> => results(await run(vm, TRASH_SH, [trash, ...srcs], o));
/** Delete files for good. */
export const deleteFiles = async (vm: GuestExec, srcs: readonly string[], trash: string, o: Opts = {}): Promise<ItemResult[]> => results(await run(vm, DELETE_SH, [trash, ...srcs], o));
export const emptyTrash = async (vm: GuestExec, trash: string, o: Opts = {}): Promise<void> => { await run(vm, EMPTY_SH, [trash], o); };

/** Put files of the trash back where they were (beside what took their name since). */
export async function restoreFiles(vm: GuestExec, srcs: readonly string[], trash: string, o: Opts = {}): Promise<ItemResult[]> {
	const infos = (await run(vm, TRASHINFO_SH, [trash, ...srcs.map(baseName)], o)).split("\0");
	const pairs: string[] = [], lost: ItemResult[] = [];
	srcs.forEach((src, i) => {
		const to = trashedFrom(infos[i] ?? "");
		if (to) pairs.push(src, to);
		else lost.push({ src, error: "The trash does not say where it was" });
	});
	return [...lost, ...(pairs.length ? results(await run(vm, RESTORE_SH, [trash, ...pairs], o)) : [])];
}
/** The path a .trashinfo file names, or null. */
export function trashedFrom(info: string): string | null {
	const m = /^Path=(.*)$/m.exec(info);
	try {
		const p = m && decodeURIComponent(m[1]!);
		return p && p.startsWith("/") && p.length > 1 ? p : null;
	} catch { return null; }
}

export const renameFile = async (vm: GuestExec, from: string, to: string, o: Opts = {}): Promise<void> => { await run(vm, RENAME_SH, [from, to], o); };
/** Make an empty folder or file; resolves its path (`name`, or "name (2)"). */
export const makeFile = (vm: GuestExec, kind: "folder" | "file", dir: string, name: string, o: Opts = {}): Promise<string> => run(vm, MAKE_SH, [kind, dir, name], o);
/** Make sure a folder is there. */
export const ensureFolder = async (vm: GuestExec, dir: string): Promise<void> => { await run(vm, 'mkdir -p -- "$1"', [dir]); };
/** Unpack an archive into a new folder `stem` beside it; resolves the folder. */
export const extractArchive = (vm: GuestExec, path: string, stem: string, o: Opts = {}): Promise<string> => run(vm, EXTRACT_SH, [path, stem], o);
/** Pack names of `dir` into a .tar.gz there; resolves its path. */
export const compressFiles = (vm: GuestExec, dir: string, name: string, names: readonly string[], o: Opts = {}): Promise<string> => run(vm, COMPRESS_SH, [dir, name, ...names], o);
export const changeMode = async (vm: GuestExec, path: string, mode: number, o: Opts = {}): Promise<void> => { await run(vm, CHMOD_SH, [mode.toString(8).padStart(3, "0"), path], o); };

/** Where a link leads, and the bytes a folder holds. */
export async function fileDetails(vm: GuestExec, path: string, signal?: AbortSignal): Promise<{ target: string | null; bytes: number | null }> {
	const [target = "", kib = ""] = (await run(vm, DETAILS_SH, [path], { signal })).split("\0");
	return { target: target || null, bytes: kib ? Number(kib) * 1024 : null };
}
/** The size and the free bytes of the file system a path is on. */
export async function diskSpace(vm: GuestExec, path: string): Promise<{ size: number; free: number } | null> {
	const [size, free] = (await run(vm, SPACE_SH, [path])).split(" ").map(Number);
	return size && free !== undefined ? { size: size * 1024, free: free * 1024 } : null;
}

// ---- running programs -------------------------------------------------------------

// Runs $2... in the directory $1, in a session of its own, so it outlives
// this script, with a login shell's environment (the Wayland session: run as
// sh -lc). A program of the desktop gets a session bus where it has none.
// It is watched for 3 s: one that fails by then says why, from its output.
const START_SH = `cd "\${1:-$HOME}" 2>/dev/null || cd
shift
command -v "$1" >/dev/null 2>&1 || { echo "$1 is not installed in the guest" >&2; exit 127; }
[ -n "$DBUS_SESSION_BUS_ADDRESS" ] || ! command -v dbus-run-session >/dev/null 2>&1 || set -- dbus-run-session -- "$@"
log=$(mktemp) || exit 1
setsid "$@" >"$log" 2>&1 </dev/null &
pid=$!
for i in 1 2 3 4 5 6; do
	sleep 0.5
	kill -0 $pid 2>/dev/null && continue
	wait $pid && s=0 || s=$?
	[ $s = 0 ] || { tail -n 3 "$log" >&2; echo >&2; }
	rm -f "$log"
	exit $s
done
rm -f "$log"`;

/** Start a program of the guest with a window of its own; rejects when it fails at once. */
export async function startProgram(vm: GuestExec, argv: readonly string[], cwd = ""): Promise<void> {
	const r = await vm.exec("/bin/sh", ["-lc", START_SH, "sh", cwd, ...argv]);
	if (r.exitCode !== 0) throw new GuestFileError(r.stderr.trim().split("\n").pop() || `it ended at once (exit ${r.exitCode})`, r.exitCode);
}
