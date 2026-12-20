// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the local network between the phones of one browser (net-lan.ts, NetStack's LAN route, buildNet's
// `lan`): two or three NetStacks over lanHub(), driven by synthetic guest frames.
//
//   node --test test/net-lan.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { ip4, ip4str, type NetBackend, type NetConnection, type NetStack } from "../js/core/net.ts";
import { LAN_PEERS, LanLink, lanBroadcast, lanHub, lanPeerOf, type LanChannel, type LanMessage } from "../js/core/net-lan.ts";
import { buildNet, type DeviceRegistry, type NetSpec } from "../js/core/devices.ts";
import { BootError } from "../js/core/load.ts";
import { Kernel } from "../js/core/kernel.ts";
import { GUEST, GUEST_MAC, csum, eth, ipv4, mkStack, parse, tcp, udp, until, type Parsed } from "./net-helpers.ts";

const FIN = 1, SYN = 2, RST = 4, PSH = 8, ACK = 16;
const GW_MAC = [0x52, 0x55, 10, 0, 2, 2];
const BCAST_MAC = [255, 255, 255, 255, 255, 255];
const enc = (s: string) => new TextEncoder().encode(s);
/** Phone n's address. */
const addr = (n: number) => ip4(`10.0.2.${15 + n}`);
/** Every message posted on the hub so far has been delivered, and what those deliveries caused has run. */
const settle = () => new Promise((r) => setTimeout(r, 0));

interface Phone { n: number; stack: NetStack; out: Parsed[] }

/** `count` phones over one hub; `posts` counts every message posted on it, `channel()` opens another of its channels. */
function lan(count: number, backend: Partial<NetBackend> = {}) {
	const hub = lanHub();
	const counter = { posts: 0 };
	const channel = (): LanChannel => {
		const ch = hub.channel();
		const post = ch.postMessage.bind(ch);
		ch.postMessage = (m) => {
			counter.posts++;
			post(m);
		};
		return ch;
	};
	const phone = (n: number): Phone => {
		const link = new LanLink({ n, channel: channel() });
		return { n, ...mkStack(backend, { guest: ip4str(addr(n)), lan: link, l4sums: false }) };
	};
	return { counter, channel, phone, phones: Array.from({ length: count }, (_, n) => phone(n)) };
}

const pseudo = (ip: Uint8Array, len: number) =>
	((ip[12]! << 8) | ip[13]!) + ((ip[14]! << 8) | ip[15]!) + ((ip[16]! << 8) | ip[17]!) + ((ip[18]! << 8) | ip[19]!) + ip[9]! + len;

/** The TCP or UDP checksum of an IP packet: whole, partial (the pseudo-header sum alone, as kwnet's offload leaves it), none (UDP 0) or bad. */
function form(ip: Uint8Array): "whole" | "partial" | "none" | "bad" {
	const ihl = (ip[0]! & 15) * 4, proto = ip[9]!, len = ((ip[2]! << 8) | ip[3]!) - ihl;
	const at = ihl + (proto === 6 ? 16 : 6);
	const field = (ip[at]! << 8) | ip[at + 1]!;
	if (proto === 17 && field === 0) return "none";
	const ps = pseudo(ip, len);
	if (csum(ip, ihl, len, ps) === 0) return "whole";
	return field === (~csum(ip, 0, 0, ps) & 0xffff) ? "partial" : "bad";
}

/** Fills a frame's TCP or UDP checksum: whole, or partial as a guest with checksum offload sends it. */
function fill(frame: Uint8Array, how: "whole" | "partial"): Uint8Array {
	const ip = frame.subarray(14);
	const ihl = (ip[0]! & 15) * 4, proto = ip[9]!, len = ((ip[2]! << 8) | ip[3]!) - ihl;
	const at = ihl + (proto === 6 ? 16 : 6);
	ip[at] = 0; ip[at + 1] = 0;
	const ps = pseudo(ip, len);
	let v = how === "whole" ? csum(ip, ihl, len, ps) : ~csum(ip, 0, 0, ps) & 0xffff;
	if (proto === 17 && how === "whole" && v === 0) v = 0xffff;
	ip[at] = v >> 8; ip[at + 1] = v & 255;
	return frame;
}

