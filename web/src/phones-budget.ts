// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// What the running phones of this browser profile ask of the computer: counted from the held CPU locks, and the page's
// warning when they outgrow its cores or its memory.

import { cpusWarning, memoryWarning } from "./wasmdroid-text.ts";

/** Memory one running phone uses, in GB (a 17 phone measured 2.6-2.8 GiB resident). */
export const PHONE_GB = 3;

/** The phones and the CPUs they use, from the held wasmdroid.cpus:<n>:<cpus> names; other names are ignored. */
export function phonesBudget(held: readonly string[]): { phones: number; cpus: number } {
	let phones = 0, cpus = 0;
	for (const name of held) {
		const m = /^wasmdroid\.cpus:\d+:(\d+)$/.exec(name);
		if (!m) continue;
		phones++;
		cpus += Number(m[1]);
	}
	return { phones, cpus };
}

/** The CPU sentence, the memory sentence, both joined by a space, or null when the phones fit. */
export function phonesWarning(o: { phones: number; cpus: number; cores: number; memGb: number | undefined }): string | null {
	const out: string[] = [];
	if (o.phones > 0 && o.cpus > o.cores) out.push(cpusWarning(o.phones, o.cpus, o.cores));
	const need = o.phones * PHONE_GB;
	if (o.phones > 0 && o.memGb !== undefined && need > o.memGb) out.push(memoryWarning(o.phones, need, o.memGb));
	return out.length ? out.join(" ") : null;
}
