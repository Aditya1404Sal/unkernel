// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
// Device specs: disks and the network device described as plain data, so
// they can cross to a kernel worker (createKernel({ worker: true })) and
// be built there, next to the kernel. Inline, createKernel() builds them
// the same way, on this thread.
//
// A spec is a structured-cloneable object tagged with `kind`. Each kind is
// built by a factory in a DeviceRegistry: the universal ones are below,
// and each platform binding adds its own (js/node/devices.ts: file disks,
// direct networking; js/web/devices.ts: the IndexedDB or OPFS data disk and
// HTTP disks with a saved overlay). js/core imports neither.
//
// Only kinds somebody uses exist:
//   disks  "file"  a disk image file (Node: FileDisk, or with snapshot an
//                  in-memory overlay over it; the CLI's --disk, --data)
//          "http"  an image served with HTTP Range support under an
//                  overlay (in memory; in browsers saved in IndexedDB
//                  under `persist`; the CLI's --disk URL, openHttpDisk()),
//                  or with readOnly read straight from the server (a
//                  distro image)
//          "data"  the persistent data disk (browsers: IndexedDB, or with
//                  backend "opfs" OPFS extent files in a dedicated worker;
//                  from the kernel bundle's unkernel.datadisk template or
//                  bytes; the page's /data, openDataDisk())
//   net    a NetStack over a backend: "direct" (Node: host sockets, the
//          CLI's default) or "wisp" (a Wisp server; everywhere, with
//          `routes` answered by fetch(), net-fetch.ts), optionally with
//          `tailscale`: a Tailscale node as a layer-3 tunnel beside the
//          backend (tailscale/client.ts, imported only then, on the
//          caller's thread: in worker mode the worker's NetStack passes the
//          tunnel's packets to the owner, net-tunnel.ts RemoteTunnel), and
//          `lan`: a LAN with the browser's other phones over a
//          BroadcastChannel opened where the spec is built (net-lan.ts)

import { BaseDisk, CowDisk, F_RO, HttpBase, type BlockDevice, type CowDiskStats } from "./block.ts";
import { OpfsDisk, type OpfsDiskStats } from "./opfs-disk.ts";
import { RemapBase } from "./remap.ts";
import { BootError } from "./load.ts";
import { NetStack, ip4, ip4str, type NetBackend, type NetTunnel } from "./net.ts";
import { LAN_PEERS, LanLink, lanPeerOf, type LanChannel } from "./net-lan.ts";
import type { ControlState } from "./tailscale/control.ts";
import type { TailscaleClient, TailscaleEvent } from "./tailscale/client.ts";
import { fetchRoutes } from "./net-fetch.ts";
import { portSocket } from "./net-port.ts";
import { shapedBackend, type NetShape } from "./net-shape.ts";
import { wispBackend, type WispBackendOptions } from "./net-wisp.ts";

/** The spec format. A spec may carry `v`; a factory refuses other versions. */
export const DEVICE_SPEC_VERSION = 1;

interface SpecCommon {
	/** Format version, default DEVICE_SPEC_VERSION. */
	v?: number;
	/** If it cannot be built, leave it out (and say why) instead of failing the boot. Later disks move up a letter. */
	optional?: boolean;
}

/** A disk image file on the host (Node). */
export interface FileDiskSpec extends SpecCommon {
	kind: "file";
	/** A path (relative paths are relative to the process's working directory). */
	path: string;
	/** Refuse writes. */
	readOnly?: boolean;
	/** Writes go to an in-memory overlay and are lost at exit (the CLI's --snapshot). */
	snapshot?: boolean;
	/** With readOnly, as a distro image: its SHA-256 (hex), the stamp a snapshot records (distro.ts). */
	sha256?: string;
}

