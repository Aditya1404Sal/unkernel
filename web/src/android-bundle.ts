// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The bundle reader of the android page: from a zip's directory it decides which format a file is (by its content, never
// its extension), which parts the phone (64-bit ARM only) gets, and every refusal, in a visitor's own words. It reads no
// part itself except manifest.json; the install streams the parts. No zip path is used as a path in the phone: a part or
// game file is named by its last segment, after its pattern check.
import { sizeText } from "./wasmdroid-text.ts";
import { entryProblem, zipEntryText, type ZipEntry } from "./zip-read.ts";

export type BundleFormat = "apks" | "bundletool" | "xapk" | "apkm";
export type FileKind = "apk" | BundleFormat;
export interface BundlePart { readonly entry: ZipEntry; readonly file: string; readonly name: string }
export interface GameFile { readonly entry: ZipEntry; readonly name: string }
export interface BundlePlan {
	readonly format: BundleFormat;
	readonly parts: readonly BundlePart[];
	readonly left: readonly string[];
	readonly game: readonly GameFile[];
	readonly pkg: string | undefined;
	readonly partBytes: number;
	readonly gameBytes: number;
}

export class Refusal extends Error {}

export const PART_NAME = /^[A-Za-z0-9._-]{1,120}$/;
export const OBB_NAME = /^(main|patch)\.\d+\.[A-Za-z0-9._]+\.obb$/;
export const PACKAGE_NAME = /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$/;

export const REFUSE_AAB = "This is an .aab file, an upload format for app stores that phones cannot install. Get the app as an .apk, .apks, .xapk or .apkm file.";
export const REFUSE_UNKNOWN = "This is not an app file wasmdroid can read (.apk, .apks, .xapk or .apkm).";
export const REFUSE_CPU = "This app is built only for other phone CPUs: it has no part for 64-bit ARM (arm64-v8a).";
export const REFUSE_NO_BASE = "This bundle has no base APK, so it cannot install.";
export const REFUSE_VARIANTS = "This .apks holds the app for several Android versions, and wasmdroid cannot choose one. Make it for one device (bundletool's --connected-device or --device-spec).";
export const REFUSE_PART_NAME = "This bundle has a part whose file name wasmdroid does not accept.";
export const REFUSE_GAME_NAME = "This bundle's game data has a file name wasmdroid does not accept.";
export const REFUSE_NO_PACKAGE = "This bundle's manifest.json does not name its app, so its game data has no place to go.";
export const damaged = (why: string) => `This file is locked or damaged (${why}), so wasmdroid cannot read it.`;
export const gameNoRoom = (need: number, free: number) => `This app and its game data need ${sizeText(need)}, and the phone has ${sizeText(free)} free.`;

const MAX_MANIFEST = 1 << 20;
const MANIFEST_BAD = "its manifest.json cannot be read";
const PART_MISSING = "a part its manifest.json names is missing";

/** The format of a zip file from the names in its directory. */
export function kindOf(names: readonly string[]): FileKind {
	const has = (n: string) => names.includes(n);
	if (has("AndroidManifest.xml")) return "apk";
	if (has("BundleConfig.pb") || has("base/manifest/AndroidManifest.xml")) throw new Refusal(REFUSE_AAB);
	if (has("manifest.json")) return "xapk";
	if (has("toc.pb") && (has("universal.apk") || names.some((n) => n.startsWith("splits/")))) return "bundletool";
	if (has("base.apk")) return has("info.json") ? "apkm" : "apks";
	throw new Refusal(REFUSE_UNKNOWN);
}

const CPU = /(?:^|[.-])(arm64[_-]v8a|armeabi[_-]v7a|armeabi|x86[_-]64|x86|mips64|mips)(?=[.-]|$)/i;
/** The normalized CPU token of a split's file name (arm64_v8a, x86_64, ...), or null when it names none. */
export function cpuOf(file: string): string | null {
	const m = CPU.exec(file.replace(/\.apk$/i, ""));
	return m ? m[1]!.toLowerCase().replace(/-/g, "_") : null;
}

const last = (path: string) => path.slice(path.lastIndexOf("/") + 1);
const topApk = (n: string) => !n.includes("/") && n.endsWith(".apk");
const inDir = (dir: string) => (n: string) => n.startsWith(dir) && n.endsWith(".apk") && !n.slice(dir.length).includes("/");

interface Manifest { package_name?: unknown; split_apks?: unknown }

async function readManifest(file: Blob, entries: readonly ZipEntry[]): Promise<Manifest> {
	const m = entries.find((x) => x.name === "manifest.json");
	if (!m) throw new Refusal(damaged(MANIFEST_BAD));
	const bad = entryProblem(m);
	if (bad) throw new Refusal(damaged(bad));
	let json: unknown;
	try { json = JSON.parse(await zipEntryText(file, m, MAX_MANIFEST)); } catch { throw new Refusal(damaged(MANIFEST_BAD)); }
	if (typeof json !== "object" || json === null || Array.isArray(json)) throw new Refusal(damaged(MANIFEST_BAD));
	return json as Manifest;
}

