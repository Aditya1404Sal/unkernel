// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The saved-phones drawer (#phones-drawer), the side column's second panel (Page.tsx Side, in turns with the Debug
// panel): its head (Saved phones and Close), the totals, then every saved phone by Android version, newest first
// (android-ui.ts phones.groups, which android.ts lists), each with where it runs, when it was saved (the exact time on
// hover), its size, its setup and apps lines, and Open, Rename (the name a field in place), Download and Delete (which
// asks in the row); android.ts does them (phonesApi). Always rendered, inert while hidden; listed again when it opens and
// on its tick; a row another tab runs is checked against the locks again before its Open, Download or Delete says so.
// Esc leaves a row's rename or question, else closes it, the focus back on the name label (on the landing, on the
// Continue card's Choose another phone). On the landing, where nothing runs yet, a phone of the page's version has
// Start this one instead of Open: it starts in this tab at once. PhonesToast: the drawer's toast at the window's foot.
// OpenQuestion: Open here's question while this tab runs a phone.
import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { answerOpenAsk, phonesApi, phonesShown, takePhonesToastLater, uiPhonesOpen, uiPhonesToast, useAndroidUi, type TabPhone } from "../../android-ui.ts";
import { nameProblem } from "../../phone-names.ts";
import { drawerSum, exactTime, openTarget, openTip, savedAgo, type DrawerRow } from "../../phones-drawer.ts";
import { LEGACY } from "../../saved-phones.ts";
import { openHref } from "../../tab-phone.ts";
import {
	AGENT_PHONE_LINE, CANCEL_LABEL, CLOSE_LABEL, DELETE_LABEL, DELETE_OTHER_TIP, DELETE_ROW_ASK, DOWNLOAD_LABEL, DOWNLOAD_OTHER_TIP, DOWNLOADED_LABEL, NAME_RULE_TEXT, OPEN_LABEL, OPEN_RELEASE_TIP,
	PHONE_SIZE_TIP, PHONES_EMPTY, PHONES_LABEL, RENAME_KEYS, RENAME_LABEL, RUN_CHIPS, RUNS_OLDER_PAGE, RUNS_OTHER_DELETE, RUNS_OTHER_DOWNLOAD, RUNS_OTHER_OPEN, SAVE_AND_OPEN, SAVE_LABEL,
	KIND_LITE, START_THIS_ONE, gbText,
} from "../../wasmdroid-text.ts";
import { AlertButton, AlertContent, Dialog } from "../Dialog.tsx";
import { BotIcon, CheckIcon, PhonesIcon } from "../icons.tsx";

/** How long Download's "Downloaded" look stays. */
const DONE_MS = 1400;
/** How often the drawer lists again (where each phone runs) and its "Saved … ago" moves on, while it shows. */
const TICK_MS = 30_000;

type Mode = "edit" | "ask";
const rowKey = (r: DrawerRow) => `${r.key.v}/${r.key.id}`;
/** Focuses `el` once React has drawn the row's new mode (a part shown only in it). */
const focusSoon = (el: RefObject<HTMLElement | null>, select = false) => requestAnimationFrame(() => {
	el.current?.focus({ preventScroll: true });
	if (select && el.current instanceof HTMLInputElement) el.current.select();
});

/** Follows `href` in a new tab of its own browsing context group, as the rows' Open links do. */
function follow(href: string) {
	const a = document.createElement("a");
	a.href = href;
	a.target = "_blank";
	a.rel = "noopener";
	a.click();
}

/** Closes the drawer; the focus goes to the name label that opens it, or on the landing to Choose another phone. */
const close = () => {
	uiPhonesOpen(false);
	(document.getElementById("phone-name") ?? document.getElementById("choose-phone"))?.focus({ preventScroll: true });
};

