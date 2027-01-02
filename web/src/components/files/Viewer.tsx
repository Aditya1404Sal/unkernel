// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
// A file of the guest in a window of the page's own (files/window.ts
// openViewer()): text in a plain editor, or a picture, sound or film from a
// blob: URL in the browser's own element for it, never as a document (what
// the guest gives is untrusted).
// - Editor: UTF-8 files of at most TEXT_MAX bytes; another encoding opens
//   to read only, as saving would change what it could not read. Ctrl-S
//   (⌘S) saves (js/core/guest-files.ts writeGuestFile(): the file is
//   replaced whole), a link by the file it leads to. What only root may
//   write is offered as root. A file changed in the guest since it was read
//   is not overwritten without a question, nor does a window with changes
//   close without one.
// - Media: at most MEDIA_MAX bytes, read whole.
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { dirName, mimeOf, type FileEntry } from "../../core/index.ts";
import { download } from "../../files/actions.ts";
import { isDenied } from "../../files/guest.ts";
import { guest, refreshPanes } from "../../files/service.ts";
import { openFiles } from "../../files/window.ts";
import { fmtBytes } from "../../format.ts";
import { KW } from "../../kw.ts";
import { readGuestFile, writeGuestFile } from "../../sdk.ts";
import { APPLE, useWm, wm } from "../../wm.ts";

export type ViewKind = "text" | "image" | "audio" | "video";
const TEXT_MAX = 4 * 1024 * 1024, MEDIA_MAX = 256 * 1024 * 1024;

const why = (e: unknown): string => (e as Error)?.message ?? String(e);

/** The file's bytes, once read; why they could not be. */
function useBytes(e: FileEntry, max: number): { bytes: Uint8Array | null; error: string | null } {
	const [got, set] = useState<{ bytes: Uint8Array | null; error: string | null }>({ bytes: null, error: null });
	useEffect(() => {
		const ac = new AbortController();
		(async () => {
			// (A link's size in the listing is its own: the read has the last word.)
			if (!e.link && e.size > max) throw new Error(`It is too large to show here (${fmtBytes(e.size)})`);
			const bytes = await readGuestFile(guest(), e.path, { maxBuffer: max + 65536, signal: ac.signal });
			if (!ac.signal.aborted) set({ bytes, error: null });
		})().catch((x: unknown) => { if (!ac.signal.aborted) set({ bytes: null, error: why(x) }); });
		return () => ac.abort();
	}, [e.path]);
	return got;
}

export function Viewer({ id, entry, kind }: { id: string; entry: FileEntry; kind: ViewKind }) {
	const { bytes, error } = useBytes(entry, kind === "text" ? TEXT_MAX : MEDIA_MAX);
	return (
		<div id={id} className="files files-app files-viewer" data-kind={kind}>
			{error !== null
				? <div className="files-empty" role="alert"><p>This file cannot be shown</p><p className="files-note">{error}</p><button type="button" className="btn btn-sm" onClick={() => download([entry.path])}>Save to This Computer</button></div>
				: !bytes ? <div className="files-empty" role="status"><p>Opening…</p></div>
				: kind === "text" ? <Editor id={id} entry={entry} bytes={bytes} /> : <Media id={id} entry={entry} kind={kind} bytes={bytes} />}
		</div>
	);
}

/** The window's focus (wm.ts) moves the DOM focus to `ref`, and losing it gives it up. */
function useFocus(id: string, ref: { current: HTMLElement | null }): void {
	const focused = useWm((s) => s.focused === id);
	useEffect(() => {
		const el = ref.current, root = document.getElementById(id), at = document.activeElement;
		if (focused) { if (!at || !root?.contains(at)) el?.focus({ preventScroll: true }); } else if (at instanceof HTMLElement && root?.contains(at)) at.blur();
	}, [focused, id]);
}

function Media({ id, entry, kind, bytes }: { id: string; entry: FileEntry; kind: Exclude<ViewKind, "text">; bytes: Uint8Array }) {
	const [url, setUrl] = useState<string | null>(null);
	const [bad, setBad] = useState(false);
	const ref = useRef<HTMLDivElement>(null);
	useFocus(id, ref);
	useEffect(() => {
		const u = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: mimeOf(entry.name) }));
		setUrl(u);
		return () => URL.revokeObjectURL(u);
	}, [bytes]);
	if (bad) return <div className="files-empty" role="alert"><p>The browser cannot show this file</p><button type="button" className="btn btn-sm" onClick={() => download([entry.path])}>Save to This Computer</button></div>;
	return (
		<div ref={ref} tabIndex={-1} className="files-media">
			{url && (kind === "image" ? <img src={url} alt={entry.name} draggable={false} onError={() => setBad(true)} />
				: kind === "audio" ? <audio src={url} controls autoPlay onError={() => setBad(true)} /> : <video src={url} controls autoPlay playsInline onError={() => setBad(true)} />)}
		</div>
	);
}

