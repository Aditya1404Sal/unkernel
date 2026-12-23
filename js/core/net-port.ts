// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// A Wisp transport over a MessagePort (wispBackend's `socket`): the kernel worker's end of the page's pipe. One Wisp
// packet per binary message both ways, its buffer moved; PortCtl messages mark the sessions.

/**
 * worker -> page: "open" at each transport open (a fresh Wisp session), "close"; page -> worker: "closed", and
 * "buffered" with the bytes the page still holds for the far end (the socket's bufferedAmount).
 */
export type PortCtl = { t: "open" } | { t: "close" } | { t: "closed" } | { t: "buffered"; n: number };

const OPEN = 1, CLOSED = 3;

/**
 * A WebSocket-shaped transport over `port` (the members wispBackend uses): "open" now, "close" once at close(), and
 * "closed" from the page closes it. The latest made on a port gets its messages; a closed one drops them.
 */
export function portSocket(port: MessagePort): WebSocket {
	let state = OPEN, buffered = 0;
	const end = () => {
		state = CLOSED;
		s.onclose?.();
	};
	const s = {
		binaryType: "arraybuffer" as BinaryType,
		get bufferedAmount() { return buffered; },
		get readyState() { return state; },
		onmessage: null as ((e: { data: ArrayBuffer }) => void) | null,
		onclose: null as (() => void) | null,
		onerror: null as (() => void) | null,
		send(d: Uint8Array) {
			if (state !== OPEN) return;
			// The packet's own buffer moves; a view into a larger (or shared) one is copied first.
			const own = d.byteOffset === 0 && d.buffer instanceof ArrayBuffer && d.byteLength === d.buffer.byteLength;
			const b = own ? d.buffer as ArrayBuffer : d.slice().buffer;
			port.postMessage(b, [b]);
		},
		close() {
			if (state !== OPEN) return;
			state = CLOSED;
			port.postMessage({ t: "close" } satisfies PortCtl);
			queueMicrotask(end);
		},
	};
	port.onmessage = (e: MessageEvent) => {
		if (state !== OPEN) return;
		if (e.data instanceof ArrayBuffer) return s.onmessage?.({ data: e.data });
		const m = e.data as PortCtl | null;
		if (m?.t === "closed") end();
		else if (m?.t === "buffered" && Number.isFinite(m.n)) buffered = m.n;
	};
	port.postMessage({ t: "open" } satisfies PortCtl);
	return s as unknown as WebSocket;
}