/** A DHCP message from the guest: `type` (1 DISCOVER, 3 REQUEST), asking for `want` (option 50) and with `ciaddr` if given. */
function dhcp(type: number, o: { want?: number; ciaddr?: number } = {}): Uint8Array {
	const p = new Uint8Array(250);
	const dv = new DataView(p.buffer);
	p[0] = 1; p[1] = 1; p[2] = 6; p.set([1, 2, 3, 4], 4); p.set(GUEST_MAC, 28);
	if (o.ciaddr) dv.setUint32(12, o.ciaddr);
	dv.setUint32(236, 0x63825363);
	let i = 240;
	p.set([53, 1, type], i); i += 3;
	if (o.want) { p.set([50, 4], i); dv.setUint32(i + 2, o.want); i += 6; }
	p[i] = 255;
	return p;
}

/** A DHCP reply's message type, yiaddr and options by code. */
function reply(r: Parsed): { type: number; yiaddr: string; opts: Map<number, number[]> } {
	const p = r.payload, opts = new Map<number, number[]>();
	for (let i = 240; i < p.length && p[i] !== 255;) {
		if (p[i] === 0) { i++; continue; }
		opts.set(p[i]!, [...p.subarray(i + 2, i + 2 + p[i + 1]!)]);
		i += 2 + p[i + 1]!;
	}
	return { type: opts.get(53)?.[0] ?? 0, yiaddr: ip4str(new DataView(p.buffer, p.byteOffset).getUint32(16)), opts };
}

const macs = (r: Parsed) => [[...r.f.subarray(0, 6)], [...r.f.subarray(6, 12)]];

/** A Kernel that never runs, so no guest takes the frames queued for it. */
function idleKernel(): Kernel {
	const module = new WebAssembly.Module(new Uint8Array([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0]));
	return new Kernel({ module, write: () => {}, log: () => {} });
}

test("lanPeerOf and lanBroadcast: phone n is 10.0.2.(15 + n) for 8 phones; the subnet's broadcast, 255.255.255.255 and 224.0.0.0/4 are every phone's", () => {
	assert.equal(LAN_PEERS, 8);
	assert.deepEqual([14, 15, 16, 17, 18, 19, 20, 21, 22, 23].map((o) => lanPeerOf(ip4(`10.0.2.${o}`))), [null, 0, 1, 2, 3, 4, 5, 6, 7, null]);
	assert.equal(lanPeerOf(ip4("10.0.3.15")), null);
	assert.equal(lanPeerOf(ip4("10.0.2.2")), null);
	for (const a of ["10.0.2.255", "255.255.255.255", "224.0.0.251", "239.255.255.250"]) assert.equal(lanBroadcast(ip4(a)), true, a);
	for (const a of ["10.0.2.16", "10.0.3.255", "8.8.8.8", "240.0.0.1", "223.255.255.255"]) assert.equal(lanBroadcast(ip4(a)), false, a);
});

test("lanHub: what one channel posts the others get on a microtask as a copy; a closed channel gets nothing and cannot post", async () => {
	const hub = lanHub();
	const chs = [hub.channel(), hub.channel(), hub.channel()];
	const got: unknown[][] = [[], [], []];
	chs.forEach((c, i) => { c.onmessage = (ev) => got[i]!.push(ev.data); });
	const ip = Uint8Array.of(1, 2, 3);
	chs[0]!.postMessage({ ip });
	assert.deepEqual(got.map((g) => g.length), [0, 0, 0]);
	await settle();
	assert.deepEqual(got.map((g) => g.length), [0, 1, 1]);
	const copy = (got[1]![0] as { ip: Uint8Array }).ip;
	assert.notEqual(copy, ip);
	assert.deepEqual(copy, ip);
	chs[2]!.close();
	chs[0]!.postMessage({ ip });
	await settle();
	assert.deepEqual(got.map((g) => g.length), [0, 2, 1]);
	assert.throws(() => chs[2]!.postMessage({ ip }));
});

test("LanLink: takes only v 1 messages for its number or every phone, from another number, and posts nothing on its own", async () => {
	const hub = lanHub();
	const peer = hub.channel(), mine = hub.channel();
	let posts = 0;
	const post = mine.postMessage.bind(mine);
	mine.postMessage = (m) => { posts++; post(m); };
	const link = new LanLink({ n: 3, channel: mine });
	assert.equal(link.n, 3);
	const got: Uint8Array[] = [];
	link.onPacket = (ip) => got.push(ip);
	const ip = Uint8Array.of(0x45, 0, 0, 20);
	for (const m of [null, 7, { v: 2, from: 0, to: 3, ip }, { v: 1, from: 3, to: 3, ip }, { v: 1, from: 0, to: 4, ip },
		{ v: 1, from: 0, to: 3, ip: [0x45, 0, 0, 20] }, { v: 1, from: LAN_PEERS, to: 3, ip }, { v: 1, from: 0, to: 3, ip }, { v: 1, from: 5, to: -1, ip }]) {
		peer.postMessage(m);
	}
	await settle();
	assert.equal(got.length, 2);
	assert.equal(posts, 0);
	const heard: unknown[] = [];
	peer.onmessage = (ev) => heard.push(ev.data);
	link.send(ip, 0);
	link.send(ip, -1);
	await settle();
	assert.deepEqual(heard, [{ v: 1, from: 3, to: 0, ip }, { v: 1, from: 3, to: -1, ip }]);
	link.close();
	assert.doesNotThrow(() => link.send(ip, 0));
	peer.postMessage({ v: 1, from: 0, to: 3, ip });
	await settle();
	assert.equal(heard.length, 2);
	assert.equal(got.length, 2);
});

