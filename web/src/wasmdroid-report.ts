// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// wasmdroid.dev's failure report: the text a visitor mails us, the mail links, the GPU capset word diff and the
// "start never finished" mark check, without a DOM.

/** The GPU facts saved with the phone (gpu.json); capsets are hex strings. */
export type SavedGpu = { build: string; profile: number; capset1: string; capset2: string };

const HEX = /^(?:[0-9a-f]{2})+$/;

/** gpu.json as parsed, or null unless it has all four keys with the right types (a 404 page or bad JSON gives null). */
export function parseSavedGpu(json: unknown): SavedGpu | null {
	if (typeof json !== "object" || json === null) return null;
	const o = json as Record<string, unknown>;
	if (typeof o.build !== "string" || typeof o.profile !== "number") return null;
	if (typeof o.capset1 !== "string" || !HEX.test(o.capset1)) return null;
	if (typeof o.capset2 !== "string" || !HEX.test(o.capset2)) return null;
	return { build: o.build, profile: o.profile, capset1: o.capset1, capset2: o.capset2 };
}

/** What the GPU check found on this device. */
export type GpuCheck = { renderer: string; build?: string; covers?: { 1: boolean; 2: boolean }; diffs?: string[]; error?: string };

/** Brave: `nav.brave` exists, or its Shields give the WebGL renderer string "Brave". */
export function isBrave(nav: { brave?: unknown }, renderer: string | undefined): boolean {
	return nav.brave !== undefined || renderer === "Brave";
}

/** False only when the check ran and a saved capset is not covered. */
export function gpuOk(c: GpuCheck | null): boolean {
	if (!c || c.error !== undefined || !c.covers) return true;
	return c.covers[1] && c.covers[2];
}

/** What covers()'s return means: 1 covered, 0 not covered, a negative errno is an error text (not a verdict). */
export function coversOutcome(id: 1 | 2, n: number): { covered: boolean } | { error: string } {
	if (n < 0) return { error: `covers(${id}) failed: ${n}` };
	return { covered: n === 1 };
}

function word(b: Uint8Array, i: number): number {
	if (i * 4 + 4 > b.length) return 0;
	return new DataView(b.buffer, b.byteOffset, b.byteLength).getUint32(i * 4, true);
}

/** One entry per differing little-endian 32-bit word, at most `max`; words past the end of `here` count as 0. */
export function capsetDiffs(id: 1 | 2, saved: Uint8Array, here: Uint8Array, max = 12): string[] {
	const out: string[] = [];
	for (let i = 0; i < Math.ceil(saved.length / 4) && out.length < max; i++) {
		const s = word(saved, i);
		const h = word(here, i);
		if (s !== h) out.push(`${id}:${i} 0x${s.toString(16)}->0x${h.toString(16)}`);
	}
	return out;
}

export type ReportFacts = {
	what: string;
	page: string;
	secure?: boolean;
	isolated?: boolean;
	framed?: boolean;
	/** `pageHeaders`' answer: the page's COOP and COEP headers, or why they are unknown. */
	headers?: string;
	kernel?: string;
	renderer?: string;
	set?: string;
	/** Whose relay the phone's internet goes through (wasmdroid-relay.ts relayReport), never its address. */
	relay?: string;
	gpu?: GpuCheck | null;
	ua: string;
	cores?: number;
	memory?: number;
	screen: string;
	cpus?: number;
	time: string;
};

const MAX_BODY = 1800;

/** The first `n` characters of `s`, never ending inside a surrogate pair. */
function head(s: string, n: number): string {
	const t = s.slice(0, n);
	const last = t.charCodeAt(t.length - 1);
	return t.length < s.length && last >= 0xd800 && last <= 0xdbff ? t.slice(0, -1) : t;
}
/** `s` cut to `n` characters with a `…`. */
function clip(s: string, n: number): string {
	return s.length <= n ? s : head(s, n - 1) + "…";
}

