// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
// A file's picture in the file views: a folder (with its place's sign), a
// sheet with the sign and colour of its class (core/filetypes.ts), a small
// picture's own thumbnail, and for a .desktop file the icon it names, from
// the guest (wayland/icons.ts). A link has an arrow on its corner.
// - The folder's colour is --file-folder (files.css), for the themes.
// - Thumbnails: pictures of at most THUMB_MAX bytes, read once shown
//   (IntersectionObserver), THUMB_READS at a time, and kept (THUMB_KEEP of
//   them) until the file changes. What the guest gives is a blob shown by an
//   <img>, which runs nothing (an SVG's scripts included).
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { classOf, mimeOf, type FileClass, type FileEntry } from "../../core/index.ts";
import { guest } from "../../files/service.ts";
import { readGuestFile } from "../../sdk.ts";
import { guestIcon, onGuestIcon } from "../../wayland/icons.ts";

const THUMB_MAX = 1024 * 1024, THUMB_READS = 3, THUMB_KEEP = 300;

/** Signs, in a 24-unit box: strokes. */
const SIGNS: Record<string, string> = {
	home: "M4 11.5 12 5l8 6.5M6.5 10v8.5h11V10", desktop: "M4 6h16v10H4ZM9 19.5h6", documents: "M7 4.5h10v15H7ZM10 9h4M10 12.5h4", downloads: "M12 5v10M7.5 11l4.5 4.5 4.5-4.5M6 19h12",
	pictures: "M4 6h16v12H4ZM5 16l4-4 3.5 3.5 2-2 4.5 4", music: "M9 17.5V6l9-1.5V16M9 17.5a2.3 2.3 0 1 1-2.3-2.3M18 16a2.3 2.3 0 1 1-2.3-2.3", videos: "M4 6.5h16v11H4ZM10.5 9.5v5l4-2.5Z",
	apps: "M5 5h5.5v5.5H5ZM13.5 5H19v5.5h-5.5ZM5 13.5h5.5V19H5ZM13.5 13.5H19V19h-5.5Z",
	text: "M6 7h12M6 11h12M6 15h8", code: "M9 7l-4.5 5L9 17M15 7l4.5 5L15 17", image: "M4 6h16v12H4ZM5 16l4-4 3.5 3.5 2-2 4.5 4", audio: "M9 17.5V6l9-1.5V16M9 17.5a2.3 2.3 0 1 1-2.3-2.3M18 16a2.3 2.3 0 1 1-2.3-2.3",
	video: "M4 6.5h16v11H4ZM10.5 9.5v5l4-2.5Z", archive: "M12 4v3M12 9v3M9.5 14.5h5V19h-5Z", pdf: "M6 7h12M6 11h7M6 15h12", program: "M5 7l5 5-5 5M12 17h7", link: "M7 7l10 10M17 7 7 17",
};
const TINT: Partial<Record<FileClass, string>> = {
	text: "#64748b", code: "#2f7d5b", image: "#a2489e", audio: "#c2631a", video: "#7149c6", archive: "#94701a", pdf: "#c0362c", program: "#374151", app: "#2b6cb0", link: "#b3261e", unknown: "#8b93a1",
};

function Sign({ d, x, y, size, color }: { d: string; x: number; y: number; size: number; color: string }) {
	return <svg x={x} y={y} width={size} height={size} viewBox="0 0 24 24"><path d={d} fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}
const Art = ({ size, children }: { size: number; children: ReactNode }) => <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" className="files-art">{children}</svg>;