test("lan: DHCP hands out the guest option's address (10.0.2.16) with the lease and broadcast as before", async () => {
	const { phones: [, p1], counter } = lan(2);
	p1!.stack.send(udp(68, 0xffffffff, 67, dhcp(1), 0));
	p1!.stack.send(udp(68, 0xffffffff, 67, dhcp(3, { want: addr(1) }), 0));
	assert.equal(p1!.out.length, 2);
	const [offer, ack] = p1!.out.map(reply);
	assert.equal(offer!.type, 2);
	assert.equal(ack!.type, 5);
	for (const r of [offer!, ack!]) {
		assert.equal(r.yiaddr, "10.0.2.16");
		assert.deepEqual(r.opts.get(51), [0, 1, 0x51, 0x80]); // 86400 s
		assert.deepEqual(r.opts.get(28), [10, 0, 2, 255]);
		assert.deepEqual(r.opts.get(1), [255, 255, 255, 0]);
		assert.deepEqual(r.opts.get(3), [10, 0, 2, 2]);
		assert.deepEqual(r.opts.get(6), [10, 0, 2, 3]);
	}
	for (const r of p1!.out) {
		assert.equal(r.dst, 0xffffffff);
		assert.deepEqual(macs(r), [BCAST_MAC, GW_MAC]);
	}
	await settle();
	assert.equal(counter.posts, 0);
});

test("lan: a DHCP request for 10.0.2.15 on phone 1 gets an ACK for 10.0.2.16, and its DISCOVER then gets 10.0.2.16", async () => {
	const { phones: [p0, p1], counter } = lan(2);
	p1!.stack.send(udp(68, 0xffffffff, 67, dhcp(3, { want: addr(0) }), 0)); // init-reboot: option 50
	p1!.stack.send(udp(68, ip4("10.0.2.2"), 67, dhcp(3, { ciaddr: addr(0) }), addr(0))); // renewing: ciaddr, unicast
	p1!.stack.send(udp(68, 0xffffffff, 67, dhcp(3, { ciaddr: addr(0) }), addr(0))); // rebinding: ciaddr, broadcast
	p1!.stack.send(udp(68, 0xffffffff, 67, dhcp(1), 0));
	assert.deepEqual(p1!.out.map((r) => [reply(r).type, reply(r).yiaddr]),
		[[5, "10.0.2.16"], [5, "10.0.2.16"], [5, "10.0.2.16"], [2, "10.0.2.16"]]);
	await settle();
	assert.equal(counter.posts, 0);
	assert.equal(p0!.out.length, 0);
});

test("lan: ARP answers every other 10.0.2.x with the gateway's MAC, never the guest's own (10.0.2.16)", () => {
	const { phones: [, p1] } = lan(2);
	const arp = (tip: number) => {
		const a = new Uint8Array(28);
		const dv = new DataView(a.buffer);
		dv.setUint16(0, 1); dv.setUint16(2, 0x0800); a[4] = 6; a[5] = 4; dv.setUint16(6, 1);
		a.set(GUEST_MAC, 8); dv.setUint32(14, addr(1)); dv.setUint32(24, tip);
		return eth(0x0806, a, BCAST_MAC);
	};
	p1!.stack.send(arp(addr(0)));
	p1!.stack.send(arp(addr(2)));
	p1!.stack.send(arp(addr(1)));
	assert.deepEqual(p1!.out.map((r) => [ip4str(r.dv.getUint32(28)), [...r.f.subarray(22, 28)]]),
		[["10.0.2.15", GW_MAC], ["10.0.2.17", GW_MAC]]);
});

