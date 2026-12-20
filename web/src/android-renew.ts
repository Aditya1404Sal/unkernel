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
import { RESTORE_WAKE, execWithin, firstLine, wakeAfterRestore, type RestoreWake, type RestoreWakeLimits } from "./android-manifest.ts";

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
const ETH0_SECRET = "/proc/sys/net/ipv6/conf/eth0/stable_secret";

/**
 * The ID step (as root): the legacy android_id, netd's kept secret and eth0's, microG stopped and its serial deleted.
 * Every part runs; the value-bearing ones print nothing, and a failure names only the parts that failed. A file that
 * is not there (no microG prefs yet, no eth0 in a phone without a network) has nothing to renew: no failure.
 */
export function renewIdsSh(androidId: string, secret: string): string {
	if (!ANDROID_ID.test(androidId) || !SECRET.test(secret)) throw new RangeError("renewIdsSh: an android_id is 16 lowercase hex digits, a secret eight groups of four");
	return [
		"w=",
		`settings put secure android_id ${androidId} >/dev/null 2>&1 || w="$w android_id"`,
		`setprop persist.netd.stable_secret ${secret} >/dev/null 2>&1 || w="$w netd"`,
		`[ ! -e ${ETH0_SECRET} ] || echo ${secret} 2>/dev/null > ${ETH0_SECRET} || w="$w eth0"`,
		`am force-stop com.google.android.gms >/dev/null 2>&1 || w="$w microG"`,
		`[ ! -f ${GMS_PREFS} ] || sed -i '/name="device_profile_serial"/d' ${GMS_PREFS} 2>/dev/null || w="$w serial"`,
		`[ -z "$w" ] || { echo "not renewed:$w" >&2; exit 1; }`,
	].join("; ");
}

/** One phone's new IDs, made once: each run sets the same values (a run cut halfway is completed by the next). */
export interface IdStep {
	/** The ID step on `vm` within `ms`: "" once set (and from then on, with no command), else why not (no value in it). Never rejects. */
	run(vm: KernelHandle, ms?: number): Promise<string>;
	/** Whether a run has set them. */
	readonly done: boolean;
}

/** A new phone's ID step: its values from `rand`, kept in here only. */
export function idStep(rand: Rand = pageRand): IdStep {
	const id = newAndroidId(rand), secret = newStableSecret(rand), sh = renewIdsSh(id, secret);
	let done = false;
	return {
		get done() { return done; },
		async run(vm, ms = IDS_MS) {
			if (done) return "";
			let r: ExecResult;
			try {
				r = await execWithin(vm, ms, "sh", ["-c", sh]);
			} catch (e) {
				return `the IDs were not renewed: ${firstLine(e).split(id).join("<id>").split(secret).join("<secret>")}`;
			}
			if (r.exitCode === 0) {
				done = true;
				return "";
			}
			// Only the script's own line, which names parts; anything else the guest printed may hold a value.
			const parts = /^not renewed:((?: [\w-]+)+)$/m.exec(r.stderr)?.[1]!.trim().split(" ");
			return `the IDs were not renewed (${parts ? parts.join(", ") : `exit ${r.exitCode}`})`;
		},
	};
}

/** New IDs for the phone on `vm`, in one try within `ms`: "" once set, else why not. Holds no state, so each phone gets its own. */
export async function renewIds(vm: KernelHandle, rand: Rand = pageRand, ms = IDS_MS): Promise<string> {
	return idStep(rand).run(vm, ms);
}

/** Which restores renew: a new phone from wasmdroid's saved phones (a set's) only. */
export const renewFor = (from: "set" | "saved" | "file" | "share" | "fresh"): boolean => from === "set";

/** restoreWake's limits: a try of the ID step's, and wakeAfterRestore's (RESTORE_WAKE by default), whose tries and pause the ID step takes too. */
export interface RestoreLimits { idsMs: number; wake?: RestoreWakeLimits }

/**
 * A restore's wake: with `renew`, the ID step first (`step`, or a new one), tried as the scanout wake is (its tries, its
 * pause) with the same values each time; `renewed` hears why the last try failed ("" once one ran), the ms and the
 * tries. Then wakeAfterRestore (SCANOUT_WAKE, then NETWORK_RENEW with a network), whatever the ID step did. Never rejects.
 */
export async function restoreWake(vm: KernelHandle,
	o: { renew: boolean; network: boolean; step?: IdStep; woke?: (why: string) => void; renewed?: (why: string, ms: number, tries: number) => void },
	limits: RestoreLimits = { idsMs: IDS_MS }): Promise<RestoreWake & { ids: string }> {
	let ids = "";
	if (o.renew) {
		const step = o.step ?? idStep(), { tries, pauseMs } = limits.wake ?? RESTORE_WAKE, t0 = performance.now();
		let n = 0;
		for (;;) {
			n++;
			ids = await step.run(vm, limits.idsMs);
			if (!ids || n >= tries) break;
			await new Promise((r) => setTimeout(r, pauseMs));
		}
		o.renewed?.(ids, Math.round(performance.now() - t0), n);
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
