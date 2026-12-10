// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The image ranges a look switch reads, per served image: one data file each in look-ranges/ (named after the served
// file, made by ranges.mjs from the request logs of guest runs), found by the served file's SHA-256. An image without
// one has no look prefetch; a new image needs its file made from its own runs.

import android25b3694716302df8 from "./look-ranges/android-25b3694716302df8.ts";

/** A look's ranges of the served image, [offset, bytes] (served offsets), in the order Android first read them. */
export type LookRangeList = ReadonlyArray<readonly [number, number]>;

/** One look's ranges; `partial`: no switch to it was recorded with its reads cold, so ranges may be missing. */
export interface LookList { partial: boolean; ranges: LookRangeList }

/** The ranges each look's switch reads, of the served file `image` (SHA-256 `sha256`). */
export interface LookRanges { image: string; sha256: string; dark: LookList; light: LookList }

/** Every image's ranges. */
export const LOOK_RANGES: readonly LookRanges[] = [android25b3694716302df8];

/** The ranges of the served file whose SHA-256 is `sha256` (Served.distro.sha256); null when none were made for it. */
export const lookRangesFor = (sha256: string): LookRanges | null => LOOK_RANGES.find((l) => l.sha256 === sha256) ?? null;