/** An image served over HTTP with Range support, read lazily, under a copy-on-write overlay. */
export interface HttpDiskSpec extends SpecCommon {
	kind: "http";
	/** An absolute URL (a relative one is resolved against the page before it crosses to a worker). */
	url: string;
	chunkSize?: number;
	/** Browsers: keep the overlay in IndexedDB under this name (openHttpDisk's `name`); else it is in memory. */
	persist?: string;
	/** No overlay: the guest's writes fail (EROFS), and every range must come from the image first seen (HttpBase strict). `persist` is ignored. */
	readOnly?: boolean;
	/** Bytes to fetch ahead at open, in one streaming request (HttpBaseOptions.prefetch); default: what the image's distro header says; false: none. */
	prefetch?: number | false;
	/** Read-ahead for sequential readers (HttpBaseOptions.readAhead); default 4 MiB; 0 or false: off. */
	readAhead?: number | false;
	/**
	 * The file at `url` is the image with its chunks in another order: `served[g]` is the served chunk of the image's
	 * chunk `g` (core/remap.ts RemapBase; a map that checkChunkMap refuses fails the disk). The guest sees the image;
	 * `front`, `parts` and `prefetch` are offsets in the served file.
	 */
	remap?: { chunkSize: number; served: number[] };
	/** false: every range skips the browser's HTTP cache (HttpBaseOptions.httpCache); default true. Node ignores it. */
	httpCache?: boolean;
	/** Browsers: a local copy of the image's first `bytes` bytes, in the file `opfs` ("/"-separated, under the OPFS root); reads inside it make no request (HttpBaseOptions.front). Missing or short: none. Node ignores it. */
	front?: { opfs: string; bytes: number };
	/** Browsers, with `front`: local copies of the image after the front, in order, each starting where the one before ends (HttpBase.extendFront); the first that is missing, short or refused ends the list. Node ignores it. */
	parts?: Array<{ opfs: string; offset: number; bytes: number }>;
	/** With readOnly, as a distro image: its SHA-256 (hex), the stamp a snapshot records (distro.ts); with `remap`, of the image the guest sees, not of the served file. */
	sha256?: string;
}

/** The persistent data disk (browsers: IndexedDB or OPFS; see js/web/disk.ts openDataDisk()). */
export interface DataDiskSpec extends SpecCommon {
	kind: "data";
	/** A kwsparse image (gzipped or not), or "bundled": the kernel module's unkernel.datadisk section. */
	template: Uint8Array | "bundled";
	/** "persistent" (default; the caller holds the one-tab lock) or "snapshot" (memory only, e.g. another tab owns it; IndexedDB only). */
	mode?: "persistent" | "snapshot";
	/** Where it is kept: "idb" (IndexedDB, the default) or "opfs" (OPFS extent files; the kernel worker is a dedicated worker, inline it fails). */
	backend?: "idb" | "opfs";
	/** Store name and format version (default "kwdata", "v1"). */
	name?: string;
	version?: string;
	/** A store of its own beside others of this name and format: kwdisk:<name>-<version>-<instance>. */
	instance?: string;
	snapshotLimit?: number;
	/** The disk's size in bytes: a new or smaller saved disk is made or grown this large, never shrunk (openDataDisk()'s `size`). */
	size?: number;
}

export type DiskSpec = FileDiskSpec | HttpDiskSpec | DataDiskSpec;

/** The network device: a NetStack over a backend. */
export interface NetSpec extends SpecCommon {
	kind: "net";
	backend:
		| { kind: "direct" }
		| {
			kind: "wisp"; servers: string | string[]; headers?: Record<string, string>;
			/** Plain HTTP to these host names is answered with fetch() from these base URLs (net-fetch.ts fetchRoutes()). */
			routes?: Record<string, string>;
		};
	/** TCP and UDP to the gateway (10.0.2.2) go to the host's 127.0.0.1 (direct only). */
	hostLoopback?: boolean;
	mtu?: number;
	mac?: string;
	/**
	 * Join a tailnet: the guest reaches its peers (100.64.0.0/10, and with
	 * acceptRoutes their subnet routes) through a Tailscale node relayed over DERP, owning
	 * the node's address on a tailscale0 (guestAddress; else 10.0.2.15 is
	 * rewritten to it); everything else still goes to
	 * `backend`, unless an exit node is chosen (exitNode). Events (state to save, login URL, status) go to
	 * createKernel's `onTailscale`.
	 */
	tailscale?: TailscaleSpec;
	/** The guest's address, default 10.0.2.15, or with `lan` 10.0.2.(15 + n) (DHCP hands it out). */
	guest?: string;
	/** Phone `n` (0 to LAN_PEERS - 1) on a LAN with the browser's other phones, over the BroadcastChannel `channel`. */
	lan?: { channel: string; n: number };
}

