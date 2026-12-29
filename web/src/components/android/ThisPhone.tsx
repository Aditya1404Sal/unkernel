// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// This phone (the Phones panel while Android runs, PhonesPanel.tsx), top to bottom: the phone's name (PhoneName.tsx);
// the Save card (SaveCards.tsx SaveNameCard: the phone's name, opened by Save my phone, which says so: aria-expanded),
// the share's card (ShareCards.tsx ShareCard) and the card after a save, or the room line of one refused (SaveCard);
// Save my phone (#row-save; shown in a session that can save, its click android.ts's; a starfield and aria-disabled,
// keeping its focus, while a save runs), Download (#row-download: the same save, then its download as one file) and
// Share (#row-share, not on a local build); Full screen (#row-full: #left, so the AI's badge, the cards and the files
// portal come along) and Restart Android (#restart, which asks first, RestartQuestion.tsx, and waits while a save runs; a
// browser that refuses the page's storage says so under it);
// Advanced, closed at first, its actions as rows (an icon, the name, what it does): Save snapshot (#save, which
// android.ts shows once a snapshot session can save), Sync disk (#sync), Stop (#stop), Delete download
// (#delete-download; asks #delete-download-yes or -no first, only for a download kept in storage) and Turn off
// (#row-off); then New phone in a new tab (#new-tab-phone, opened with noopener: its own process). Every control
// android.ts takes is rendered from the first paint (the group is hidden before Start), never unmounted.
import type { ReactNode } from "react";
import { androidUi, reloadWith, saveLabel, useAndroidUi } from "../../android-ui.ts";
import { newTabHref } from "../../tab-phone.ts";
import { LOCAL_RUN, MEMORY_OVERRIDE } from "../../wasmdroid.ts";
import {
	CANCEL_LABEL, DELETE_DOWNLOAD_LABEL, DELETE_LABEL, DOWNLOAD_LABEL, DOWNLOAD_TIP, FULL_SCREEN_LABEL, NEW_TAB_NOTE, NEW_TAB_PHONE, NO_STORAGE, RESTART_LABEL, SAVE_PHONE_LABEL,
	SAVE_PHONE_TIP, SHARE_BETA_HINT, SHARE_BETA_LABEL, SHARE_LABEL, SHARE_TIP, TURN_OFF_LABEL, TURN_OFF_NOTE, canDelete, deleteAsk, deleteDownloadNote, restartNote,
} from "../../wasmdroid-text.ts";
import { CameraIcon, ChevronIcon, DiskIcon, DownloadIcon, FullscreenIcon, PowerIcon, RebootIcon, ShareIcon, SlidersIcon, StopIcon, TrashIcon } from "../icons.tsx";
import { PhoneName } from "./PhoneName.tsx";
import { SaveCard, SaveNameCard } from "./SaveCards.tsx";
import { ShareCard } from "./ShareCards.tsx";
import { StarLabel, Starfield } from "./Starfield.tsx";