export function PhonesDrawer() {
	const shown = useAndroidUi(phonesShown);
	const groups = useAndroidUi((s) => s.phones.groups);
	const tab = useAndroidUi((s) => s.tab);
	const landing = useAndroidUi((s) => s.phase === "landing");
	const box = useRef<HTMLElement>(null);
	const [mode, setMode] = useState<{ key: string; kind: Mode } | null>(null);
	const [now, setNow] = useState(() => new Date());
	// Opened: listed again, the times now, the focus in it, and the toast Open here's reload carried; listed again on its
	// tick; closed, a rename or question in a row ends.
	useEffect(() => {
		if (!shown) return setMode(null);
		void phonesApi()?.refresh();
		setNow(new Date());
		const later = takePhonesToastLater();
		if (later) uiPhonesToast(later);
		const f = requestAnimationFrame(() => box.current?.focus({ preventScroll: true }));
		const t = setInterval(() => {
			setNow(new Date());
			void phonesApi()?.refresh();
		}, TICK_MS);
		return () => {
			cancelAnimationFrame(f);
			clearInterval(t);
		};
	}, [shown]);
	const rows = groups.flatMap((g) => g.rows);
	const bytes = rows.reduce((n, r) => n + (r.bytes ?? 0), 0);
	const keys = (e: KeyboardEvent) => {
		if (e.key !== "Escape" || e.defaultPrevented) return;
		e.preventDefault();
		e.stopPropagation();
		close();
	};
	return (
		<section id="phones-drawer" className="ph" ref={box} role="region" aria-label={PHONES_LABEL} tabIndex={-1} onKeyDown={keys} data-on={shown || undefined} inert={!shown}>
			<div className="ph-head">
				<h2><PhonesIcon size={15} />{PHONES_LABEL}</h2>
				<button type="button" className="cc-link ph-close" onClick={close}>{CLOSE_LABEL}</button>
			</div>
			{rows.length > 0 && <p className="android-pop-note ph-sum">{drawerSum(rows.length, bytes)}</p>}
			<div className="ph-body">
				{groups.map((g) => (
					<section key={g.v} className="ph-group" aria-label={`Android ${g.v}`}>
						<h3 className="cc-group">Android {g.v}</h3>
						{g.rows.map((r) => (
							<Row key={rowKey(r)} row={r} tab={tab} landing={landing} now={now} names={g.rows.filter((o) => o !== r).map((o) => o.name)}
								mode={mode?.key === rowKey(r) ? mode.kind : null} setMode={(m) => setMode(m && { key: rowKey(r), kind: m })}
								toDrawer={() => box.current?.focus({ preventScroll: true })} />
						))}
					</section>
				))}
				{rows.length === 0 && <p className="ph-empty">{PHONES_EMPTY}</p>}
			</div>
		</section>
	);
}

/** "Your apps: 3 · Etar, …" with the names in bold. */
function Apps({ line }: { line: string }) {
	const at = line.indexOf(" · ");
	return <p className="ph-apps">{at < 0 ? line : <>{line.slice(0, at)} · <b>{line.slice(at + 3)}</b></>}</p>;
}