/** A Tailscale node for the guest (NetSpec.tailscale; tailscale/client.ts TailscaleClientOptions). */
export interface TailscaleSpec {
	/** Coordination server, default https://controlplane.tailscale.com (headscale: its server_url). */
	controlURL?: string;
	/** Pre-auth key; without one, login is interactive (an "authurl" event). */
	authKey?: string;
	/** The node's host name, default "unkernel". */
	hostname?: string;
	/** The state of an earlier run ("state" events): the node's keys and registration. Keep it secret. */
	state?: ControlState;
	/** The control server's Noise key ("mkey:<hex>"): headscale serves GET /key without CORS, so a page must pass it. */
	controlPublicKey?: string;
	/** Register as an ephemeral node. */
	ephemeral?: boolean;
	/** ACL tags to request. */
	tags?: string[];
	/** Route the peers' subnet routes too (default false, as tailscaled's --accept-routes). */
	acceptRoutes?: boolean;
	/**
	 * An exit node: a peer (MagicDNS name, short or full, host name, or
	 * 100.x address) offering 0.0.0.0/0 that takes all the guest's IPv4
	 * traffic beyond the stack's own ranges, and its DNS (the netmap's
	 * resolvers, else 1.1.1.1 and 8.8.8.8, asked through it). While it is
	 * not usable that traffic is refused, never sent to `backend`.
	 * TailscaleClient.setExitNode() changes it at run time.
	 */
	exitNode?: string;
	/**
	 * Give the guest the node's IPv4 address (default true): a dummy
	 * `tailscale0` with it and routes for the tailnet (from the host,
	 * through kwtty; tailscale/guest.ts), after which its packets pass
	 * unrewritten. false, a guest without kwtty or `ip`, or a failed setup:
	 * NetStack rewrites 10.0.2.15 to it instead.
	 */
	guestAddress?: boolean;
}

export type NetBackendSpec = NetSpec["backend"];

/** What a factory gets besides its spec. */
export interface DeviceContext {
	/** The kernel module (for "bundled" templates). */
	module: WebAssembly.Module;
	log: (msg: string) => void;
	/** A save of disk `index` failed (e.g. QuotaExceededError); the guest sees EIO for that flush. */
	onDiskError: (index: number, error: unknown) => void;
	/** An HTTP disk's range was refused with `status` (403, 429): true to ask it again once (HttpBaseOptions.onRefused). */
	onRefused?: (status: number) => Promise<boolean>;
	/** The disk's index in the specs (-1: the distro image). */
	index: number;
	/** A Wisp backend's transport in place of a WebSocket per server (netBackendOf()'s `socket`). */
	socket?: WispBackendOptions["socket"];
}

export interface DeviceRegistry {
	disks: Record<string, (spec: never, ctx: DeviceContext) => Promise<BlockDevice> | BlockDevice>;
	backends: Record<string, (spec: never, ctx: DeviceContext) => NetBackend>;
}

/** The universal kinds: "http" disks with the overlay in memory, and Wisp. */
export const coreDevices: DeviceRegistry = {
	disks: {
		async http(spec: HttpDiskSpec, ctx: DeviceContext) {
			const opts = { chunkSize: spec.chunkSize, prefetch: spec.prefetch, readAhead: spec.readAhead, httpCache: spec.httpCache, log: ctx.log };
			const http = await HttpBase.open(spec.url, spec.readOnly ? { ...opts, strict: true } : opts);
			const base = spec.remap ? new RemapBase(http, { chunkSize: spec.remap.chunkSize, served: Uint32Array.from(spec.remap.served) }) : http;
			if (spec.readOnly) return new BaseDisk(base);
			return new CowDisk(base, { log: ctx.log });
		},
	},
	backends: {
		wisp: (spec: Extract<NetBackendSpec, { kind: "wisp" }>, ctx: DeviceContext) =>
			wispBackend(spec.servers, { headers: spec.headers, log: ctx.log, socket: ctx.socket }),
	},
};

