// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The android page's root terminal: a root shell in the running phone through the guest's tty server (kwtty: vm.spawn
// and vm.exec, as root), in one of two shapes. On a wide page a pty in the panel beside the phone; on a stacked page the
// line console: one shell on pipes (LINE_SH) that reads a line at a time and ends each command with a marker, which
// ConsoleFeed turns into lines for the page. The shell gets Android's environment, read from zygote64 (ENV_SH,
// shellEnv), and starts in /. Here the guest scripts (ENV_SH, LINE_SH, END_SH, STOP_SH), the console's parser, the key
// bar's bytes (ctrlOf, termKeySeq) and the on-screen keyboard's height (keyboardInset), with no DOM.
import { ZYGOTE_SH } from "./android-manifest.ts";
import type { ConsoleLine, TermShape } from "./android-ui.ts";
import { TERM_PS1, type TermKey } from "./wasmdroid-text.ts";

/** The guest's shell (mksh). */
export const SH = "/system/bin/sh";
/** As root: `SH -c ENV_SH`. zygote64's environment, NUL-separated (parseEnviron), or exit 1 with why on stderr. */
export const ENV_SH = `${ZYGOTE_SH}\nexec cat /proc/$z/environ`;
/** The most bytes of `KEY=VALUE` the shell takes from zygote64: kwtty's OPEN holds at most 64 KiB. */
export const ENV_MAX = 49152;

/** /proc/PID/environ as pairs: NUL-separated `KEY=VALUE`, the first `=` splitting; an entry without `=` or with no key is skipped. */
export function parseEnviron(raw: string): Record<string, string> {
	const env: Record<string, string> = {};
	for (const e of raw.split("\0")) {
		const at = e.indexOf("=");
		if (at > 0) env[e.slice(0, at)] = e.slice(at + 1);
	}
	return env;
}

const ENV_KEY = /^[A-Za-z_][A-Za-z0-9_]*$/;
const utf8 = new TextEncoder();
/**
 * The shell's environment: zygote64's (`zygote`, null when it could not be read), without the sockets and files init
 * handed it (ANDROID_SOCKET_*, ANDROID_FILE_*: fds the shell does not have) and its TERM, none at all when it is larger
 * than ENV_MAX (`android` false then); then root's own, and each shape's: the pty's prompt with no rc file, the
 * console's dumb TERM. Without zygote64's, kwtty's defaults (PATH among them) stay.
 */
export function shellEnv(zygote: Record<string, string> | null, shape: TermShape): { env: Record<string, string>; android: boolean } {
	const env: Record<string, string> = {};
	let android = false;
	if (zygote) {
		const keep = Object.entries(zygote).filter(([k]) => ENV_KEY.test(k) && !k.startsWith("ANDROID_SOCKET_") && !k.startsWith("ANDROID_FILE_") && k !== "TERM");
		if (keep.reduce((n, [k, v]) => n + utf8.encode(`${k}=${v}`).length, 0) <= ENV_MAX) {
			for (const [k, v] of keep) env[k] = v;
			android = true;
		}
	}
	Object.assign(env, { HOME: "/", USER: "root", LOGNAME: "root", SHELL: SH, HOSTNAME: "wasmdroid", HISTFILE: "" });
	if (shape === "pty") Object.assign(env, { PS1: TERM_PS1, ENV: "/dev/null" });
	else env.TERM = "dumb";
	return { env, android };
}

/**
 * The line console's shell: `SH -c LINE_SH SH`, on pipes. Each stdin line is `ID COMMAND` (lineCommand); the command
 * runs with stdin from /dev/null and stderr on stdout, after a syntax check (`$0 -n`: a typo such as an open quote would
 * otherwise end the loop), and a line `\x1e{ID} {STATUS} {PWD}\x1e` ends it. The shell ignores SIGINT (Stop's), and a
 * read cut short by it goes on; `exit` in a command ends the shell.
 */
