// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The android page's settings (#android-settings): a popover over the dock (style.css .popover; in the light theme
// its tint opaque, android.css, as the phone under it is black), a bottom sheet below 640 px. It stays mounted while
// closed (hidden), so the controls android.ts takes by id at its load exist from the first paint:
// - CPUs: #cpus, a native select that android-cpus.ts fills and listens to (its options, value and disabled are
//   android.ts's: React renders it once, disabled, and never writes it again);
// - Look: Auto, Dark or Light, the page's theme (android-theme.ts, unkernel.dev's kw.theme), which Android's night
//   mode follows: three radio inputs drawn as a segmented control (android.css .android-seg);
// - Advanced, closed at first: Save snapshot (#save, which android.ts shows once a fresh boot can save), Sync disk
//   (#sync) and Stop (#stop), each with what it does (Save's note says what a Save waits for, while it waits);
// - Restart Android (#restart) and Delete download (#delete-download; asks #delete-download-yes or -no first, only
//   for a download kept in storage), while the phone runs;
// - About and Details, which open their sheets, and Close below 640 px (the sheet covers the dock there).
// Esc, or a press outside it (not on the Settings button, not in one of the page's dialogs), closes it; a press on
// the phone that closes it goes no further (Android gets no tap from it).
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { THEME_KEY, type ThemePref } from "../../android-theme.ts";
import { androidUi, pageTheme, reloadWith, useAndroidUi } from "../../android-ui.ts";
import { useOutsidePress } from "../../hooks.ts";
import { ChevronIcon } from "../icons.tsx";
import { CANCEL_LABEL, DELETE_DOWNLOAD_LABEL, DELETE_LABEL, NO_STORAGE, RESTART_LABEL, RESTART_NOTE, canDelete, deleteAsk, deleteDownloadNote } from "../../wasmdroid-text.ts";
import { ResSwitch } from "./ResSwitch.tsx";