/** A registry with `more`'s kinds added to (or replacing) `base`'s. */
export function extendDevices(base: DeviceRegistry, more: Partial<DeviceRegistry>): DeviceRegistry {
	return { disks: { ...base.disks, ...more.disks }, backends: { ...base.backends, ...more.backends } };
}

const isPlain = (x: unknown): x is Record<string, unknown> =>
	typeof x === "object" && x !== null && (Object.getPrototypeOf(x) === Object.prototype || Object.getPrototypeOf(x) === null);

/** A disk spec (plain data), not a BlockDevice object. */
export function isDiskSpec(x: unknown): x is DiskSpec {
	return isPlain(x) && typeof x.kind === "string" && typeof x.read !== "function";
}

/** A network spec, not a NetDevice or NetBackend object. */
export function isNetSpec(x: unknown): x is NetSpec {
	return isPlain(x) && x.kind === "net" && isPlain(x.backend);
}

function checkVersion(spec: SpecCommon & { kind: string }, what: string): void {
	if (spec.v !== undefined && spec.v !== DEVICE_SPEC_VERSION)
		throw new BootError("support", `${what} "${spec.kind}": spec version ${spec.v}, this SDK reads ${DEVICE_SPEC_VERSION}`);
}

/** A disk that a spec marked optional could not be built: why. */
export interface SkippedDisk {
	index: number;
	kind: string;
	reason: string;
}

/**
 * Build the disks: objects are passed through, specs built by `registry`
 * in order. Returns the devices and the optional specs left out.
 */
export async function buildDisks(items: ReadonlyArray<BlockDevice | DiskSpec>, registry: DeviceRegistry | undefined,
	ctx: Omit<DeviceContext, "index">): Promise<{ disks: BlockDevice[]; skipped: SkippedDisk[] }> {
	const disks: BlockDevice[] = [], skipped: SkippedDisk[] = [];
	for (let index = 0; index < items.length; index++) {
		const item = items[index]!;
		if (!isDiskSpec(item)) {
			disks.push(item);
			continue;
		}
		const make = registry?.disks[item.kind] as ((s: DiskSpec, c: DeviceContext) => Promise<BlockDevice> | BlockDevice) | undefined;
		try {
			checkVersion(item, "disk kind");
			if (!make) throw new BootError("support", `disk kind "${item.kind}" is not available on this platform`);
			disks.push(await make(item, { ...ctx, index }));
		} catch (e) {
			const reason = (e as Error)?.message ?? String(e);
			if (!item.optional) throw e instanceof BootError ? e : new BootError("boot", `disk ${index} (${item.kind}): ${reason}`, { cause: e });
			ctx.log(`[host] disk ${index} (${item.kind}) left out: ${reason}`);
			skipped.push({ index, kind: item.kind, reason });
		}
	}
	return { disks, skipped };
}

/** A spec's backend chain: its kind from `registry` (a Wisp one over `socket` when given), its fetch routes, then the shaper. */
export function netBackendOf(spec: NetSpec, registry: DeviceRegistry | undefined, ctx: Omit<DeviceContext, "index">,
	socket?: WispBackendOptions["socket"]): NetBackend & { shape(s: NetShape | null): void } {
	const make = registry?.backends[spec.backend.kind] as ((s: NetBackendSpec, c: DeviceContext) => NetBackend) | undefined;
	if (!make) throw new BootError("support", `network backend "${spec.backend.kind}" is not available on this platform`);
	const inner = make(spec.backend, { ...ctx, index: 0, ...(socket && { socket }) });
	const routes = spec.backend.kind === "wisp" ? spec.backend.routes : undefined;
	const routed = routes && Object.keys(routes).length ? fetchRoutes(inner, routes, { log: ctx.log }) : inner;
	return shapedBackend(routed);
}

