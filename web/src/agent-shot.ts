// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The agent's screenshot: the phone's canvas, drawn fresh first (a hidden tab paints no frames), scaled to at most
// `max` on its long side, as PNG or JPEG in base64.

/** The picture's size: its long side at most max, never larger than the canvas; scale is its pixels per canvas pixel. */
export function shotSize(w: number, h: number, max: number): { w: number; h: number; scale: number } {
	const long = Math.max(w, h);
	const side = Math.max(1, Math.min(long, Math.floor(max)));
	const scale = side / long;
	const short = (v: number) => Math.max(1, Math.min(side, Math.round(v * scale)));
	return w >= h ? { w: side, h: short(h), scale } : { w: short(w), h: side, scale };
}

const JPEG_QUALITY = 0.8;

/**
 * draw(true) puts the newest picture on the canvas first; changed() is now()'s time of the last new picture, so
 * age_ms is how long the screen has not changed.
 */
export async function takeShot(o: {
	draw: (force: boolean) => boolean | null;
	canvas: HTMLCanvasElement;
	max: number;
	format: "png" | "jpeg";
	now: () => number;
	changed: () => number;
}): Promise<{ base64: string; mime: string; width: number; height: number; scale: number; age_ms: number }> {
	o.draw(true);
	const age_ms = Math.max(0, Math.round(o.now() - o.changed()));
	const size = shotSize(o.canvas.width, o.canvas.height, o.max);
	let src = o.canvas;
	if (size.w !== o.canvas.width || size.h !== o.canvas.height) {
		src = o.canvas.ownerDocument.createElement("canvas");
		src.width = size.w;
		src.height = size.h;
		const ctx = src.getContext("2d");
		if (!ctx) throw new Error("the screen could not be scaled");
		ctx.imageSmoothingQuality = "high";
		ctx.drawImage(o.canvas, 0, 0, size.w, size.h);
	}
	const mime = o.format === "jpeg" ? "image/jpeg" : "image/png";
	const blob = await new Promise<Blob | null>((resolve) => (o.format === "jpeg" ? src.toBlob(resolve, mime, JPEG_QUALITY) : src.toBlob(resolve, mime)));
	if (!blob) throw new Error("the screen could not be encoded");
	return { base64: base64(new Uint8Array(await blob.arrayBuffer())), mime, width: size.w, height: size.h, scale: size.scale, age_ms };
}

/** Bytes as base64, in pieces small enough for String.fromCharCode. */
export function base64(u: Uint8Array): string {
	let s = "";
	for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
	return btoa(s);
}
