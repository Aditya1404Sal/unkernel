// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The key pill's power key (#row-power) and its menu above it (#power-menu): Lock screen, Restart Android, Turn off.
// android.ts wires the key, Lock screen and Turn off once: the menu is always mounted, only hidden while closed. Esc
// closes it with the focus on the key; Tab and Shift+Tab close it and go on to the control after (before) the key.
// Where Turn on shows (turnOnShown) the key is Turn on too (android.ts's click), with no menu; an AI's phone that
// ended hides the key.
import { useLayoutEffect, useRef, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { menuKey } from "../../android-focus.ts";
import { agentOf, askRestart, powerItems, turnOnShown, uiPower, useAndroidUi, type PowerItem as Item } from "../../android-ui.ts";
import { useOutsidePress } from "../../hooks.ts";
import { LOCK_SCREEN_NOTE, POWER_LABEL, TURN_OFF_NOTE, TURN_ON_LABEL, restartNote } from "../../wasmdroid-text.ts";
import { LockIcon, PowerIcon, RebootIcon } from "../icons.tsx";

/** The key takes no focus from a click, as Android's other keys. */
const keepFocus = (e: MouseEvent) => e.preventDefault();
/** The menu's items that take a press, in order. */
const items = (menu: HTMLElement | null) => [...(menu?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? [])];
/** A click on an item that takes it closes the menu (after the item's own click: android.ts's, or Restart's). */
const picked = (e: MouseEvent) => {
	if ((e.target as Element).closest('[role="menuitem"]:not(:disabled)')) uiPower(false);
};

export function PowerKey() {
	const turnsOn = useAndroidUi(turnOnShown);
	const gone = useAndroidUi((s) => s.ended && agentOf(s).by === "agent");
	const open = useAndroidUi((s) => s.bench.power) && !turnsOn && !gone;
	const entries = useAndroidUi(powerItems);
	const item = (id: Item["id"]) => entries.find((i) => i.id === id)!;
	const hasSave = useAndroidUi((s) => !!s.savedPhone || !!s.unreadableSave);
	const boxRef = useRef<HTMLDivElement>(null);
	const menuRef = useRef<HTMLDivElement>(null);
	const keyRef = useRef<HTMLButtonElement>(null);
	// Open, the first item takes the focus; closed, a focus left in the menu goes back to the key.
	useLayoutEffect(() => {
		if (open) items(menuRef.current)[0]?.focus({ preventScroll: true });
		else if (menuRef.current?.contains(document.activeElement)) keyRef.current?.focus({ preventScroll: true });
	}, [open]);
	useOutsidePress(boxRef, () => uiPower(false), open);
	const keys = (e: KeyboardEvent<HTMLDivElement>) => {
		if (!open) return;
		const list = items(menuRef.current);
		const to = menuKey(list.indexOf(document.activeElement as HTMLButtonElement), list.length, e.key);
		if (to === null) return;
		// Tab and Shift+Tab: the key takes the focus, and the browser's own Tab goes on from it.
		if (to === "leave") {
			keyRef.current?.focus({ preventScroll: true });
			return uiPower(false);
		}
		e.preventDefault();
		e.stopPropagation();
		if (to === "close") uiPower(false);
		else if (to === "choose") (document.activeElement as HTMLElement).click();
		else list[to.to]?.focus();
	};
	return (
		<div ref={boxRef} className="b-power" onKeyDown={keys}>
			<button ref={keyRef} id="row-power" type="button" className="b-nav-key" aria-haspopup={turnsOn ? undefined : "menu"} aria-expanded={turnsOn ? undefined : open} aria-controls={turnsOn ? undefined : "power-menu"} hidden={gone}
				onMouseDown={keepFocus}><PowerIcon size={14} stroke={1.8} />{turnsOn ? TURN_ON_LABEL : POWER_LABEL}</button>
			<div ref={menuRef} id="power-menu" role="menu" aria-labelledby="row-power" className="b-menu" hidden={!open} onClick={picked}>
				<PowerItem id="power-lock" item={item("lock")} icon={<LockIcon size={14} stroke={1.8} />} note={LOCK_SCREEN_NOTE} />
				<PowerItem id="power-restart" item={item("restart")} icon={<RebootIcon size={14} stroke={1.8} />} note={restartNote(hasSave)} onPick={askRestart} />
				<PowerItem id="row-off" item={item("off")} icon={<PowerIcon size={14} stroke={1.8} />} note={TURN_OFF_NOTE} />
			</div>
		</div>
	);
}

/**
 * One item; only Restart has a React onClick (`onPick`): React sets a button's onclick for one, which would undo
 * android.ts's on Lock screen and Turn off.
 */
function PowerItem({ id, item, icon, note, onPick }: { id: string; item: Item; icon: ReactNode; note: string; onPick?: () => void }) {
	return (
		<button id={id} type="button" role="menuitem" tabIndex={-1} className="b-menu-item" title={note} disabled={!item.enabled || undefined} onClick={onPick}>
			{icon}{item.label}
		</button>
	);
}