test("lan: a TCP SYN from phone 0 to 10.0.2.16 reaches phone 1's guest as a frame with whole checksums, and its SYN-ACK comes back to phone 0", async () => {
	const { phones: [p0, p1], counter } = lan(2);
	const mss = [2, 4, 0x05, 0xb4];
	const syn = fill(tcp(40000, addr(1), 8080, 1000, 0, SYN, undefined, mss, addr(0)), "whole");
	p0!.stack.send(syn);
	await settle();
	assert.equal(p0!.stack.tcp.size, 0);
	assert.equal(p0!.out.length, 0);
	assert.equal(p1!.out.length, 1);
	const got = p1!.out[0]!;
	assert.deepEqual(macs(got), [GUEST_MAC, GW_MAC]);
	assert.deepEqual(got.f.subarray(14), syn.subarray(14));
	assert.equal(form(got.f.subarray(14)), "whole");
	const strict = parse(got.f); // IP and TCP checksums checked
	assert.deepEqual([strict.src, strict.dst, strict.sport, strict.dport, strict.flags], [addr(0), addr(1), 40000, 8080, SYN]);
	p1!.stack.send(fill(tcp(8080, addr(0), 40000, 5000, 1001, SYN | ACK, undefined, mss, addr(1)), "whole"));
	await settle();
	assert.equal(p1!.stack.tcp.size, 0);
	assert.equal(p0!.out.length, 1);
	const back = parse(p0!.out[0]!.f);
	assert.deepEqual([back.src, back.dst, back.sport, back.dport, back.flags, back.ack], [addr(1), addr(0), 8080, 40000, SYN | ACK, 1001]);
	assert.deepEqual(macs(back), [GUEST_MAC, GW_MAC]);
	assert.equal(counter.posts, 2);
});

test("lan: a 64 KiB TSO segment crosses as one packet, as sent, and reaches the other guest unchanged (length and checksum form)", async () => {
	const { phones: [p0, p1], counter } = lan(2);
	const ts = [1, 1, 8, 10, 0, 0, 0, 1, 0, 0, 0, 2];
	const data = Uint8Array.from({ length: 65212 - 20 - 32 }, (_, i) => (i * 13 + (i >>> 9)) & 255);
	const seg = fill(tcp(40000, addr(1), 8080, 1001, 5001, ACK | PSH, data, ts, addr(0)), "partial");
	assert.equal(seg.length - 14, 65212);
	assert.equal(form(seg.subarray(14)), "partial");
	p0!.stack.send(seg);
	await settle();
	assert.equal(counter.posts, 1);
	assert.equal(p0!.out.length, 0);
	assert.equal(p1!.out.length, 1);
	const ip = p1!.out[0]!.f.subarray(14);
	assert.equal(ip.length, 65212);
	assert.equal(form(ip), "partial");
	assert.deepEqual(ip, seg.subarray(14));
	assert.deepEqual(p0!.stack.stats.lan, { tx: 1, rx: 0, dropped: 0 });
	assert.deepEqual(p1!.stack.stats.lan, { tx: 0, rx: 1, dropped: 0 });
});

test("lan: a checksum-offloaded UDP datagram crosses as sent and reaches the other guest unchanged", async () => {
	const { phones: [p0, p1], counter } = lan(2);
	const dgram = fill(udp(40001, addr(1), 9000, enc("checksum offloaded"), addr(0)), "partial");
	const padded = new Uint8Array(dgram.length + 6); // Ethernet padding is not part of the packet
	padded.set(dgram);
	p0!.stack.send(padded);
	await settle();
	assert.equal(counter.posts, 1);
	assert.equal(p1!.out.length, 1);
	const ip = p1!.out[0]!.f.subarray(14);
	assert.deepEqual(ip, dgram.subarray(14));
	assert.equal(form(ip), "partial");
	assert.equal(p1!.out[0]!.dport, 9000);
});

test("lan: a broadcast to 10.0.2.255 and to 255.255.255.255 reaches every other phone with the broadcast MAC, never the sender", async () => {
	const { phones: [p0, p1, p2] } = lan(3);
	for (const dst of [ip4("10.0.2.255"), 0xffffffff]) p0!.stack.send(fill(udp(38439, dst, 7777, enc("wd-bcast"), addr(0)), "partial"));
	await settle();
	assert.equal(p0!.out.length, 0);
	for (const p of [p1!, p2!]) {
		assert.deepEqual(p.out.map((r) => ip4str(r.dst!)), ["10.0.2.255", "255.255.255.255"]);
		for (const r of p.out) {
			assert.deepEqual(macs(r), [BCAST_MAC, GW_MAC]);
			assert.equal(r.src, addr(0));
		}
	}
	p2!.stack.send(udp(38440, ip4("10.0.2.255"), 7777, enc("from 2"), addr(2)));
	await settle();
	assert.deepEqual([p0!, p1!, p2!].map((p) => p.out.length), [1, 3, 2]);
	assert.equal(p0!.out[0]!.src, addr(2));
});

