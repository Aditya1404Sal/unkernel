// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The saved-phones drawer's rows (PhonesDrawer.tsx): every saved phone of the served versions, by version (17, 16, 15),
// newest first, with when it was saved, its setup at that save (setupOf, which android.ts writes beside the save), its
// apps, its size and where it runs (runsOf: from the phones' locks); what its Open does (openTarget, openTip); the drawer
// opened again by Open's reload, with its toast (drawerAtNext); and a rename, which only the tab that holds a phone's
// lock writes (renamePhone, askRename over PHONES_CHANNEL).

import { LANGUAGES, SCREENS, ZONES } from "./android-device.ts";
import { variantOf } from "./android-manifest.ts";
import type { AndroidUi, AppRef, DeviceUi, ScreenPick } from "./android-ui.ts";
import { ANDROID_VERSIONS, type AndroidVersion } from "./android-versions.ts";
import { phonesMessage, whileFree, type PhonesMessage } from "./phone-locks.ts";
import { isSaved, isUnreadable } from "./saved-phone.ts";
import { LEGACY, phoneLock, readInfo, writeInfo, type PhoneEntry, type PhoneKey, type PhoneSetup } from "./saved-phones.ts";
import {
	OPEN_GONE_TIP, OPEN_LEGACY_TIP, OPEN_THIS_TIP, OPEN_UNREADABLE_TIP, RENAME_NO_ANSWER, RUNS_OLDER_PAGE, SAVED_AGO_WORDS, SCREEN_NAMES, SETUP_BEFORE_V11, SETUP_NOT_KNOWN, ZONE_LABELS, appsText, clock, cpusText, memoryText,
	phoneUnreadable, phonesSum, timeAgo,
} from "./wasmdroid-text.ts";
import type { Res, Variant } from "./wasmdroid-visit.ts";

/**
 * A row: the phone, its name, when it was saved (ISO) and its size (null: not known), its setup's and apps' lines,
 * where it runs, why this page cannot read it (else null), which page runs it (this one, another kept release's at
 * `href`, or none) and whether its setup is known.
 */
export interface DrawerRow {
	key: PhoneKey; name: string; made: string | null; bytes: number | null; setup: string; apps: string | null; run: "this" | "other" | ""; unreadable: string | null;
	release: "this" | "other" | "gone"; href: string | null; known: boolean;
	/** "agent": a phone an AI opened. */
	by?: "agent";
	/** A lite phone (its setup's or, before a first save, its manifest's kind). */
	lite?: boolean;
}
export type DrawerGroup = { v: AndroidVersion; rows: DrawerRow[] };

export const sameKey = (a: PhoneKey | null, b: PhoneKey | null): boolean => !!a && !!b && a.v === b.v && a.id === b.id;

/** When a listed phone was saved (ms), -Infinity when not known. */
const madeMs = (e: PhoneEntry): number => {
	const t = Date.parse((isSaved(e.saved) ? e.saved.manifest.made : e.saved.made) ?? "");
	return Number.isNaN(t) ? -Infinity : t;
};

/** The rows by version, 17 first, each newest first; a version without phones is left out. `release`: which page runs a readable phone (default this one). */
export function drawerGroups(entries: readonly PhoneEntry[], runs: (k: PhoneKey) => DrawerRow["run"], release: (e: PhoneEntry) => Pick<DrawerRow, "release" | "href"> = () => ({ release: "this", href: null })): DrawerGroup[] {
	const rowOf = (e: PhoneEntry): DrawerRow => {
		const s = e.saved, setup = e.info.setup;
		return {
			key: e.key, name: e.info.name,
			made: isSaved(s) ? s.manifest.made : s.made ?? null,
			bytes: isSaved(s) ? s.manifest.bytes : s.bytes ?? null,
			setup: setupLine(setup, e.key.v, e.key.id === LEGACY, isSaved(s) && e.key.id !== LEGACY ? s.manifest : undefined), apps: appsLine(setup), run: runs(e.key),
			unreadable: isUnreadable(s) ? phoneUnreadable(s.release ?? null) : null,
			...(isSaved(s) ? release(e) : { release: "gone", href: null }), known: setup !== null,
			...(e.info.by === "agent" ? { by: "agent" as const } : {}),
			...((setup ? setup.variant : isSaved(s) ? variantOf(s.manifest) : "full") === "lite" ? { lite: true } : {}),
		};
	};
	return [...ANDROID_VERSIONS].reverse()
		.map((v) => ({ v, rows: entries.filter((e) => e.key.v === v).sort((a, b) => madeMs(b) - madeMs(a)).map(rowOf) }))
		.filter((g) => g.rows.length > 0);
}

