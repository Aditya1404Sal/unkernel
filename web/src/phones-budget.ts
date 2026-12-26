// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// What the running phones of this browser profile ask of the computer: counted from the held CPU and memory locks, and
// the page's warning when two or more outgrow its cores or its memory.

import { PHONE_KINDS } from "./android-manifest.ts";
import { LOCAL_MEMORY_SIZES } from "./releases.ts";
import { heldNames } from "./phone-locks.ts";
import { cpusWarning, memoryWarning } from "./wasmdroid-text.ts";

/** Memory one 2 GB Full phone uses, in GB (a 17 phone measured 2.6-2.8 GiB resident). */
export const PHONE_GB = 3;
/** Memory one running lite phone uses, in GB (a lite 17 measured 2.44 GiB in the tab at idle, rounded up). */
export const LITE_PHONE_GB = 2.5;
/** Chrome reports no more than this (navigator.deviceMemory): at it, the memory may be larger. */
const MEMORY_CAP_GB = 8;

/**
 * The phones, the CPUs and the GB they use, from the held wasmdroid.cpus:<n>:<cpus> names, each phone n's GB by its
 * wasmdroid.mem:<n>:<mib> (a larger Full phone adds its extra RAM; a missing /v11/ lock counts as PHONE_GB);
 * other names are ignored.
 */
export function phonesBudget(held: readonly string[]): { phones: number; cpus: number; gb: number } {
	const mib = new Map<string, number>();
	for (const name of held) {
		const m = /^wasmdroid\.mem:(\d+):(\d+)$/.exec(name);
		if (m) mib.set(m[1]!, Number(m[2]));
	}
	let phones = 0, cpus = 0, gb = 0;
	for (const name of held) {
		const m = /^wasmdroid\.cpus:(\d+):(\d+)$/.exec(name);
		if (!m) continue;
		phones++;
		cpus += Number(m[2]);
		const size = mib.get(m[1]!);
		const full = LOCAL_MEMORY_SIZES.find((n) => n === size) ?? PHONE_KINDS.full;
		gb += size === PHONE_KINDS.lite ? LITE_PHONE_GB : PHONE_GB + (full - PHONE_KINDS.full) / 1024;
	}
	return { phones, cpus, gb };
}

/**
 * The CPU sentence, the memory sentence (only under Chrome's cap of MEMORY_CAP_GB), both joined by a space, or null
 * when the phones fit or one runs alone (its own lines say so).
 */
export function phonesWarning(o: { phones: number; cpus: number; gb: number; cores: number; memGb: number | undefined }): string | null {
	if (o.phones < 2) return null;
	const out: string[] = [];
	if (o.cpus > o.cores) out.push(cpusWarning(o.phones, o.cpus, o.cores));
	const need = o.gb;
	if (o.memGb !== undefined && o.memGb < MEMORY_CAP_GB && need > o.memGb) out.push(memoryWarning(o.phones, need, o.memGb));
	return out.length ? out.join(" ") : null;
}

/** The warning (phonesWarning) from the CPU locks held now, given to `show`. */
export async function checkPhones(o: { locks: LockManager; cores: number; memGb: number | undefined; show: (w: string | null) => void }): Promise<void> {
	o.show(phonesWarning({ ...phonesBudget(await heldNames(o.locks)), cores: o.cores, memGb: o.memGb }));
}