test("lan: mDNS to 224.0.0.251 reaches every other phone with MAC 01:00:5e:00:00:fb", async () => {
	const { phones: [p0, p1, p2], counter } = lan(3);
	p0!.stack.send(fill(udp(5353, ip4("224.0.0.251"), 5353, enc("mdns"), addr(0)), "whole"));
	p0!.stack.send(udp(1900, ip4("239.255.255.250"), 1900, enc("ssdp"), addr(0)));
	// IGMP stays dropped: a membership report never crosses.
	p0!.stack.send(ipv4(2, addr(0), ip4("224.0.0.22"), Uint8Array.of(0x22, 0, 0xfa, 0x04, 0, 0, 0, 1, 4, 0, 0, 0, 224, 0, 0, 251)));
	await settle();
	assert.equal(counter.posts, 2);
	assert.equal(p0!.out.length, 0);
	for (const p of [p1!, p2!]) {
		assert.deepEqual(p.out.map((r) => ip4str(r.dst!)), ["224.0.0.251", "239.255.255.250"]);
		assert.deepEqual(macs(p.out[0]!), [[1, 0, 0x5e, 0, 0, 0xfb], GW_MAC]);
		assert.deepEqual(macs(p.out[1]!), [[1, 0, 0x5e, 0x7f, 0xff, 0xfa], GW_MAC]);
	}
});

test("lan: one broadcast across three phones is exactly one post on the hub, and nothing crosses after it", async () => {
	const { phones, counter } = lan(3);
	phones[0]!.stack.send(udp(38439, 0xffffffff, 7777, enc("once"), addr(0)));
	for (let i = 0; i < 5; i++) await settle();
	await new Promise((r) => setTimeout(r, 20));
	assert.equal(counter.posts, 1);
	assert.deepEqual(phones.map((p) => p.out.length), [0, 1, 1]);
	assert.deepEqual(phones.map((p) => p.stack.stats.lan), [{ tx: 1, rx: 0, dropped: 0 }, { tx: 0, rx: 1, dropped: 0 }, { tx: 0, rx: 1, dropped: 0 }]);
});

test("lan: DHCP broadcasts stay in the stack; DNS and internet traffic still go to the backend", async () => {
	const seen = { lookups: [] as string[], connects: [] as string[], udps: [] as string[] };
	const conn: NetConnection = { write() {}, end() {}, destroy() {}, pause() {}, resume() {}, buffered: 0 };
	const { phones: [p0, p1], counter } = lan(2, {
		lookup: async (name) => { seen.lookups.push(name); return ["93.184.215.14"]; },
		connect: (a) => { seen.connects.push(`${a.host}:${a.port}`); return conn; },
		udp: (a) => { seen.udps.push(`${a.host}:${a.port}`); return { send() {}, close() {} }; },
	});
	p0!.stack.send(udp(68, 0xffffffff, 67, dhcp(1), 0));
	p0!.stack.send(udp(68, 0xffffffff, 67, dhcp(3, { ciaddr: addr(0) }), addr(0))); // a rebinding REQUEST from the guest's address
	const q = Uint8Array.from([0, 7, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 7, ...enc("example"), 3, ...enc("com"), 0, 0, 1, 0, 1]);
	p0!.stack.send(udp(5300, ip4("10.0.2.3"), 53, q, addr(0)));
	p0!.stack.send(tcp(40000, ip4("93.184.215.14"), 443, 1000, 0, SYN, undefined, [], addr(0)));
	p0!.stack.send(udp(40002, ip4("8.8.8.8"), 123, enc("ntp"), addr(0)));
	await until(() => p0!.out.length >= 3);
	await settle();
	assert.deepEqual(p0!.out.slice(0, 2).map((r) => [reply(r).type, reply(r).yiaddr]), [[2, "10.0.2.15"], [5, "10.0.2.15"]]);
	assert.equal(p0!.out[2]!.sport, 53);
	assert.deepEqual(seen, { lookups: ["example.com"], connects: ["93.184.215.14:443"], udps: ["8.8.8.8:123"] });
	assert.equal(counter.posts, 0);
	assert.equal(p1!.out.length, 0);
	assert.deepEqual(p0!.stack.stats.lan, { tx: 0, rx: 0, dropped: 0 });
	p0!.stack.close();
	p1!.stack.close();
});

