// SPDX-License-Identifier: MIT
// Copyright (C) 2027 Pooya Parsa <pooya@pi0.io>
// Growing the data disk under a running guest: the host makes the disk larger
// (BlockDevice.grow(), WorkerKernel.growDisk()), then the guest's kwblk takes
// the new capacity (its `rescan` attribute) and `kwbox growfs` grows the
// mounted ext4 to it. If the guest half does not happen, the base's /init does
// it at the next boot.

import type { MaybePromise } from "./block.ts";
import type { KernelHandle } from "./instance.ts";

/** The guest cannot take a larger disk while it runs: no /data, or a kernel without kwblk's `rescan`. Nothing was changed. */
export class GuestGrowUnsupportedError extends Error {
	override name = "GuestGrowUnsupportedError";
}

// Finds /data's device; $1: "check" (can it grow live?) or "grow".
const GROW_SH = [
	"dev=",
	'while read -r d m _; do [ "$m" = /data ] && dev=${d#/dev/}; done < /proc/mounts',
	'[ -n "$dev" ] || { echo "no data disk is mounted on /data" >&2; exit 3; }',
	"sys=/sys/class/block/$dev",
	'[ -e "$sys/rescan" ] || { echo "the kernel cannot resize a disk while it runs" >&2; exit 3; }',
	'[ "$1" = grow ] || exit 0',
	'echo 1 > "$sys/rescan" || exit 1',
	'/usr/bin/kwbox growfs "/dev/$dev" /data >&2 || exit 1',
	'read -r n < "$sys/size" && echo "$n"',
].join("\n");

/**
 * Grow the guest's mounted /data: `growHost` makes the host's disk larger
 * (called only once the guest is known to support it, else this rejects with
 * a GuestGrowUnsupportedError), then the guest takes the new size. Resolves
 * with the device's size in bytes, as the guest sees it. `timeout` (ms) bounds
 * the wait for each of the two guest commands. Calling it again after a failure is safe.
 */
export async function growGuestData(vm: Pick<KernelHandle, "exec">, growHost: () => MaybePromise<void>, { timeout = 60000 }: { timeout?: number } = {}): Promise<number> {
	const run = async (what: string) => {
		let timer: ReturnType<typeof setTimeout> | undefined;
		// exec() kills the command at the signal but waits for its end, which one stuck in the kernel never reaches.
		const late = new Promise<never>((_, reject) => {
			timer = setTimeout(() => reject(new Error(`the guest did not answer within ${timeout / 1000} s (growing /data: ${what})`)), timeout + 1000);
		});
		try {
			return await Promise.race([vm.exec("/bin/sh", ["-c", GROW_SH, "sh", what], { user: "root", timeout, signal: AbortSignal.timeout(timeout) }), late]);
		} finally {
			clearTimeout(timer);
		}
	};
	const can = await run("check");
	if (can.exitCode === 3) throw new GuestGrowUnsupportedError(can.stderr.trim());
	if (can.exitCode !== 0) throw new Error(`cannot check the guest's data disk: ${can.stderr.trim() || `exit ${can.exitCode}`}`);
	await growHost();
	const r = await run("grow");
	if (r.exitCode !== 0) throw new Error(`the guest did not grow /data (it will at the next boot): ${r.stderr.trim() || `exit ${r.exitCode}`}`);
	return Number(r.stdout.trim()) * 512;
}