/** The report as `key: value` lines, cut to 1,800 characters. */
export function reportText(f: ReportFacts): string {
	const lines: [string, string | undefined][] = [
		["what", clip(f.what, 600)],
		["page", clip(f.page, 200)],
		["secure", f.secure?.toString()],
		["isolated", f.isolated?.toString()],
		["framed", f.framed?.toString()],
		["headers", f.headers === undefined ? undefined : clip(f.headers, 200)],
		["kernel", f.kernel],
		["renderer", f.renderer],
		["set", f.set],
		["relay", f.relay],
		["gpu", f.gpu ? (f.gpu.error !== undefined ? `${f.gpu.renderer}; check failed: ${f.gpu.error}` : `${f.gpu.renderer}; covers 1 ${f.gpu.covers?.[1]} 2 ${f.gpu.covers?.[2]}${f.gpu.diffs?.length ? `; ${f.gpu.diffs.join(", ")}` : ""}`) : undefined],
		["browser", f.ua],
		["cores", f.cores?.toString()],
		["memory", f.memory?.toString()],
		["screen", f.screen],
		["cpus", f.cpus?.toString()],
		["time", f.time],
	];
	const text = lines.filter(([, v]) => v !== undefined).map(([k, v]) => `${k}: ${v}`).join("\n");
	return clip(text, MAX_BODY);
}

/** True when the page sits in a frame (its top window is not itself). */
export function inFrame(w: { self: unknown; top: unknown }): boolean {
	return w.top !== w.self;
}

/** The page's COOP and COEP headers, from one HEAD of its URL; resolves within `ms` whatever `get` does and never rejects. */
export function pageHeaders(get: (url: string, init: RequestInit) => Promise<Response>, url: string, ms = 3000): Promise<string> {
	return new Promise<string>((resolve) => {
		const ac = new AbortController();
		const timer = setTimeout(() => {
			ac.abort();
			resolve(`unknown (no answer in ${ms} ms)`);
		}, ms);
		const done = (v: string) => {
			clearTimeout(timer);
			resolve(v);
		};
		const why = (e: unknown) => `unknown (${e instanceof Error ? e.message : String(e)})`;
		try {
			get(url, { method: "HEAD", cache: "no-store", credentials: "same-origin", signal: ac.signal }).then(
				(r) => {
					try {
						const h = (n: string) => r.headers.get(n) || "none";
						done(`coop ${h("Cross-Origin-Opener-Policy")}, coep ${h("Cross-Origin-Embedder-Policy")}${r.status >= 200 && r.status < 300 ? "" : ` (HTTP ${r.status})`}`);
					} catch (e) {
						done(why(e));
					}
				},
				(e) => done(why(e)),
			);
		} catch (e) {
			done(why(e));
		}
	});
}

/** `ask` once per visit while it gives a real answer; an `unknown (...)` is asked again at the next call. */
export function memoHeaders(ask: () => Promise<string>): () => Promise<string> {
	let seen: Promise<string> | undefined;
	return () => {
		if (seen) return seen;
		const p = ask();
		seen = p;
		void p.then((v) => {
			if (v.startsWith("unknown") && seen === p) seen = undefined;
		});
		return p;
	};
}

/** A mailto link and a Gmail compose link to `to` with the report filled in; the page sends nothing itself. */
export function reportLinks(f: ReportFacts, to: string): { mailto: string; gmail: string } {
	const su = encodeURIComponent("wasmdroid report: " + head(f.what, 60));
	const body = encodeURIComponent(reportText(f));
	return {
		mailto: `mailto:${to}?subject=${su}&body=${body}`,
		gmail: `https://mail.google.com/mail/?view=cm&fs=1&to=${to}&su=${su}&body=${body}`,
	};
}

/** The localStorage key set while Android starts and cleared once it has: /v10/'s; each tab's is startMarkOf(n). */
export const START_MARK = "wasmdroid.starting";
/** Tab `n`'s start mark (its phone number), so one tab's reload or delete never clears another's. */
export const startMarkOf = (n: number) => `${START_MARK}:${n}`;
/** `phone`: the id of the saved phone the tab starts. */
export type StartMark = { time: number; stage: string; phone?: string };

/** The mark of a start that never finished, if it is under 24 hours old; null for anything else. */
export function staleStart(raw: string | null, now: number): StartMark | null {
	if (raw === null) return null;
	let m: unknown;
	try {
		m = JSON.parse(raw);
	} catch {
		return null;
	}
	if (typeof m !== "object" || m === null) return null;
	const { time, stage, phone } = m as Record<string, unknown>;
	if (typeof time !== "number" || !Number.isFinite(time) || typeof stage !== "string") return null;
	const age = now - time;
	return age >= 0 && age < 24 * 3600e3 ? { time, stage, ...(typeof phone === "string" ? { phone } : {}) } : null;
}
