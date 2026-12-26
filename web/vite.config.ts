// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
// The unkernel page: Vite for the client (index.html, src/: React and
// Tailwind), Nitro for the build output (.output/ with the Node preset,
// `node .output/server/index.mjs`; .vercel/output/ on Vercel) and the
// response headers. The page is static: it runs the base bundle
// unkernel.wasm (its UP and SMP kernels, hashed assets in a build) with a
// read-only distro image read by URL, both from virtual:unkernel-kernel
// (scripts/kernel-plugin.ts, which also answers their files on the dev
// server), which scripts/kernel.ts pageSource() picks before anything else. The
// page's service worker (the guest preview's relay) is public/vm-sw.js, the
// preview's server fallback server/vm.ts.
//
// Build settings (environment variables, scripts/kernel.ts): KW_KERNEL and
// KW_DISTROS give the base bundle and the images; else a local build
// (vendor/build) when there is one and it may be used (not where CI or
// VERCEL is set, unless KW_LOCAL=1; KW_LOCAL=0 never); else the newest
// GitHub release (KW_KERNEL_RELEASE=<tag>: that one), whose files the page
// loads from the release mirror (KW_MIRROR); GITHUB_TOKEN for the API.
// KW_WISP=<url>[,<url>...]: the page's default Wisp servers (__KW_WISP__,
// src/net.ts) instead of the project's, which refuses other origins; a
// relative URL (/wisp/) is on the page's own origin.
// KW_WASMDROID_LOCAL: unset or 0 = the live page, 1 = wasmdroid's local run (__KW_WASMDROID_LOCAL__,
// scripts/local-build.ts), any other value stops the build. A local run fails unless KW_WISP names only relays
// on this computer, is not the test site, needs no Turnstile key, and its Will my app work? list leaves out
// Aurora's anonymous login. KW_WASMDROID_MEMORY_MIB sets a local build's default for new Full phones.
//
// The guest GL renderer (virgl.mjs and virgl.wasm, only with the page's GL
// option) and the Vulkan translator (kwvk-naga.wasm, only with the Vulkan
// option, at the guest's first Vulkan instance): scripts/kernel-plugin.ts.
// A release is loaded from the release mirror instead (scripts/kernel.ts).
//
// The images: the dev server answers /distros/<name>.erofs itself
// (kernel-plugin.ts); a build names them /distros/<name>-<sha256
// prefix>.erofs and copies them into the output after Nitro has built and
// compressed it (unkernel:distro-images), where the Node server answers them
// (server/distros.ts) and Vercel's CDN serves them as static files,
// immutable either way.
//
// The android page (/android.html, src/android.ts): LineageOS on the
// kernel's android variant, from virtual:unkernel-android (scripts/kernel.ts
// androidSource(): KW_ANDROID_KERNEL, KW_ANDROID_DISTRO). The dev server
// answers its kernel and image itself (serveAndroid(): /_android/unkernel.wasm,
// and /distros/android.erofs as server/range.ts answers images); the main
// page never lists them, and a build copies neither (the image is almost 900
// MB): it is told where a deployment serves them (KW_ANDROID_KERNEL_URL,
// KW_ANDROID_DISTRO_URL), else its android page says it has no Android.
// Android 15 and 16 are served beside 17 by their images alone
// (KW_ANDROID_DISTRO_15/16, KW_ANDROID_DISTRO_URL_15/16; the dev server's
// /distros/android-15.erofs and /distros/android-16.erofs).
// A build that has it also needs KW_TURNSTILE_SITE_KEY (the human check's site key, __KW_TURNSTILE__); it refuses Cloudflare's
// test key unless KW_TURNSTILE_TEST=1 (scripts/turnstile.ts). A local run (KW_WASMDROID_LOCAL=1) needs no key.
// KW_AGENT_HARNESS=1: the android page's agent harness (window.androidAgent, __KW_AGENT_HARNESS__) in a build, for local
// end-to-end runs; a dev server always has it, and the site's builds never set it.
// KW_BASE=/v7/: the path the pages are served under (Vite's base, __KW_BASE__; default /), as wasmdroid.dev serves
// each release's page from its own folder (src/releases.ts). A build of the android page writes android-release.json
// beside it: its release (RELEASE, RELEASE_CHANGES), that path, the build a save of it records (servedBuild), the image
// of each version it serves beside 17 (images) and its phones' memory (RELEASE_MEMORY_MIB, and its lite phones':
// RELEASE_LITE_MEMORY_MIB), from which the site's releases.json is assembled.
//
// A local wland build (.agents/web.md, Wayland desktop): KW_WLAND_PKG=<dir>
// (a copy of a wland checkout's package.json, LICENSE, README.md and dist/)
// makes a build import `wland` and its subpaths from there instead of
// node_modules (unkernel:wland-pkg), into .wland-local/output/ (Nitro's
// build directory .wland-local/build/), so web/.output, node_modules and a
// running dev server are left alone. Build only: a dev server still takes
// wland from node_modules.
//
// /licenses.md: the repository's THIRD-PARTY.md, then each package the
// page's bundle carries with its license text (unkernel:licenses). The dev
// server answers it with THIRD-PARTY.md alone.
//
// Runtime settings (environment variables of the built Node server):
//   PORT, HOST (NITRO_PORT, NITRO_HOST)  where it listens (default: port 3000, all interfaces)
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { copyFile, mkdir, readFile, rm, stat, utimes, writeFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { nitro } from "nitro/vite";
import { turnstileKeyFor } from "./scripts/turnstile.ts";
import { localBuildFor, localMemoryFor } from "./scripts/local-build.ts";
import { ANDROID_DISTRO_PATH, ANDROID_KERNEL_PATH, androidFiles, androidSource, describeAndroid, pageSource, servedName, versionFiles, type AndroidPage } from "./scripts/kernel.ts";
import { RELEASE, RELEASE_CHANGES, RELEASE_LITE_MEMORY_MIB, RELEASE_MEMORY_MIB, servedBuild } from "./src/releases.ts";
import { failed, kernelPlugin, sendImage, sendRevalidated } from "./scripts/kernel-plugin.ts";
import { IMMUTABLE } from "./server/range.ts";

const require = createRequire(import.meta.url);

const git = (...args: string[]) => {
	try { return execFileSync("git", args, { cwd: import.meta.dirname, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); }
	catch { return ""; }
};

/**
 * __KW_BUILD__ (src/env.d.ts), shown in the About dialog: the Linux release
 * from the base bundle's banner, the kernel's release tag ("local" for a
 * local build) and the page's commit. Empty where unknown (no git).
 */
async function buildInfo(dev: boolean) {
	const s = await pageSource(dev);
	const [commit = "", date = ""] = git("log", "-1", "--format=%H %cI").split(" ");
	return {
		linux: s.linux,
		kernel: s.kernel.tag,
		commit: commit || process.env.VERCEL_GIT_COMMIT_SHA || "",
		date,
	};
}

/** Where Vite lists the client's bundled packages (build.license), replaced by licenses.md. */
const BUNDLED_LICENSES = ".vite/license.json";

/** A package in Vite's build.license list. */
type BundledPackage = { name: string; version: string; identifier?: string; text?: string };

/**
 * Packages the page carries that Vite's list misses: it follows the JS
 * module graph, and src/style.css's @import of the fonts is not in it.
 */
const CSS_PACKAGES = ["@fontsource-variable/geist", "@fontsource-variable/geist-mono"];

/**
 * /licenses.md: THIRD-PARTY.md (its relative links made links into the
 * repository), then `bundled` and CSS_PACKAGES, each with its license text.
 */
function licenses(bundled: BundledPackage[]): string {
	const repo = "https://github.com/pithings/unkernel/blob/main/"; // src/config.ts REPO
	const notice = readFileSync(path.join(import.meta.dirname, "../THIRD-PARTY.md"), "utf8")
		.replace(/^<!--.*-->\n/gm, "")
		.replace(/\]\((?![a-z]+:)([^)]+)\)/g, (_, p: string) => `](${repo}${p})`);
	if (!bundled.length) return notice; // the dev server
	const all = new Map(bundled.map((p) => [p.name, p]));
	for (const name of CSS_PACKAGES) {
		if (all.has(name)) continue;
		const dir = path.dirname(require.resolve(`${name}/package.json`));
		const pkg = JSON.parse(readFileSync(path.join(dir, "package.json"), "utf8")) as { version: string; license?: string };
		const file = ["LICENSE", "LICENSE.md", "OFL.txt"].map((f) => path.join(dir, f)).find((f) => existsSync(f));
		if (!file) throw new Error(`[licenses] ${name} has no license file`);
		all.set(name, { name, version: pkg.version, identifier: pkg.license, text: readFileSync(file, "utf8").trim() });
	}
	// Vendored in web/src: Vite's list does not know them.
	all.set("Jersey 10 (font, web/src/assets/fonts)", {
		name: "Jersey 10 (font, web/src/assets/fonts)",
		version: "v4",
		identifier: "OFL-1.1",
		text: readFileSync(path.join(import.meta.dirname, "src/assets/fonts/OFL.txt"), "utf8").trim(),
	});
	const packages = [...all.values()].sort((a, b) => a.name.localeCompare(b.name)).map((p) =>
		`### ${p.name} ${p.version}${p.identifier ? ` (${p.identifier})` : ""}\n\n${p.text ? `\`\`\`\n${p.text.replaceAll("```", "'''")}\n\`\`\`` : "No license text in the package."}\n`);
	return `${notice}\n## The page's packages\n\n${packages.join("\n")}`;
}

/** KW_BASE: the path the pages are served under, "/" by default; one that does not start and end with "/" fails the build. */
function pageBase(v: string | undefined): string {
	if (!v) return "/";
	if (!/^\/(?:[\w.-]+\/)*$/.test(v)) throw new Error(`KW_BASE=${v}: give a path that starts and ends with "/", such as /v7/`);
	return v;
}
const base = pageBase(process.env.KW_BASE);

/** The android page a build's environment loaded (unkernel:android), whose release facts it writes. */
const androidBuilt = new Map<string, AndroidPage>();

/** The build output's directories and preset (Nitro's), known once Nitro has compiled. */
let output: { dir: string; publicDir: string; preset: string } | undefined;

/** KW_WLAND_PKG: a local wland package for a build, and where that build goes. */
const wlandPkg = process.env.KW_WLAND_PKG ? path.resolve(import.meta.dirname, process.env.KW_WLAND_PKG) : undefined;
const wlandLocal = path.join(import.meta.dirname, ".wland-local");

/**
 * `wland` and `wland/<sub>` (with any ?query) to the files the local
 * package's exports name. Build only, before Vite's own resolution.
 */
function wlandPkgPlugin(dir: string): Plugin {
	const exports = (JSON.parse(readFileSync(path.join(dir, "package.json"), "utf8")) as { exports: Record<string, string> }).exports;
	// Nitro always points node_modules/.nitro/last-build.json at the newest
	// output (for `nitro preview`): put back what it said before.
	const lastBuild = path.join(import.meta.dirname, "node_modules/.nitro/last-build.json");
	let before: string | undefined;
	try { before = readFileSync(lastBuild, "utf8"); } catch {}
	process.once("exit", () => {
		try { if (before === undefined) rmSync(lastBuild, { force: true }); else writeFileSync(lastBuild, before); } catch {}
	});
	return {
		name: "unkernel:wland-pkg",
		apply: "build",
		enforce: "pre",
		configResolved() { console.log(`[wland] from ${dir} (KW_WLAND_PKG), output in ${path.relative(process.cwd(), wlandLocal)}/output`); },
		resolveId(id) {
			const m = /^wland(\/[^?]*)?(\?.*)?$/.exec(id);
			if (!m) return null;
			const target = exports[`.${m[1] ?? ""}`];
			if (!target) throw new Error(`[wland] ${dir}/package.json exports no ${id}`);
			return path.join(dir, target) + (m[2] ?? "");
		},
	};
}

export default defineConfig({
	base,
	// Every interface, so a phone on the LAN can open http://<this-machine>:8080/.
	server: {
		host: true,
		port: 8080,
		// The dev server's own responses (modules, /@fs/) do not go through
		// Nitro's route rules below. A worker script must carry COEP itself,
		// or a cross-origin isolated page refuses to start it (?worker=1).
		headers: { "cross-origin-opener-policy": "same-origin", "cross-origin-embedder-policy": "require-corp" },
		// A page build's output (its index.html) and the kernel files: a change
		// there must not reload an open dev page, which would end its VM.
		watch: { ignored: ["**/.output/**", "**/.vercel/**", "**/kernel/page/**"] },
	},
	build: { target: "esnext" },
	// profile.html: the defaults profiler (src/profile.ts), smp-probe.html: the
	// SMP slowdown probe (src/smp-probe.ts), jit-probe.html: chaining off
	// against on (src/jit-probe.ts), and android.html: LineageOS (src/android.ts),
	// pages of their own. Nitro
	// builds the client environment from index.html alone (its renderer
	// template), so they are a second client environment, which it builds
	// into the same public directory.
	// The page's bundled packages, as JSON for unkernel:licenses (client only:
	// the pages' bundles are a part of it).
	environments: {
		client: { build: { license: { fileName: BUNDLED_LICENSES } } },
		pages: { consumer: "client", build: { rollupOptions: { input: { profile: path.join(import.meta.dirname, "profile.html"), "smp-probe": path.join(import.meta.dirname, "smp-probe.html"), "jit-probe": path.join(import.meta.dirname, "jit-probe.html"), android: path.join(import.meta.dirname, "android.html") } } } },
	},
	// The SDK's worker mode (?worker=1): js/web/worker.ts starts a module worker.
	worker: { format: "es" },
	plugins: [
		{
			// __KW_BUILD__ reads the base's banner, so the kernel is picked (and
			// fetched) first, before the build resolves anything.
			name: "unkernel:build-info",
			async config(_, { command }) {
				const wisp = (process.env.KW_WISP ?? "").split(",").map((s) => s.trim()).filter(Boolean);
				const android = !!process.env.KW_ANDROID_KERNEL_URL && !!process.env.KW_ANDROID_DISTRO_URL;
				const wasmdroidLocal = localBuildFor(process.env);
				const memory = localMemoryFor(process.env, wasmdroidLocal) ?? RELEASE_MEMORY_MIB;
				const turnstile = turnstileKeyFor(process.env, command === "serve", android, wasmdroidLocal);
				const wasmdroidTest = process.env.KW_WASMDROID_TEST === "1";
				const agentHarness = process.env.KW_AGENT_HARNESS === "1";
				return { define: { __KW_BUILD__: JSON.stringify(await buildInfo(command === "serve")), __KW_WISP__: JSON.stringify(wisp), __KW_TURNSTILE__: JSON.stringify(turnstile), __KW_WASMDROID_TEST__: JSON.stringify(wasmdroidTest), __KW_WASMDROID_LOCAL__: JSON.stringify(wasmdroidLocal), __KW_WASMDROID_MEMORY_MIB__: JSON.stringify(memory), __KW_AGENT_HARNESS__: JSON.stringify(agentHarness), __KW_BASE__: JSON.stringify(base) } };
			},
		},
		{
			// src/android.ts's android (scripts/kernel.ts AndroidPage, or null)
			// and androidWhy (why none), and the dev server's android page files
			// (serveAndroid()); before kernelPlugin(), whose /distros/ answers
			// would refuse /distros/android.erofs. A build that has the page writes
			// its release facts beside it (android-release.json).
			name: "unkernel:android",
			configureServer(server) {
				server.middlewares.use(serveAndroid);
				// The android page's kernel and image, and the GL renderer whose SHA-256s it checks, rebuilt or built
				// after the server started: its next load reads them again.
				void Promise.all([androidSource(true), pageSource(true)]).then(([a, s]) => {
					console.log(`[kernel] ${describeAndroid(a)}`);
					const versions = Object.values(versionFiles(process.env, true)).map((f) => f.file);
					const watched = [a.files.kernel, a.files.distro, ...versions, ...(s.gl ? [s.gl.mjs, s.gl.wasm] : [])];
					server.watcher.add(watched);
					const onFile = (file: string) => {
						if (!watched.includes(file)) return;
						const mod = server.environments.client.moduleGraph.getModuleById("\0virtual:unkernel-android");
						if (mod) server.environments.client.moduleGraph.invalidateModule(mod);
					};
					server.watcher.on("change", onFile);
					server.watcher.on("add", onFile);
				}, (e: unknown) => console.error(`[kernel] android page: ${(e as Error).message}`));
			},
			resolveId: (id) => (id === "virtual:unkernel-android" ? `\0${id}` : null),
			async load(id) {
				if (id !== "\0virtual:unkernel-android") return null;
				const dev = this.environment.mode === "dev";
				const a = await androidSource(dev);
				if (!dev && a.page) androidBuilt.set(this.environment.name, a.page);
				return `export const android = ${JSON.stringify(a.page)};\nexport const androidWhy = ${JSON.stringify(a.why)};`;
			},
			generateBundle() {
				const page = androidBuilt.get(this.environment.name);
				if (!page) return;
				const images = Object.fromEntries(Object.entries(page.versions).map(([v, d]) => [v, d.imageSha256]));
				const release = { id: RELEASE, path: base, build: servedBuild(page), images, memoryMiB: RELEASE_MEMORY_MIB, liteMemoryMiB: RELEASE_LITE_MEMORY_MIB, changes: RELEASE_CHANGES };
				this.emitFile({ type: "asset", fileName: "android-release.json", source: `${JSON.stringify(release, null, "\t")}\n` });
			},
		},
		// src/sdk.ts's kernelUrl and kernelSmpUrl, glUrl and vkShaderUrl, and
		// src/config.ts's distros; the dev server's /distros/, /_gl/ and /_vk/.
		kernelPlugin(),
		{
			// Files in public/ are answered by Nitro's dev handler, with neither
			// server.headers above nor the route rules below. Set the isolation
			// headers first, so a document there is
			// cross-origin isolated like the page.
			name: "unkernel:isolate-public",
			configureServer(server) {
				server.middlewares.use((_req, res, next) => {
					res.setHeader("cross-origin-opener-policy", "same-origin");
					res.setHeader("cross-origin-embedder-policy", "require-corp");
					next();
				});
			},
		},
		{
			// Nitro's dev renderer answers every page with index.html: profile.html,
			// smp-probe.html, jit-probe.html and android.html here (a build emits them as
			// pages of their own, build.rollupOptions above).
			name: "unkernel:profile-page",
			configureServer(server) {
				server.middlewares.use((req, res, next) => {
					const url = (req.url ?? "").split("?")[0]!;
					if (url !== "/profile.html" && url !== "/smp-probe.html" && url !== "/jit-probe.html" && url !== "/android.html") return next();
					readFile(path.join(import.meta.dirname, url.slice(1)), "utf8")
						.then((html) => server.transformIndexHtml(url, html))
						.then((html) => {
							res.setHeader("content-type", "text/html; charset=utf-8");
							res.end(html);
						}, next);
				});
			},
		},
		{
			// /licenses.md (licenses() below): the dev server's, and a build's
			// in place of Vite's JSON list of the client's bundled packages.
			name: "unkernel:licenses",
			configureServer(server) {
				server.middlewares.use((req, res, next) => {
					if ((req.url ?? "").split("?")[0] !== "/licenses.md") return next();
					res.setHeader("content-type", "text/markdown; charset=utf-8");
					res.setHeader("cache-control", "no-cache");
					res.end(licenses([]));
				});
			},
			generateBundle: {
				order: "post", // after vite:license
				handler(_, bundle) {
					if (this.environment.name !== "client") return;
					const list = bundle[BUNDLED_LICENSES];
					if (list?.type !== "asset") throw new Error(`[licenses] Vite gave no ${BUNDLED_LICENSES}`);
					delete bundle[BUNDLED_LICENSES];
					this.emitFile({ type: "asset", fileName: "licenses.md", source: licenses(JSON.parse(String(list.source)) as BundledPackage[]) });
				},
			},
		},
		...(wlandPkg ? [wlandPkgPlugin(wlandPkg)] : []),
		react(),
		tailwindcss(),
		nitro({
			...(wlandPkg ? { buildDir: path.join(wlandLocal, "build"), output: { dir: path.join(wlandLocal, "output") } } : {}),
			// The kernel (9 MiB) is sent br/zstd/gzip-encoded by the Node server.
			// Every file in the output's public directory is compressed (types
			// it does not know count as text), which is why the distro images
			// are copied in only afterwards (unkernel:distro-images).
			compressPublicAssets: true,
			// An earlier dev server's links to the images (web/public/distros/,
			// gitignored): never part of a build.
			ignore: ["public/distros/**"],
			handlers: [
				// The guest preview (src/preview.ts): /vm/** reaches the server only when the
				// service worker (public/vm-sw.js, served at /vm-sw.js) did not answer.
				{ route: "/vm/**", handler: "./server/vm.ts" },
				// The images on the Node server (the dev server answers them in
				// kernelPlugin() before Nitro sees them; Vercel's CDN serves them).
				{ route: "/distros/**", handler: "./server/distros.ts" },
			],
			hooks: {
				compiled(n) { output = { dir: n.options.output.dir, publicDir: n.options.output.publicDir, preset: n.options.preset }; },
			},
			routeRules: {
				// Cross-origin isolation (secure contexts only), so SharedArrayBuffer
				// is available. The kernel does not need it yet (its memory is not shared).
				"/**": {
					headers: {
						"cross-origin-opener-policy": "same-origin",
						"cross-origin-embedder-policy": "require-corp",
					},
				},
				// Checked for updates on every load (src/sw.ts); not cached by the CDN.
				"/vm-sw.js": { headers: { "cache-control": "no-cache" } },
				// The preview's WebSocket shim, which vm-sw.js puts into guest pages: in step with the worker.
				"/vm-ws.js": { headers: { "cache-control": "no-cache" } },
				// The images, loadable by the cross-origin-isolated page. Their
				// Cache-Control comes from server/range.ts on Node, and on Vercel from
				// the hit-phase route unkernel:distro-images adds (a found file only,
				// so a 404 is never cached for a year).
				"/distros/**": { headers: { "cross-origin-resource-policy": "same-origin" } },
			},
		}),
		{
			// Copy each image (a real file, never anything else from its
			// directory: vendor/build/distro also holds tar and ext4 files of
			// 100 MB and more) into the output's public/distros/ under its
			// content-addressed name (scripts/kernel.ts servedName()), after
			// Nitro's build (its buildApp hook is "post" too and comes first) and
			// so after it compressed the public files and listed its static
			// assets. The copy keeps the image's mtime. On Vercel, a route in the
			// "hit" phase (a request a static file answers) marks them immutable.
			name: "unkernel:distro-images",
			buildApp: {
				order: "post",
				async handler() {
					const s = await pageSource(false);
					if (!output) throw new Error("[kernel] Nitro gave no output directory for the images");
					const dir = path.join(output.publicDir, "distros");
					await rm(dir, { recursive: true, force: true });
					if (s.remote) return console.log(`[kernel] distro images: on the release mirror, none in the output`);
					await mkdir(dir, { recursive: true });
					for (const d of s.distros) {
						const to = path.join(dir, servedName(d));
						await copyFile(d.file, to);
						const st = await stat(d.file);
						await utimes(to, st.atime, st.mtime);
					}
					console.log(`[kernel] distro images in ${path.relative(process.cwd(), dir)}/: ${s.distros.map((d) => `${servedName(d)} (${(d.size / 1048576).toFixed(1)} MiB)`).join(", ")}`);
					// Not copied: the deployment serves them at the URLs the page was built with.
					console.log(`[kernel] ${describeAndroid(await androidSource(false))}`);
					if (output.preset.startsWith("vercel")) await vercelImmutable(path.join(output.dir, "config.json"));
				},
			},
		},
	],
});

/**
 * Vercel (Build Output API v3): the images' Cache-Control. Nitro's route
 * rules become routes before the `filesystem` handle, which also apply to a
 * miss (the function's 404). A route after `{ handle: "hit" }` applies only
 * where a static file answered, as Next.js does for its hashed assets.
 */
async function vercelImmutable(file: string): Promise<void> {
	const config = JSON.parse(await readFile(file, "utf8")) as { routes?: Record<string, unknown>[] };
	const routes = config.routes ??= [];
	if (routes.some((r) => r.handle === "hit")) throw new Error(`[kernel] ${file} has a "hit" phase already; add the images' route to it`);
	routes.push({ handle: "hit" }, {
		src: "^/distros/[a-z0-9]+-[0-9a-f]{16}\\.(?:erofs|ext4)$", // a build's names only (scripts/kernel.ts servedName())
		headers: { "cache-control": IMMUTABLE },
		continue: true,
		important: true,
	});
	await writeFile(file, `${JSON.stringify(config, null, 2)}\n`);
	console.log(`[kernel] ${path.relative(process.cwd(), file)}: /distros/ files immutable (hit phase)`);
}

/**
 * The dev server's android page files (scripts/kernel.ts androidFiles()):
 * /_android/unkernel.wasm, the android variant's bundle, revalidated, and
 * /distros/android.erofs, the LineageOS image, as /distros/ images are
 * answered, as are /distros/android-15.erofs and /distros/android-16.erofs
 * (versionFiles()). A 404 while a file is not there.
 */
function serveAndroid(req: IncomingMessage, res: ServerResponse, next: () => void): void {
	const url = (req.url ?? "").split("?")[0]!;
	const version = Object.entries(versionFiles(process.env, true)).find(([, f]) => f.url === url);
	if (url !== ANDROID_KERNEL_PATH && url !== ANDROID_DISTRO_PATH && !version) return next();
	const files = androidFiles();
	// The 404 names the file as serveGl's does, not where the dev server looked for it.
	const name = path.basename(url);
	// range.ts reads a dash in an image's name as a content hash: a version's image goes as android<v>.erofs.
	if (version) return sendImage(req, res, version[1].file, `android${version[0]}.erofs`, `no ${name} on this dev server (Android ${version[0]}'s image: KW_ANDROID_DISTRO_${version[0]})`);
	if (url === ANDROID_DISTRO_PATH) return sendImage(req, res, files.distro, name, `no ${name} on this dev server (the LineageOS image: KW_ANDROID_DISTRO)`);
	sendRevalidated(req, res, files.kernel, `no ${name} on this dev server (the kernel's android variant: KW_ANDROID_KERNEL)`).catch(failed(res));
}