/** The candidate part entries, base first, then in zip order (an .xapk with split_apks: in manifest order). */
function candidates(format: BundleFormat, entries: readonly ZipEntry[], manifest: Manifest | undefined): ZipEntry[] {
	const byName = (n: string) => entries.find((x) => x.name === n);
	const baseFirst = (list: ZipEntry[], base: ZipEntry | undefined) => {
		if (!base) throw new Refusal(REFUSE_NO_BASE);
		return [base, ...list.filter((x) => x !== base)];
	};
	if (format === "apks" || format === "apkm") {
		const list = entries.filter((x) => topApk(x.name));
		return baseFirst(list, byName("base.apk"));
	}
	if (format === "bundletool") {
		// bundletool's --mode=universal set: one installable APK.
		const universal = byName("universal.apk");
		if (universal && !byName("splits/base-master.apk")) return [universal];
		if (entries.some((x) => /^splits\/base-master_\d+\.apk$/.test(x.name))) throw new Refusal(REFUSE_VARIANTS);
		const list = entries.filter((x) => inDir("splits/")(x.name) || inDir("asset-slices/")(x.name));
		return baseFirst(list, byName("splits/base-master.apk"));
	}
	const splits = manifest!.split_apks;
	if (Array.isArray(splits) && splits.length > 0) {
		const list: ZipEntry[] = [];
		let base: ZipEntry | undefined;
		for (const s of splits) {
			const file = typeof s === "object" && s !== null ? (s as { file?: unknown }).file : undefined;
			const found = typeof file === "string" ? byName(file) : undefined;
			if (!found) throw new Refusal(damaged(PART_MISSING));
			if (!list.includes(found)) list.push(found);
			if ((s as { id?: unknown }).id === "base") base = found;
		}
		return baseFirst(list, base);
	}
	const list = entries.filter((x) => topApk(x.name));
	const pkg = manifest!.package_name;
	const base = (typeof pkg === "string" ? byName(`${pkg}.apk`) : undefined) ?? byName("base.apk") ?? (list.length === 1 ? list[0] : undefined);
	return baseFirst(list, base);
}

/** Which parts (and game data) of a bundle to install on a 64-bit ARM phone. Throws Refusal. */
export async function bundlePlan(file: Blob, entries: readonly ZipEntry[], format: BundleFormat): Promise<BundlePlan> {
	const manifest = format === "xapk" ? await readManifest(file, entries) : undefined;
	const all = candidates(format, entries, manifest);
	// The base (index 0) is never a CPU split, whatever its file name says (com.x86.game.apk).
	const withCpu = all.map((entry, i) => ({ entry, cpu: i === 0 ? null : cpuOf(last(entry.name)) }));
	if (withCpu.some((x) => x.cpu) && !withCpu.some((x) => x.cpu === "arm64_v8a")) throw new Refusal(REFUSE_CPU);
	const left = withCpu.filter((x) => x.cpu && x.cpu !== "arm64_v8a").map((x) => last(x.entry.name));
	const parts: BundlePart[] = withCpu.filter((x) => !x.cpu || x.cpu === "arm64_v8a").map((x, i) => {
		const name = `${i}-${last(x.entry.name)}`;
		return { entry: x.entry, file: last(x.entry.name), name };
	});
	for (const p of parts) {
		if (!PART_NAME.test(p.name)) throw new Refusal(REFUSE_PART_NAME);
		const problem = entryProblem(p.entry);
		if (problem) throw new Refusal(damaged(problem));
	}
	const named = manifest?.package_name;
	const pkg = typeof named === "string" && PACKAGE_NAME.test(named) ? named : undefined;
	const game: GameFile[] = format === "xapk" ? entries.filter((x) => x.name.startsWith("Android/obb/")).map((entry) => ({ entry, name: last(entry.name) })) : [];
	if (game.length > 0 && !pkg) throw new Refusal(REFUSE_NO_PACKAGE);
	for (const g of game) {
		// Only Android/obb/<package_name>/<file>, each name once: the folder in the zip is not the phone's.
		if (g.entry.name !== `Android/obb/${pkg}/${g.name}` || !OBB_NAME.test(g.name) || game.some((o) => o !== g && o.name === g.name)) throw new Refusal(REFUSE_GAME_NAME);
		const problem = entryProblem(g.entry);
		if (problem) throw new Refusal(damaged(problem));
	}
	const sum = (l: readonly { entry: ZipEntry }[]) => l.reduce((a, x) => a + x.entry.size, 0);
	return { format, parts, left, game, pkg, partBytes: sum(parts), gameBytes: sum(game) };
}