/** Build the network device of a spec; `tunnel` is the spec's `tailscale` (or a worker's RemoteTunnel), built by the caller. */
export function buildNet(spec: NetSpec, registry: DeviceRegistry | undefined, ctx: Omit<DeviceContext, "index">, tunnel?: NetTunnel): NetStack | undefined {
	checkVersion(spec, "net");
	try {
		if (spec.tailscale && !tunnel) throw new BootError("support", "net.tailscale: this platform cannot load the Tailscale client (Platform.tailscale)");
		const guest = spec.lan ? lanGuest(spec.lan.n, spec.guest) : spec.guest;
		// Only the backend is shaped: a tunnel's traffic and a LAN beside it are not.
		const backend = netBackendOf(spec, registry, ctx);
		// The channel is this thread's (the kernel worker's), so the packets never pass the page.
		const lan = spec.lan && new LanLink({ n: spec.lan.n, channel: new BroadcastChannel(spec.lan.channel) as unknown as LanChannel });
		return new NetStack({ backend, tunnel, hostLoopback: spec.hostLoopback, mtu: spec.mtu, mac: spec.mac, guest, lan, log: ctx.log });
	} catch (e) {
		if (!spec.optional) throw e;
		ctx.log(`[host] network left out: ${(e as Error)?.message ?? e}`);
		return undefined;
	}
}

/** Where a running machine's Wisp moves (KernelHandle.netUse()): to servers, or to a MessagePort that carries it (net-port.ts). */
export type NetUse = { servers: readonly string[] } | { port: MessagePort };

/** Why netUse() refused: the machine has no network built from a spec. */
export const NO_NETWORK = "net-use: the machine has no network";

/** A port transport's name in the Wisp log, in place of a server's URL. */
const PORT_NAME = "message port";

/**
 * A running machine's network that can move (KernelHandle.netUse()): use() builds a backend as the boot did, with the
 * shape in force and the old one's fake addresses, swaps it in and closes the old one (its connections close once).
 */
export class NetSwitch {
	readonly stack: NetStack;
	#spec: NetSpec;
	#registry: DeviceRegistry | undefined;
	#ctx: Omit<DeviceContext, "index">;
	#shape: NetShape | null = null;
	#turn: Promise<unknown> = Promise.resolve();

	constructor(stack: NetStack, spec: NetSpec, registry: DeviceRegistry | undefined, ctx: Omit<DeviceContext, "index">) {
		this.stack = stack;
		this.#spec = spec;
		this.#registry = registry;
		this.#ctx = ctx;
	}

	/** The shape in force (null: none), on the backend now and on each one use() builds. */
	shape(s: NetShape | null): void {
		this.#shape = s;
		(this.stack.backend as Partial<ReturnType<typeof netBackendOf>>).shape?.(s);
	}

	use(to: NetUse): Promise<void> {
		const run = this.#turn.then(() => this.#use(to));
		this.#turn = run.catch(() => {});
		return run;
	}

