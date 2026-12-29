// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The files portal on the stage (#left, Phone.tsx): #files-portal, a button drawn as a portal
// (android.css .files-*), and the move around it, from the store's `portal` (android-ui.ts PortalUi: files-flow.ts
// steps a transfer through it on MOVE's times; the page opens and closes the idle one, openPortal and closePortal). It
// shows unless the portal is closed (on a stacked page only a transfer's, `in` and `out`); an idle portal that closes
// plays its close first. portalPlace (android-layout.ts) places it from the stage and the phone's frame, measured again
// whenever either's size changes: wide, centred in the room right of the phone and on the phone's middle; stacked, or
// with too little room, at the screen's right edge, 32 px past it.
//   - open: DROP FILES HERE / or click to choose; a click (Enter too) opens #filesinput's picker; `over` (a drag on
//     it) lights it.
//   - in: the file's card spins in (suck); once `ring`, the ring and the label SENDING i OF n / name · pct%; the beam,
//     its bolt, the landing and the ripple (beam); the close. A click cancels (filesApi().cancel()).
//   - out: the file flies out (fly), then the close; a click does nothing.
// Esc on the document: open closes the portal, in cancels; not while the phone's screen (#fb: Esc is Android's Back
// there), a dialog or a field has the focus, nor from inside the Get files panel (#files-panel), nor one another
// handler took (defaultPrevented), nor while More's popover or the Files sheet is open.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { PORTAL_SIZE, portalPlace } from "../../android-layout.ts";
import { androidUi, closePortal, filesApi, filesShown, useAndroidUi, type PortalUi } from "../../android-ui.ts";
import { MOVE } from "../../files-flow.ts";
import { reducedMotion } from "../../hooks.ts";
import { FILES_CANCEL_HINT, PORTAL_CHOOSE, PORTAL_IDLE, fileSizeText, portalSending } from "../../wasmdroid-text.ts";

/** The stage's size and the phone frame's box in it, in CSS px. */
type Stage = { w: number; h: number; l: number; t: number; r: number; b: number };
type Shown = Exclude<PortalUi, { kind: "closed" }>;
/** How far a portal at the screen's edge reaches past it. */
const PAST_EDGE = 32;

/** The stage (#left) and the phone's frame in it: measured at once, and again when either's size changes. */
function useStage(): Stage | null {
	const [stage, setStage] = useState<Stage | null>(null);
	useLayoutEffect(() => {
		const left = document.getElementById("left"), frame = left?.querySelector(".android-frame");
		if (!left || !frame) return;
		const measure = () => {
			const s = left.getBoundingClientRect(), f = frame.getBoundingClientRect();
			const next: Stage = { w: s.width, h: s.height, l: f.left - s.left, t: f.top - s.top, r: f.right - s.left, b: f.bottom - s.top };
			setStage((old) => (old && (Object.keys(next) as Array<keyof Stage>).every((k) => old[k] === next[k]) ? old : next));
		};
		measure();
		const ro = new ResizeObserver(measure);
		ro.observe(left);
		ro.observe(frame);
		return () => ro.disconnect();
	}, []);
	return stage;
}

/** The idle portal that has just closed, while its close plays (MOVE.closeMs; reduced motion, its fade). */
function useLeaving(portal: PortalUi): Shown | null {
	const [leaving, setLeaving] = useState<Shown | null>(null);
	const last = useRef(portal);
	useLayoutEffect(() => {
		const was = last.current;
		last.current = portal;
		if (portal.kind !== "closed" || was.kind !== "open") {
			setLeaving(null);
			return;
		}
		setLeaving(was);
		const t = setTimeout(() => setLeaving(null), reducedMotion() ? MOVE.fadeMs : MOVE.closeMs);
		return () => clearTimeout(t);
	}, [portal]);
	return leaving;
}

/** Esc belongs to something else: the screen (Android's Back), a dialog or a field, the Get files panel, the terminal's panel (Esc is the shell's), More's popover or the Files sheet. */
function escElsewhere(e: KeyboardEvent): boolean {
	if (e.defaultPrevented) return true;
	const focus = document.activeElement;
	for (const el of [e.target, focus]) if (el instanceof Element && el.closest("#files-panel, #term-panel")) return true;
	if (focus instanceof HTMLElement && (focus.id === "fb" || !!focus.closest("dialog") || focus.isContentEditable || focus.matches("input, textarea, select"))) return true;
	const s = androidUi.get();
	return s.layout === "stack" && (s.bench.panel === "more" || filesShown(s));
}

/** The portal's click: open, the file picker; in, cancel. */
function press() {
	const p = androidUi.get().portal;
	if (p.kind === "open") document.getElementById("filesinput")?.click();
	else if (p.kind === "in") filesApi()?.cancel();
}

