// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
// Copyright (C) 2026 Aditya Salunkhe
// The toast's markup (style.css .toast), for the desktop's toast
// (Overlays.tsx Toast, which feeds it from the store) and a page outside the
// desktop (the android page).
import { Mark } from "./icons.tsx";

/**
 * A small notification over everything, under the top bar: the mark, `msg`, and maybe a button (`action`, id
 * `${id}-action`, which runs `onAction`; a mouse click on it leaves the focus where it was). Shown while `show` (it
 * fades in and out: the caller keeps the last `msg` while it fades out). Only a toast with a button takes presses.
 */
export function ToastView({ msg, action, show, onAction, id = "toast" }: { msg: string; action?: string; show: boolean; onAction?: () => void; id?: string }) {
	return (
		<div id={id} role="status" aria-live="polite" data-show={show || undefined} data-action={!!action || undefined} className="toast">
			<Mark size={20} className="flex-none" />
			<span className="min-w-0 break-words">{msg}</span>
			{action && (
				<button id={`${id}-action`} type="button" onMouseDown={(e) => e.preventDefault()} onClick={onAction}
					className="btn btn-sm flex-none">{action}</button>
			)}
		</div>
	);
}
