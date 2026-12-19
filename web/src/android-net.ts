// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The Debug panel's network speed: 4G, 3G and Slow shape the worker's backend (WorkerKernel.netShape), Fast clears it,
// Offline takes eth0 down and any other pick brings it back (NETWORK_RENEW). The pick is this page's: never saved.
import type { WorkerKernel } from "../../js/core/worker-host.ts";
import type { NetShape } from "../../js/core/net-shape.ts";
import { NETWORK_RENEW, execWithin } from "./android-manifest.ts";
import { uiPhoneDebug, type NetPreset } from "./android-ui.ts";
import { netFailed } from "./wasmdroid-text.ts";

export { NET_NOTES } from "./wasmdroid-text.ts";
export type { NetPreset } from "./android-ui.ts";

/** What each shaped pick holds the network to. */
export const NET_PRESETS = { "4g": { bps: 10_000_000, rttMs: 50 }, "3g": { bps: 1_500_000, rttMs: 150 }, slow: { bps: 400_000, rttMs: 400 } } as const satisfies Record<string, NetShape>;
/** Offline: eth0 goes down (the way back is NETWORK_RENEW); a snapshot has it up meanwhile. */
export const OFFLINE_SH = "ip link set eth0 down";
export const ONLINE_SH = "ip link set eth0 up";
/** The longest wait for one of these commands (ms); NETWORK_RENEW itself sleeps 1 s. */
const EXEC_MS = 10_000;

export interface NetApi {
	/** Picks `p`; resolves to "" once done, else why not (the store's note says it too). */
	set(p: NetPreset): Promise<string>;
	/** A new machine is up: Fast, with no shape, as a new page has it. */
	ready(): void;
	/** A snapshot comes (after the picks still running): eth0 is up while it is taken, with Offline still picked. */
	beforeSnapshot(): Promise<void>;
	/** The snapshot is over and the phone goes on: Offline's eth0 goes down again. */
	afterSnapshot(): void;
}

/** The session of the tab's phone `phone()` on the machine `vm()` (null: none runs). */
export function netControl(o: { phone: () => number; vm: () => WorkerKernel | null }): NetApi {
	let current: NetPreset = "fast";
	/** A snapshot brought eth0 up under Offline: afterSnapshot takes it down. */
	let lifted = false;
	let chain: Promise<unknown> = Promise.resolve();
	const note = (why: string) => uiPhoneDebug(o.phone(), (d) => ({ device: { ...d.device, note: netFailed(why) } }));
	const shapeOf = (p: NetPreset) => (p === "fast" || p === "offline" ? null : NET_PRESETS[p]);

	async function sh(vm: WorkerKernel, script: string): Promise<string> {
		try {
			const r = await execWithin(vm, EXEC_MS, "sh", ["-c", script]);
			return r.exitCode === 0 ? "" : `${`${r.stdout}${r.stderr}`.trim() || `exit ${r.exitCode}`}`;
		} catch (e) {
			return (e as Error)?.message ?? String(e);
		}
	}

	async function apply(p: NetPreset): Promise<string> {
		const vm = o.vm();
		if (!vm) return "no phone runs";
		const was = current;
		current = p;
		lifted = false;
		const phone = o.phone();
		uiPhoneDebug(phone, (d) => ({ device: { ...d.device, net: p } }));
		vm.netShape(shapeOf(p));
		let why = "";
		if (p === "offline") why = await sh(vm, OFFLINE_SH);
		else if (was === "offline") why = await sh(vm, NETWORK_RENEW);
		if (why) {
			// The phone kept the old pick: the radio and the shape show it again.
			current = was;
			vm.netShape(shapeOf(was));
		}
		uiPhoneDebug(phone, (d) => ({ device: { ...d.device, net: current, note: why ? netFailed(why) : null } }));
		return why;
	}

	async function lift() {
		const vm = o.vm();
		if (current !== "offline" || !vm) return;
		lifted = true;
		await sh(vm, ONLINE_SH);
	}

	return {
		ready() {
			current = "fast";
			lifted = false;
			o.vm()?.netShape(null);
			uiPhoneDebug(o.phone(), (d) => ({ device: { ...d.device, net: "fast", note: null } }));
		},
		set: (p) => (chain = chain.then(() => apply(p), () => apply(p))) as Promise<string>,
		beforeSnapshot: () => (chain = chain.then(lift, lift)) as Promise<void>,
		afterSnapshot() {
			const vm = o.vm();
			if (!lifted || !vm) return;
			lifted = false;
			if (current === "offline") void sh(vm, OFFLINE_SH).then((why) => why && note(why));
		},
	};
}