export const LINE_SH = `trap : INT
while :; do
	IFS= read -r l || { [ $? -gt 128 ] && continue; exit 0; }
	n=\${l%% *} c=\${l#* }
	if "$0" -n -c "$c" </dev/null 2>&1; then command eval "$c" </dev/null 2>&1; else ( exit 2 ); fi
	printf '\\036%s %s %s\\036\\n' "$n" "$?" "$PWD"
done`;
/** A command for LINE_SH: its `id`, a space, the line with each CR, LF and NUL as a space (one line, always). */
export const lineCommand = (id: string, line: string) => `${id} ${line.replace(/[\r\n\0]/g, " ")}\n`;

/**
 * After the page closed a shell's connection, as root: `SH -c END_SH sh PID`. Waits up to 1 s for the shell (PID) to go,
 * then kills what is left of its session (a program it started that ignores the hang-up).
 */
export const END_SH = `for i in 1 2 3 4 5 6 7 8 9 10; do
	kill -0 "$1" 2>/dev/null || break
	sleep 0.1
done
pkill -9 -s "$1" 2>/dev/null
exit 0`;
/** How long the page waits for END_SH, whatever the guest does. */
export const END_MS = 3000;
/**
 * Stop in the line console, as root: `SH -c STOP_SH sh PGID INT|KILL`. INT goes to the shell's whole group (the shell
 * ignores it); KILL to every process of the group but the shell.
 */
export const STOP_SH = `case "$2" in
INT) kill -s INT -- -"$1" ;;
KILL) for p in $(pgrep -g "$1"); do [ "$p" = "$1" ] || kill -s KILL "$p" 2>/dev/null; done ;;
esac
exit 0`;
/** A second Stop this long after the first sends KILL. */
export const STOP_KILL_MS = 2000;

/** How a command of the console ended: its status and the shell's folder after it. */
export interface FeedDone { status: number; cwd: string }
/** The most lines the console keeps (the oldest go), and the most characters a line keeps (the rest is cut). */
export const CONSOLE_LINES = 1000, CONSOLE_LINE_CHARS = 2000;
/** The longest marker head and folder held back across chunks; longer, it is not a marker. */
const MARKER_MAX = 4096;
/** The longest escape sequence held back across chunks; longer, it is dropped as far as it came. */
const ESCAPE_MAX = 4096;
/** Line ids, increasing for the page's life. */
let lineIds = 0;

/**
 * The line console's lines from the shell's decoded output (out), the commands as typed (cmd) and the page's notes
 * (note). Output is plain text: CSI and OSC sequences, other escape sequences and C0 controls but LF and TAB are dropped;
 * CRLF and a lone CR end a line. An unterminated line stays the last and grows. With a command's `id`, its marker
 * (LINE_SH) ends it: out() returns the status and folder; a marker cut across chunks is held back until it is whole.
 */
export class ConsoleFeed {
	#lines: ConsoleLine[] = [];
	#view: readonly ConsoleLine[] | null = null;
	/** The last line is output that has not ended. */
	#open = false;
	/** A CR ended the last line: an LF right after it ends nothing more. */
	#cr = false;
	/** Text held back from the last out(): an escape sequence or a marker not yet whole. */
	#held = "";