/** The label's two lines (idle: the second's last part underlined; sending: a long name ends in an ellipsis, its percentage stays). */
function Label({ p, visible }: { p: Shown; visible: boolean }) {
	if (p.kind === "out") return null;
	let lines;
	if (p.kind === "open") lines = <>{PORTAL_IDLE}<small>{PORTAL_CHOOSE[0]}<u>{PORTAL_CHOOSE[1]}</u></small></>;
	else {
		const [head, line] = portalSending(p.i, p.n, p.name, p.got, p.size);
		const at = line.lastIndexOf(" · "), cut = at < 0 ? line.length : at;
		lines = <>{head}<small><span className="files-lab-name">{line.slice(0, cut)}</span>{line.slice(cut)}</small></>;
	}
	return <span className={visible ? "files-lab" : "sr-only"}>{lines}</span>;
}

export function FilesPortal() {
	const portal = useAndroidUi((s) => s.portal);
	const layout = useAndroidUi((s) => s.layout);
	const stage = useStage();
	const leaving = useLeaving(portal);
	const keys = portal.kind === "open" || portal.kind === "in";
	useEffect(() => {
		if (!keys) return;
		const key = (e: KeyboardEvent) => {
			if (e.key !== "Escape" || escElsewhere(e)) return;
			const p = androidUi.get().portal;
			if (p.kind === "open") {
				// The portal goes: a focus it had moves to the rail's Files, not to the page's body.
				const focused = document.activeElement?.id === "files-portal";
				closePortal();
				if (focused) document.getElementById("row-files")?.focus();
			} else if (p.kind === "in") filesApi()?.cancel();
			else return;
			e.preventDefault();
		};
		document.addEventListener("keydown", key);
		return () => document.removeEventListener("keydown", key);
	}, [keys]);
	const p = portal.kind === "closed" ? leaving : portal;
	if (!p || !stage || (layout === "stack" && p.kind === "open")) return null;
	const closing = portal.kind === "closed";
	const room = stage.w - stage.r;
	const place = portalPlace(room, layout);
	// The screen's middle, and the portal's: on the phone's middle, in the room's middle or past the screen's edge.
	const fx0 = (stage.l + stage.r) / 2, fy = (stage.t + stage.b) / 2;
	const fx1 = place.edge ? stage.r + PAST_EDGE - PORTAL_SIZE / 2 : (stage.r + stage.w) / 2;
	const move = { "--fx0": `${fx0}px`, "--fx1": `${fx1}px`, "--fy": `${fy}px` } as CSSProperties;
	const box = { left: fx1, top: fy, "--portal-size": place.size, "--files-room": `${room}px` } as CSSProperties;
	const step = closing ? "close" : p.kind === "open" ? undefined : p.step;
	const ringPct = p.kind === "in" && p.ring ? (p.size > 0 ? Math.min(100, (p.got / p.size) * 100) : 100) : null;
	// A Save's portal only shows the file going out: no control, nothing to announce (the HUD does).
	const quiet = closing || p.kind === "out";
	// Only a transfer going in is cancelled by a click.
	const sending = !closing && p.kind === "in";
	return (
		<div className="files-move" style={move}>
			{step === "beam" && <>
				<div className="files-beam" /><div className="files-bolt" /><div className="files-ripple" /><div className="files-land" />
			</>}
			<button id="files-portal" type="button" className="files-portal" style={box} data-kind={p.kind} data-step={step}
				data-over={p.kind === "open" && p.over && !closing ? "" : undefined} data-edge={place.edge ? "" : undefined}
				tabIndex={quiet ? -1 : undefined} aria-hidden={quiet || undefined} onClick={press}
				title={sending ? FILES_CANCEL_HINT : undefined} aria-description={sending ? FILES_CANCEL_HINT : undefined}>
				<span className="files-art" aria-hidden="true">
					<span className="files-suck" /><span className="files-ring" />
					{ringPct !== null && (
						<svg className="files-prog" viewBox="0 0 132 178">
							<ellipse cx="66" cy="89" rx="84" ry="58" transform="rotate(-90 66 89)" fill="none" stroke="rgba(103,232,249,.18)" strokeWidth="3" />
							<ellipse className="files-prog-fill" cx="66" cy="89" rx="84" ry="58" transform="rotate(-90 66 89)" fill="none" stroke="#67e8f9" strokeWidth="3"
								strokeLinecap="round" pathLength={100} strokeDasharray={`${ringPct} 100`} />
						</svg>
					)}
				</span>
				<Label p={p} visible={place.label && (p.kind === "open" || ringPct !== null)} />
			</button>
			{p.kind === "in" && step === "suck" && <div className="files-card">
				<span>{p.name}</span><small>{fileSizeText(p.size)}</small>
			</div>}
			{p.kind === "out" && step === "fly" && <div className="files-fly" />}
		</div>
	);
}
