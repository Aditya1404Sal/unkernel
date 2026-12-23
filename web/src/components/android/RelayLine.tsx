// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The relay's line (the adb pane's, AdbPane.tsx, and the AI panel's, AgentPanel.tsx): its dot in the tone, its words,
// and the button that looks again when there is one.

/** A line's words, its tone (null: no answer yet; looking: an amber dot, no answer yet) and its button's label (null: none). */
export interface RelayLineView { text: string; tone: "ok" | "warn" | "looking" | null; again: string | null }

export function RelayLine({ line, onAgain, className }: { line: RelayLineView; onAgain: () => void; className?: string }) {
	return (
		<p className={className ? `dbg-status ${className}` : "dbg-status"} data-state={line.tone === "ok" ? "ok" : line.tone === "warn" ? "none" : undefined} role="status">
			<span className="cc-dot" data-tone={line.tone === "looking" ? "warn" : line.tone ?? undefined} aria-hidden="true" />
			<span className="dbg-status-text">{line.text}</span>
			{line.again && <button type="button" className="cc-link dbg-recheck" onClick={onAgain}>{line.again}</button>}
		</p>
	);
}