	/** The lines, oldest first: the same array until they change. */
	get lines(): readonly ConsoleLine[] {
		return (this.#view ??= this.#lines.slice());
	}

	/** A command as typed, with its prompt. */
	cmd(text: string): void {
		this.#push("cmd", text);
	}

	/** A line of the page's own. */
	note(text: string): void {
		this.#push("note", text);
	}

	/** Output, decoded; `id`: the command whose marker ends it (null: none runs). The command's end once its marker came, else null. */
	out(text: string, id: string | null): FeedDone | null {
		const s = this.#held + text;
		this.#held = "";
		const special = /[\x00-\x08\x0a-\x1f]/g;
		let i = 0, done: FeedDone | null = null;
		while (i < s.length) {
			special.lastIndex = i;
			const m = special.exec(s);
			const at = m ? m.index : s.length;
			if (at > i) this.#text(s.slice(i, at));
			if (!m) break;
			const c = s[at]!;
			if (c === "\n") {
				if (this.#cr) this.#cr = false;
				else this.#end();
				i = at + 1;
			} else if (c === "\r") {
				this.#end();
				this.#cr = true;
				i = at + 1;
			} else if (c === "\x1b") {
				const n = escapeEnd(s, at);
				if (n < 0) {
					this.#held = s.slice(at);
					break;
				}
				i = n;
			} else if (c === "\x1e" && id !== null) {
				const r = markerAt(s, at, id);
				if (r === "held") {
					this.#held = s.slice(at);
					break;
				}
				if (r) {
					done = r.done;
					this.#open = this.#cr = false;
					id = null;
					i = r.end;
				} else i = at + 1;
			} else i = at + 1;
		}
		this.#trim();
		return done;
	}

	#push(kind: ConsoleLine["kind"], text: string) {
		this.#open = this.#cr = false;
		this.#lines.push({ id: ++lineIds, kind, text: cut(text) });
		this.#view = null;
		this.#trim();
	}

	/** Text with no control in it, onto the open line (a new one if none is). */
	#text(t: string) {
		this.#cr = false;
		const last = this.#lines.at(-1);
		if (this.#open && last) {
			if (last.text.length >= CONSOLE_LINE_CHARS) return;
			this.#lines[this.#lines.length - 1] = { ...last, text: cut(last.text + t) };
		} else {
			this.#lines.push({ id: ++lineIds, kind: "out", text: cut(t) });
			this.#open = true;
		}
		this.#view = null;
	}

	/** The end of a line: the open one, else an empty one. */
	#end() {
		if (this.#open) this.#open = false;
		else {
			this.#lines.push({ id: ++lineIds, kind: "out", text: "" });
			this.#view = null;
		}
	}

	#trim() {
		if (this.#lines.length <= CONSOLE_LINES) return;
		this.#lines.splice(0, this.#lines.length - CONSOLE_LINES);
		this.#view = null;
	}
}

/** `t` cut to CONSOLE_LINE_CHARS, never between the two halves of a surrogate pair. */
function cut(t: string): string {
	if (t.length <= CONSOLE_LINE_CHARS) return t;
	const c = t.charCodeAt(CONSOLE_LINE_CHARS - 1);
	return t.slice(0, c >= 0xd800 && c <= 0xdbff ? CONSOLE_LINE_CHARS - 1 : CONSOLE_LINE_CHARS);
}

/**
 * Where the escape sequence at `s[at]` (an ESC) ends: after a CSI's final byte, an OSC's BEL or ST, or an escape's final
 * byte after its intermediates; -1 while it is not whole (held back). One cut by a control or past ESCAPE_MAX ends there.
 */
function escapeEnd(s: string, at: number): number {
	let i = at + 1;
	if (i >= s.length) return -1;
	const k = s.charCodeAt(i);
	if (k === 0x5b) {
		// CSI: parameter and intermediate bytes, then a final byte.
		for (i++; i < s.length && i - at <= ESCAPE_MAX; i++) {
			const c = s.charCodeAt(i);
			if (c >= 0x40 && c <= 0x7e) return i + 1;
			if (c < 0x20 || c > 0x3f) return i;
		}
		return i - at > ESCAPE_MAX ? i : -1;
	}
	if (k === 0x5d) {
		// OSC: up to BEL or ST (ESC \).
		for (i++; i < s.length && i - at <= ESCAPE_MAX; i++) {
			const c = s.charCodeAt(i);
			if (c === 0x07) return i + 1;
			if (c === 0x1b) {
				if (i + 1 >= s.length) return -1;
				return s.charCodeAt(i + 1) === 0x5c ? i + 2 : i;
			}
		}
		return i - at > ESCAPE_MAX ? i : -1;
	}
	// Intermediates (0x20-0x2f), then a final byte (0x30-0x7e); anything else ends it.
	while (i < s.length && s.charCodeAt(i) >= 0x20 && s.charCodeAt(i) <= 0x2f) i++;
	if (i >= s.length) return -1;
	const c = s.charCodeAt(i);
	return c >= 0x30 && c <= 0x7e ? i + 1 : i;
}