/** The totals line: how many phones and their size. */
export const drawerSum = (phones: number, bytes: number): string => phonesSum(phones, bytes);

/** A row's "Saved just now", "Saved 2 minutes ago", else "Saved " and savedWhen's words without "on ". */
export function rowSaved(made: Date, now: Date, tz?: string): string {
	return `Saved ${timeAgo(made, now, SAVED_AGO_WORDS, tz).replace(/^on /, "")}`;
}

/** "Thursday 17 December 2026, 16:52" in `tz` (default this browser's). */
export function exactTime(made: Date, tz?: string): string {
	const parts = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: tz }).formatToParts(made);
	const part = (t: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === t)?.value ?? "";
	return `${part("weekday")} ${part("day")} ${part("month")} ${part("year")}, ${clock(made, tz)}`;
}

/** The Device tab's screen pick in words; "This phone" is the phone's own size, 480p to 1440p. */
function screenWords(s: ScreenPick, res: Res): string {
	if (s.preset === "this") return `${res}p`;
	if (s.preset === "custom") return `Custom ${s.w} × ${s.h}`;
	return `${SCREEN_NAMES[s.preset]} ${SCREENS[s.preset].w} × ${SCREENS[s.preset].h}`;
}

/** The user_apps value (`<package>:<versionCode> ...`): how many, and the first three by the label the panel knows, else the package. */
function appsOf(value: string, known: readonly AppRef[]): NonNullable<PhoneSetup["apps"]> {
	const pkgs = value.split(/\s+/).filter(Boolean).map((x) => x.split(":")[0]!);
	return { count: pkgs.length, names: pkgs.slice(0, 3).map((p) => known.find((a) => a.pkg === p)?.label ?? p) };
}

/**
 * The phone's setup at a save, for the drawer: the status's `pairs` (the language, the apps; `{ error }`: not read) and
 * the Device tab's picks. Picks the panel has not read from the phone (device.read false) are left out, never its defaults.
 */
export function setupOf(o: {
	v: AndroidVersion; res: Res; cpus: number; memoryMiB: number; variant: Variant; device: DeviceUi; pairs: [string, string][] | { error: string }; apps: readonly AppRef[]; pageZone: string;
}): PhoneSetup {
	const d = o.device, pairs = Array.isArray(o.pairs) ? new Map(o.pairs) : null;
	const tag = pairs?.get("language") ?? (d.read ? d.lang : null);
	const zone = d.tz === "auto" ? `${ZONE_LABELS.auto} (${o.pageZone})` : (ZONES.find((z) => z.id === d.tz)?.label ?? d.tz).split(" (")[0]!;
	const loc = d.loc.kind === "off" ? null : d.loc.kind === "city" ? d.loc.city.split(",")[0]! : `${d.loc.lat}, ${d.loc.lon}`;
	return {
		android: o.v, screen: d.read ? screenWords(d.screen, o.res) : "", cpus: o.cpus, memoryMiB: o.memoryMiB, variant: o.variant,
		language: tag === null ? "" : LANGUAGES.find((l) => l.tag === tag)?.label ?? tag,
		zone: d.read ? zone : "", location: d.read ? loc : null,
		apps: pairs ? appsOf(pairs.get("user_apps") ?? "", o.apps) : null,
	};
}

/**
 * "Android 17[ Lite] · 1440p · 4 CPUs · 2 GB · <language> · <zone>[ · location <where>]" (no memory for a save that did not
 * keep it); not known: "Android 15 · Setup not known" (`legacy`: saved before v11), with the kind and memory of the save's
 * own manifest (`manifest`) when it has one.
 */
