// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
// A kernel on another thread than the renderer (the embedder's worker mode).
// The virtio-gpu device runs next to the kernel, its 3D side
// (VirglGpuBackend) there too, and the renderer (GpuRenderer) on the
// owner's thread. GxWorker is the kernel's half, connectOwner() the owner's
// (Gx.connect()); between them GxToOwner and GxToKernel, which the embedder
// carries as they are (GxChannel), in order.

import { VirglGpuBackend, type GpuInit, type GpuLink, type GpuRenderer, type GpuReply, type GpuRequest } from "./gl-gpu.ts";
import { GpuRestoreError, type GxChannel, type GxDeviceFactory } from "./host.ts";
import { virtioGpu } from "./virtio-gpu.ts";

/** What the owner tells the kernel's thread at the boot (Gx.workerSpec). */
export interface GxWorkerSpec {
	/** Offer the virtio-gpu device: 2D, or with 3D, whose renderer is on the owner. */
	gpu: false | "2d" | "virgl";
	/** With "virgl": a GPU snapshot session (GlOptions.snapshots); its saves and restores of the renderer's state go to the owner. */
	snapshots?: boolean;
}

type GxToOwner =
	/** A command for the renderer (data transferred), answered by "reply" when it has a rid. */
	| { t: "call"; req: GpuRequest; rid?: number }
	/** The guest's first 3D use: load the renderer if it is not loaded or loading ("init" follows). */
	| { t: "start" }
	/** The driver reset the device. */
	| { t: "reset" }
	/**
	 * A GPU snapshot session's snapshot point (the kernel parked): the
	 * renderer's state (GpuRenderer.save(), after the commands sent before
	 * it); answered by "saved".
	 */
	| { t: "save"; rid: number }
	/**
	 * A restore with GPU state, before the guest runs: put the blob back
	 * into the renderer (GpuRenderer.restore(), after the contexts and
	 * resources made again before it; the blob transferred); answered by
	 * "restored".
	 */
	| { t: "restore"; rid: number; blob: Uint8Array };

type GxToKernel =
	/** The renderer's capsets and formats once it is up, or why there is none. */
	| { t: "init"; init?: GpuInit; error?: string }
	/** The answer to the "call" with that rid (a readback's bytes transferred). */
	| { t: "reply"; rid: number; reply: GpuReply }
	/** The answer to "save": the blob (transferred), or why it cannot save now (GpuRenderer.save()'s message, "gpu save: ..."). */
	| { t: "saved"; rid: number; blob?: Uint8Array; error?: string }
	/** The answer to "restore": done, or the GpuRestoreError's `reason`. */
	| { t: "restored"; rid: number; error?: string };

const transferOf = (m: { data?: Uint8Array }) => (m.data ? [m.data.buffer as ArrayBuffer] : undefined);

/** A blob to post with its buffer transferred: a copy unless it is the whole of an ArrayBuffer. */
function owned(b: Uint8Array): [Uint8Array, ArrayBuffer[]] {
	const c = b.buffer instanceof ArrayBuffer && b.byteLength === b.buffer.byteLength ? b : b.slice();
	return [c, [c.buffer as ArrayBuffer]];
}