/** What a Save waits for (the status line save's "waits: <what> (...)"), else null. */
const saveWaits = (line: string | undefined) => /^waits: (.*?) \(the status line /.exec(line ?? "")?.[1] ?? null;
const full = () => void (document.fullscreenElement ? document.exitFullscreen() : document.getElementById("left")?.requestFullscreen())?.catch(() => {});

export function ThisPhone() {
	const canSave = useAndroidUi((s) => s.canSave);
	const saving = useAndroidUi((s) => s.saving);
	const naming = useAndroidUi((s) => s.saveName !== null);
	const saveProgress = useAndroidUi((s) => s.saveProgress);
	const save = saveLabel(saving, saveProgress);
	const ended = useAndroidUi((s) => s.ended);
	const note = useAndroidUi((s) => restartNote(!!s.savedPhone || !!s.unreadableSave));
	const android = useAndroidUi((s) => s.android);
	// A new tab's phone is of this tab's chosen size and kind.
	const res = useAndroidUi((s) => s.res);
	const kind = useAndroidUi((s) => s.kind);
	const noStorage = useAndroidUi((s) => s.noStorage);
	const confirm = useAndroidUi((s) => s.confirmDelete === "settings");
	return (
		<>
			<PhoneName />
			<SaveNameCard />
			<ShareCard />
			<SaveCard />
			<div className="cc-save" hidden={!canSave}>
				<button id="row-save" type="button" className="btn btn-sm btn-primary android-key cc-tile" data-help={SAVE_PHONE_TIP} disabled={ended} aria-disabled={saving || undefined} aria-busy={saving || undefined}
					aria-expanded={naming}>
					{saving && <Starfield value={saveProgress} />}<DiskIcon size={16} />{save ? <StarLabel label={save} /> : SAVE_PHONE_LABEL}</button>
				<button id="row-download" type="button" className="btn btn-sm android-key cc-tile" data-help={DOWNLOAD_TIP} disabled={ended} aria-busy={saving || undefined}><DownloadIcon size={16} />{DOWNLOAD_LABEL}</button>
				{!LOCAL_RUN && (
					<button id="row-share" type="button" className="btn btn-sm android-key cc-tile" data-help={`${SHARE_BETA_HINT} ${SHARE_TIP}`} aria-description={SHARE_BETA_HINT}
						disabled={ended}><ShareIcon size={16} /><span className="cc-tile-name">{SHARE_LABEL}<span className="cc-beta" aria-hidden="true">{SHARE_BETA_LABEL}</span></span></button>
				)}
			</div>
			<div className="b-row-links">
				<button id="row-full" type="button" className="btn btn-sm android-key cc-tile" onClick={full}><FullscreenIcon on={!!document.fullscreenElement} size={16} />{FULL_SCREEN_LABEL}</button>
				<button id="restart" type="button" className="btn btn-sm android-key cc-tile" title={note} onClick={() => androidUi.set({ restartAsk: {} })}><RebootIcon size={16} />{RESTART_LABEL}</button>
				<p className="android-pop-note">{note}</p>
			</div>
			<p className="android-pop-note cc-nostore" role="status" hidden={!noStorage || confirm}>{NO_STORAGE}</p>
			<Advanced />
			<div className="cc-newtab">
				<a id="new-tab-phone" className="btn btn-sm android-key cc-tile" href={newTabHref(location.pathname, android, { res, variant: kind, memoryMiB: MEMORY_OVERRIDE })} target="_blank" rel="noopener">{NEW_TAB_PHONE}</a>
				<p className="android-pop-note">{NEW_TAB_NOTE}</p>
			</div>
		</>
	);
}

/** Advanced: its toggle, then its rows (hidden while closed, never unmounted: android.ts wires them at the machine's start). */
function Advanced() {
	const advanced = useAndroidUi((s) => s.advanced);
	const kept = useAndroidUi((s) => s.kept);
	const confirm = useAndroidUi((s) => s.confirmDelete === "settings");
	const noStorage = useAndroidUi((s) => s.noStorage);
	const waits = useAndroidUi((s) => saveWaits(s.status.save));
	return (
		<>
			<button id="advanced" type="button" className="cc-link-tile" aria-expanded={advanced} aria-controls="android-advanced"
				onClick={() => androidUi.set((s) => ({ advanced: !s.advanced }))}>
				<SlidersIcon size={16} /><span>Advanced</span><ChevronIcon size={11} className="cc-link-chev" />
			</button>
			<div id="android-advanced" hidden={!advanced} className="cc-advanced">
				<AdvancedRow id="save" icon={<CameraIcon size={16} />} name="Save snapshot" hidden
					note={waits ? `Waits until Android's look is in place: ${waits}` : "Downloads the machine as three files (about 300 MB) and ends this session"} />
				<AdvancedRow id="sync" icon={<DiskIcon size={16} />} name="Sync disk" note="Writes what Android changed to its disk in this browser now" />
				<AdvancedRow id="stop" icon={<StopIcon size={16} />} name="Stop" note="Stops Android at once; reload the page to start it again" />
				{canDelete(kept) && (confirm ? (
					<div className="cc-adv-ask">
						<p className="android-pop-note" role="status">{noStorage ? NO_STORAGE : deleteAsk(kept!.bytes)}</p>
						<span className="flex gap-2">
							{!noStorage && <button id="delete-download-yes" type="button" className="btn btn-sm" onClick={() => reloadWith("delete-download")}>{DELETE_LABEL}</button>}
							<button id="delete-download-no" type="button" className="btn btn-sm" onClick={() => androidUi.set({ confirmDelete: null, noStorage: false })}>{CANCEL_LABEL}</button>
						</span>
					</div>
				) : (
					<AdvancedRow id="delete-download" icon={<TrashIcon size={16} />} name={DELETE_DOWNLOAD_LABEL} note={deleteDownloadNote(kept!.bytes)} danger
						onClick={() => androidUi.set({ confirmDelete: "settings", noStorage: false })} />
				))}
				<AdvancedRow id="row-off" icon={<PowerIcon size={16} />} name={TURN_OFF_LABEL} note={TURN_OFF_NOTE} />
			</div>
		</>
	);
}

/** One of Advanced's actions: the button (its name `name`, what it does as its description) with its icon and note. */
function AdvancedRow({ id, icon, name, note, danger, hidden, onClick }: {
	id: string; icon: ReactNode; name: string; note: string; danger?: boolean; hidden?: boolean; onClick?: () => void;
}) {
	const noteId = id + "-note";
	return (
		<button id={id} type="button" className="cc-adv-row" data-danger={danger || undefined} hidden={hidden} aria-label={name} aria-describedby={noteId} onClick={onClick}>
			<span className="cc-adv-icon">{icon}</span>
			<span className="cc-adv-text"><span className="cc-adv-name">{name}</span><span id={noteId} className="cc-adv-note">{note}</span></span>
		</button>
	);
}
