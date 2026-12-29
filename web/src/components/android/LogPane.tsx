// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The bottom panel's Logcat tab (BottomPanel.tsx): the lines of the app Debug's picker names, with filter, Pause and Clear;
// kept at the newest unless the person scrolled up; Live only while its reader runs.
import { memo, useLayoutEffect, useMemo, useRef } from "react";
import { logView } from "../../android-logcat.ts";
import { debugApi, logcatShown, phoneDebugOf, useAndroidUi, type LogLine } from "../../android-ui.ts";
import {
	CLEAR_LABEL, LOG_FILTER, LOG_FILTER_LABEL, LOG_LINES_LABEL, LOG_LIVE, LOG_NO_APP, LOG_NONE, LOG_NONE_MATCH, LOG_NOTE, LOG_OFF, LOG_PAUSED, PAUSE_LABEL, RESUME_LABEL, logAppNote,
} from "../../wasmdroid-text.ts";
import { PauseIcon, PlayIcon } from "../icons.tsx";

/** Within this many pixels of the end, the log stays at its newest line as lines come. */
const STICK_PX = 24;

export function LogPane() {
	const log = useAndroidUi((s) => phoneDebugOf(s).log);
	const app = useAndroidUi((s) => phoneDebugOf(s).app);
	const shown = useAndroidUi(logcatShown);
	const live = useAndroidUi((s) => !!phoneDebugOf(s).log.live);
	const view = useMemo(() => logView(log.lines, log.filter), [log.lines, log.filter]);
	const box = useRef<HTMLDivElement>(null);
	const stick = useRef(true);
	// The lines drawn before: a line newer than them comes in with its motion.
	const seen = useRef(Number.POSITIVE_INFINITY);
	useLayoutEffect(() => {
		const el = box.current;
		if (el && stick.current) el.scrollTop = el.scrollHeight;
		seen.current = view.at(-1)?.id ?? seen.current;
	}, [view, shown]);
	const onScroll = () => {
		const el = box.current;
		if (el) stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < STICK_PX;
	};
	const api = debugApi();
	return <>
		<div className="dbg-logbar">
			<span className="dbg-live" data-paused={log.paused || !live || undefined}>
				<span className="cc-dot" data-tone="ok" aria-hidden="true" /><span className="dbg-live-text">{log.paused ? LOG_PAUSED : live ? LOG_LIVE : LOG_OFF}</span>
			</span>
			<span className="dbg-live-app">{log.app ? logAppNote(log.app, log.app.pkg === app?.pkg) : LOG_NO_APP}</span>
			<input type="search" className="field h-7 px-2 dbg-filter" placeholder={LOG_FILTER} aria-label={LOG_FILTER_LABEL} value={log.filter}
				onChange={(e) => api?.filter(e.target.value)} />
			<button type="button" className="b-btn small dbg-pause" aria-pressed={log.paused} onClick={() => api?.pause(!log.paused)}>
				{log.paused ? <><PlayIcon size={13} />{RESUME_LABEL}</> : <><PauseIcon size={13} />{PAUSE_LABEL}</>}
			</button>
			<button type="button" className="b-btn small dbg-clear" onClick={() => api?.clear()}>{CLEAR_LABEL}</button>
		</div>
		<div ref={box} className="dbg-log" role="log" aria-label={LOG_LINES_LABEL} onScroll={onScroll}>
			{view.length === 0 && <p className="dbg-log-none">{log.lines.length ? LOG_NONE_MATCH : LOG_NONE}</p>}
			{view.map((l) => <LogRow key={l.id} line={l} fresh={l.id > seen.current} />)}
		</div>
		<p className="android-pop-note">{LOG_NOTE}</p>
	</>;
}

/** One line (time, level, tag, message); drawn again only when it changes or stops being new. */
const LogRow = memo(function LogRow({ line: l, fresh }: { line: LogLine; fresh: boolean }) {
	return (
		<div className="dbg-line" data-new={fresh || undefined}>
			<span className="dbg-t">{l.time}</span><span className="dbg-lv" data-lv={l.level}>{l.level}</span><span className="dbg-msg"><i>{l.tag}</i> {l.msg}</span>
		</div>
	);
});
