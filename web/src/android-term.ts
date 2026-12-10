// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The android page's root terminal: a root shell in the running phone through the guest's tty server (kwtty: vm.spawn
// and vm.exec, as root), in one of two shapes. On a wide page a pty in the panel beside the phone; on a stacked page the
// line console: one shell on pipes (LINE_SH) that reads a line at a time and ends each command with a marker, which
// ConsoleFeed turns into lines for the page. The shell gets Android's environment, read from zygote64 (ENV_SH,
// shellEnv), and starts in /. Here the guest scripts (ENV_SH, LINE_SH, END_SH, STOP_SH), the console's parser, the key
// bar's bytes (ctrlOf, termKeySeq), the on-screen keyboard's height (keyboardInset), and the session (termSession):
// one shell at a time for the page's life, never detachable, so no shell outlives its machine or comes back with a
// restore. The page ends it before every snapshot (end): its connection closed, then what is left of its session
// killed (END_SH), within END_MS whatever the guest does; a shell that exits on its own gets END_SH too (a job it left
// runs in its session), before its end shows; one that ended with no END_SH that answered (lost, failed after its
// spawn, END_SH past END_MS) is swept by the next end. What is typed and printed goes only to the terminal: never into
// runs or a status line.
import type { KernelHandle } from "../../js/core/instance.ts";
import { PtyError, type Pty, type PtyEnd, type Subprocess } from "../../js/core/tty.ts";
import { ZYGOTE_SH } from "./android-manifest.ts";
import { termShapeFor, type ConsoleLine, type TermShape, type TermUi } from "./android-ui.ts";
import {
	TERM_NO_ANDROID_ENV, TERM_NO_SERVER, TERM_PS1, TERM_STOPPED, termEndText, termFailed, termPrompt, type TermEnd, type TermEndWhy, type TermKey,
} from "./wasmdroid-text.ts";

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
 * otherwise end the loop), and a line `\x1e{ID} {STATUS} {PWD}\x1e` ends it (`command -p printf`: a command that
 * changes PATH or defines a printf function does not stop the markers). The shell ignores SIGINT (Stop's), and a read
 * cut short by it goes on; `exit` in a command ends the shell.
 */
export const LINE_SH = `trap : INT
while :; do
	IFS= read -r l || { [ $? -gt 128 ] && continue; exit 0; }
	n=\${l%% *} c=\${l#* }
	if "$0" -n -c "$c" </dev/null 2>&1; then command eval "$c" </dev/null 2>&1; else ( exit 2 ); fi
	command -p printf '\\036%s %s %s\\036\\n' "$n" "$?" "$PWD"
done`;
/** A command for LINE_SH: its `id`, a space, the line with each CR, LF and NUL as a space (one line, always). */
export const lineCommand = (id: string, line: string) => `${id} ${line.replace(/[\r\n\0]/g, " ")}\n`;

/**
 * After the page closed a shell's connection, as root: `SH -c END_SH sh PID`. Waits up to 1 s for the shell (PID) to go,
 * then kills what is left of its session (a program it started that ignores the hang-up), each pid pgrep -s lists (the
 * guest's toybox pkill -s with no pattern kills nothing).
 */
export const END_SH = `for i in 1 2 3 4 5 6 7 8 9 10; do
	kill -0 "$1" 2>/dev/null || break
	sleep 0.1
done
for p in $(pgrep -s "$1"); do kill -9 "$p" 2>/dev/null; done
exit 0`;
/** How long the page waits for END_SH, whatever the guest does. */
export const END_MS = 3000;
/** The most sessions kept for the next end's sweep (the oldest go). */
const UNSWEPT_MAX = 8;
/**
 * Stop in the line console, as root: `SH -c STOP_SH sh PID INT|KILL` (the shell leads its group and its session). INT
 * goes to the shell's whole group (the shell ignores it); KILL to every process of its session but the shell (the
 * guest's toybox `pgrep -g` matches nothing). A Stop STOP_KILL_MS or more after the KILL ends the shell (the page's
 * end: a command whose marker never comes cannot hold the console).
 */
export const STOP_SH = `case "$2" in
INT) kill -s INT -- -"$1" ;;
KILL) for p in $(pgrep -s "$1"); do [ "$p" = "$1" ] || kill -s KILL "$p" 2>/dev/null; done ;;
esac
exit 0`;
/** A second Stop this long after the first sends KILL; a third this long after the KILL ends the shell. */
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
 * (LINE_SH, on stdout only) ends it: out() returns the status and folder; a marker or an escape cut across chunks is
 * held back, for each stream on its own, until it is whole.
 */
export class ConsoleFeed {
	#lines: ConsoleLine[] = [];
	#view: readonly ConsoleLine[] | null = null;
	/** The last line is output that has not ended. */
	#open = false;
	/** A CR ended the last line: an LF right after it ends nothing more. */
	#cr = false;
	/** Text held back from each stream's last out(): an escape sequence or a marker not yet whole. */
	#held = { out: "", err: "" };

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

	/**
	 * Output of `stream`, decoded; `id`: the command whose marker ends it (null: none runs; stderr never ends one). The
	 * command's end once its marker came, else null.
	 */
	out(text: string, id: string | null, stream: "out" | "err" = "out"): FeedDone | null {
		const s = this.#held[stream] + text;
		this.#held[stream] = "";
		if (stream === "err") id = null;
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
					this.#held[stream] = s.slice(at);
					break;
				}
				i = n;
			} else if (c === "\x1e" && id !== null) {
				const r = markerAt(s, at, id);
				if (r === "held") {
					this.#held[stream] = s.slice(at);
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
 * byte after its intermediates; -1 while it is not whole (held back). One cut by a control or past ESCAPE_MAX ends there;
 * an OSC ends at an LF or a \x1e too (unterminated, as in a binary file's bytes, it never swallows a line or a marker).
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
			if (c === 0x0a || c === 0x1e) return i;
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

/**
 * The marker of command `id` at `s[at]` (a \x1e): its end and what it says, "held" while it may still be one, else null.
 * It ends at the first `\x1e\n`, so a folder may hold a \x1e.
 */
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
	const end = s.indexOf("\x1e\n", i + 1);
	if (end < 0) return s.length - at > MARKER_MAX ? null : "held";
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

/** What the panel's terminal (android-wterm.ts) gives a pty session: it shows the output, has a size and a cursor mode. */
export interface TermSink {
	write(d: Uint8Array | string): void;
	size(): { cols: number; rows: number; xpixel: number; ypixel: number };
	/** The terminal's application cursor mode (the arrows' bytes). */
	appCursor(): boolean;
	focus(): void;
	dispose(): void;
}

/**
 * A session as the page records it (window.android): its shape, when it started (`at`), opened and ended, how it ended,
 * whether it had Android's environment, and how long its END_SH took (`endMs`: end()'s, or after the shell's own exit;
 * END_MS: the guest did not answer in time). Never a typed line or output.
 */
export interface TermRun { shape: TermShape; at: number; opened?: number; ended?: number; end?: TermEnd["kind"] | "failed"; android?: boolean; endMs?: number }

/**
 * What termSession takes: the store's terminal state (`ui`: uiTerm), the status line `term` (`status`), the panel's
 * terminal for a pty session (`sink`: loaded on the first wide open), and for tests the frame, the clock, the commands'
 * nonce, END_MS, the wait for Android's environment (ENV_EXEC_MS) and the open's budget (OPEN_MS).
 */
export interface TermOptions {
	ui(t: Partial<TermUi>): void;
	status(line: string | null): void;
	sink(): Promise<TermSink>;
	frame?(f: () => void): void;
	now?(): number;
	nonce?(): string;
	endMs?: number;
	envExecMs?: number;
	openMs?: number;
}

/** The terminal's session, as the page and its components call it. */
export interface TermApi {
	/**
	 * A machine runs `vm`: shells may start in it. A session of another machine (the phone was replaced: a restore) ends
	 * with its machine (off) and leaves no end line: the next open starts a fresh shell at /.
	 */
	ready(vm: KernelHandle): void;
	/** No shell can start on this visit: `why` goes on the status line once the terminal was opened (never before). */
	never(why: string): void;
	/** Starts a shell of `shape`, unless one of that shape opens or runs; one of the other shape ends first (layout). */
	open(shape: TermShape): Promise<void>;
	/** Typed or pasted into the pty (`typed`: from the keyboard, which a latched Ctrl takes). */
	input(d: string | Uint8Array, typed?: boolean): void;
	/** A key of the key bar. */
	key(k: TermKey): void;
	resize(cols: number, rows: number, xpixel: number, ypixel: number): void;
	/** Runs a line in the console: false unless a console is open with no command running. */
	run(line: string): boolean;
	/**
	 * Stop in the console: SIGINT to the running command, SIGKILL from STOP_KILL_MS after, the shell's end from
	 * STOP_KILL_MS after that; aborted once the command ends.
	 */
	stop(): void;
	/** Ends the session for `why` (a save, a share, Off, the layout, Stop); resolves within END_MS. */
	end(why: TermEndWhy): Promise<void>;
	/** The page's layout changed: a session of the other layout's shape ends. */
	layoutChanged(layout: "wide" | "stack"): void;
	/** The machine ended: so did its session (off). */
	machineEnded(): void;
	readonly runs: readonly TermRun[];
}

/** An open's one budget from its start (the page's own timer ends it), Android's environment included; and that environment's alone. */
const OPEN_MS = 30_000, ENV_EXEC_MS = 10_000;
/** How long Stop's script may take. */
const STOP_EXEC_MS = 10_000;
/** The most bytes typed while a pty opens that are kept to send once it runs. */
const TYPED_MAX = 65536;
/** wterms.ts pump's rule (the android page does not import wterms.ts): a task boundary every 16 ms or 256 KiB of output. */
const SLICE_MS = 16, SLICE_BYTES = 262144;

/** A task boundary that background tabs do not throttle (unlike setTimeout), as wterms.ts yieldTask. */
function yieldTask(): Promise<void> {
	return new Promise((resolve) => {
		const ch = new MessageChannel();
		ch.port1.onmessage = () => {
			ch.port1.close();
			resolve();
		};
		ch.port2.postMessage(0);
	});
}

/**
 * `p`'s value; null once it rejected, `ms` passed or `signal` aborted, whatever `p` does then (kwtty's exec waits for
 * its program's EXIT even after an abort). Never rejects.
 */
function within<T>(p: Promise<T>, ms: number, signal?: AbortSignal): Promise<T | null> {
	return new Promise<T | null>((resolve) => {
		const done = (v: T | null) => {
			clearTimeout(timer);
			signal?.removeEventListener("abort", none);
			resolve(v);
		};
		const none = () => done(null);
		const timer = setTimeout(none, ms);
		signal?.addEventListener("abort", none);
		if (signal?.aborted) none();
		p.then(done, none);
	});
}

const nextFrame = (f: () => void) => void (typeof requestAnimationFrame === "function" ? requestAnimationFrame(f) : setTimeout(f, 16));
const randomNonce = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, "0")).join("");
const DONE = Promise.resolve();

/** One shell, from its open to its end. */
interface Session {
	readonly shape: TermShape;
	readonly vm: KernelHandle;
	readonly run: TermRun;
	/** Aborts the open (the env's exec and the spawn) when the session ends while it opens. */
	readonly abort: AbortController;
	state: "opening" | "open" | "ended";
	/** The open: settles once the shell runs, failed or was cut short; never rejects. */
	opened: Promise<void>;
	/** The page ended it (end(), the machine's end): the shell's own end is not reported then. */
	closing: boolean;
	/** The END_SH that ends it (end(), or after the shell's own exit), and whether it settled. */
	ending?: Promise<void>;
	endSettled: boolean;
	/** An END_SH for its session answered: nothing of it is left to sweep. */
	swept: boolean;
	pty?: Pty;
	proc?: Subprocess;
	pid?: number;
	sink?: TermSink;
	/** Typed while the pty opens, and a resize then. */
	typed: Array<string | Uint8Array>;
	typedBytes: number;
	size?: [number, number, number, number];
	/**
	 * The console's lines, stdin, its commands' ids (`nonce`.`n`), folder and running command (the INT's time once Stop
	 * sent it, and the abort of its Stop execs: once the command ended, a Stop still on its way is not sent).
	 */
	feed?: ConsoleFeed;
	stdin?: WritableStreamDefaultWriter<Uint8Array | string>;
	readonly nonce: string;
	n: number;
	cwd: string;
	cmd: { id: string; intAt?: number; killAt?: number; stops?: AbortController } | null;
	linesQueued: boolean;
}

/**
 * The root terminal's session for the page's life: one shell at a time, of either shape. A shell opens as root in /,
 * with Android's environment (read once per machine; without it the shell still starts, and says so). A pty's output
 * goes to the sink, the console's to a ConsoleFeed whose lines reach the store at most once a frame. The page ends a
 * shell with end() (before a save or a share, at Off, for the layout, at Stop's third press), the machine's end with
 * machineEnded(), and the shell may end on its own (exit, a signal, its connection lost); the store gets the end's words
 * (termEndText).
 */
export function termSession(o: TermOptions): TermApi {
	const now = o.now ?? (() => performance.now());
	const frame = o.frame ?? nextFrame;
	const nonce = o.nonce ?? randomNonce;
	const endMs = o.endMs ?? END_MS;
	const envExecMs = o.envExecMs ?? ENV_EXEC_MS;
	const openMs = o.openMs ?? OPEN_MS;
	const runs: TermRun[] = [];
	let vm: KernelHandle | null = null;
	/** zygote64's environment, read once on `vm` (a failure is not kept). */
	let env: { vm: KernelHandle; zygote: Record<string, string> } | null = null;
	let cur: Session | null = null;
	let ctrl = false;
	/** The terminal was opened on this page; and why no shell can start on this visit (never), else null. */
	let asked = false, unavailable: string | null = null;
	/**
	 * Sessions that ended with a shell (a pid) and no END_SH that answered: lost, failed after the spawn, or an END_SH
	 * past endMs. A job of theirs may run on in their session: the next end() sweeps those of the machine.
	 */
	let unswept: Session[] = [];

	const where = (shape: TermShape) => (shape === "pty" ? "panel" : "console");
	/** The session ended while an open awaited (a call, so no narrowing from before the await holds). */
	const over = (s: Session) => s.state === "ended";

	function setCtrl(on: boolean) {
		if (ctrl === on) return;
		ctrl = on;
		o.ui({ ctrl });
	}

	/** The session ended (`kind`), with `note` under it and `line` as the status line. */
	function setEnded(s: Session, kind: NonNullable<TermRun["end"]>, note: string, line = `ended: ${kind}`) {
		s.state = "ended";
		s.cmd?.stops?.abort();
		s.cmd = null;
		s.typed = [];
		s.run.ended = now();
		s.run.end = kind;
		if (cur === s) o.ui({ state: "ended", note, running: false, ...(s.feed ? { lines: s.feed.lines } : {}) });
		o.status(line);
	}

	async function open(shape: TermShape): Promise<void> {
		asked = true;
		// The open's one budget starts here: a wait for an earlier end, Android's env, the sink, the connect and OPENED.
		const t0 = now();
		if (unavailable !== null && !vm) return void o.status(`unavailable: ${unavailable}`);
		for (;;) {
			const c = cur;
			if (c && c.state !== "ended") {
				if (c.shape === shape) return c.opened;
				await end("layout");
				continue;
			}
			if (c?.ending && !c.endSettled) {
				await c.ending;
				continue;
			}
			break;
		}
		if (!vm) return;
		if (cur?.sink) {
			cur.sink.dispose();
			cur.sink = undefined;
		}
		const s: Session = {
			shape, vm, run: { shape, at: now() }, abort: new AbortController(), state: "opening", opened: DONE, closing: false, endSettled: false,
			swept: false, typed: [], typedBytes: 0, nonce: nonce(), n: 0, cwd: "/", cmd: null, linesQueued: false,
		};
		cur = s;
		runs.push(s.run);
		ctrl = false;
		o.ui({ state: "opening", shape, note: null, running: false, cwd: "/", lines: [], ctrl: false });
		o.status(`opening (${where(shape)})`);
		s.opened = start(s, t0);
		return s.opened;
	}

	/**
	 * zygote64's environment on the session's machine, or null when it could not be read within envExecMs (the page's
	 * own wait: a guest that went quiet may never send the exec's EXIT) or the session ended meanwhile.
	 */
	async function androidEnv(s: Session): Promise<Record<string, string> | null> {
		if (env?.vm === s.vm) return env.zygote;
		const signal = AbortSignal.any([s.abort.signal, AbortSignal.timeout(envExecMs)]);
		const r = await within(s.vm.exec(SH, ["-c", ENV_SH], { user: 0, signal }), envExecMs, s.abort.signal);
		if (!r || r.exitCode !== 0 || !r.stdout) return null;
		const zygote = parseEnviron(r.stdout);
		if (vm === s.vm) env = { vm: s.vm, zygote };
		return zygote;
	}

	async function start(s: Session, t0: number): Promise<void> {
		const left = () => openMs - (now() - t0);
		// The page's own end of the budget: the spawn is aborted then, whatever the guest or the SDK's timer does.
		const late = new AbortController();
		const timer = setTimeout(() => late.abort(), Math.max(0, left()));
		const signal = AbortSignal.any([s.abort.signal, late.signal]);
		/** What is left for the spawn, in whole ms (its timeout names it); none left ends the open as no server. */
		const spawnMs = () => {
			const ms = Math.floor(left());
			if (ms <= 0) late.abort();
			return Math.max(1, ms);
		};
		try {
			const zygote = await androidEnv(s);
			if (over(s)) return;
			const { env: e, android } = shellEnv(zygote, s.shape);
			s.run.android = android;
			if (s.shape === "pty") {
				const sink = (s.sink = await o.sink());
				if (over(s)) return;
				const timeout = spawnMs();
				if (late.signal.aborted) throw late.signal.reason;
				// The spawn takes the sink's size now: only a resize during the spawn is still to send.
				s.size = undefined;
				const pty = await s.vm.spawn(SH, [], { user: 0, cwd: "/", env: e, term: "xterm-256color", ...sink.size(), timeout, signal });
				s.pty = pty;
				s.pid = pty.pid;
				if (!over(s)) openPty(s, pty, sink, android);
			} else {
				const timeout = spawnMs();
				if (late.signal.aborted) throw late.signal.reason;
				const proc = await s.vm.spawn(SH, ["-c", LINE_SH, SH], { pty: false, user: 0, cwd: "/", env: e, timeout, signal });
				s.proc = proc;
				s.pid = proc.pid;
				if (!over(s)) openLine(s, proc, android);
			}
		} catch (err) {
			// Ended while it opened (ABORTED): the end's words stand.
			if (over(s)) return;
			// A failure after the spawn: the shell's connection closes, and the next end sweeps its session.
			if (s.pty || s.proc) {
				void (s.pty ?? s.proc)!.close().catch(() => {});
				leftUnswept(s);
			}
			const noServer = late.signal.aborted || (err instanceof PtyError && err.code === "ETIMEDOUT");
			const why = late.signal.aborted ? `no terminal server within ${openMs} ms` : String((err as Error)?.message ?? err).replace(/^kwtty: /, "");
			setEnded(s, "failed", noServer ? TERM_NO_SERVER : termFailed(why), `failed: ${why}`);
		} finally {
			clearTimeout(timer);
		}
	}

	function openPty(s: Session, pty: Pty, sink: TermSink, android: boolean) {
		s.state = "open";
		s.run.opened = now();
		o.ui({ state: "open" });
		o.status(`open: pid ${pty.pid} (panel)`);
		if (!android) sink.write(`\x1b[90m${TERM_NO_ANDROID_ENV}\x1b[0m\r\n`);
		if (s.size) pty.resize(...s.size);
		for (const d of s.typed) void pty.write(d).catch(() => {});
		s.typed = [];
		void pump(s, pty.output, sink);
		watch(s, pty.ended);
	}

	function openLine(s: Session, proc: Subprocess, android: boolean) {
		s.state = "open";
		s.run.opened = now();
		const feed = (s.feed = new ConsoleFeed());
		if (!android) feed.note(TERM_NO_ANDROID_ENV);
		s.stdin = proc.stdin.getWriter();
		o.ui({ state: "open", lines: feed.lines });
		o.status(`open: pid ${proc.pid} (console)`);
		void read(s, proc.stdout, "out");
		void read(s, proc.stderr, "err");
		watch(s, proc.ended);
	}

	/** The pty's output into the sink for as long as it lasts, a task boundary every SLICE_MS or SLICE_BYTES. */
	async function pump(s: Session, out: ReadableStream<Uint8Array>, sink: TermSink) {
		const reader = out.getReader();
		let since = performance.now(), bytes = 0;
		try {
			for (;;) {
				const r = await reader.read();
				if (r.done) return;
				// Ended by the page: discard the rest, so `ended` settles.
				if (s.closing) return void reader.cancel().catch(() => {});
				sink.write(r.value);
				bytes += r.value.length;
				if (bytes >= SLICE_BYTES || performance.now() - since >= SLICE_MS) {
					await yieldTask();
					since = performance.now();
					bytes = 0;
				}
			}
		} catch {
			// The session failed (`ended` says how), or the sink broke: the rest is discarded, so `ended` can still settle.
			void reader.cancel().catch(() => {});
		}
	}

	/** One of the console's streams into its feed, decoded on its own. */
	async function read(s: Session, stream: ReadableStream<Uint8Array>, from: "out" | "err") {
		const reader = stream.getReader();
		const dec = new TextDecoder();
		try {
			for (;;) {
				const r = await reader.read();
				if (r.done) break;
				if (s.closing) return void reader.cancel().catch(() => {});
				feedOut(s, dec.decode(r.value, { stream: true }), from);
			}
			feedOut(s, dec.decode(), from);
		} catch {
			// The session failed: `ended` says how.
		}
	}

	function feedOut(s: Session, text: string, from: "out" | "err") {
		if (!text || !s.feed) return;
		const done = s.feed.out(text, s.cmd?.id ?? null, from);
		if (done && s.cmd) {
			s.cmd.stops?.abort();
			// Stopped by a signal: a command that ended by itself meanwhile says nothing.
			if (s.cmd.intAt !== undefined && done.status > 128) s.feed.note(TERM_STOPPED);
			s.cmd = null;
			s.cwd = done.cwd;
			if (cur === s) o.ui({ running: false, cwd: done.cwd, lines: s.feed.lines });
			return;
		}
		if (s.linesQueued) return;
		s.linesQueued = true;
		frame(() => {
			s.linesQueued = false;
			if (cur === s && s.feed) o.ui({ lines: s.feed.lines });
		});
	}

	/**
	 * The shell's own end: its exit, a signal, or its connection lost; nothing once the page ended it. After an exit or a
	 * signal a job the shell left (`cmd &`, then `exit`) may run on in its session: END_SH ends it before the end shows,
	 * and a save meanwhile waits for it (end gives `ending`). The connection is not closed: its last output is still read.
	 */
	function watch(s: Session, ended: Promise<PtyEnd>) {
		const own = (e: TermEnd) => {
			if (s.closing || s.state === "ended" || s.ending) return;
			if (e.kind === "lost") {
				// No END_SH through a lost connection: the next end sweeps its session.
				leftUnswept(s);
				return setEnded(s, e.kind, termEndText(e));
			}
			s.ending = endWithin(s, () => endSh(s)).then(() => {
				if (s.state !== "ended") setEnded(s, e.kind, termEndText(e));
			});
		};
		ended.then(
			(e) => own(e.type === "exit" ? { kind: "exit", code: e.code } : e.type === "signal" ? { kind: "signal", signal: e.signal } : { kind: "lost" }),
			() => own({ kind: "lost" }),
		);
	}

	/**
	 * Ends the current session for `why` (its connection closed, then END_SH) and, beside it, sweeps the machine's
	 * sessions that ended with no END_SH that answered; each within endMs. An open that waited for the same END_SH may
	 * start a shell before this end resumes: that one ends too.
	 */
	async function end(why: TermEndWhy): Promise<void> {
		const swept = sweep();
		for (let s = cur; s; s = cur) {
			if (!s.ending && s.state !== "ended") endSession(s, why);
			if (!s.ending) break;
			await s.ending;
			if (cur === s) break;
		}
		await swept;
	}

	function endSession(s: Session, why: TermEndWhy) {
		s.closing = true;
		setEnded(s, why, termEndText({ kind: why }));
		s.ending = endWithin(s, async () => {
			s.abort.abort();
			await s.opened;
			await (s.pty ?? s.proc)?.close().catch(() => {});
			if (s.pid) await endSh(s);
		});
	}

	/** `s` ended with a shell and no END_SH that answered: kept for the next end's sweep. */
	function leftUnswept(s: Session) {
		if (!s.pid || s.swept || unswept.includes(s)) return;
		unswept.push(s);
		if (unswept.length > UNSWEPT_MAX) unswept.shift();
	}

	/** END_SH for the machine's unswept sessions (not one whose END_SH runs now), side by side, within endMs. */
	function sweep(): Promise<void> {
		const left = unswept.filter((u) => u.vm === vm && (!u.ending || u.endSettled));
		return left.length ? within(Promise.all(left.map(endSh)), endMs).then(() => {}) : DONE;
	}

	/** END_SH as root for the session the shell leads: it ends what is left of it; never rejects. */
	async function endSh(s: Session): Promise<void> {
		try {
			await s.vm.exec(SH, ["-c", END_SH, "sh", String(s.pid)], { user: 0, signal: AbortSignal.timeout(endMs) });
			s.swept = true;
			unswept = unswept.filter((u) => u !== s);
		} catch {
			// The machine is gone (nothing to sweep then), or it did not answer within endMs: the next end tries again.
			leftUnswept(s);
		}
	}

	/** `work` for `s`'s end, given up after endMs whatever the guest does; the run records how long it took. */
	function endWithin(s: Session, work: () => Promise<void>): Promise<void> {
		const t0 = now();
		return within(work(), endMs).then(() => {
			s.run.endMs = Math.round(now() - t0);
			s.endSettled = true;
			if (!s.swept) leftUnswept(s);
		});
	}

	/** The machine went (or another took its place): the session ends with it, its connection closed, no END_SH. */
	function endOff(s: Session) {
		s.closing = true;
		setEnded(s, "off", termEndText({ kind: "off" }));
		s.abort.abort();
		void s.opened.then(() => (s.pty ?? s.proc)?.close()).catch(() => {});
	}

	return {
		ready(v) {
			const old = cur;
			if (old && old.vm !== v) {
				if (old.state !== "ended") endOff(old);
				// Replaced, not ended by the person: its screen and its end line go, as after a reload.
				old.sink?.dispose();
				old.sink = undefined;
				cur = null;
				ctrl = false;
				o.ui({ state: "none", shape: null, note: null, running: false, cwd: "/", lines: [], ctrl: false });
			}
			if (env && env.vm !== v) env = null;
			// Another machine's sessions went with it.
			unswept = unswept.filter((u) => u.vm === v);
			vm = v;
			unavailable = null;
			o.ui({ ready: true });
		},
		never(why) {
			vm = env = null;
			unavailable = why;
			o.ui({ ready: false });
			// A visit that never opens the terminal keeps the status lines it had before the terminal.
			if (asked) o.status(`unavailable: ${why}`);
		},
		open,
		input(d, typed = false) {
			if (typed && ctrl && typeof d === "string" && d.length === 1) {
				d = ctrlOf(d);
				setCtrl(false);
			}
			send(d);
		},
		key(k) {
			if (k === "ctrl") return setCtrl(!ctrl);
			const seq = termKeySeq(k, { ctrl, appCursor: cur?.sink?.appCursor() ?? false });
			setCtrl(false);
			send(seq);
		},
		resize(cols, rows, xpixel, ypixel) {
			const s = cur;
			if (!s || s.state === "ended" || s.shape !== "pty") return;
			if (s.state === "open" && s.pty) s.pty.resize(cols, rows, xpixel, ypixel);
			else s.size = [cols, rows, xpixel, ypixel];
		},
		run(line) {
			const s = cur;
			if (!s || s.shape !== "line" || s.state !== "open" || s.ending || s.cmd || !s.stdin || !s.feed) return false;
			const id = `${s.nonce}.${++s.n}`;
			s.cmd = { id };
			s.feed.cmd(`${termPrompt(s.cwd)} ${line}`);
			o.ui({ running: true, lines: s.feed.lines });
			void s.stdin.write(lineCommand(id, line)).catch(() => {});
			return true;
		},
		stop() {
			const s = cur, c = s?.cmd;
			if (!s || !c || s.state !== "open" || !s.pid) return;
			const t = now();
			let sig: "INT" | "KILL";
			if (c.intAt === undefined) {
				c.intAt = t;
				sig = "INT";
			} else if (c.killAt === undefined) {
				if (t - c.intAt < STOP_KILL_MS) return;
				c.killAt = t;
				sig = "KILL";
			} else {
				// Its marker never came (output sent elsewhere, a process in a session of its own): the shell ends.
				if (t - c.killAt >= STOP_KILL_MS) void end("stop");
				return;
			}
			c.stops ??= new AbortController();
			const signal = AbortSignal.any([c.stops.signal, AbortSignal.timeout(STOP_EXEC_MS)]);
			void s.vm.exec(SH, ["-c", STOP_SH, "sh", String(s.pid), sig], { user: 0, signal }).catch(() => {});
		},
		end,
		layoutChanged(layout) {
			if (cur && cur.state !== "ended" && cur.shape !== termShapeFor(layout)) void end("layout");
		},
		machineEnded() {
			vm = env = null;
			o.ui({ ready: false });
			const s = cur;
			if (!s) return;
			if (s.state !== "ended") endOff(s);
			else if (s.run.end === "lost") setEnded(s, "off", termEndText({ kind: "off" }));
		},
		get runs() {
			return runs;
		},
	};

	/** Typed bytes into the pty: kept up to TYPED_MAX while it opens, sent once it runs. */
	function send(d: string | Uint8Array) {
		const s = cur;
		if (!s || s.shape !== "pty") return;
		if (s.state === "opening") {
			const n = typeof d === "string" ? utf8.encode(d).length : d.length;
			if (s.typedBytes + n > TYPED_MAX) return;
			s.typed.push(d);
			s.typedBytes += n;
		} else if (s.state === "open" && s.pty) void s.pty.write(d).catch(() => {});
	}
}
