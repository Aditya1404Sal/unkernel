// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
// The Wayland apps' tray icon (#dock-wayland, as the Dock's tile), for the
// desktop themes with a system tray (kde, win2k): there while wland's relay
// is connected, pressed while a Wayland window has the focus. It has no
// panel: a click is the prefix's w (winmenu.tsx toggleWayland()), to the
// Wayland windows or back to the others.
import { keyFor } from "../../keys.ts";
import { useStore } from "../../store.ts";
import { useWaylandFocused } from "../../wayland.ts";
import { toggleWayland } from "../../winmenu.tsx";
import { DesktopIcon } from "../icons.tsx";
import { KeyHint } from "../KeyHint.tsx";
import { ICON } from "./Applet.tsx";

export function WaylandTrayItem() {
	const attached = useStore((s) => s.wayland.attached);
	const count = useStore((s) => s.wayland.windows.length);
	const focused = useWaylandFocused();
	if (!attached && !focused) return null;
	const note = count ? `${count} window${count > 1 ? "s" : ""}` : "no windows";
	const hint = keyFor("wayland");
	return (
		<button id="dock-wayland" type="button" className="tb-btn" aria-label={`Wayland apps, ${note}`} aria-pressed={focused}
			data-tip="Wayland apps" data-tip-sub={note} onMouseDown={(e) => e.preventDefault()} onClick={toggleWayland}>
			<DesktopIcon size={ICON} />{hint && <KeyHint k={hint} small />}
		</button>
	);
}
