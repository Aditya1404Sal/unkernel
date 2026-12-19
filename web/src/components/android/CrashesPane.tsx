// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The Debug panel's Crashes tab (DebugPanel.tsx): the tab's phone's crash rows from the store (phoneDebugOf), the app
// under test's first ("Your app", while one is known), then "Other apps", newest first in each (crashGroups). A row's
// head is a button: the time, the kind, the app and its package, the first line; open, its full text (the exception's
// line in its colour, the app's own frames brighter) with Copy and its note. Each time the panel opens, the newest row
// is the open one. Download full log saves the rows and the app's recent log as one .txt (the session's download()).
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { crashGroups, debugApi, debugShown, newestCrash, phoneDebugOf, useAndroidUi, type CrashRow } from "../../android-ui.ts";
import {
	COPIED_LABEL, COPY_LABEL, CRASHES_MINE, CRASHES_NOTE, CRASHES_OTHER, CRASH_KINDS, DOWNLOADED_LABEL, DOWNLOAD_LOG_EXT, DOWNLOAD_LOG_LABEL, NO_CRASHES,
} from "../../wasmdroid-text.ts";
import { copyLink } from "../../wasmdroid.ts";
import { CheckIcon, ChevronIcon, CopyIcon, DownloadIcon } from "../icons.tsx";

/** How long Copy shows Copied. */
const COPIED_MS = 1400;

const two = (n: number) => String(n).padStart(2, "0");
/** A row's time on this computer's clock, as 12:04. */
const timeOf = (at: number) => {
	const d = new Date(at);
	return `${two(d.getHours())}:${two(d.getMinutes())}`;
};
const openOnly = (row: CrashRow | null): ReadonlySet<number> => new Set(row ? [row.id] : []);

export function CrashesPane() {
	const d = useAndroidUi((s) => phoneDebugOf(s));
	const shown = useAndroidUi(debugShown);
	const { mine, other } = useMemo(() => crashGroups(d), [d]);
	const [open, setOpen] = useState(() => openOnly(newestCrash(d.crashes)));
	// Each opening of the panel starts with the newest row open (state set while rendering, as React's docs show).
	const [wasShown, setWasShown] = useState(shown);
	if (wasShown !== shown) {
		setWasShown(shown);
		if (shown) setOpen(openOnly(newestCrash(d.crashes)));
	}
	const toggle = (id: number) => setOpen((o) => {
		const next = new Set(o);
		if (!next.delete(id)) next.add(id);
		return next;
	});
	const group = (title: string, rows: readonly CrashRow[]) => <>
		<h3 className="cc-group">{title}</h3>
		{rows.length === 0 ? <p className="dbg-none">{NO_CRASHES}</p> : rows.map((r) => <Crash key={r.id} row={r} open={open.has(r.id)} onToggle={() => toggle(r.id)} />)}
	</>;
	return <>
		<div className="dbg-bar"><p className="android-pop-note">{CRASHES_NOTE}</p><DownloadButton /></div>
		{d.app && group(CRASHES_MINE, mine)}
		{group(CRASHES_OTHER, other)}
	</>;
}

function Crash({ row, open, onToggle }: { row: CrashRow; open: boolean; onToggle: () => void }) {
	const trace = useRef<HTMLDivElement>(null);
	return (
		<div className="dbg-crash" data-open={open || undefined}>
			<button type="button" className="dbg-crash-head" aria-expanded={open} onClick={onToggle}>
				<ChevronIcon size={14} className="dbg-chev" />
				<span className="dbg-time">{timeOf(row.at)}</span>
				<span className="dbg-kind" data-kind={row.kind}>{CRASH_KINDS[row.kind]}</span>
				<span className="dbg-app">{row.label ?? row.pkg}{row.label && <span className="dbg-pkg">{row.pkg}</span>}</span>
				<span className="dbg-first">{row.head}</span>
			</button>
			{open && (
				<div className="dbg-crash-body">
					<Trace row={row} box={trace} />
					<div className="dbg-crash-actions">
						<CopyButton text={row.text} box={trace} />
						{row.note && <span className="android-pop-note">{row.note}</span>}
					</div>
				</div>
			)}
		</div>
	);
}

/** The full text, a line each: frames indented, the app's own brighter; the line with the head in the kind's colour. */
function Trace({ row, box }: { row: CrashRow; box: RefObject<HTMLDivElement | null> }) {
	const lines = row.text.split("\n");
	const headAt = row.head ? lines.findIndex((l) => l.includes(row.head)) : -1;
	return (
		<div ref={box} className="dbg-trace">
			{lines.map((line, i) => {
				const t = line.trim();
				if (t.startsWith("at ")) {
					const frame = t.slice(3);
					return <div key={i} className="dbg-at">at {frame.startsWith(`${row.pkg}.`) ? <b>{frame}</b> : frame}</div>;
				}
				if (i === headAt) return <div key={i}><span className={row.kind === "anr" ? "dbg-anr" : "dbg-ex"}>{line}</span></div>;
				return <div key={i}>{line || " "}</div>;
			})}
		</div>
	);
}

/** Download full log: one file at a time; Downloaded for a moment once it went to the downloads. */
function DownloadButton() {
	const [state, setState] = useState<"idle" | "busy" | "done">("idle");
	useEffect(() => {
		if (state !== "done") return;
		const t = setTimeout(() => setState("idle"), COPIED_MS);
		return () => clearTimeout(t);
	}, [state]);
	const download = () => {
		setState("busy");
		void (debugApi()?.download() ?? Promise.resolve()).then(() => setState("done"), () => setState("idle"));
	};
	return (
		<button type="button" className="btn btn-sm dbg-dl" disabled={state === "busy"} onClick={download}>
			{state === "done" ? <><CheckIcon size={14} />{DOWNLOADED_LABEL}</> : <><DownloadIcon size={14} />{DOWNLOAD_LOG_LABEL} <span className="dbg-ext">{DOWNLOAD_LOG_EXT}</span></>}
		</button>
	);
}

/** Copy: the row's text to the clipboard, Copied for a moment; where the clipboard refuses, the text is selected to copy by hand. */
function CopyButton({ text, box }: { text: string; box: RefObject<HTMLDivElement | null> }) {
	const [copied, setCopied] = useState(false);
	useEffect(() => {
		if (!copied) return;
		const t = setTimeout(() => setCopied(false), COPIED_MS);
		return () => clearTimeout(t);
	}, [copied]);
	const copy = () => void copyLink(text, navigator.clipboard).then((ok) => {
		if (ok) return setCopied(true);
		if (!box.current) return;
		const r = document.createRange();
		r.selectNodeContents(box.current);
		getSelection()?.removeAllRanges();
		getSelection()?.addRange(r);
	});
	return (
		<button type="button" className="btn btn-sm dbg-copy" onClick={copy}>
			{copied ? <><CheckIcon size={14} />{COPIED_LABEL}</> : <><CopyIcon size={14} />{COPY_LABEL}</>}
		</button>
	);
}
