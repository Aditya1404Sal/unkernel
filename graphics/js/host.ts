// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
// What gx needs from the machine it runs in, and all of it: gx imports
// nothing of its embedder. Every type here is structural and as small as its
// use in gx, so an embedder's own classes fit without naming these.
//
// Two places: the owner's thread (the one with WebGL2, WebGPU and WebCodecs,
// where Gx runs: GxContext, GxGuest) and the thread the guest's kernel runs
// on, where the virtio devices live (GxDeviceContext). They may be the same
// thread; when not, a GxChannel each way carries messages only gx reads
// (gx.ts Gx.connect(), worker.ts GxWorker).

import type { VirglDeviceState } from "./gl-gpu.ts";

/** Called with one line, without its newline. */
export type GxLog = (msg: string) => void;

// ---- the guest, from the owner's thread ----

/** A stream between a guest program and the host (AF_VSOCK). */
export interface GxConnection {
	readonly readable: ReadableStream<Uint8Array>;
	/** A write resolves once its bytes are sent. */
	readonly writable: WritableStream<Uint8Array>;
	/** Close both directions: what was written is still sent. */
	close(): void;
	/** Reset now: pending data is dropped. */
	reset(): void;
}

export interface GxListener {
	/** Stop listening; new connections are refused. */
	close(): void;
}

/** The host's end of the guest's AF_VSOCK (guest programs connect to CID 2). */
export interface GxVsock {
	/** Accept guest connections to host port `port`; throws if it is taken. */
	listen(port: number, onConnection: (conn: GxConnection) => void): GxListener;
}

/** How a guest command ended. */
export interface GxRunResult {
	exitCode: number | null;
	signal: string | number | null;
	stderr: string;
}

/**
 * Run a command in the guest as root (argv[0] is a path) and wait for its
 * end, at most `timeout` ms. Rejects where it could not run: with a GxNoProgramError
 * where the guest has no such program.
 */
export type GxRun = (argv: readonly string[], timeout: number) => Promise<GxRunResult>;

/** GxRun: the guest has no such program (`cause`: the embedder's error). */
export class GxNoProgramError extends Error {
	constructor(message: string, options?: { cause?: unknown }) {
		super(message, options);
		this.name = "GxNoProgramError";
	}
}

/** The running guest, as Gx.start() gets it. */
export interface GxGuest {
	/** Absent: the guest has no vsock device (only virtio-gpu works then). */
	vsock?: GxVsock;
	run: GxRun;
	/** The camera's frames by id, where Gx.wantsCameraFrames asked for them and there is a camera. */
	camera?: GxCameraFrames;
}

// ---- camera frames, for the video encoder ----

/** The part of a camera's VideoFrame the encoder uses. */
export interface GxCameraVideoFrame {
	readonly visibleRect?: { width: number; height: number } | null;
	readonly colorSpace?: { primaries?: string | null; transfer?: string | null; matrix?: string | null; fullRange?: boolean | null } | null;
	clone(): GxCameraVideoFrame;
}

/** A frame the guest's camera got: NV12, tightly packed. */
export interface GxCameraFrame {
	/** Never changed: may be kept. */
	data: Uint8Array;
	/** The camera's VideoFrame of these pixels, where there is one; valid during the call. */
	frame: GxCameraVideoFrame | null;
}

export interface GxCameraStats {
	/** Ids given to frames. */
	ids: number;
	/** Frames kept now, their bytes, and of those with a VideoFrame. */
	kept: number;
	keptBytes: number;
	framesHeld: number;
	/** Frames taken, and of those with a VideoFrame. */
	taken: number;
	takenFrames: number;
	/** Asked for and not there. */
	missed: number;
	/** Time spent copying frames, in ms. */
	copyMs: number;
}

/** The frames the host gave the guest's camera buffers, by the id the guest names them with. */
export interface GxCameraFrames {
	/** The NV12 frame of that size, or why there is none. */
	take(id: unknown, width: number, height: number): GxCameraFrame | string;
	stats(): GxCameraStats;
}

// ---- the display ----

/** A display size in pixels, with its pixels per inch where known. */
export interface GxDisplaySize {
	width: number;
	height: number;
	dpi?: number;
}

export interface GxDisplayMode {
	width: number;
	height: number;
	/** Bytes per row. */
	stride: number;
	/** DRM fourcc. */
	format: number;
}

/** A picture for the display. */
export interface GxDisplaySource {
	mode: GxDisplayMode;
	/** `mode.height` rows of `mode.stride` bytes, read at once; null for a picture that is only a texture of the renderer (Gx.frame() reads it back). */
	pixels(): Uint8Array | null;
}

/** The host's display, next to the kernel. */
export interface GxDisplay {
	/** The size the host wants now. */
	wantedSize(): GxDisplaySize;
	/** Show this picture, or give the display back (null). */
	setScanout(src: GxDisplaySource | null): void;
}

