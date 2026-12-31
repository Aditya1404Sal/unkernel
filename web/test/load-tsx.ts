// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Loads a component file (.tsx) in Node for a test: oxc turns its JSX into calls, its relative imports load from their
// files (a .tsx one the same way) and its packages from the test's own copies, so it shares the page store with the test.
// An asset's URL (Vite's ?url) is its path.
import { readFileSync } from "node:fs";
import { transformWithOxc } from "vite";

/** The module a .tsx file at `url` makes, as a data: URL that names every import by an absolute URL. */
async function moduleUrl(url: URL): Promise<string> {
	const { code } = await transformWithOxc(readFileSync(url, "utf8"), url.pathname, { lang: "tsx", jsx: { runtime: "automatic" } });
	let out = code;
	// A specifier ends its statement: the words "from " in a component's text name no import.
	for (const spec of new Set([...code.matchAll(/\bfrom\s*"([^"]+)";/g)].map((m) => m[1]!))) {
		const to = !spec.startsWith(".") ? import.meta.resolve(spec)
			: spec.endsWith("?url") ? `data:text/javascript,${encodeURIComponent(`export default ${JSON.stringify(new URL(spec, url).pathname)};`)}`
			: spec.endsWith(".tsx") ? await moduleUrl(new URL(spec, url)) : new URL(spec, url).href;
		out = out.replaceAll(`"${spec}"`, JSON.stringify(to));
	}
	return `data:text/javascript,${encodeURIComponent(out)}`;
}

export const loadTsx = async (url: URL): Promise<Record<string, unknown>> => import(await moduleUrl(url));