/** The marker of command `id` at `s[at]` (a \x1e): its end and what it says, "held" while it may still be one, else null. */
function markerAt(s: string, at: number, id: string): { end: number; done: FeedDone } | "held" | null {
	const head = `\x1e${id} `;
	const rest = s.slice(at, at + head.length);
	if (rest.length < head.length) return head.startsWith(rest) ? "held" : null;
	if (rest !== head) return null;
	let i = at + head.length;
	const digits = i;
	while (i < s.length && s.charCodeAt(i) >= 0x30 && s.charCodeAt(i) <= 0x39) i++;
	if (i >= s.length) return i - at > MARKER_MAX ? null : "held";
	if (i === digits || s[i] !== " ") return null;
	const end = s.indexOf("\x1e", i + 1);
	if (end < 0) return s.length - at > MARKER_MAX ? null : "held";
	if (end + 1 >= s.length) return "held";
	if (s[end + 1] !== "\n") return null;
	return { end: end + 2, done: { status: Number(s.slice(digits, i)), cwd: s.slice(i + 1, end) } };
}

/** A character with Ctrl held: letters to 1-26, the symbols and digits a terminal maps, anything else as it is. */
export function ctrlOf(d: string): string {
	// ui.ts applyCtrl's map: the android page does not import ui.ts, which pulls in the desktop.
	if (d.length !== 1) return d;
	const c = d.charCodeAt(0);
	if ((c >= 65 && c <= 90) || (c >= 97 && c <= 122)) return String.fromCharCode(c & 31);
	const map: Record<string, number> = { "@": 0, " ": 0, "2": 0, "[": 27, "3": 27, "\\": 28, "4": 28, "]": 29, "5": 29, "^": 30, "6": 30, "~": 30, "_": 31, "-": 31, "/": 31, "7": 31, "?": 127, "8": 127 };
	return d in map ? String.fromCharCode(map[d]!) : d;
}

/** The key bar, in order; "gap" is a space between groups. */
export const TERM_KEYS: readonly (TermKey | "gap")[] = ["esc", "tab", "ctrl", "^c", "gap", "left", "up", "down", "right", "gap", "|", "/", "-", "~"];
const ARROWS: Partial<Record<TermKey, string>> = { up: "A", down: "B", right: "C", left: "D" };
/** The bytes a key of the bar sends: `ctrl` latched, `appCursor` the terminal's application cursor mode (arrows). */
export function termKeySeq(k: Exclude<TermKey, "ctrl">, o: { ctrl: boolean; appCursor: boolean }): string {
	const arrow = ARROWS[k];
	if (arrow) return o.ctrl ? `\x1b[1;5${arrow}` : `${o.appCursor ? "\x1bO" : "\x1b["}${arrow}`;
	if (k === "esc") return "\x1b";
	if (k === "tab") return "\t";
	if (k === "^c") return "\x03";
	return o.ctrl ? ctrlOf(k) : k;
}

/**
 * How far the on-screen keyboard covers the layout viewport (`layoutHeight`), from the visual viewport `vv`; 0 without
 * one, or while the page is pinch-zoomed (the visual viewport is smaller then for another reason).
 */
export function keyboardInset(layoutHeight: number, vv: { height: number; offsetTop: number; scale: number } | null): number {
	if (!vv || Math.abs(vv.scale - 1) > 0.01) return 0;
	return Math.max(0, Math.round(layoutHeight - vv.height - vv.offsetTop));
}
