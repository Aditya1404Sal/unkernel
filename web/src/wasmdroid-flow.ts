// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The download of a wasmdroid visit, without a DOM: the items not yet in the store come in, a few at a time, and
// their bytes add up to one progress. An answer that is not what a file is (the daily limit, an error) stops the
// whole download as a Refused that says which.

import type { Answer } from "./wasmdroid-visit.ts";
import type { Store, StoreItem } from "./wasmdroid-store.ts";

/** Why a download stopped: `kind` is "resting" (the daily limit), "forbidden" (the cookie), "network" or "failed". */
export class Refused extends Error {
	readonly kind: Exclude<Answer, "ok">;
	constructor(kind: Refused["kind"], message: string, cause?: unknown) {
		super(message, cause === undefined ? undefined : { cause });
		this.name = "Refused";
		this.kind = kind;
	}
}

/** How many files download at the same time. */
export const PARALLEL = 3;

/**
 * Puts every item of `items` that `store` lacks into it, at most PARALLEL at a time. `get` asks for an item (its
 * range, if any), `judge` reads the answer, `progress` is told the bytes held so far (what is stored counts at once).
 * A range item must answer 206. The first failure stops the others (an abort of their requests and writes) and is the one thrown; `signal` ends it all.
 */
export async function downloadItems(
	items: readonly StoreItem[], store: Store, get: (item: StoreItem, signal: AbortSignal) => Promise<Response>,
	judge: (r: Response, item: StoreItem) => Answer, progress: (got: number) => void, signal: AbortSignal,
): Promise<void> {
	const stop = new AbortController();
	const end = () => stop.abort(signal.reason);
	if (signal.aborted) end();
	signal.addEventListener("abort", end, { once: true });
	let got = 0;
	const add = (n: number) => progress((got += n));
	const todo: StoreItem[] = [];
	for (const it of items) {
		if (await store.has(it)) got += it.bytes;
		else todo.push(it);
	}
	progress(got);
	let failure: unknown;
	const next = [...todo];
	const one = async (it: StoreItem) => {
		let r: Response;
		try {
			r = await get(it, stop.signal);
		} catch (e) {
			if (stop.signal.aborted) throw e;
			throw new Refused("network", `${it.key}: ${(e as Error)?.message ?? e}`, e);
		}
		const kind = judge(r, it);
		// A range asked for must come as a 206: a server that ignores Range sends the whole file.
		const whole = kind === "ok" && it.range !== undefined && r.status !== 206;
		if (kind !== "ok" || whole) {
			await r.body?.cancel().catch(() => {});
			throw new Refused(kind === "ok" ? "failed" : kind, `${it.key}: HTTP ${r.status}${whole ? " (the server ignored the range)" : ""}`);
		}
		let mine = 0;
		try {
			await store.put(it, r.body!, (n) => (mine += n, add(n)), stop.signal);
		} catch (e) {
			got -= mine;
			throw e;
		}
	};
	const lane = async () => {
		for (let it = next.shift(); it && !failure; it = next.shift()) {
			try {
				await one(it);
			} catch (e) {
				failure ??= e;
				stop.abort(e);
			}
		}
	};
	try {
		await Promise.all(Array.from({ length: Math.min(PARALLEL, todo.length) }, lane));
	} finally {
		signal.removeEventListener("abort", end);
	}
	if (failure !== undefined) throw signal.aborted ? signal.reason : failure;
}

const TURNSTILE_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
/** The human check's width in its normal size; its compact one is 150 px. */
export const TURNSTILE_NORMAL_W = 300;
/** The check's size for `room` px: normal where it fits, else compact (a narrow phone's screen clips it). */
export const turnstileSize = (room: number): "normal" | "compact" => (room >= TURNSTILE_NORMAL_W ? "normal" : "compact");

interface TurnstileApi {
	render(box: HTMLElement, o: Record<string, unknown>): string;
	reset(id: string): void;
}

let loading: Promise<TurnstileApi> | undefined;
/** Cloudflare's Turnstile script, loaded once; rejects when it cannot load (an ad blocker, a VPN). */
function loadTurnstile(): Promise<TurnstileApi> {
	return loading ??= new Promise<TurnstileApi>((resolve, reject) => {
		const api = () => (globalThis as { turnstile?: TurnstileApi }).turnstile;
		if (api()) return resolve(api()!);
		const el = document.createElement("script");
		el.src = TURNSTILE_SRC;
		el.async = true;
		el.onload = () => (api() ? resolve(api()!) : reject(new Error("the human check's script loaded without its API")));
		el.onerror = () => reject(new Error("the human check's script could not load"));
		document.head.append(el);
	}).catch((e: unknown) => {
		loading = undefined;
		throw e;
	});
}

/**
 * The human check in `box` (managed mode: it shows itself only when Cloudflare asks for a click), compact where the
 * room of the box's parent is under its normal width; `onAsk` says when it starts (true) and stops (false) asking the
 * person. token() gives a
 * fresh token each call (the widget is reset for the next), and rejects when the check fails or the script is blocked.
 */
export function captchaIn(box: HTMLElement, siteKey: string, onAsk?: (asks: boolean) => void): { token(): Promise<string> } {
	let widget: { api: TurnstileApi; id: string } | undefined;
	let waiting: { resolve(t: string): void; reject(e: Error): void } | undefined;
	let queue: Promise<unknown> = Promise.resolve();
	const once = async (): Promise<string> => {
		const api = await loadTurnstile();
		return new Promise<string>((resolve, reject) => {
			waiting = { resolve, reject };
			if (widget) return api.reset(widget.id);
			const id = api.render(box, {
				sitekey: siteKey, appearance: "interaction-only", theme: "auto",
				size: turnstileSize(box.parentElement?.clientWidth ?? TURNSTILE_NORMAL_W),
				callback: (t: string) => (onAsk?.(false), waiting?.resolve(t)),
				"error-callback": (c: unknown) => (onAsk?.(false), waiting?.reject(new Error(`the human check failed (${String(c)})`)), true),
				"timeout-callback": () => (onAsk?.(false), waiting?.reject(new Error("the human check timed out"))),
				"before-interactive-callback": () => onAsk?.(true),
				"after-interactive-callback": () => onAsk?.(false),
			});
			widget = { api, id };
		});
	};
	return {
		// One at a time: a second ask waits for the first.
		token() {
			const run = queue.then(once, once);
			queue = run.catch(() => {});
			return run;
		},
	};
}