/** A picture as RGBA (canvas ImageData's layout). */
export interface GxFrame {
	width: number;
	height: number;
	data: Uint8ClampedArray;
}

// ---- virtio devices, on the kernel's thread ----

/** A piece of guest memory: an offset in the kernel's memory. */
export interface GxVirtqBuffer {
	addr: number;
	len: number;
}

/** A descriptor chain the driver made available. */
export interface GxVirtqChain {
	readonly readable: GxVirtqBuffer[];
	readonly writable: GxVirtqBuffer[];
}

/** One queue of a virtio device, the device's end. */
export interface GxVirtqueue {
	readonly index: number;
	/** The next available chain, or null. */
	pop(): GxVirtqChain | null;
	/** A copy of the chain's readable bytes. */
	read(chain: GxVirtqChain): Uint8Array;
	/** Write into the chain's writable buffers; returns the bytes written. */
	write(chain: GxVirtqChain, data: Uint8Array): number;
	/** Return the chain with `len` bytes written; nothing once the device was reset. */
	push(chain: GxVirtqChain, len: number): void;
}

/** What a GPU snapshot session saves at the snapshot point: the device's own records (JSON), and the renderer's blob. */
export interface GxSavedState {
	state: VirglDeviceState;
	blob: Uint8Array;
}

/** blocker() while commands are in flight (a GPU snapshot session's snapshot point waits for them instead). */
export const GPU_COMMANDS = "virtio-gpu commands";
/** A GpuRestoreError's reason: a snapshot with GPU state, and no renderer of a session to put it into. */
export const NO_SESSION_RENDERER = "this machine's virtio-gpu has no 3D renderer in a GPU snapshot session (gl: { snapshots: true } and gpu, where WebGL2 is)";
/** How long a session's renderer save waits for its queued commands, fences and a busy module (GpuRenderer.save(), ms). */
export const GPU_SAVE_WAIT_MS = 2000;

/**
 * The renderer's state in a snapshot could not be restored (`reason`): the
 * restore is refused, and the machine it was given to is not started.
 */
export class GpuRestoreError extends Error {
	readonly reason: string;
	constructor(reason: string, opts: { cause?: unknown } = {}) {
		super(`gpu restore: ${reason}`, opts.cause === undefined ? undefined : { cause: opts.cause });
		this.name = "GpuRestoreError";
		this.reason = reason;
	}
}

/** A virtio device model: the embedder's transport owns its status, features, queues and interrupts. */
export interface GxVirtioDevice {
	/** Its name in the embedder's statistics. */
	readonly name: string;
	/** Virtio device ID. */
	readonly deviceId: number;
	/** Largest size of each queue. */
	readonly queueSizes: readonly number[];
	readonly stats: object;
	features(): bigint;
	config(): Uint8Array;
	configWrite(offset: number, data: Uint8Array): void;
	/** The driver reset the device. */
	reset(): void;
	/** Queue `q` has new chains (inside a kernel import: never suspends). */
	notify(q: GxVirtqueue): void;
	/** Why the machine cannot be saved now (state only the host has, commands in flight), or "". */
	blocker(): string;
	/** The part of blocker() that lasts while a guest program runs, or "". */
	held(): string;
	/**
	 * A GPU snapshot session (GlOptions.snapshots): at the snapshot point
	 * the embedder waits for the commands in flight (drainCommands()) and
	 * keeps save3d()'s result; a restore gives it to restore3d() before the
	 * guest runs.
	 */
	readonly snapshots?: boolean;
	/** True once every command in flight is answered, false if one is still out after `ms`. */
	drainCommands?(ms: number): Promise<boolean>;
	/** The 3D state, or null where there is none; rejects with the reason when it cannot be saved now. */
	save3d?(): Promise<GxSavedState | null>;
	/** Put save3d()'s result back into a new device; rejects with GpuRestoreError, and the machine is then not to be started. */
	restore3d?(state: VirglDeviceState | undefined, blob: Uint8Array | undefined): Promise<void>;
	/**
	 * GxDisplay.wantedSize() may have changed: tell the guest if it did.
	 * `force`: tell it anyway (after a restore, whose guest read a size this
	 * host does not know). True when told.
	 */
	displayChanged(force?: boolean): boolean;
}

/** What a device gets from the kernel it is made for. */
export interface GxDeviceContext {
	/** The kernel's memory, read at call time. */
	memory(): WebAssembly.Memory;
	display: GxDisplay;
	/** The device's config space changed: raise its config interrupt. */
	configChanged(): void;
	log: GxLog;
}

/** Makes a device for one kernel; the embedder registers it before the guest probes. */
export type GxDeviceFactory = (ctx: GxDeviceContext) => GxVirtioDevice;

// ---- a kernel on another thread ----

/**
 * One end of the way between the owner's thread and the kernel's: `data` is
 * structured-cloneable and gx's own, `transfer` goes with it. Messages
 * arrive in order at the other end's receive().
 */
export interface GxChannel {
	post(data: unknown, transfer?: ArrayBuffer[]): void;
}
