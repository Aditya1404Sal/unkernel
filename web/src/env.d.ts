// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
// Build-time constants from vite.config.ts (define).

/** The About dialog's build details; empty strings where unknown. */
declare const __KW_BUILD__: {
	/** Linux release from the base bundle's banner (7.3.4+). */
	linux: string;
	/** The kernel's GitHub release tag (web/scripts/kernel.ts pageSource()), or "local" (a local build: KW_KERNEL, KW_DISTROS or auto-detected). */
	kernel: string;
	/** The page's commit hash and its date (ISO 8601). */
	commit: string;
	date: string;
};

/** The Turnstile site key of the build (web/scripts/turnstile.ts turnstileKeyFor); undefined where nothing defines it. */
declare const __KW_TURNSTILE__: string | undefined;

/** KW_WASMDROID_TEST=1 at build time: wasmdroid's test site (wasmdroid.ts TEST_SITE); undefined where nothing defines it. */
declare const __KW_WASMDROID_TEST__: boolean | undefined;
/** KW_WASMDROID_LOCAL=1 at build time: wasmdroid's local run (wasmdroid.ts LOCAL_RUN); undefined where nothing defines it. */
declare const __KW_WASMDROID_LOCAL__: boolean | undefined;
/** Default guest memory for a local Android page, in MiB. */
declare const __KW_WASMDROID_MEMORY_MIB__: number | undefined;

/** KW_AGENT_HARNESS=1 at build time: the android page's agent harness (window.androidAgent) in a build. */
declare const __KW_AGENT_HARNESS__: boolean;

/** KW_BASE at build time: the path the page is served under (vite.config.ts base: a wasmdroid release's /v7/); undefined where nothing defines it. */
declare const __KW_BASE__: string | undefined;

/** KW_WISP at build time, split at commas: the page's default Wisp servers (net.ts); empty for the project's own. */
declare const __KW_WISP__: readonly string[];

/**
 * The page's kernel and distro images (vite.config.ts, web/scripts/kernel.ts
 * pageSource()): the base bundle's UP kernel and its SMP one (null without
 * an SMP patch), the guest GL renderer's virgl.mjs (null without one; fetched
 * only with the GL option), the guest Vulkan renderer's kwvk-naga.wasm (null
 * without it; fetched only with the Vulkan option), and the images, debian first.
 */
declare module "virtual:unkernel-kernel" {
	export const kernelUrl: URL;
	export const kernelSmpUrl: URL | null;
	export const glUrl: URL | null;
	export const vkShaderUrl: URL | null;
	export const distros: { name: string; url: string; size: number; imageId?: string }[];
}

/**
 * The android page's kernel, image and GL renderer files (vite.config.ts,
 * web/scripts/kernel.ts androidSource()): URLs relative to the page, and what
 * the page checks of them, and the image of each version served beside 17;
 * null, and why, when the page has no Android.
 */
declare module "virtual:unkernel-android" {
	type Distro = { url: string; size: number; sha256: string; imageSha256: string; imageId: string | null; front: { bytes: number; sha256: string } | null; pieces: Array<{ offset: number; bytes: number; sha256: string }>; remap: { chunkSize: number; served: number[] } | null; trace: boolean };
	export const android: {
		kernel: { url: string; size: number; sha256: string; buildId: string };
		distro: Distro;
		gl: { virgl: { file: string; size: number; sha256: string }; glue: { file: string; sha256: string } };
		versions: Partial<Record<"15" | "16", Distro>>;
	} | null;
	export const androidWhy: string;
}