const LOOKS: Array<[ThemePref, string]> = [["auto", "Auto"], ["dark", "Dark"], ["light", "Light"]];
/** What a Save waits for (the status line save's "waits: <what> (...)"), else null. */
const saveWaits = (line: string | undefined) => /^waits: (.*?) \(the status line /.exec(line ?? "")?.[1] ?? null;

export function SettingsPopover() {
	const open = useAndroidUi((s) => s.popover);
	const advanced = useAndroidUi((s) => s.advanced);
	const box = useRef<HTMLDivElement>(null);
	const [look, setLook] = useState<ThemePref>(() => pageTheme.pref());
	const close = (focus: boolean) => {
		androidUi.set({ popover: false });
		if (focus) document.getElementById("settings")?.focus();
	};
	const inside = (t: EventTarget | null) =>
		t instanceof Element && (!!box.current?.contains(t) || !!t.closest("#settings, dialog"));
	useOutsidePress(inside, (e) => {
		if (e.target instanceof Element && e.target.closest("#fb")) e.stopPropagation();
		close(false);
	}, open);
	useEffect(() => {
		if (!open) return;
		// A dialog's own keys stop in it (Dialog.tsx), so its Esc does not get here.
		const key = (e: KeyboardEvent) => {
			if (e.key !== "Escape" || e.defaultPrevented) return;
			e.preventDefault();
			close(true);
		};
		document.addEventListener("keydown", key);
		return () => document.removeEventListener("keydown", key);
	}, [open]);
	// The choice made in another tab (unkernel.dev's Settings).
	useEffect(() => {
		const f = (e: StorageEvent) => { if (e.key === THEME_KEY || e.key === null) setLook(pageTheme.pref()); };
		addEventListener("storage", f);
		return () => removeEventListener("storage", f);
	}, []);
	const pick = (e: ChangeEvent<HTMLInputElement>) => {
		pageTheme.set(e.currentTarget.value as ThemePref);
		setLook(pageTheme.pref());
	};
	const sheet = (s: "about" | "details") => androidUi.set({ popover: false, sheet: s });
	const phase = useAndroidUi((s) => s.phase);
	const kept = useAndroidUi((s) => s.kept);
	const confirm = useAndroidUi((s) => s.confirmDelete === "settings");
	const noStorage = useAndroidUi((s) => s.noStorage);
	const waits = useAndroidUi((s) => saveWaits(s.status.save));
	return (
		<div ref={box} id="android-settings" role="dialog" aria-label="Settings" hidden={!open} className="popover font-mono text-[12.5px]">
			<section className="android-pop-part">
				<label className="flex items-center justify-between gap-3">
					<span>CPUs</span>
					<select id="cpus" className="field h-7 px-2" disabled />
				</label>
				<p className="android-pop-note">A change restarts Android from its home screen.</p>
			</section>
			{phase === "phone" && <section className="android-pop-part"><ResSwitch running /></section>}
			<section className="android-pop-part">
				<div role="radiogroup" aria-labelledby="look-label" className="flex items-center justify-between gap-3">
					<span id="look-label">Look</span>
					<span className="android-seg">
						{LOOKS.map(([value, label]) => (
							<label key={value} className="android-seg-item">
								<input id={`look-${value}`} name="look" type="radio" value={value} checked={look === value} onChange={pick} className="sr-only" />
								{label}
							</label>
						))}
					</span>
				</div>
			</section>
			<section className="android-pop-part android-pop-advanced">
				<button id="advanced" type="button" className="android-pop-row" aria-expanded={advanced} aria-controls="android-advanced"
					onClick={() => androidUi.set((s) => ({ advanced: !s.advanced }))}>
					<ChevronIcon size={12} className={`flex-none transition-transform ${advanced ? "rotate-90" : ""}`} />
					Advanced
				</button>
				<div id="android-advanced" hidden={!advanced} className="flex flex-col gap-3 pt-1 pb-2">
					<div className="android-pop-item">
						<button id="save" type="button" className="btn btn-sm" hidden>Save snapshot</button>
						<p className="android-pop-note">{waits ? `Waits until Android's look is in place: ${waits}` : "Downloads the machine as three files (about 300 MB) and ends this session"}</p>
					</div>
					<div className="android-pop-item">
						<button id="sync" type="button" className="btn btn-sm">Sync disk</button>
						<p className="android-pop-note">Writes what Android changed to its disk in this browser now</p>
					</div>
					<div className="android-pop-item">
						<button id="stop" type="button" className="btn btn-sm">Stop</button>
						<p className="android-pop-note">Stops Android at once; reload the page to start it again</p>
					</div>
				</div>
			</section>
			{phase === "phone" && (
				<section className="android-pop-part">
					<div className="android-pop-item">
						<button id="restart" type="button" className="btn btn-sm" onClick={() => reloadWith("start")}>{RESTART_LABEL}</button>
						<p className="android-pop-note">{RESTART_NOTE}</p>
					</div>
					{canDelete(kept) && (
						<div className="android-pop-item">
							{confirm ? (
								<>
									<p className="android-pop-note" role="status">{noStorage ? NO_STORAGE : deleteAsk(kept!.bytes)}</p>
									<span className="flex gap-2">
										{!noStorage && <button id="delete-download-yes" type="button" className="btn btn-sm" onClick={() => reloadWith("delete")}>{DELETE_LABEL}</button>}
										<button id="delete-download-no" type="button" className="btn btn-sm" onClick={() => androidUi.set({ confirmDelete: null, noStorage: false })}>{CANCEL_LABEL}</button>
									</span>
								</>
							) : (
								<>
									<button id="delete-download" type="button" className="btn btn-sm" onClick={() => androidUi.set({ confirmDelete: "settings", noStorage: false })}>{DELETE_DOWNLOAD_LABEL}</button>
									<p className="android-pop-note">{deleteDownloadNote(kept!.bytes)}</p>
								</>
							)}
						</div>
					)}
					{!confirm && noStorage && <p className="android-pop-note" role="status">{NO_STORAGE}</p>}
				</section>
			)}
			<section className="android-pop-part android-pop-links">
				<button id="android-about" type="button" className="android-pop-link" onClick={() => sheet("about")}>About</button>
				<button id="android-details" type="button" className="android-pop-link" onClick={() => sheet("details")}>Details</button>
				<button id="android-settings-close" type="button" className="android-pop-link android-pop-close" onClick={() => close(true)}>Close</button>
			</section>
		</div>
	);
}