function Row({ row, tab, landing, now, names, mode, setMode, toDrawer }: {
	row: DrawerRow; tab: TabPhone | null; landing: boolean; now: Date; names: readonly string[]; mode: Mode | null; setMode: (m: Mode | null) => void;
	toDrawer: () => void;
}) {
	const renameBtn = useRef<HTMLButtonElement>(null), delBtn = useRef<HTMLButtonElement>(null), input = useRef<HTMLInputElement>(null), no = useRef<HTMLButtonElement>(null);
	const [value, setValue] = useState(row.name);
	const [err, setErr] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const [done, setDone] = useState(false);
	const problem = nameProblem(value, row.key.v, names);
	const end = (to: RefObject<HTMLButtonElement | null>) => {
		setMode(null);
		focusSoon(to);
	};
	const rename = () => {
		setValue(row.name);
		setErr(null);
		setMode("edit");
		focusSoon(input, true);
	};
	const save = async () => {
		if (busy) return;
		if (!("name" in problem)) return input.current?.focus();
		if (problem.name === row.name) return end(renameBtn);
		setBusy(true);
		const why = await (phonesApi()?.rename(row.key, problem.name) ?? Promise.resolve(null));
		setBusy(false);
		if (why) {
			setErr(why);
			return input.current?.focus();
		}
		end(renameBtn);
	};
	// A row's "Another tab" may be old (that tab closed): the locks are read again before it is said.
	const runsNow = () => phonesApi()?.runs(row.key) ?? Promise.resolve(row.run);
	const elsewhere = (what: string) => uiPhonesToast(row.key.id === LEGACY ? RUNS_OLDER_PAGE : what);
	const download = async () => {
		if (busy) return;
		if (row.run === "other" && (await runsNow()) === "other") return elsewhere(RUNS_OTHER_DOWNLOAD);
		setBusy(true);
		const why = await (phonesApi()?.download(row.key) ?? Promise.resolve(null));
		setBusy(false);
		if (why) return uiPhonesToast(why);
		setDone(true);
		setTimeout(() => setDone(false), DONE_MS);
	};
	const ask = async () => {
		if (row.run === "other" && (await runsNow()) === "other") return elsewhere(RUNS_OTHER_DELETE);
		setMode("ask");
		focusSoon(no);
	};
	const remove = async () => {
		if (busy) return;
		setBusy(true);
		const why = await (phonesApi()?.remove(row.key) ?? Promise.resolve(null));
		setBusy(false);
		if (why) {
			uiPhonesToast(why);
			return end(delBtn);
		}
		setMode(null);
		toDrawer();
	};
	const keys = (e: KeyboardEvent) => {
		if (e.key !== "Escape" || !mode) return;
		e.preventDefault();
		e.stopPropagation();
		end(mode === "ask" ? delBtn : renameBtn);
	};
	const target = tab ? openTarget(row, tab, row.release, landing) : "none";
	// Start this one (the landing): the phone starts in this tab, or the toast says why not.
	const start = async () => {
		if (busy) return;
		setBusy(true);
		const why = await (phonesApi()?.start(row.key) ?? Promise.resolve(null));
		setBusy(false);
		if (why) uiPhonesToast(why);
	};
	// Open on a row another tab ran: where it runs now decides.
	const openOther = async () => {
		const run = await runsNow();
		if (run === "other") return elsewhere(RUNS_OTHER_OPEN);
		void phonesApi()?.refresh();
		const fresh = tab ? openTarget({ ...row, run }, tab, row.release, landing) : "none";
		if (fresh === "start") return void start();
		if (fresh === "here") return void phonesApi()?.open(row.key);
		if (fresh === "new-tab") follow(openHref(location.pathname, row.key.v, row.key.id));
		else if (fresh === "release") follow(row.href!);
	};
	const made = row.made === null ? null : new Date(row.made);
	return (
		<article className="ph-row" data-run={row.run} data-mode={mode ?? undefined} aria-label={row.name} onKeyDown={keys}>
			<div className="ph-top">
				<span className="ph-name">{row.name}</span>
				{row.lite && <span className="ph-tag">{KIND_LITE}</span>}
				<input ref={input} className="field ph-input" type="text" value={value} aria-label="Name" autoComplete="off" spellCheck={false}
					aria-invalid={!("name" in problem) || !!err || undefined} onChange={(e) => { setValue(e.target.value); setErr(null); }}
					onKeyDown={(e) => {
						if (e.key !== "Enter") return;
						e.preventDefault();
						void save();
					}} />
				<span className="ph-chip" data-run={row.run} hidden={!row.run}><i aria-hidden="true" /><span className="ph-chip-text">{row.run ? RUN_CHIPS[row.run] : ""}</span></span>
			</div>
			<div className="ph-edit">
				<p className="ph-rule" data-bad={"rule" in problem || undefined}>{NAME_RULE_TEXT}</p>
				<p className="ph-err" aria-live="polite">{err ?? ("taken" in problem ? problem.taken : "")}</p>
			</div>
			{row.by === "agent" && <p className="ph-by"><BotIcon size={14} />{AGENT_PHONE_LINE}</p>}
			<div className="ph-when">
				{made ? <time dateTime={row.made!} title={exactTime(made)}>{savedAgo(made, now)}</time> : <span />}
				{row.bytes !== null && <span className="ph-size" title={PHONE_SIZE_TIP}>{gbText(row.bytes)}</span>}
			</div>
			<p className="ph-setup" data-unknown={!row.known || undefined}>{row.setup}</p>
			{row.unreadable !== null && <p className="ph-setup" data-unknown>{row.unreadable}</p>}
			{row.apps !== null && <Apps line={row.apps} />}
			<div className="ph-actions">
				{target === "here" && <button type="button" className="btn btn-sm ph-open" onClick={() => void phonesApi()?.open(row.key)}>{OPEN_LABEL}</button>}
				{target === "start" && <button type="button" className="btn btn-sm ph-open" onClick={() => void start()}>{START_THIS_ONE}</button>}
				{target === "new-tab" && <a className="btn btn-sm ph-open" href={openHref(location.pathname, row.key.v, row.key.id)} target="_blank" rel="noopener">{OPEN_LABEL}</a>}
				{target === "release" && <a className="btn btn-sm ph-open" href={row.href!} target="_blank" rel="noopener" data-help={OPEN_RELEASE_TIP}>{OPEN_LABEL}</a>}
				{target === "toast" && <button type="button" className="btn btn-sm ph-open" onClick={() => void openOther()}>{landing ? START_THIS_ONE : OPEN_LABEL}</button>}
				{target === "none" && <button type="button" className="btn btn-sm ph-open" aria-disabled="true" data-help={openTip(row)}>{OPEN_LABEL}</button>}
				<button ref={renameBtn} type="button" className="cc-link ph-rename" onClick={rename}>{RENAME_LABEL}</button>
				<button type="button" className="cc-link ph-dl" aria-disabled={row.run === "other" || busy || undefined}
					data-help={row.run === "other" ? DOWNLOAD_OTHER_TIP : undefined} onClick={() => void download()}>
					{done ? <><CheckIcon size={13} />{DOWNLOADED_LABEL}</> : DOWNLOAD_LABEL}
				</button>
				<button ref={delBtn} type="button" className="cc-link ph-del" aria-disabled={row.run === "other" || undefined}
					data-help={row.run === "other" ? DELETE_OTHER_TIP : undefined} onClick={() => void ask()}>{DELETE_LABEL}</button>
			</div>
			<div className="ph-editbar">
				<button type="button" className="btn btn-sm btn-primary ph-save" aria-disabled={!("name" in problem) || busy || undefined} onClick={() => void save()}>{SAVE_LABEL}</button>
				<button type="button" className="btn btn-sm ph-cancel" onClick={() => end(renameBtn)}>{CANCEL_LABEL}</button>
				<span className="android-pop-note">{RENAME_KEYS}</span>
			</div>
			<div className="ph-ask" role="group" aria-label={DELETE_LABEL}>
				<p>{DELETE_ROW_ASK[0]}<b>{row.name}</b>{DELETE_ROW_ASK[1]}</p>
				<div className="ph-ask-btns">
					<button type="button" className="btn btn-sm btn-danger ph-yes" aria-disabled={busy || undefined} onClick={() => void remove()}>{DELETE_LABEL}</button>
					<button ref={no} type="button" className="btn btn-sm ph-no" onClick={() => end(delBtn)}>{CANCEL_LABEL}</button>
				</div>
			</div>
		</article>
	);
}