test("lan: the receiver drops a packet from a source off the LAN, from its own address, or for another phone's address", async () => {
	const { phones: [, p1], channel } = lan(2);
	const raw = channel();
	const pkt = (src: number, dst: number) => udp(40000, dst, 9000, enc("x"), src).slice(14);
	const post = (ip: Uint8Array, to = 1) => raw.postMessage({ v: 1, from: 0, to, ip } satisfies LanMessage);
	post(pkt(ip4("8.8.8.8"), addr(1))); // off the LAN
	post(pkt(ip4("10.0.2.2"), addr(1))); // the gateway: the subnet, not a phone
	post(pkt(addr(1), addr(1))); // its own address
	post(pkt(addr(0), addr(2)), -1); // another phone's address
	post(pkt(addr(0), ip4("10.0.2.3"))); // the stack's DNS address
	post(Uint8Array.of(0x45, 0, 0, 10)); // malformed
	post(pkt(addr(0), addr(1))); // taken
	await settle();
	assert.equal(p1!.out.length, 1);
	assert.deepEqual([p1!.out[0]!.src, p1!.out[0]!.dst], [addr(0), addr(1)]);
	assert.deepEqual(p1!.stack.stats.lan, { tx: 0, rx: 1, dropped: 6 });
});

test("lan: the receiver drops a packet whose source address is not the sending phone's", async () => {
	const { phones: [, p1], channel } = lan(2);
	const raw = channel();
	const ip = udp(40000, addr(1), 9000, enc("x"), addr(3)).slice(14);
	raw.postMessage({ v: 1, from: 0, to: 1, ip } satisfies LanMessage); // phone 0 with phone 3's address
	raw.postMessage({ v: 1, from: 3, to: 1, ip } satisfies LanMessage);
	await settle();
	assert.equal(p1!.out.length, 1);
	assert.equal(p1!.out[0]!.src, addr(3));
	assert.deepEqual(p1!.stack.stats.lan, { tx: 0, rx: 1, dropped: 1 });
});

test("lan: DHCP both ways (UDP to port 67 and to port 68) stays in the stack", async () => {
	const { phones: [p0, p1], channel, counter } = lan(2);
	// A DHCP server on phone 0 answering every phone or phone 1, and a client asking on the subnet's broadcast.
	p0!.stack.send(udp(67, 0xffffffff, 68, enc("offer"), addr(0)));
	p0!.stack.send(udp(67, addr(1), 68, enc("offer"), addr(0)));
	p0!.stack.send(udp(68, ip4("10.0.2.255"), 67, enc("discover"), addr(0)));
	await settle();
	assert.equal(counter.posts, 0);
	assert.deepEqual(p0!.stack.stats.lan, { tx: 0, rx: 0, dropped: 0 });
	const raw = channel();
	for (const [sport, dst, dport] of [[67, 0xffffffff, 68], [67, addr(1), 68], [68, 0xffffffff, 67]] as const) {
		raw.postMessage({ v: 1, from: 0, to: dst === addr(1) ? 1 : -1, ip: udp(sport, dst, dport, enc("dhcp"), addr(0)).slice(14) } satisfies LanMessage);
	}
	await settle();
	assert.equal(p1!.out.length, 0);
	assert.deepEqual(p1!.stack.stats.lan, { tx: 0, rx: 0, dropped: 3 });
});

test("lan: IPv6, truncated and malformed packets from the LAN are dropped and counted and nothing throws; a 65,535-byte one goes in", async () => {
	const { phones: [, p1], channel } = lan(2);
	const raw = channel();
	const post = (ip: Uint8Array) => raw.postMessage({ v: 1, from: 0, to: 1, ip } satisfies LanMessage);
	const v6 = new Uint8Array(48);
	v6[0] = 0x60; v6[5] = 8; v6[6] = 17; v6[7] = 64;
	post(v6);
	const good = udp(40000, addr(1), 9000, enc("whole"), addr(0)).slice(14);
	post(good.slice(0, good.length - 3)); // its total length says more than there is
	const zero = good.slice();
	zero[2] = 0; zero[3] = 0; // total length 0
	post(zero);
	const header = good.slice();
	header[0] = 0x4f; // a 60-byte header in a 33-byte packet
	post(header);
	post(new Uint8Array(0));
	post(Uint8Array.of(0x45));
	const max = udp(40000, addr(1), 9000, new Uint8Array(65535 - 28), addr(0)).slice(14);
	assert.equal(max.length, 65535);
	assert.doesNotThrow(() => post(max));
	await settle();
	assert.equal(p1!.out.length, 1);
	assert.equal(p1!.out[0]!.f.length, 14 + 65535);
	assert.deepEqual(p1!.stack.stats.lan, { tx: 0, rx: 1, dropped: 6 });
});

