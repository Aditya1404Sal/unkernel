// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
// Opening what a file view shows (a double click, Enter, Open With):
// - a folder: in the view, or from the desktop in a Files window;
// - a .desktop file: its program, as a window of the guest's (files/guest.ts
//   startProgram()) or in a Terminal window (Terminal=true); a link of one
//   goes through the same question as the guest's own `open URL` (open.ts);
// - text and source: the page's editor; pictures, sound and film: its viewer
//   (components/files/Viewer.tsx). A page of HTML is text here: the guest's
//   HTML never runs in the page;
// - a program: in a Terminal window;
// - anything else: the guest's first app that says it opens it, else as text
//   when it is text, else the choice (Open With, components/files/Dialogs.tsx).
import { execArgv, mimeOf, opensMime, classOf, dirName, type DesktopEntry, type FileEntry } from "../core/index.ts";
import { KW } from "../kw.ts";
import { parseOpen } from "../open.ts";
import { createStore } from "../store.ts";
import { listApps, startProgram } from "./guest.ts";
import { APPS, guest, type Pane } from "./service.ts";
import { openFiles, openViewer } from "./window.ts";

/** The Open With question, while it is open. */
export const openWith$ = createStore<{ entry: FileEntry | null }>({ entry: null });
/** The Properties dialog's file, while it is open. */
export const properties$ = createStore<{ entry: FileEntry | null }>({ entry: null });

const say = (msg: string): void => { KW.ui?.toast(msg, { ms: 6000 }); };
const why = (e: unknown): string => (e as Error)?.message ?? String(e);

// Runs $2... in the folder $1, and leaves what it printed to be read.
const RUN_SH = `cd "\${1:-$HOME}" || exit
shift
trap : INT
"$@"
s=$?
printf '\\n\\033[90m[ended (status %s); Enter closes this]\\033[0m' "$s"
read -r _`;

/** Run a program in a Terminal window of its own. */
export async function runInTerminal(argv: readonly string[], dir: string, name: string): Promise<void> {
	try {
		guest();
		await KW.windows!.open({ name, file: "/bin/sh", args: ["-lc", RUN_SH, "sh", dir, ...argv], window: "new" });
	} catch (e) { say(`Could not run ${name}: ${why(e)}`); }
}
/** A shell in a folder, in a Terminal window of its own. */
export async function terminalIn(dir: string): Promise<void> {
	try {
		guest();
		await KW.windows!.open({ file: "/bin/sh", args: ["-c", 'cd "$1"; exec "${SHELL:-/bin/sh}" -l', "sh", dir], window: "new" });
	} catch (e) { say(`Could not open a terminal: ${why(e)}`); }
}

/** Start what a .desktop file (at `self`) names, on `files`. `append`: they go in even if its Exec has no place for them. */
export async function launchEntry(app: DesktopEntry, self: string, files: readonly string[] = [], append = false): Promise<void> {
	if (app.type === "Link") return openLink(app.url);
	const runs = app.type === "Application" ? execArgv(app, files, { self, append }) : null;
	if (!runs) { say(`${app.name} does not say how it is started`); return; }
	if (app.terminal) { for (const argv of runs) await runInTerminal(argv, app.path, app.name); return; }
	const note = KW.ui?.toast(`Starting ${app.name}…`, { ms: 3000 });
	try {
		await Promise.all(runs.map((argv) => startProgram(guest(), argv, app.path)));
	} catch (e) {
		KW.ui?.toastHide(note);
		say(`${app.name} did not start: ${why(e)}`);
	}
}

async function openLink(url: string): Promise<void> {
	const to = parseOpen(["--", url]);
	if (to.kind === "refused") { say(`Not opened: ${to.msg}`); return; }
	// The window is opened by the question's click (a user gesture), as open.ts's.
	if (!await KW.ui!.ask({ title: "Open this link?", msg: "A file in the guest names it.", ok: "Open", url: to.url, untrusted: true })) return;
	if (to.kind === "preview") KW.preview?.open(to.port);
	else window.open(to.url, "_blank", "noopener,noreferrer");
}

/** The guest's apps that say they open this file. */
export async function appsFor(e: FileEntry): Promise<FileEntry[]> {
	const mime = mimeOf(e.name);
	return (await listApps(guest())).filter((a) => a.app && opensMime(a.app.mimeTypes, mime));
}

/** Open one entry. `app`: a .desktop file as an app, not as the text it is. */
async function openOne(e: FileEntry, pane: Pane | null): Promise<void> {
	if (e.open) { e.open(); return; }
	if (e.kind === "dir") {
		if (pane && !pane.desktop) await pane.view.go(e.path);
		else openFiles(e.path);
		return;
	}
	if (e.kind === "broken") { say(`"${e.name}" is a link to something that is not there`); return; }
	if (e.kind !== "file") { say(`"${e.name}" is not a file that can be opened`); return; }
	if (e.app) return launchEntry(e.app, e.path);
	const cls = classOf(e);
	switch (cls) {
		case "text": case "code": case "app": openViewer(e, "text"); return;
		case "image": case "audio": case "video": openViewer(e, cls); return;
		case "program": return runInTerminal([e.path], dirName(e.path), e.name);
	}
	const [app] = await appsFor(e);
	if (app?.app) return launchEntry(app.app, app.path, [e.path]);
	if (cls === "unknown" && await looksLikeText(e.path)) { openViewer(e, "text"); return; }
	openWith$.set({ entry: e });
}
/** The file's start has no NUL byte (an empty file is text too). */
async function looksLikeText(path: string): Promise<boolean> {
	const r = await guest().exec("/bin/sh", ["-c", 'head -c 4096 "$1" | tr -d -c "\\000" | wc -c', "sh", path]);
	return r.exitCode === 0 && r.stdout.trim() === "0";
}

/** Open entries: folders beyond the first get windows of their own. */
export async function openEntries(es: readonly FileEntry[], pane: Pane | null): Promise<void> {
	if (es.length > 10 && !await KW.ui!.ask({ title: `Open ${es.length} items?`, msg: "Each opens by itself.", ok: "Open" })) return;
	for (const e of es) {
		try { await openOne(e, es.length === 1 ? pane : null); } catch (x) { say(`Could not open "${e.label ?? e.name}": ${why(x)}`); }
	}
}

/** The folder a launch of the applications' list shows in. */
export const openApps = (): void => openFiles(APPS);
