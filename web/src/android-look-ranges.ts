// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The image ranges a look switch reads, per served image: one data file each in look-ranges/ (named after the served
// file, made by look-ranges.mjs from the request logs of guest runs), found by the served file's SHA-256. An image
// without one has no look prefetch; a new image needs its file made from its own runs. Only the images this release's
// page serves are listed. A look's ranges are past the image front, which a visit with a set stores before Android
// starts; its front list holds the reads inside the front, which only a phone with no front stored (a received phone)
// requests: a disk with its front skips them (HttpBase.fetchRange).

import android5872c7aa99d993ed from "./look-ranges/android-5872c7aa99d993ed.ts";
import android253a25a21561e086 from "./look-ranges/android-253a25a21561e086.ts";
import androidfff1f49ee9fff73f from "./look-ranges/android-fff1f49ee9fff73f.ts";

/** A look's ranges of the served image, [offset, bytes] (served offsets), in the order Android first read them. */
export type LookRangeList = ReadonlyArray<readonly [number, number]>;

/**
 * One look's ranges past the image front; `partial`: no switch to it was recorded with its reads cold, so ranges may be
 * missing. `front`: its ranges inside the front, recorded on a phone with no front stored (none: no such record).
 */
export interface LookList { partial: boolean; ranges: LookRangeList; front?: LookRangeList }

/** The ranges each look's switch reads, of the served file `image` (SHA-256 `sha256`), whose front is its first `frontBytes`. */
export interface LookRanges { image: string; sha256: string; frontBytes?: number; dark: LookList; light: LookList }

/** Every image's ranges. */
export const LOOK_RANGES: readonly LookRanges[] = [android5872c7aa99d993ed, android253a25a21561e086, androidfff1f49ee9fff73f];

/** The ranges of the served file whose SHA-256 is `sha256` (Served.distro.sha256); null when none were made for it. */
export const lookRangesFor = (sha256: string): LookRanges | null => LOOK_RANGES.find((l) => l.sha256 === sha256) ?? null;

/**
 * A look's ranges as fetched: its front ranges spread over its list in proportion, each list in its own order (both are
 * in the order Android first read them, so this keeps the order of the reads roughly).
 */
export function withFront(l: LookList): LookRangeList {
	const a = l.ranges, b = l.front ?? [];
	if (!b.length) return a;
	const out: Array<readonly [number, number]> = [];
	let i = 0, j = 0;
	while (i < a.length || j < b.length) {
		if (j >= b.length || (i < a.length && i * b.length <= j * a.length)) out.push(a[i++]!);
		else out.push(b[j++]!);
	}
	return out;
}
