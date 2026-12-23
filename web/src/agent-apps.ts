// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The agent's app tools: install, launch, stop, list, open a link, logs and crashes. Every guest command is an
// argument list; consent is the session's, and a wait sleeps on the session's clock.
import type { KernelHandle } from "../../js/core/instance.ts";
import type { AgentClock } from "./agent-clock.ts";
import { AgentError } from "./agent-error.ts";
import type { UiHelper } from "./agent-helper.ts";
import type { ApkRun } from "./android-apk.ts";
import type { DebugApi } from "./android-debug.ts";
import type { CrashKind } from "./android-ui.ts";

export const PACKAGE = /^[A-Za-z]\w*(\.[A-Za-z]\w*)+$/;
export const URL_MAX = 2000, LOG_LINES_CALL = 500, CRASH_CHARS_CALL = 8000;
/** A logs or crashes answer is at most this many bytes of JSON; the oldest rows go first. */
export const ANSWER_MAX = 192 * 1024;
const EXEC_MS = 60_000;
const BAD_SCHEME = new Set(["javascript", "intent", "android-app", "file", "content", "data"]);

export interface AgentApps {
	list(user: boolean, s: AbortSignal): Promise<{ apps: { package: string; label: string; version: string }[] }>;
	launch(o: { package?: string; label?: string }, s: AbortSignal): Promise<{ package: string; activity: string; ms: number }>;
	stop(pkg: string, s: AbortSignal): Promise<{ stopped: true }>;
	openUrl(url: string, s: AbortSignal): Promise<{ opened: true }>;
	install(file: File, s: AbortSignal): Promise<{ package: string; label: string; version: string }>;
	logs(o: { package?: string; since?: string; max?: number; filter?: string }, s: AbortSignal): Promise<{ lines: string[]; cursor: string; dropped?: number }>;
	crashes(since?: string): { rows: { time: string; package: string; kind: CrashKind; head: string; text: string }[]; cursor: string; dropped?: number };
}

const bad = (text: string) => new AgentError("bad_target", text);

/** `url` when an app may open it: http, https or an app's own scheme, no control character, no space. */
export function checkUrl(url: string): string {
	if (!url || url.length > URL_MAX) throw bad(`the link is 1 to ${URL_MAX} characters`);
	if (/[\x00-\x20\x7f-\x9f]/.test(url)) throw bad("the link has a space or a control character");
	const scheme = /^([A-Za-z][A-Za-z0-9+.-]*):/.exec(url)?.[1]?.toLowerCase();
	if (!scheme) throw bad("the link starts with a scheme such as https:");
	if (BAD_SCHEME.has(scheme)) throw bad(`${scheme}: links are not opened`);
	return url;
}

function checkPackage(pkg: string): string {
	if (pkg.length > 255 || !PACKAGE.test(pkg)) throw bad("a package name looks like com.example.app");
	return pkg;
}

/** `text` cut to `max` UTF-16 units, never inside a surrogate pair. */
function cut(text: string, max: number): string {
	if (text.length <= max) return text;
	const c = text.charCodeAt(max - 1);
	return text.slice(0, c >= 0xd800 && c <= 0xdbff ? max - 1 : max);
}

const bytes = (v: unknown) => new TextEncoder().encode(JSON.stringify(v)).length;

/** The newest of `items` that fit ANSWER_MAX with `rest`; how many of the oldest went. */
function fit<T>(items: T[], rest: Record<string, unknown>): { items: T[]; dropped: number } {
	let total = bytes({ ...rest, rows: [] }) + 32;
	const sizes = items.map((x) => bytes(x) + 1);
	for (const n of sizes) total += n;
	let from = 0;
	while (total > ANSWER_MAX && from < items.length) total -= sizes[from++]!;
	return { items: items.slice(from), dropped: from };
}

const STAMP = /^(\d\d-\d\d \d\d:\d\d:\d\d\.\d+)\s/;
const CURSOR = /^(\d\d-\d\d \d\d:\d\d:\d\d\.\d+)\|(\d+)$/;