/** The drawer's toast at the window's foot (android-ui.ts uiPhonesToast); the last text stays while it fades out. */
export function PhonesToast() {
	const t = useAndroidUi((s) => s.phones.toast);
	const last = useRef("");
	if (t) last.current = t;
	return (
		<div className="ph-toast" role="status" aria-live="polite" data-show={!!t || undefined}>
			<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
				<circle cx="12" cy="12" r="9" /><path d="M12 11v5.5M12 7.6v.4" />
			</svg>
			<span className="ph-toast-text">{last.current}</span>
		</div>
	);
}

/** Open here's question while this tab runs a phone (android-ui.ts openAsk): Save and open, Open, or Cancel (Esc). */
export function OpenQuestion() {
	const ask = useAndroidUi((s) => s.openAsk);
	const save = useRef<HTMLButtonElement>(null);
	// Focused after the Dialog's showModal (its effect runs first), as Alert's OK: React's autofocus ran too early.
	useEffect(() => {
		if (ask) save.current?.focus();
	}, [ask]);
	return (
		<Dialog id="open-ask" open={!!ask} onCancel={() => answerOpenAsk(null)} labelledBy="open-ask-title" describedBy="open-ask-msg">
			{ask && (
				<AlertContent id="open-ask" icon="caution" title={ask.title} msg={ask.note}
					actions={<>
						<AlertButton id="open-ask-cancel" title="Cancel (Esc)" onClick={() => answerOpenAsk(null)}>{CANCEL_LABEL}</AlertButton>
						<AlertButton id="open-ask-open" onClick={() => answerOpenAsk("open")}>{OPEN_LABEL}</AlertButton>
						<AlertButton id="open-ask-save" ref={save} kind="primary" onClick={() => answerOpenAsk("save")}>{SAVE_AND_OPEN}</AlertButton>
					</>} />
			)}
		</Dialog>
	);
}