test("lan: a phone whose kernel takes no frames queues at most 1024 frames or 8 MiB from the LAN and counts the rest as dropped", async () => {
	const { phones: [p0, p1] } = lan(2);
	const k = idleKernel();
	p1!.stack.attach(k);
	for (let i = 0; i < 10_000; i++) p0!.stack.send(udp(40000, addr(1), 9000, enc("state"), addr(0)));
	await settle();
	assert.equal(k.netRx.length, 1024);
	assert.deepEqual(p1!.stack.stats.lan, { tx: 0, rx: 1024, dropped: 10_000 - 1024 });
	// The guest takes one frame: one more goes in.
	const recv = k.netImports().wasm_driver_net_recv as (buf: bigint, max: bigint) => bigint;
	recv(0n, 0n);
	p0!.stack.send(udp(40000, addr(1), 9000, enc("state"), addr(0)));
	p0!.stack.send(udp(40000, addr(1), 9000, enc("state"), addr(0)));
	await settle();
	assert.equal(k.netRx.length, 1024);
	assert.deepEqual(p1!.stack.stats.lan, { tx: 0, rx: 1025, dropped: 10_000 - 1024 + 1 });
	// 64 KiB packets stop at 8 MiB.
	const { phones: [q0, q1] } = lan(2);
	const k2 = idleKernel();
	q1!.stack.attach(k2);
	const big = fill(tcp(40000, addr(1), 8080, 1, 1, ACK, new Uint8Array(65212 - 40), [], addr(0)), "partial");
	for (let i = 0; i < 200; i++) q0!.stack.send(big);
	await settle();
	const bytes = k2.netRx.reduce((n, f) => n + f.length, 0);
	assert.ok(bytes <= 8 * 1024 * 1024, `${bytes} bytes queued`);
	assert.equal(k2.netRx.length, Math.floor(8 * 1024 * 1024 / (14 + 65212)));
	assert.deepEqual(q1!.stack.stats.lan, { tx: 0, rx: k2.netRx.length, dropped: 200 - k2.netRx.length });
});

test("lan: a peer that goes away mid-transfer: packets to it go nowhere and nothing throws; a new peer on that number answers with its own stack", async () => {
	const { phones: [p0, p1], phone } = lan(2);
	const seg = (seq: number) => fill(tcp(40000, addr(1), 8080, seq, 5001, ACK | PSH, enc("data"), [], addr(0)), "partial");
	p0!.stack.send(seg(1001));
	await settle();
	assert.equal(p1!.out.length, 1);
	p1!.stack.close();
	assert.doesNotThrow(() => {
		p0!.stack.send(seg(1005));
		p0!.stack.send(seg(1009));
		p1!.stack.send(fill(tcp(8080, addr(0), 40000, 5001, 1005, ACK, undefined, [], addr(1)), "whole"));
	});
	await settle();
	assert.equal(p1!.out.length, 1);
	assert.equal(p0!.out.length, 0);
	assert.equal(p0!.stack.stats.lan!.tx, 3);
	const q1 = phone(1); // the number's next tab
	p0!.stack.send(seg(1013));
	await settle();
	assert.equal(q1.out.length, 1);
	assert.equal(q1.out[0]!.seq, 1013);
	q1.stack.send(fill(tcp(8080, addr(0), 40000, 0, 1017, RST | ACK, undefined, [], addr(1)), "whole"));
	await settle();
	assert.equal(p0!.out.length, 1);
	assert.equal(p0!.out[0]!.flags, RST | ACK);
	assert.equal(p1!.out.length, 1);
});

test("lan: stats count packets sent, taken and dropped", async () => {
	const { phones: [p0, p1], channel } = lan(2);
	p0!.stack.send(udp(40000, addr(1), 9000, enc("one"), addr(0)));
	p0!.stack.send(udp(40000, ip4("10.0.2.255"), 9000, enc("all"), addr(0)));
	p0!.stack.send(udp(40000, addr(5), 9000, enc("nobody"), addr(0))); // a number no tab runs: sent, taken by none
	channel().postMessage({ v: 1, from: 0, to: -1, ip: udp(40000, addr(2), 9000, enc("not 1's"), addr(0)).slice(14) } satisfies LanMessage);
	await settle();
	assert.deepEqual(p0!.stack.stats.lan, { tx: 3, rx: 0, dropped: 0 });
	assert.deepEqual(p1!.stack.stats.lan, { tx: 0, rx: 2, dropped: 1 });
	p1!.stack.send(fill(tcp(9000, addr(0), 40000, 1, 1, ACK | FIN, undefined, [], addr(1)), "partial"));
	await settle();
	assert.deepEqual(p0!.stack.stats.lan, { tx: 3, rx: 1, dropped: 0 });
	assert.deepEqual(p1!.stack.stats.lan, { tx: 1, rx: 2, dropped: 1 });
	assert.deepEqual([p0!.stack.stats.rx, p0!.stack.stats.tx], [3, 1]);
});