export function agentApps(o: {
	vm: () => KernelHandle;
	helper: UiHelper;
	apk: { installFile(f: File, o: { signal: AbortSignal }): Promise<ApkRun>; launchActivity(v: KernelHandle, pkg: string, o?: { signal?: AbortSignal }): Promise<{ activity: string; ms: number }> };
	debug: DebugApi;
	clock: AgentClock;
}): AgentApps {
	/** `s` and a limit that sleeps on the session's clock. */
	function limited(s: AbortSignal, ms: number): { signal: AbortSignal; done(): void } {
		const stop = new AbortController();
		const limit = new AbortController();
		o.clock.sleep(ms, stop.signal).then(() => limit.abort(new AgentError("timeout", "the phone did not answer in time")), () => {});
		return { signal: AbortSignal.any([s, limit.signal]), done: () => stop.abort() };
	}
	async function guest(args: string[], s: AbortSignal) {
		const lim = limited(s, EXEC_MS);
		try {
			return await o.vm().exec("cmd", args, { signal: lim.signal });
		} catch (e) {
			throw lim.signal.reason instanceof AgentError ? lim.signal.reason : e;
		} finally {
			lim.done();
		}
	}
	const text = (x: { stdout: string; stderr: string; exitCode: number | null }) => `${x.stdout}${x.stderr}`.trim().split("\n")[0]!.slice(0, 300);

	async function list(user: boolean, s: AbortSignal) {
		return { apps: (await o.helper.apps(user, s)).map((a) => ({ package: a.package, label: a.label, version: a.version })) };
	}

	return {
		list,
		async launch({ package: pkg, label }, s) {
			let name = pkg;
			if (name) checkPackage(name);
			else if (label) {
				const same = (await o.helper.apps(true, s)).filter((a) => a.label.trim().toLowerCase() === label.trim().toLowerCase());
				if (!same.length) throw new AgentError("not_found", `no app is labelled ${JSON.stringify(label)}; list_apps shows the labels`);
				if (same.length > 1) throw new AgentError("ambiguous", `${same.length} apps are labelled ${JSON.stringify(label)}: ask for one by its package`, { matches: same.map((a) => a.package) });
				name = same[0]!.package;
			} else throw bad("launch_app takes a package or a label");
			const lim = limited(s, EXEC_MS);
			try {
				const r = await o.apk.launchActivity(o.vm(), name, { signal: lim.signal });
				return { package: name, activity: r.activity, ms: r.ms };
			} catch (e) {
				if (e instanceof AgentError) throw e;
				if (lim.signal.reason instanceof AgentError) throw lim.signal.reason;
				if (s.aborted) throw s.reason;
				throw new AgentError("not_found", `${name} did not start: ${(e as Error).message.replace(/^installed \S+, but /, "")}`);
			} finally {
				lim.done();
			}
		},
		async stop(pkg, s) {
			checkPackage(pkg);
			const x = await guest(["activity", "force-stop", pkg], s);
			if (x.exitCode !== 0) throw bad(`${pkg} could not be stopped: ${text(x)}`);
			return { stopped: true };
		},
		async openUrl(url, s) {
			checkUrl(url);
			const x = await guest(["activity", "start-activity", "-a", "android.intent.action.VIEW", "-d", url], s);
			if (x.exitCode !== 0 || /^Error|Warning: Activity not started/m.test(`${x.stdout}${x.stderr}`)) throw bad(`no app opens that link: ${text(x)}`);
			return { opened: true };
		},
		async install(file, s) {
			s.throwIfAborted();
			const r = await o.apk.installFile(file, { signal: s });
			s.throwIfAborted();
			const why = (r.message ?? "").replace(/^failed after [\d.]+ s: /, "").replace(/^.*?: refused, /, "");
			if (r.result === "refused" && r.busy) throw new AgentError("phone_busy", why);
			if ((r.result !== "opened" && r.result !== "no-icon") || !r.pkg) throw new AgentError("install_failed", why || "the install did not finish");
			const pkg = r.pkg;
			let found: { label: string; version: string } | undefined;
			try {
				found = (await o.helper.apps(false, s)).find((a) => a.package === pkg);
			} catch {
				// the install worked; the label is a courtesy
			}
			return { package: pkg, label: found?.label ?? pkg, version: found?.version ?? "" };
		},
		async logs({ package: pkg, since, max, filter }, s) {
			if (pkg) checkPackage(pkg);
			const all = await o.debug.appLog(pkg, s);
			if (!all) throw bad(pkg ? `${pkg} is not an app on this phone` : "no app is under test yet: name a package");
			const stamped = all.filter((l) => STAMP.test(l));
			const at = (l: string) => STAMP.exec(l)![1]!;
			let from = 0;
			if (since) {
				const m = CURSOR.exec(since);
				if (!m) throw bad("since is the cursor of the last answer");
				const [, stamp, n] = m, skip = Number(n);
				let seen = 0;
				while (from < stamped.length && (at(stamped[from]!) < stamp! || (at(stamped[from]!) === stamp && seen++ < skip))) from++;
			}
			const fresh = stamped.slice(from);
			const last = stamped.at(-1);
			const cursor = last ? `${at(last)}|${stamped.filter((l) => at(l) === at(last)).length}` : (since ?? "");
			let lines = (filter ? fresh.filter((l) => l.includes(filter)) : fresh).slice(-(max ?? LOG_LINES_CALL));
			const small = fit(lines, { lines: [], cursor });
			lines = small.items;
			return { lines, cursor, ...(small.dropped ? { dropped: small.dropped } : {}) };
		},
		crashes(since) {
			let after = 0;
			if (since !== undefined && since !== "") {
				if (!/^\d{1,15}$/.test(since)) throw bad("since is the cursor of the last answer");
				after = Number(since);
			}
			const all = o.debug.crashRows(), fresh = all.filter((r) => r.id > after);
			const cursor = String(fresh.reduce((n, r) => Math.max(n, r.id), after));
			const rows = fresh.map((r) => ({ time: new Date(r.at).toISOString(), package: r.pkg, kind: r.kind, head: r.head, text: cut(r.text, CRASH_CHARS_CALL) }));
			const small = fit(rows, { rows: [], cursor });
			return { rows: small.items, cursor, ...(small.dropped ? { dropped: small.dropped } : {}) };
		},
	};
}