/** A folder, with a sign on it (a key of SIGNS). */
export function FolderArt({ size, sign }: { size: number; sign?: string }) {
	return (
		<Art size={size}>
			<path d="M4 12a4 4 0 0 1 4-4h10.2a4 4 0 0 1 2.9 1.2L24 12h16a4 4 0 0 1 4 4v4H4Z" fill="var(--file-folder-back)" />
			<rect x="4" y="15.5" width="40" height="25" rx="4" fill="var(--file-folder)" />
			{sign && SIGNS[sign] && <Sign d={SIGNS[sign]} x={15} y={19} size={18} color="var(--file-folder-sign)" />}
		</Art>
	);
}
/** The trash: a bin, its paper showing while it is `full`. */
export function TrashArt({ size, full }: { size: number; full?: boolean }) {
	return (
		<Art size={size}>
			{full && <path d="M15 15l4-8 6 3 5-4 4 9Z" fill="#fff" stroke="#9aa3b0" strokeWidth="1.2" strokeLinejoin="round" />}
			<path d="M10 14h28l-2.6 25a4 4 0 0 1-4 3.5H16.6a4 4 0 0 1-4-3.5Z" fill="#8d99a8" />
			<path d="M18.5 20l1 16M24 20v16M29.5 20l-1 16" stroke="#fff" strokeOpacity=".65" strokeWidth="2" strokeLinecap="round" />
			<rect x="8" y="11.5" width="32" height="5" rx="2.5" fill="#6c7886" />
		</Art>
	);
}
function Sheet({ size, cls }: { size: number; cls: FileClass }) {
	const tint = TINT[cls] ?? TINT.unknown!, sign = SIGNS[cls];
	if (cls === "program" || cls === "app") {
		return <Art size={size}><rect x="5" y="5" width="38" height="38" rx="9" fill={tint} /><Sign d={cls === "app" ? SIGNS.apps! : SIGNS.program!} x={12} y={12} size={24} color="#fff" /></Art>;
	}
	return (
		<Art size={size}>
			<path d="M10 7a3 3 0 0 1 3-3h15l11 11v26a3 3 0 0 1-3 3H13a3 3 0 0 1-3-3Z" fill="#fbfcfd" stroke="#aab2bd" strokeWidth="1" />
			<path d="M28 4v8a3 3 0 0 0 3 3h8Z" fill="#d5dae1" />
			{sign && <Sign d={sign} x={14.5} y={19} size={20} color={tint} />}
		</Art>
	);
}

/** The icon a .desktop file names: a blob: URL, or null while there is none. */
function useGuestIcon(name: string | undefined): string | null {
	const url = useSyncExternalStore(onGuestIcon, () => (name ? guestIcon(name) || null : null));
	return url;
}

const thumbs = new Map<string, string | null>();
const wanted: (() => Promise<void>)[] = [];
let reads = 0;
function pump(): void {
	while (reads < THUMB_READS && wanted.length) {
		reads++;
		void wanted.shift()!().finally(() => { reads--; pump(); });
	}
}
/** A small picture's thumbnail once `el` has been seen: a blob: URL, or null. */
function useThumb(e: FileEntry, el: { current: HTMLElement | null }): string | null {
	const want = e.kind === "file" && classOf(e) === "image" && e.size > 0 && e.size <= THUMB_MAX;
	const key = want ? `${e.path}\0${e.mtime}\0${e.size}` : "";
	const [, redraw] = useState(0);
	useEffect(() => {
		if (!want || thumbs.has(key) || !el.current) return;
		let on = true;
		const read = async () => {
			if (!on || thumbs.has(key)) return;
			let url: string | null = null;
			try { url = URL.createObjectURL(new Blob([await readGuestFile(guest(), e.path, { maxBuffer: THUMB_MAX + 65536 }) as Uint8Array<ArrayBuffer>], { type: mimeOf(e.name) })); } catch { /* the sheet stays */ }
			thumbs.set(key, url);
			for (const [k, old] of thumbs) {
				if (thumbs.size <= THUMB_KEEP) break;
				thumbs.delete(k);
				if (old) URL.revokeObjectURL(old);
			}
			if (on) redraw((n) => n + 1);
		};
		const io = new IntersectionObserver((seen) => {
			if (!seen.some((s) => s.isIntersecting)) return;
			io.disconnect();
			wanted.push(read);
			pump();
		});
		io.observe(el.current);
		return () => { on = false; io.disconnect(); };
	}, [key]);
	return want ? thumbs.get(key) ?? null : null;
}

/** An entry's picture, `size` px square. */
export function FileIcon({ entry: e, size, sign }: { entry: FileEntry; size: number; sign?: string }) {
	const root = useRef<HTMLSpanElement>(null);
	const icon = useGuestIcon(e.app?.icon || undefined);
	const thumb = useThumb(e, root);
	const [broken, setBroken] = useState<string | null>(null);
	const src = icon ?? thumb;
	return (
		<span ref={root} className="files-icon" style={{ width: size, height: size }}>
			{src && src !== broken
				? <img src={src} alt="" width={size} height={size} draggable={false} onError={() => setBroken(src)} />
				: e.kind === "dir" ? <FolderArt size={size} sign={sign} /> : <Sheet size={size} cls={e.app ? "app" : classOf(e)} />}
			{e.link && (
				<svg className="files-link" viewBox="0 0 16 16" aria-hidden="true"><rect width="16" height="16" rx="3" fill="#fff" stroke="#6b7280" /><path d="M5 11l5.5-5.5M6 5h5v5" fill="none" stroke="#1f2937" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
			)}
		</span>
	);
}
