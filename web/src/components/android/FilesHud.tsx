// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The message after a transfer (android-ui.ts HudUi: files-flow.ts shows it and steps it, open, show, end, gone),
// drawn as the approved mockup's Sci-fi HUD (android.css .files-hud): on the phone's screen after files went in
// (#files-hud, in .android-screen) and over the stage after a Save (#files-hud-stage). One that offers TAP TO OPEN is a
// button: its click opens the phone's Download folder (filesApi().openDownloads(), which waits for the files' index
// first) and goes no further, so Android gets no tap, and the focus stays where it was (a focused screen keeps its
// keys). Any other lets taps through to the phone. #files-live (FilesLive), always mounted and visually hidden,
// announces each new HUD's words.
import { useRef, type MouseEvent, type PointerEvent } from "react";
import { filesApi, useAndroidUi, type HudUi } from "../../android-ui.ts";
import { HUD_TAP } from "../../wasmdroid-text.ts";

/** The corner brackets, the title, the line and TAP TO OPEN. */
function Words({ hud }: { hud: HudUi }) {
	return <>
		<span aria-hidden="true" className="files-c files-c-tl" /><span aria-hidden="true" className="files-c files-c-tr" />
		<span aria-hidden="true" className="files-c files-c-bl" /><span aria-hidden="true" className="files-c files-c-br" />
		{hud.title}<small>{hud.line}</small>{hud.tap && <span className="files-tap">{HUD_TAP}</span>}
	</>;
}

const keepFocus = (e: MouseEvent) => e.preventDefault();
const goesNoFurther = (e: PointerEvent | MouseEvent) => e.stopPropagation();
const open = (e: MouseEvent) => {
	e.stopPropagation();
	filesApi()?.openDownloads();
};

/** The HUD for `where`, while the store has one there; a new HUD (its id) starts its opening again. */
export function FilesHud({ where }: { where: HudUi["where"] }) {
	const hud = useAndroidUi((s) => (s.hud?.where === where ? s.hud : null));
	if (!hud) return null;
	if (where === "stage") {
		return <div key={hud.id} id="files-hud-stage" className="files-hud files-hud-stage" data-tone={hud.tone} data-step={hud.step} aria-hidden="true"><Words hud={hud} /></div>;
	}
	if (!hud.tap) return <div key={hud.id} id="files-hud" className="files-hud" data-tone={hud.tone} data-step={hud.step} aria-hidden="true"><Words hud={hud} /></div>;
	return (
		<button key={hud.id} id="files-hud" type="button" className="files-hud" data-tone={hud.tone} data-step={hud.step}
			onMouseDown={keepFocus} onPointerDown={goesNoFurther} onClick={open}>
			<Words hud={hud} />
		</button>
	);
}

/** #files-live: the newest HUD's title (without its ◇ marks) and line, for screen readers; kept after the HUD goes. */
export function FilesLive() {
	const hud = useAndroidUi((s) => s.hud);
	const last = useRef<HudUi | null>(null);
	if (hud && hud.id !== last.current?.id) last.current = hud;
	const h = last.current;
	return (
		<p id="files-live" role="status" className="sr-only">
			{h && <span key={h.id}>{`${h.title.replace(/◇/g, "").trim()}. ${h.line}`}</span>}
		</p>
	);
}
