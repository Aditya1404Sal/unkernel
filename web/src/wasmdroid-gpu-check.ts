// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// wasmdroid.dev's GPU check: starts the page's GL renderer in snapshot mode on a throwaway WebGL2 context and asks
// whether this device's capsets cover the ones the snapshots were saved with (gpu.json: checkGpu), or a saved
// phone's (its manifest's gpuSaved: checkGpuAgainst). And the GPU facts a saved phone's manifest names
// (phoneGpuFacts): gpu.json's (readSavedGpu, kept from the visit's check: keptRead), or a fresh boot's renderer's
// (savedGpuOf).

import type { GpuInit } from "../../js/core/gl-gpu.ts";
import { VERSIONS, type AndroidVersion } from "./android-versions.ts";
import { capsetDiffs, coversOutcome, parseSavedGpu, type GpuCheck, type SavedGpu } from "./wasmdroid-report.ts";

/** Where the site publishes the GPU facts version `v`'s sets were saved with (its gpu.json). */
export const savedGpuUrl = (v: AndroidVersion): string => VERSIONS[v].gpu;

type Gpu = {
	PROFILE_WEBGL2_V1: number;
	setProfile(id: number): number;
	buildId(): string;
	capset(id: number): { data?: Uint8Array } | null;
	covers(id: number, saved: Uint8Array): number;
};
type Virgl = { gpu: Gpu; init(gl: WebGL2RenderingContext): void };
type CreateVirgl = (opts: { print: (s: string) => void; printErr: (s: string) => void }) => Promise<{ virgl: Virgl }>;

function unhex(s: string): Uint8Array {
	return Uint8Array.from(s.match(/../g) ?? [], (h) => parseInt(h, 16));
}

/** Bytes as gpu.json holds them: lowercase hex, two digits a byte (unhex's inverse; check.mjs --dump-capsets writes the same). */
const hexOf = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

/**
 * The GPU facts of a session's renderer (GpuRenderer.init: the capsets its guest got, in a snapshot session capset
 * profile 1's, and the module's build id) in gpu.json's shape, or null without capset 1 or 2 or a build id.
 */
export function savedGpuOf(init: Pick<GpuInit, "capsets" | "buildId">): SavedGpu | null {
	const c1 = init.capsets.find((c) => c.id === 1)?.data, c2 = init.capsets.find((c) => c.id === 2)?.data;
	if (!c1 || !c2 || !init.buildId) return null;
	return { build: init.buildId, profile: 1, capset1: hexOf(c1), capset2: hexOf(c2) };
}

/**
 * The GPU facts a phone's guest saw, which its saves name: a continued save's own (`continued`); after a set's restore
 * the set's gpu.json (`set`: the guest kept the capsets it was saved with); after a fresh boot this session's renderer's
 * (`boot`). Null when the source has none.
 */
export async function phoneGpuFacts(o: { continued: SavedGpu | null; restored: boolean; set: () => Promise<SavedGpu | null>; boot: () => Promise<SavedGpu | null> }): Promise<SavedGpu | null> {
	if (o.continued) return o.continued;
	return o.restored ? o.set() : o.boot();
}

/**
 * `read` once, its answer kept while it gives facts, so that a later need (a save after the visit's GPU check) asks
 * nothing of the network; an answer of none (null) or a failure is read again at the next call.
 */
export function keptRead<T>(read: () => Promise<T | null>): () => Promise<T | null> {
	let kept: Promise<T | null> | null = null;
	return () => (kept ??= read().then((v) => {
		if (v === null) kept = null;
		return v;
	}, (e: unknown) => {
		kept = null;
		throw e;
	}));
}

/** The GPU facts a version's sets were saved with (its gpu.json, savedGpuUrl), or null when it is missing or unreadable. */
export async function readSavedGpu(savedUrl: string): Promise<SavedGpu | null> {
	try {
		const res = await fetch(savedUrl, { signal: AbortSignal.timeout(10000) });
		return res.ok ? parseSavedGpu(await res.json()) : null;
	} catch {
		return null;
	}
}

/** The check's result, or null when gpu.json is missing or unreadable (the visit then goes on without a check). */
export async function checkGpu(moduleUrl: URL, savedUrl: string): Promise<GpuCheck | null> {
	const saved = await readSavedGpu(savedUrl);
	return saved ? checkGpuAgainst(moduleUrl, saved) : null;
}

/** Whether this device's capsets cover `saved` (the GPU facts a snapshot was saved with), on the renderer at `moduleUrl`. */
export async function checkGpuAgainst(moduleUrl: URL, saved: SavedGpu): Promise<GpuCheck | null> {
	const gl = document.createElement("canvas").getContext("webgl2", { antialias: false, depth: false, stencil: false });
	if (!gl) return { renderer: "", error: "no WebGL2" };
	let renderer = "";
	try {
		const dbg = gl.getExtension("WEBGL_debug_renderer_info");
		renderer = String(gl.getParameter(dbg ? dbg.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
		const logs: string[] = [];
		const { default: createVirgl } = (await import(/* @vite-ignore */ moduleUrl.href)) as { default: CreateVirgl };
		const v = (await createVirgl({ print: (s) => logs.push(s), printErr: (s) => logs.push(s) })).virgl;
		const g = v.gpu;
		const build = g.buildId();
		const sp = g.setProfile(g.PROFILE_WEBGL2_V1);
		if (sp) throw new Error(`the renderer refused the snapshot profile (${sp})`);
		v.init(gl);
		const here1 = g.capset(1)?.data;
		const here2 = g.capset(2)?.data;
		if (!here1 || !here2) throw new Error("the renderer gave no capsets");
		const saved1 = unhex(saved.capset1);
		const saved2 = unhex(saved.capset2);
		const c1 = coversOutcome(1, g.covers(1, saved1));
		const c2 = coversOutcome(2, g.covers(2, saved2));
		const bad = [c1, c2].find((c) => "error" in c);
		if (bad && "error" in bad) return { renderer, build, error: bad.error };
		const covers = { 1: "covered" in c1 && c1.covered, 2: "covered" in c2 && c2.covered };
		const diffs = [
			...(covers[1] ? [] : capsetDiffs(1, saved1, here1)),
			...(covers[2] ? [] : capsetDiffs(2, saved2, here2)),
		];
		return { renderer, build, covers, ...(diffs.length ? { diffs } : {}) };
	} catch (e) {
		const text = e instanceof Error ? e.message : String(e);
		return { renderer, error: text.split("\n")[0] || "failed" };
	} finally {
		gl.getExtension("WEBGL_lose_context")?.loseContext();
	}
}