/** @internal The owner's half: serves the renderer to the kernel's thread. Returns the receiver of its messages. */
export function connectOwner(gpu: GpuRenderer | undefined, channel: GxChannel): (data: unknown) => void {
	if (!gpu) return () => {};
	const post = (m: GxToKernel, transfer?: ArrayBuffer[]) => channel.post(m, transfer);
	gpu.init.then((init) => post({ t: "init", init }), (e: unknown) => post({ t: "init", error: (e as Error)?.message ?? String(e) }));
	return (data) => {
		const m = data as GxToOwner;
		switch (m.t) {
		case "call": {
			const { req, rid } = m;
			if (rid === undefined) gpu.post(req);
			else void Promise.resolve(gpu.call(req)).then((reply) => post({ t: "reply", rid, reply }, transferOf(reply)));
			break;
		}
		case "start":
			gpu.start();
			break;
		case "reset":
			gpu.reset();
			break;
		case "save": {
			// The kernel is parked at its snapshot point, waiting for this answer.
			const { rid } = m;
			gpu.save().then((saved) => {
				const [blob, transfer] = owned(saved);
				post({ t: "saved", rid, blob }, transfer);
			}, (e: unknown) => post({ t: "saved", rid, error: (e as Error)?.message ?? String(e) }));
			break;
		}
		case "restore": {
			const { rid } = m;
			// The kernel's half makes the GpuRestoreError again from its reason.
			gpu.restore(m.blob).then(() => post({ t: "restored", rid }),
				(e: unknown) => post({ t: "restored", rid, error: e instanceof GpuRestoreError ? e.reason : (e as Error)?.message ?? String(e) }));
			break;
		}
		}
	};
}

/**
 * The half on the kernel's thread. Made before the boot, as the owner's
 * messages may come before its spec does. Commands go out from inside the
 * kernel's notify import.
 */
export class GxWorker {
	#link: GpuLink;
	#init!: { resolve: (init: GpuInit) => void; reject: (e: Error) => void };
	#replies = new Map<number, (r: GpuReply) => void>();
	#saves = new Map<number, { resolve: (blob: Uint8Array) => void; reject: (e: Error) => void }>();
	#restores = new Map<number, { resolve: () => void; reject: (e: Error) => void }>();
	#rid = 0;

	constructor(channel: GxChannel) {
		const post = (m: GxToOwner, transfer?: ArrayBuffer[]) => channel.post(m, transfer);
		const init = new Promise<GpuInit>((resolve, reject) => (this.#init = { resolve, reject }));
		init.catch(() => {});
		this.#link = {
			init,
			call: (req) => new Promise<GpuReply>((resolve) => {
				const rid = ++this.#rid;
				this.#replies.set(rid, resolve);
				post({ t: "call", req, rid }, transferOf(req));
			}),
			post: (req) => post({ t: "call", req }, transferOf(req)),
			start: () => post({ t: "start" }),
			reset: () => post({ t: "reset" }),
			save: () => new Promise<Uint8Array>((resolve, reject) => {
				const rid = ++this.#rid;
				this.#saves.set(rid, { resolve, reject });
				post({ t: "save", rid });
			}),
			restore: (b) => new Promise<void>((resolve, reject) => {
				const rid = ++this.#rid;
				this.#restores.set(rid, { resolve, reject });
				const [blob, transfer] = owned(b);
				post({ t: "restore", rid, blob }, transfer);
			}),
		};
	}

	/** A message of the owner's half. */
	receive(data: unknown): void {
		const m = data as GxToKernel;
		switch (m.t) {
		case "init":
			if (m.init) this.#init.resolve(m.init);
			else this.#init.reject(new Error(m.error ?? "no renderer"));
			break;
		case "reply": {
			const done = this.#replies.get(m.rid);
			this.#replies.delete(m.rid);
			done?.(m.reply);
			break;
		}
		case "saved": {
			const c = this.#saves.get(m.rid);
			this.#saves.delete(m.rid);
			if (m.blob) c?.resolve(m.blob);
			else c?.reject(new Error(m.error ?? "gpu save: the renderer gave nothing"));
			break;
		}
		case "restored": {
			const c = this.#restores.get(m.rid);
			this.#restores.delete(m.rid);
			if (m.error === undefined) c?.resolve();
			else c?.reject(new GpuRestoreError(m.error));
			break;
		}
		}
	}

	/** The devices for the kernel here, from what the owner sent (Gx.workerSpec). */
	devices(spec: unknown): GxDeviceFactory[] {
		const s = spec as GxWorkerSpec | undefined;
		if (!s?.gpu) return [];
		return [virtioGpu(s.gpu === "virgl" ? (log) => new VirglGpuBackend(this.#link, log, { snapshots: !!s.snapshots }) : undefined)];
	}
}