/** The path a link leads to, and the file's change time there. */
async function stat(path: string): Promise<{ real: string; stamp: string }> {
	const r = await guest().exec("/bin/sh", ["-c", 'p=$(readlink -f -- "$1") || exit 1; stat -c "%Y %s %i" -- "$p" || exit 1; printf %s "$p"', "sh", path]);
	if (r.exitCode !== 0) throw new Error(r.stderr.trim() || "It is not there any more");
	const nl = r.stdout.indexOf("\n");
	return { stamp: r.stdout.slice(0, nl), real: r.stdout.slice(nl + 1) };
}

function Editor({ id, entry, bytes }: { id: string; entry: FileEntry; bytes: Uint8Array }) {
	const [start] = useState(() => {
		const text = new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes);
		let clean = !text.includes("\0");
		try { new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { clean = false; }
		// A textarea has only \n: a file all of \r\n gets them back.
		const crlf = /\r\n/.test(text) && !/(^|[^\r])\n/.test(text);
		return { text: text.replace(/\r\n/g, "\n"), crlf, locked: !clean || (!crlf && text.includes("\r")) };
	});
	const ref = useRef<HTMLTextAreaElement>(null);
	const saved = useRef(start.text);
	const stamp = useRef<string | null>(null);
	const [dirty, setDirty] = useState(false);
	const [saving, setSaving] = useState(false);
	useFocus(id, ref);
	useEffect(() => { stat(entry.path).then((s) => { stamp.current ??= s.stamp; }, () => {}); }, []);

	const save = async (): Promise<boolean> => {
		const el = ref.current;
		if (!el || start.locked || saving) return false;
		const text = el.value;
		setSaving(true);
		try {
			// A file that is gone is made again where it was.
			const at = await stat(entry.path).catch(() => null), path = at?.real ?? entry.path;
			if (at && stamp.current !== null && at.stamp !== stamp.current
				&& !await KW.ui!.ask({ title: "Replace the newer file?", msg: `"${entry.name}" was changed in the guest after it was opened here.`, ok: "Replace", danger: true })) return false;
			const out = new TextEncoder().encode(start.crlf ? text.replace(/\n/g, "\r\n") : text);
			try {
				await writeGuestFile(guest(), path, out);
			} catch (e) {
				if (!isDenied(why(e))) throw e;
				if (!await KW.ui!.ask({ title: "Save it as root?", msg: `You do not have permission to change "${entry.name}" in ${dirName(path)}. Root does.`, ok: "As root", icon: "caution" })) return false;
				await writeGuestFile(guest(), path, out, { user: "root" });
				// The new file is root's: it goes back to who had it.
				if (at) await guest().exec("chown", ["--", `${entry.owner}:${entry.group}`, path], { user: "root" }).catch(() => {});
			}
			saved.current = text;
			stamp.current = (await stat(entry.path).catch(() => null))?.stamp ?? null;
			setDirty(el.value !== text);
			void refreshPanes();
			return true;
		} catch (e) {
			KW.ui?.toast(`Not saved: ${why(e)}`, { ms: 6000 });
			return false;
		} finally { setSaving(false); }
	};
	const close = useRef({ dirty, save });
	close.current = { dirty, save };
	useEffect(() => {
		wm.update(id, {
			onClose() {
				if (!close.current.dirty) return;
				void KW.ui!.ask({ title: "Close without saving?", msg: `The changes to "${entry.name}" are lost.`, ok: "Discard", cancel: "Keep Editing", danger: true }).then((ok) => { if (ok) wm.remove(id); });
				return false;
			},
		});
	}, [id]);
	useEffect(() => { wm.update(id, { title: `${dirty ? "• " : ""}${entry.name}` }); }, [dirty]);
	// Leaving the page with changes: the browser asks.
	useEffect(() => {
		if (!dirty) return;
		const ask = (e: BeforeUnloadEvent) => e.preventDefault();
		addEventListener("beforeunload", ask);
		return () => removeEventListener("beforeunload", ask);
	}, [dirty]);

	const key = (e: KeyboardEvent<HTMLDivElement>) => {
		if ((APPLE ? e.metaKey : e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "s") { e.preventDefault(); e.stopPropagation(); void save(); }
	};
	return (
		<div className="files-frame" onKeyDown={key}>
			<div className="files-bar">
				<button type="button" className="btn btn-sm" disabled={!dirty || saving || start.locked} title={APPLE ? "⌘S" : "Ctrl-S"} onClick={() => void save()}>{saving ? "Saving…" : "Save"}</button>
				<span className="files-where" title={entry.path}>{entry.path}</span>
				{start.locked && <span className="files-note">Read only: not plain UTF-8 text</span>}
				<button type="button" className="btn btn-sm" onClick={() => openFiles(dirName(entry.path), [entry.path])}>Show in Folder</button>
			</div>
			<textarea ref={ref} defaultValue={start.text} readOnly={start.locked} aria-label={entry.name} spellCheck={false} autoCapitalize="off" autoCorrect="off" className="files-text"
				onInput={(e) => setDirty(e.currentTarget.value !== saved.current)} />
		</div>
	);
}