	#use(to: NetUse): void {
		const port = "port" in to ? to.port : undefined;
		const servers = "servers" in to ? [...to.servers] : [PORT_NAME];
		if (!servers.length) throw new Error("net-use: no Wisp servers");
		const was = this.#spec.backend.kind === "wisp" ? this.#spec.backend : undefined;
		const backend = { kind: "wisp" as const, servers, ...(was?.headers && { headers: was.headers }), ...(was?.routes && { routes: was.routes }) };
		const next = netBackendOf({ ...this.#spec, backend }, this.#registry, this.#ctx, port && (() => portSocket(port)));
		next.shape(this.#shape);
		const old = this.stack.backend;
		const names = old.saveState?.();
		if (names) next.restoreState?.(names);
		this.stack.backend = next;
		old.close?.();
	}
}

/** Phone `n`'s address on the LAN, once `n` is a phone number, the platform has BroadcastChannel and `guest` (if given) is that address. */
function lanGuest(n: number, guest: string | undefined): string {
	if (!Number.isInteger(n) || n < 0 || n >= LAN_PEERS) throw new BootError("support", `net.lan: phone ${n} is not one of 0-${LAN_PEERS - 1}`);
	if (typeof BroadcastChannel !== "function") throw new BootError("support", "net.lan: this platform has no BroadcastChannel");
	const own = ip4str(ip4("10.0.2.15") + n);
	if (guest !== undefined && (!/^\d+\.\d+\.\d+\.\d+$/.test(guest) || lanPeerOf(ip4(guest)) !== n)) throw new BootError("support", `net.lan: phone ${n} is ${own}, not ${guest}`);
	return own;
}

/**
 * The node of a `net.tailscale` spec, its module imported now by `load`
 * (Platform.tailscale: the entries' tailscale-load.ts; nothing else
 * imports the client), started, with its events going to `onEvent`. It
 * runs on the caller's thread in both modes (worker-host.ts bridges it to
 * the worker's NetStack).
 */
export async function startTailscale(load: (() => Promise<typeof import("./tailscale/client.ts")>) | undefined, spec: TailscaleSpec,
	onEvent: ((e: TailscaleEvent) => void) | undefined, log: (msg: string) => void): Promise<TailscaleClient> {
	if (!load) throw new BootError("support", "net.tailscale: this platform cannot load the Tailscale client");
	let mod: typeof import("./tailscale/client.ts");
	try {
		mod = await load();
	} catch (e) {
		throw new BootError("download", `net.tailscale: loading the Tailscale client: ${(e as Error)?.message ?? e}`, { cause: e });
	}
	return mod.tailscaleFromSpec(spec, { onEvent, log });
}

/**
 * What can be read off a disk from another thread (a WorkerKernel's
 * disks): the BlockDevice's flags and flush count, and for a CowDisk its
 * overlay, store and counters.
 */
export interface DiskState {
	/** Its index in the `disks` option (/dev/wda is the first disk that was built; skipped ones take no letter). */
	index: number;
	kind: string;
	size: number;
	readOnly: boolean;
	/** Flushes reach storage that outlives the host (a file, IndexedDB). */
	persistent: boolean;
	flushSeq: number;
	/** A save is in flight. */
	saving: boolean;
	/** CowDisk: blocks that differ from the base (stored or in memory). */
	overlayBlocks?: number;
	/** CowDisk: bytes of block data held in memory. */
	memBytes?: number;
	/** CowDisk with a store: blocks the store holds, its name, whether it was seeded now, and its identity. */
	storedBlocks?: number;
	store?: string;
	seeded?: boolean;
	identity?: string;
	/** CowDisk: why it is not the persistent disk (e.g. "in memory only, started from the template"). */
	notice?: string;
	/** CowDisk: saves no longer reach the store (detached before an import or reset); OpfsDisk: its files are closed. */
	detached?: boolean;
	cow?: CowDiskStats;
	/** Where the data disk is kept: "idb" (a CowDisk with a store) or "opfs" (an OpfsDisk). */
	backend?: "idb" | "opfs";
	/** OpfsDisk: extent files and the bytes they hold (what the browser charges for; known once each was opened or sized). */
	extents?: number;
	storedBytes?: number;
	opfs?: OpfsDiskStats;
}

/** A snapshot of disk `d` (structured-cloneable). */
export function diskState(d: BlockDevice, index: number, kind: string): DiskState {
	const s: DiskState = {
		index, kind, size: d.size, readOnly: !!d.readOnly || !!((d.flags ?? 0) & F_RO),
		persistent: !!d.persistent, flushSeq: d.flushSeq ?? 0, saving: !!d.saving,
	};
	if (d instanceof OpfsDisk) {
		// overlayBlocks and storedBlocks: the bytes the files hold, in blocks (zeros inside them counted too).
		s.storedBytes = d.storedBytes;
		s.overlayBlocks = s.storedBlocks = Math.ceil(d.storedBytes / 4096);
		s.extents = d.extents;
		s.store = d.name;
		s.seeded = d.seeded;
		s.identity = d.identity;
		s.detached = d.detached;
		s.backend = "opfs";
		if (d.notice) s.notice = d.notice;
		s.opfs = { ...d.stats };
	}
	if (d instanceof CowDisk) {
		s.overlayBlocks = d.overlayBlocks;
		s.memBytes = d.memBytes;
		if (d.store) {
			s.storedBlocks = d.stored.size;
			s.store = d.store.name;
			s.seeded = d.seeded;
			s.identity = d.identity;
			s.detached = !d.persistent;
			s.backend = "idb";
		}
		if (d.notice) s.notice = d.notice;
		s.cow = { ...d.stats };
	}
	return s;
}