test("lan: without a link the stack drops broadcast and refuses the subnet as before", () => {
	const { stack, out } = mkStack({});
	assert.equal(stack.guest, GUEST);
	assert.equal(stack.lan, undefined);
	assert.equal(stack.stats.lan, undefined);
	stack.send(udp(7777, 0xffffffff, 7777, enc("b")));
	stack.send(udp(5353, ip4("224.0.0.251"), 5353, enc("m")));
	assert.equal(out.length, 0);
	stack.send(udp(7777, ip4("10.0.2.255"), 7777, enc("b")));
	stack.send(udp(9000, addr(1), 9000, enc("u")));
	assert.deepEqual(out.map((r) => [r.proto, r.icmpType]), [[1, 3], [1, 3]]);
	stack.send(tcp(40000, addr(1), 8080, 1000, 0, SYN));
	assert.equal(out.length, 3);
	assert.deepEqual([out[2]!.src, out[2]!.flags], [addr(1), RST | ACK]);
});

test("buildNet: spec.lan makes a LanLink on its channel with number n; spec.guest sets the guest's address; close() closes the channel", async () => {
	const hub = lanHub();
	const made: { name: string; closed: boolean }[] = [];
	const saved = globalThis.BroadcastChannel;
	globalThis.BroadcastChannel = function (name: string) {
		const ch = hub.channel(), rec = { name, closed: false };
		made.push(rec);
		const close = ch.close.bind(ch);
		ch.close = () => { rec.closed = true; close(); };
		return ch;
	} as unknown as typeof BroadcastChannel;
	try {
		const backend = { connect() { throw new Error("no backend"); }, lookup: async () => [] } as unknown as NetBackend;
		const registry: DeviceRegistry = { disks: {}, backends: { direct: () => backend } };
		const ctx = { module: undefined as unknown as WebAssembly.Module, log: () => {}, onDiskError: () => {} };
		const base: NetSpec = { kind: "net", backend: { kind: "direct" } };
		const net = buildNet({ ...base, guest: "10.0.2.17", lan: { channel: "wasmdroid.lan.test", n: 2 } }, registry, ctx)!;
		assert.deepEqual(made, [{ name: "wasmdroid.lan.test", closed: false }]);
		assert.equal(net.guest, addr(2));
		assert.equal(net.lan?.n, 2);
		const frames: Uint8Array[] = [];
		net.output = (f) => frames.push(f);
		const peer = hub.channel();
		const heard: LanMessage[] = [];
		peer.onmessage = (ev) => heard.push(ev.data as LanMessage);
		net.send(udp(40000, addr(0), 9000, enc("hi"), addr(2)));
		const answer = { v: 1, from: 0, to: 2, ip: udp(9000, addr(2), 40000, enc("ho"), addr(0)).slice(14) } satisfies LanMessage;
		peer.postMessage(answer);
		await settle();
		assert.deepEqual(heard.map((m) => [m.v, m.from, m.to, m.ip.length]), [[1, 2, 0, 30]]);
		assert.equal(frames.length, 1);
		net.close();
		assert.equal(made[0]!.closed, true);
		peer.postMessage(answer);
		await settle();
		assert.equal(frames.length, 1);

		const plain = buildNet({ ...base, guest: "10.0.2.16" }, registry, ctx)!;
		assert.equal(plain.guest, addr(1));
		assert.equal(plain.lan, undefined);
		const numbered = buildNet({ ...base, lan: { channel: "wasmdroid.lan.test", n: 3 } }, registry, ctx)!;
		assert.equal(numbered.guest, addr(3));
		numbered.close();
		assert.equal(made.length, 2);
		// A number off the LAN, or an address that is not the number's, is refused before a channel opens.
		assert.throws(() => buildNet({ ...base, lan: { channel: "c", n: LAN_PEERS } }, registry, ctx), BootError);
		assert.throws(() => buildNet({ ...base, lan: { channel: "c", n: 1.5 } }, registry, ctx), BootError);
		assert.throws(() => buildNet({ ...base, guest: "10.0.2.15", lan: { channel: "c", n: 1 } }, registry, ctx), BootError);
		assert.equal(made.length, 2);
	} finally {
		globalThis.BroadcastChannel = saved;
	}
});
