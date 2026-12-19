// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Fresh IDs. Every visitor restores the same saved phone of wasmdroid's, so a phone restored from it gets IDs of its
// own before its wake and its network's renewal (restoreWake): a new legacy android_id, a new IPv6 stable secret (netd's
// kept one and eth0's, so the renewal's link bounce makes a new link-local address and later bounces keep it), and
// microG's device_profile_serial deleted with microG stopped (microG makes a new one by itself within about a second).
// One root command, its values from the page's crypto.getRandomValues; no value is logged, shown or kept by the page.
// A visitor's own saved phone, a loaded file and a received share keep theirs (renewFor). A fresh boot turns LineageOS's
// anonymous stats off once its boot completes (statsOff); the saved phones have them off already.
import type { KernelHandle } from "../../js/core/instance.ts";
import type { ExecResult } from "../../js/core/tty.ts";
import { ANDROID_ENV_SH } from "./android-device.ts";
import { execWithin, firstLine, wakeAfterRestore, type RestoreWake, type RestoreWakeLimits } from "./android-manifest.ts";

/** The longest wait for the ID step's one command (ms); RENEW_EXEC_MS stays the network renewal's. */
export const IDS_MS = 5000;
/** The longest wait for STATS_OFF_SH (ms): `content` starts an app_process (1.4-1.8 s on a running phone). */
const STATS_MS = 30_000;

type Rand = (a: Uint8Array) => Uint8Array;
// The arrays here are new Uint8Arrays, never on a SharedArrayBuffer.
const pageRand: Rand = (a) => crypto.getRandomValues(a as Uint8Array<ArrayBuffer>);
const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

/** A new legacy android_id: 16 lowercase hex digits (8 random bytes). */
export function newAndroidId(rand: Rand = pageRand): string {
	return hex(rand(new Uint8Array(8)));
}

/** A new IPv6 stable secret: an address of eight random groups of four lowercase hex digits (eth0's file's form), never all zero. */
export function newStableSecret(rand: Rand = pageRand): string {
	for (;;) {
		const b = rand(new Uint8Array(16));
		if (b.some((x) => x !== 0)) return hex(b).match(/.{4}/g)!.join(":");
	}
}

const ANDROID_ID = /^[0-9a-f]{16}$/;
const SECRET = /^[0-9a-f]{4}(?::[0-9a-f]{4}){7}$/;
const GMS_PREFS = "/data/data/com.google.android.gms/shared_prefs/com.google.android.gms_preferences.xml";

/**
 * The ID step (as root): the legacy android_id, netd's kept secret and eth0's, microG stopped and its serial deleted.
 * Every part runs; the value-bearing ones print nothing, and a failure names only the parts that failed.
 */
export function renewIdsSh(androidId: string, secret: string): string {
	if (!ANDROID_ID.test(androidId) || !SECRET.test(secret)) throw new RangeError("renewIdsSh: an android_id is 16 lowercase hex digits, a secret eight groups of four");
	return [
		"w=",
		`settings put secure android_id ${androidId} >/dev/null 2>&1 || w="$w android_id"`,
		`setprop persist.netd.stable_secret ${secret} >/dev/null 2>&1 || w="$w netd"`,
		`echo ${secret} 2>/dev/null > /proc/sys/net/ipv6/conf/eth0/stable_secret || w="$w eth0"`,
		`am force-stop com.google.android.gms >/dev/null 2>&1 || w="$w microG"`,
		`sed -i '/name="device_profile_serial"/d' ${GMS_PREFS} 2>/dev/null || w="$w serial"`,
		`[ -z "$w" ] || { echo "not renewed:$w" >&2; exit 1; }`,
	].join("; ");
}

/**
 * New IDs for the phone on `vm`, in one command within `ms`: "" once set, else why not (no value in it). Holds no
 * state, so each phone (each clone, later) gets its own.
 */
export async function renewIds(vm: KernelHandle, rand: Rand = pageRand, ms = IDS_MS): Promise<string> {
	const id = newAndroidId(rand), secret = newStableSecret(rand);
	let r: ExecResult;
	try {
		r = await execWithin(vm, ms, "sh", ["-c", renewIdsSh(id, secret)]);
	} catch (e) {
		return `the IDs were not renewed: ${firstLine(e).split(id).join("<id>").split(secret).join("<secret>")}`;
	}
	if (r.exitCode === 0) return "";
	// Only the script's own line, which names parts; anything else the guest printed may hold a value.
	const parts = /^not renewed:((?: [\w-]+)+)$/m.exec(r.stderr)?.[1]!.trim().split(" ");
	return `the IDs were not renewed (${parts ? parts.join(", ") : `exit ${r.exitCode}`})`;
}

/** Which restores renew: a new phone from wasmdroid's saved phones (a set's) only. */
export const renewFor = (from: "set" | "saved" | "file" | "share" | "fresh"): boolean => from === "set";

/** restoreWake's limits: the ID step's, and wakeAfterRestore's (its own by default). */
export interface RestoreLimits { idsMs: number; wake?: RestoreWakeLimits }

/**
 * A restore's wake: with `renew`, the ID step first (renewIds; `renewed` hears why it failed, "" if not, and its ms),
 * then wakeAfterRestore (SCANOUT_WAKE, then NETWORK_RENEW with a network), which runs whatever the ID step did.
 * Never rejects.
 */
export async function restoreWake(vm: KernelHandle, o: { renew: boolean; network: boolean; woke?: (why: string) => void; renewed?: (why: string, ms: number) => void },
	limits: RestoreLimits = { idsMs: IDS_MS }): Promise<RestoreWake & { ids: string }> {
	let ids = "";
	if (o.renew) {
		const t0 = performance.now();
		ids = await renewIds(vm, pageRand, limits.idsMs).catch((e: unknown) => `the IDs were not renewed: ${firstLine(e)}`);
		o.renewed?.(ids, Math.round(performance.now() - t0));
	}
	return { ...(await wakeAfterRestore(vm, o.network, o.woke, limits.wake)), ids };
}

/** LineageOS's anonymous stats off: stats_collection 0 in its own settings provider (not Android's). */
export const STATS_OFF_SH = `${ANDROID_ENV_SH}\ncontent insert --uri content://lineagesettings/secure --bind name:s:stats_collection --bind value:s:0`;

/** STATS_OFF_SH on the phone on `vm`: "" once it ran, else why not. */
export async function statsOff(vm: KernelHandle): Promise<string> {
	let r: ExecResult;
	try {
		r = await execWithin(vm, STATS_MS, "sh", ["-c", STATS_OFF_SH]);
	} catch (e) {
		return `LineageOS's stats were not turned off: ${firstLine(e)}`;
	}
	return r.exitCode === 0 ? "" : `LineageOS's stats were not turned off (${firstLine(`${r.stderr}${r.stdout}`.trim()) || `exit ${r.exitCode}`})`;
}