export function setupLine(s: PhoneSetup | null, v: AndroidVersion, legacy = true, manifest?: { variant?: Variant; memoryMiB?: number }): string {
	const kind = (x: { variant?: Variant } | null | undefined) => (x && variantOf(x) === "lite" ? " Lite" : "");
	const memory = (mib: number | null | undefined) => (mib ? memoryText(mib) : "");
	if (!s) return [`Android ${v}${kind(manifest)}`, memory(manifest?.memoryMiB), legacy ? SETUP_BEFORE_V11 : SETUP_NOT_KNOWN].filter(Boolean).join(" · ");
	return [`Android ${s.android}${kind(s)}`, s.screen, cpusText(s.cpus), memory(s.memoryMiB), s.language, s.zone, s.location === null ? "" : `location ${s.location}`].filter(Boolean).join(" · ");
}

/** "Your apps: 3 · Etar, debug-check, Fossify Gallery", "Your apps: none"; null when not known. */
export const appsLine = (s: PhoneSetup | null): string | null => (s?.apps ? appsText(s.apps.count, s.apps.names) : null);

/**
 * What a row's Open does for the tab (`tab`: its version, whether its phone is saved) and the page that runs the row's
 * phone: nothing for this tab's own or one no page runs (nor for a pre-v11 phone, which this page never runs); another
 * tab's says so; another release's page; here when this tab's phone is saved and of the same version (a reload, which
 * loses nothing saved), else a new tab. On the `landing`, where nothing runs yet, a phone of the tab's version (the
 * card's own too) starts in this tab: Start this one.
 */
export function openTarget(
	row: DrawerRow, tab: { v: AndroidVersion; saved: boolean }, release: DrawerRow["release"], landing = false,
): "none" | "toast" | "here" | "new-tab" | "release" | "start" {
	if (row.run === "other") return "toast";
	if (row.run === "this" && !landing) return "none";
	if (row.unreadable !== null || release === "gone") return "none";
	if (release === "other") return "release";
	if (row.key.id === LEGACY) return "none";
	if (tab.v !== row.key.v) return "new-tab";
	return landing ? "start" : tab.saved ? "here" : "new-tab";
}
/** The list is open: as folded or opened by hand (`toggled`), else open while it has rows. */
export const foldOpen = (toggled: boolean | null, rows: number): boolean => toggled ?? rows > 0;
/**
 * When the tab's phone was last saved (ms; the status bar's and This phone's savedAgo): its row's save, the browser's
 * saved phone when it is this one (the list not read yet), or this tab's newer save card's; "unknown" while it is saved
 * and no time of its save is known; null while it is not saved.
 */
export function tabSavedAt(s: Pick<AndroidUi, "tab" | "phones" | "savedCard" | "savedPhone">): number | "unknown" | null {
	const t = s.tab;
	if (!t?.saved) return null;
	const row = s.phones.groups.find((g) => g.v === t.v)?.rows.find((r) => r.key.id === t.id);
	const own = s.savedPhone?.id === t.id && s.savedPhone.android === t.v ? s.savedPhone.made : undefined;
	const times = [row?.made, own, s.savedCard?.made].map((m) => Date.parse(m ?? "")).filter((n) => !Number.isNaN(n));
	return times.length ? Math.max(...times) : "unknown";
}
/** The Continue card's Choose another phone: while version `v` (the card's) has two or more saved phones. */
export const choosesAnother = (groups: readonly DrawerGroup[], v: AndroidVersion | null): boolean =>
	v !== null && (groups.find((g) => g.v === v)?.rows.length ?? 0) >= 2;
/** Why a row's Open does nothing (openTarget "none"). */
export const openTip = (row: DrawerRow): string =>
	row.run === "this" ? OPEN_THIS_TIP : row.unreadable !== null ? OPEN_UNREADABLE_TIP : row.release === "gone" ? OPEN_GONE_TIP : OPEN_LEGACY_TIP;

