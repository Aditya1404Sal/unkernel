// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The parts of the android page's old layout stay gone: no file under src names one, in code or in a comment.
//
//   node --test web/test/cleanup.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";

const REMOVED = [
	// Components, functions and constants.
	"Starfield", "StarSky", "StarLabel", "SKIES", "badgeFloats", "FLOAT_TOP", "FLOAT_SIDE", "FLOAT_MAX", "badgeBand", "stageTop", "stagePadX",
	"BADGE_BESIDE", "BADGE_PAD_TOP", "BADGE_PAD_STACK", "COLUMN_W", "GUTTER", "STAGE_PAD_Y", "STAGE_PAD_TOP", "RUN_PAD_TOP", "readingOrder", "tabStep",
	"agentShown", "sideOpen", "FOOT", "GET_FILES_LABEL", "FILES_LABEL", "GET_FILES_TIP", "ADD_FILES_TIP", "fileBadge", "FileTone",
	"PortalIcon", "SunIcon", "MoonIcon", "ArrowDownIcon", "HelpIcon", "ListIcon", "FlagIcon",
	// A copy of useTick (useTick(1000, on) redraws each second).
	"useEachSecond",
	// Classes.
	"starfield", "cc-starfield", "cc-starfill", "cc-stars", "cc-staredge", "cc-star", "cc-star-sp", "cc-starlabel", "cc-sky",
	"stage-dot", "stage-dot-corner", "stage-dot-row", "stage-ring", "stage-ring-arc", "stage-ring-track",
	"android-ring", "cc-ring", "cc-ring-arc", "cc-ring-band", "cc-ring-edge", "cc-ring-glow", "cc-ring-lit", "android-circle-sub",
	"cc-phones", "cc-phones-n", "cc-state", "cc-rule", "cc-off", "cc-card-note", "ph-head", "b-row-links",
	"android-col-landing", "android-col-rule", "android-headline", "android-lead", "android-how-link", "android-foot", "android-key", "android-pop-close",
	"ai-float", "ai-mark",
];

const src = new URL("../src/", import.meta.url);
const files = (readdirSync(src, { recursive: true }) as string[]).filter((f) => /\.(ts|tsx|css)$/.test(f));

test("cleanup: no removed component, class or id is named in web/src", () => {
	assert.ok(!existsSync(new URL("components/android/Starfield.tsx", src)), "Starfield.tsx");
	const named = REMOVED.map((name) => [name, new RegExp(`(?<![\\w-])${name}(?![\\w-])`)] as const);
	const found: string[] = [];
	for (const f of files) {
		const text = readFileSync(new URL(f, src), "utf8");
		for (const [name, at] of named) if (at.test(text)) found.push(`${f}: ${name}`);
	}
	assert.deepEqual(found, []);
});
