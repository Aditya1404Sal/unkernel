// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The bottom panel's Crashes tab (BottomPanel.tsx): the picked app's crashes at the left (the other apps' under one folded
// row), the open one's text at the right with the app's own lines marked, Copy and Download full log.
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { rovingStep } from "../../android-focus.ts";
import { NATIVE_FRAME, ownLine } from "../../android-logcat.ts";
import { crashGroups, crashTabShown, debugApi, phoneDebugOf, useAndroidUi, type AppRef, type CrashRow } from "../../android-ui.ts";
import {
	BOTTOM_TABS, COPIED_LABEL, COPY_LABEL, DOWNLOADED_LABEL, DOWNLOAD_LOG_EXT, DOWNLOAD_LOG_LABEL, NO_CRASHES, crashTitle, noCrashesOf, otherAppsLine,
} from "../../wasmdroid-text.ts";
import { copyLink } from "../../wasmdroid.ts";
import { CheckIcon, ChevronIcon, CopyIcon, DownloadIcon } from "../icons.tsx";

/** How long Copy shows Copied. */
const COPIED_MS = 1400;

const two = (n: number) => String(n).padStart(2, "0");
/** A row's time on this computer's clock, as 12:04:31. */
const timeOf = (at: number) => {
	const d = new Date(at);
	return `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
};
/** Down and Up move along the list (Home and End to its ends), as the arrows along a row of tabs. */
const ALONG: Record<string, string> = { ArrowDown: "ArrowRight", ArrowUp: "ArrowLeft", Home: "Home", End: "End" };

export function CrashesPane() {
	const crashes = useAndroidUi((s) => phoneDebugOf(s).crashes);
	const app = useAndroidUi((s) => phoneDebugOf(s).log.app);
	const shown = useAndroidUi(crashTabShown);
	// The open row (null: the newest listed); each showing of the tab starts at the newest (state set while rendering).
	const [sel, setSel] = useState<number | null>(null);
	const [others, setOthers] = useState(false);
	const [wasShown, setWasShown] = useState(shown);
	const next = wasShown !== shown && shown ? null : sel;
	if (wasShown !== shown) setWasShown(shown);
	// While the tab shows, the open row is pinned: a newer crash joins the list, not the place of the one being read.
	const open = useMemo(() => crashList(crashes, app, next, others).open, [crashes, app, next, others]);
	const pinned = shown && open ? open.id : next;
	if (pinned !== sel) setSel(pinned);
	const onOthers = useCallback(() => setOthers((o) => !o), []);
	return <CrashesView crashes={crashes} app={app} sel={pinned} others={others} onSel={setSel} onOthers={onOthers} />;
}

/**
 * The list's rows: `app`'s (every row while `app` is null), the rest for the folded row, listed too while `others`;
 * the open one is `sel` while it is listed, else the newest listed.
 */
function crashList(crashes: readonly CrashRow[], app: AppRef | null, sel: number | null, others: boolean) {
	const { mine, other } = crashGroups({ crashes, app });
	const [list, rest] = app ? [mine, other] : [other, []];
	const listed = others ? [...list, ...rest] : list;
	return { list, rest, open: listed.find((r) => r.id === sel) ?? listed[0] ?? null };
}

/** The list and the open crash (crashList): the rows not `app`'s under one folded row (`others`: open). */
export function CrashesView({ crashes, app, sel, others, onSel, onOthers }: {
	crashes: readonly CrashRow[]; app: AppRef | null; sel: number | null; others: boolean; onSel: (id: number) => void; onOthers: () => void;
}) {
	const { list, rest, open } = useMemo(() => crashList(crashes, app, sel, others), [crashes, app, sel, others]);
	const trace = useRef<HTMLDivElement>(null);
	const keys = (e: KeyboardEvent<HTMLDivElement>) => {
		const along = ALONG[e.key];
		const items = [...e.currentTarget.querySelectorAll<HTMLButtonElement>(".dbg-citem")];
		const to = along ? rovingStep(items.indexOf(document.activeElement as HTMLButtonElement), items.length, along) : null;
		if (to === null) return;
		e.preventDefault();
		items[to]!.focus();
		onSel(Number(items[to]!.dataset.id));
	};
	const rows = (r: readonly CrashRow[]) => r.map((x) => <Crash key={x.id} row={x} open={x.id === open?.id} onSel={onSel} />);
	return (
		<div className="dbg-crashes">
			<div className="dbg-clist" role="group" aria-label={BOTTOM_TABS.crashes} onKeyDown={keys}>
				{list.length === 0 && <p className="dbg-none">{app ? noCrashesOf(app) : NO_CRASHES}</p>}
				{rows(list)}
				{rest.length > 0 && (
					<button type="button" className="b-fold dbg-cother" aria-expanded={others} onClick={onOthers}>
						<ChevronIcon size={11} className="b-fold-chev" />{otherAppsLine(rest.length)}
					</button>
				)}
				{others && rows(rest)}
			</div>
			<div className="dbg-ctext">
				<div className="dbg-chead">
					<span className="dbg-cwhat">{open ? [timeOf(open.at), open.label ?? open.pkg, open.note].filter(Boolean).join(" · ") : ""}</span>
					{open && <CopyButton key={open.id} text={open.text} box={trace} />}
					<DownloadButton />
				</div>
				{open && <Trace row={open} box={trace} />}
			</div>
		</div>
	);
}

/** A row of the list: the crash's name, its app and time; drawn again only when it or its open state changes. */
const Crash = memo(function Crash({ row, open, onSel }: { row: CrashRow; open: boolean; onSel: (id: number) => void }) {
	return (
		<button type="button" className="dbg-citem" data-id={row.id} data-kind={row.kind} aria-current={open || undefined} tabIndex={open ? 0 : -1} onClick={() => onSel(row.id)}>
			<span className="dbg-ctitle">{crashTitle(row)}</span><span className="dbg-cmeta">{`${row.label ?? row.pkg} · ${timeOf(row.at)}`}</span>
		</button>
	);
});

/**
 * Opens trace box `b` at its top (one box serves every crash, so the last one's scroll must not carry over), then
 * scrolls it so its first own frame shows, two lines under the top, if that lies below the box's view.
 */
export function showFirstOwn(b: HTMLElement): void {
	b.scrollTop = 0;
	const own = b.querySelector<HTMLElement>(".dbg-own");
	if (!own) return;
	const top = own.getBoundingClientRect().top - b.getBoundingClientRect().top;
	if (top + own.offsetHeight > b.clientHeight) b.scrollTop = top - 2 * own.offsetHeight;
}
/** showFirstOwn once box `b` has a height: now, or when its hidden pane shows; the function it returns ends the wait. */
export function showFirstOwnOnce(b: HTMLElement): () => void {
	if (b.clientHeight > 0) {
		showFirstOwn(b);
		return () => {};
	}
	const ro = new ResizeObserver(() => {
		if (b.clientHeight === 0) return;
		ro.disconnect();
		showFirstOwn(b);
	});
	ro.observe(b);
	return () => ro.disconnect();
}

/** The full text, a line each: the head in the kind's colour, frames indented, the app's own (ownLine) marked; opened, it shows the first own frame. */
function Trace({ row, box }: { row: CrashRow; box: RefObject<HTMLDivElement | null> }) {
	useLayoutEffect(() => (box.current ? showFirstOwnOnce(box.current) : undefined), [row.id, box]);
	const lines = row.text.split("\n");
	const headAt = row.head ? lines.findIndex((l) => l.includes(row.head)) : -1;
	return (
		<div ref={box} className="dbg-trace">
			{lines.map((line, i) => {
				if (i === headAt) return <div key={i} className={row.kind === "anr" ? "dbg-anr" : "dbg-ex"}>{line}</div>;
				const t = line.trim();
				if (t.startsWith("at ") || NATIVE_FRAME.test(t)) return <div key={i} className={ownLine(t, row.pkg) ? "dbg-own" : "dbg-at"}>{t}</div>;
				return <div key={i} className="dbg-tl">{line || " "}</div>;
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
		<button type="button" className="b-btn small dbg-dl" disabled={state === "busy"} onClick={download}>
			{state === "done" ? <><CheckIcon size={13} />{DOWNLOADED_LABEL}</> : <><DownloadIcon size={13} stroke={1.8} />{DOWNLOAD_LOG_LABEL} <span className="dbg-ext">{DOWNLOAD_LOG_EXT}</span></>}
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
		<button type="button" className="b-btn small dbg-copy" onClick={copy}>
			{copied ? <><CheckIcon size={13} />{COPIED_LABEL}</> : <><CopyIcon size={13} stroke={1.8} />{COPY_LABEL}</>}
		</button>
	);
}