/** Where a phone runs, from the held locks' names: "this" for the tab's own (`mine`, while it holds its lock), "other", or "". */
export const runsOf = (held: readonly string[], mine: PhoneKey | null) => {
	const names = new Set(held);
	return (k: PhoneKey): DrawerRow["run"] => (!names.has(phoneLock(k)) ? "" : sameKey(mine, k) ? "this" : "other");
};

/** sessionStorage: the next load of this tab opens the drawer (Open here's reload), with the toast it shows then. */
export const DRAWER_KEY = "wasmdroid.drawer";
export function drawerAtNext(store: Pick<Storage, "setItem">, toast: string | null = null): void {
	try {
		store.setItem(DRAWER_KEY, JSON.stringify({ toast }));
	} catch { /* no session storage: the next load opens it closed */ }
}
/** Whether this load opens the drawer, and its toast: the flag, read once; null when not. */
export function takeDrawerFlag(store: Pick<Storage, "getItem" | "removeItem">): { toast: string | null } | null {
	let raw: string | null;
	try {
		raw = store.getItem(DRAWER_KEY);
		store.removeItem(DRAWER_KEY);
	} catch {
		return null;
	}
	if (raw === null) return null;
	try {
		const toast = (JSON.parse(raw) as { toast?: unknown })?.toast;
		return { toast: typeof toast === "string" ? toast : null };
	} catch {
		return { toast: null };
	}
}

/** Phone `k` renamed `name` in its info, its setup kept; the caller holds its lock. */
export async function renameInfo(k: PhoneKey, name: string, root?: FileSystemDirectoryHandle): Promise<void> {
	const info = await readInfo(k, root);
	await writeInfo(k, { name, setup: info?.setup ?? null }, root);
}

/**
 * Renames saved phone `k` (a name already checked): this tab's own (`mine`) by `own`, under the lock it holds (its
 * string: why not); a free one under its own lock; one another tab runs by asking that tab (`ask`), which writes it
 * under its lock; the pre-v11 phone a page of an older release runs, not at all. A string: why not.
 */
export async function renamePhone(k: PhoneKey, name: string, o: {
	mine: PhoneKey | null; own: (name: string) => Promise<string | null | void>; ask: (k: PhoneKey, name: string) => Promise<boolean>;
	locks?: Pick<LockManager, "request">; root?: FileSystemDirectoryHandle;
}): Promise<string | null> {
	if (sameKey(o.mine, k)) return (await o.own(name)) ?? null;
	if ((await whileFree(o.locks, [phoneLock(k)], () => renameInfo(k, name, o.root))) !== "held") return null;
	if (k.id === LEGACY) return RUNS_OLDER_PAGE;
	return (await o.ask(k, name)) ? null : RENAME_NO_ANSWER;
}

/** The phones channel as a tab uses it. */
export type PhonesChannel = Pick<BroadcastChannel, "postMessage"> & {
	addEventListener(type: "message", f: (e: { data: unknown }) => void): void;
	removeEventListener(type: "message", f: (e: { data: unknown }) => void): void;
};
/** How long a rename waits for the tab that runs the phone. */
export const RENAME_MS = 5000;

/** Asks the tab that runs `k` to rename it `name`: true once that tab answers ("renaming" at once, or "renamed"), false after `ms`. */
export function askRename(ch: PhonesChannel, k: PhoneKey, name: string, ms = RENAME_MS): Promise<boolean> {
	return new Promise((resolve) => {
		const hear = (e: { data: unknown }) => {
			const m = phonesMessage(e.data);
			if ((m?.kind === "renaming" || m?.kind === "renamed") && m.v === k.v && m.id === k.id && m.name === name) done(true);
		};
		const timer = setTimeout(() => done(false), ms);
		const done = (ok: boolean) => {
			clearTimeout(timer);
			ch.removeEventListener("message", hear);
			resolve(ok);
		};
		ch.addEventListener("message", hear);
		ch.postMessage({ kind: "rename", v: k.v, id: k.id, name } satisfies PhonesMessage);
	});
}
