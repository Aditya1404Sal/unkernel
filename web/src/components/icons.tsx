// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
// The unkernel mark: a prompt on a black tile (also the favicon, index.html).
// And the chrome's stroke icons (the Dock, the top bar, the window title bars,
// the apps' toolbars): 24-unit paths drawn in currentColor at any size;
// MetaIcon, a window's or a Dock tile's icon (apps/types.ts AppMeta.glyph,
// a guest app's image among them);
// and AppGlyph, an app's or group's own icon (apps/types.ts AppIcon) inside
// whatever tile the Dock or the launcher draws around it.
import type { ReactNode } from "react";
import type { AppIcon, AppMeta } from "../apps/types.ts";

export function Mark({ size = 20, className }: { size?: number; className?: string }) {
	return (
		<svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className={className}>
			<rect x="0.5" y="0.5" width="31" height="31" rx="7.5" fill="#000" stroke="#333" />
			<path d="M9 11l5.5 5L9 21" stroke="#ededed" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
			<path d="M16.5 21.5H23" stroke="#ededed" strokeWidth="2.4" strokeLinecap="round" />
		</svg>
	);
}

/** A stroke icon in currentColor, `size` px (default 13), its lines `stroke` units wide (default 2). */
const Icon = ({ children, size = 13, stroke = 2, className }: { children: ReactNode; size?: number; stroke?: number; className?: string }) => (
	<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>{children}</svg>
);
type P = { size?: number; stroke?: number; className?: string };
/** A gear: a ring with eight teeth and a hub. */
export const SysIcon = (p: P) => <Icon {...p}><circle cx="12" cy="12" r="6.5" /><circle cx="12" cy="12" r="2.5" /><path d="M18.5 12H21M12 18.5V21M5.5 12H3M12 5.5V3M16.6 16.6l1.8 1.8M7.4 16.6l-1.8 1.8M7.4 7.4 5.6 5.6M16.6 7.4l1.8-1.8" /></Icon>;
export const LogIcon = (p: P) => <Icon {...p}><path d="M4 5h16M4 10h16M4 15h10M4 20h7" /></Icon>;
export const MemIcon = (p: P) => <Icon {...p}><rect x="5" y="5" width="14" height="14" rx="1.5" /><rect x="9" y="9" width="6" height="6" /><path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3" /></Icon>;
/** A processor: a square chip with pins on every side and its die. */
export const CpuIcon = (p: P) => <Icon {...p}><rect x="6" y="6" width="12" height="12" rx="2" /><rect x="10" y="10" width="4" height="4" rx=".5" /><path d="M10 2.5V6M14 2.5V6M10 18v3.5M14 18v3.5M2.5 10H6M2.5 14H6M18 10h3.5M18 14h3.5" /></Icon>;
/** A memory module: a long board with chips on it and contacts along its edge. */
export const RamIcon = (p: P) => <Icon {...p}><rect x="2.5" y="6" width="19" height="10" rx="1.5" /><path d="M6.5 9.5v3M10.5 9.5v3M13.5 9.5v3M17.5 9.5v3M6 16v3M10 16v3M14 16v3M18 16v3" /></Icon>;
/** A graphics card: the board, its fan, the bus connector (guest GL). */
export const GpuIcon = (p: P) => <Icon {...p}><rect x="2.5" y="5.5" width="19" height="11" rx="1.5" /><circle cx="9" cy="11" r="3" /><path d="M15.5 9v4M18.5 9v4M6 16.5v3h8v-3" /></Icon>;
export const DiskIcon = (p: P) => <Icon {...p}><ellipse cx="12" cy="5.5" rx="8" ry="3" /><path d="M4 5.5v13c0 1.7 3.6 3 8 3s8-1.3 8-3v-13" /><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" /></Icon>;
/** An arrow down onto a line: a download. */
export const DownloadIcon = (p: P) => <Icon {...p}><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14" /></Icon>;
/** An arrow up from a line: an upload (Download's arrow, mirrored). */
export const UploadIcon = (p: P) => <Icon {...p}><path d="M12 15V4M7.5 8.5 12 4l4.5 4.5M5 19.5h14" /></Icon>;
/** A portal: a tilted ring around a dot (the android page's Add files and Files). */
export const PortalIcon = (p: P) => <Icon {...p}><ellipse cx="12" cy="12" rx="5.5" ry="9" transform="rotate(30 12 12)" /><circle cx="12" cy="12" r="1.75" fill="currentColor" stroke="none" /></Icon>;
export const PauseIcon = (p: P) => <Icon {...p}><path d="M9 5v14M15 5v14" /></Icon>;
/** A circular arrow. */
export const RebootIcon = (p: P) => <Icon {...p}><path d="M20 12a8 8 0 1 1-2.34-5.66" /><path d="M20 4v4.5h-4.5" /></Icon>;
/** Read again: the circular arrow. */
export const RefreshIcon = (p: P) => <RebootIcon {...p} />;
/** A power symbol: a broken ring with a stroke through the gap. */
export const PowerIcon = (p: P) => <Icon {...p}><path d="M12 3v8" /><path d="M6.3 6.8a8 8 0 1 0 11.4 0" /></Icon>;
export const PlayIcon = (p: P) => <Icon {...p}><path d="M7 4.5v15L19.5 12 7 4.5Z" /></Icon>;
export const ErrIcon = (p: P) => <Icon {...p}><path d="M12 3.5 2.5 20h19L12 3.5Z" /><path d="M12 10v4.5M12 17.5h0" /></Icon>;
/** A monitor on a stand: the guest's display. */
export const DisplayIcon = (p: P) => <Icon {...p}><rect x="3" y="4" width="18" height="12" rx="1.5" /><path d="M8 20h8M12 16v4" /></Icon>;
/** Two overlapping windows: the Wayland desktop. */
export const DesktopIcon = (p: P) => <Icon {...p}><rect x="3" y="7" width="13" height="11" rx="1.5" /><path d="M8 7V5.5A1.5 1.5 0 0 1 9.5 4h10A1.5 1.5 0 0 1 21 5.5v8a1.5 1.5 0 0 1-1.5 1.5H16" /></Icon>;
/** A picture (hills and a sun in a frame): the wallpaper, Settings' Desktop. */
export const WallpaperIcon = (p: P) => <Icon {...p}><rect x="3" y="4.5" width="18" height="15" rx="2" /><path d="m3.5 17 5-5.5 4 4 2.5-2.5 5.5 5.5" /><circle cx="15.5" cy="9" r="1.5" /></Icon>;
/** A sun: the light theme. */
export const SunIcon = (p: P) => <Icon {...p}><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4" /></Icon>;
/** A moon: the dark theme. */
export const MoonIcon = (p: P) => <Icon {...p}><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" /></Icon>;
/** A prompt: the console and the terminal windows. */
export const PromptIcon = (p: P) => <Icon {...p}><path d="m5 7 5 5-5 5M12.5 17H19" /></Icon>;
/** A bug: its head, its body with a seam, six legs (wasmdroid's Debug panel). */
export const BugIcon = (p: P) => (
	<Icon {...p}>
		<path d="m8 2 1.88 1.88M14.12 3.88 16 2" /><path d="M9 7.13v-1a3 3 0 1 1 6 0v1" />
		<path d="M12 20c-3.3 0-6-2.7-6-6v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3c0 3.3-2.7 6-6 6" /><path d="M12 20v-9" />
		<path d="M6.53 9C4.6 8.8 3 7.1 3 5M6 13H2M3 21c0-2.1 1.7-3.9 3.8-4M20.97 5c0 2.1-1.6 3.8-3.5 4M22 13h-4M17.2 17c2.1.1 3.8 1.9 3.8 4" />
	</Icon>
);
/** A globe: the preview of a web server in the guest. */
/** An open book. */
export const DocsIcon = (p: P) => <Icon {...p}><path d="M12 6.5C10.3 5 7.9 4.5 3.5 4.5v14c4.4 0 6.8.5 8.5 2 1.7-1.5 4.1-2 8.5-2v-14c-4.4 0-6.8.5-8.5 2ZM12 6.5v14" /></Icon>;
export const PreviewIcon = (p: P) => <Icon {...p}><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3Z" /></Icon>;
/** Nine squares: the launcher. */
export const GridIcon = (p: P) => <Icon {...p}><rect x="4" y="4" width="4" height="4" rx="1" /><rect x="10" y="4" width="4" height="4" rx="1" /><rect x="16" y="4" width="4" height="4" rx="1" /><rect x="4" y="10" width="4" height="4" rx="1" /><rect x="10" y="10" width="4" height="4" rx="1" /><rect x="16" y="10" width="4" height="4" rx="1" /><rect x="4" y="16" width="4" height="4" rx="1" /><rect x="10" y="16" width="4" height="4" rx="1" /><rect x="16" y="16" width="4" height="4" rx="1" /></Icon>;
export const ShareIcon = (p: P) => <Icon {...p}><circle cx="6" cy="12" r="2.5" /><circle cx="18" cy="6" r="2.5" /><circle cx="18" cy="18" r="2.5" /><path d="M8.2 10.8l7.6-3.6M8.2 13.2l7.6 3.6" /></Icon>;
export const PlusIcon = (p: P) => <Icon {...p}><path d="M12 5v14M5 12h14" /></Icon>;
export const MinIcon = (p: P) => <Icon {...p}><path d="M6 12h12" /></Icon>;
export const MaxIcon = (p: P) => <Icon {...p}><rect x="5.5" y="5.5" width="13" height="13" rx="1.5" /></Icon>;
/** Two squares: restore a maximized window. */
export const UnmaxIcon = (p: P) => <Icon {...p}><rect x="5" y="8.5" width="10.5" height="10.5" rx="1.5" /><path d="M8.5 8.5V6.5A1.5 1.5 0 0 1 10 5h7.5A1.5 1.5 0 0 1 19 6.5V14a1.5 1.5 0 0 1-1.5 1.5h-2" /></Icon>;
/** A square with its left or right half filled: snap a window to that half (wm.ts). */
export const TileIcon = ({ side, ...p }: P & { side: "left" | "right" }) => (
	<Icon {...p}><rect x="4.5" y="5.5" width="15" height="13" rx="1.5" /><rect x={side === "left" ? 7 : 13} y="8" width="4" height="8" rx=".5" fill="currentColor" stroke="none" /></Icon>
);
export const CloseIcon = (p: P) => <Icon {...p}><path d="M6.5 6.5l11 11M17.5 6.5l-11 11" /></Icon>;
/** A chevron pointing right (a disclosure: turned down while open). */
export const ChevronIcon = (p: P) => <Icon {...p}><path d="m9 6 6 6-6 6" /></Icon>;
// The android page's link tiles, More's links, Advanced's rows and About's sections.
export const CodeIcon = (p: P) => <Icon {...p}><path d="M8.5 7.5 4 12l4.5 4.5M15.5 7.5 20 12l-4.5 4.5" /></Icon>;
export const InfoIcon = (p: P) => <Icon {...p}><circle cx="12" cy="12" r="9" /><path d="M12 11v5.5M12 7.6v.01" /></Icon>;
export const SparkIcon = (p: P) => <Icon {...p}><path d="M10.5 4 12.3 9.2 17.5 11l-5.2 1.8-1.8 5.2-1.8-5.2L3.5 11l5.2-1.8Z" /><path d="M18.5 3v4M16.5 5h4" /></Icon>;
export const ArrowDownIcon = (p: P) => <Icon {...p}><path d="M12 4.5v15M6.5 14l5.5 5.5 5.5-5.5" /></Icon>;
export const HelpIcon = (p: P) => <Icon {...p}><circle cx="12" cy="12" r="9" /><path d="M9.5 9.3a2.6 2.6 0 0 1 5 .9c0 1.7-2.5 2.2-2.5 3.8M12 17.2v.01" /></Icon>;
export const ListIcon = (p: P) => <Icon {...p}><path d="M9 6.5h11M9 12h11M9 17.5h11M4.5 6.5h.01M4.5 12h.01M4.5 17.5h.01" /></Icon>;
export const FlagIcon = (p: P) => <Icon {...p}><path d="M5.5 21V4.5h12l-2.5 4.25 2.5 4.25h-12" /></Icon>;
export const SlidersIcon = (p: P) => <Icon {...p}><path d="M4 7.5h9M17 7.5h3M4 16.5h3M11 16.5h9" /><circle cx="15" cy="7.5" r="2" /><circle cx="9" cy="16.5" r="2" /></Icon>;
export const StopIcon = (p: P) => <Icon {...p}><rect x="6" y="6" width="12" height="12" rx="1.5" /></Icon>;
/** The AI's Stop: a filled square (the badge's button, its stopped row, the Steps' Stop rows). */
export const StopFillIcon = (p: P) => <Icon {...p}><rect x="6.5" y="6.5" width="11" height="11" rx="1.5" fill="currentColor" /></Icon>;
export const TrashIcon = (p: P) => <Icon {...p}><path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 12.5h9l1-12.5M10 11v5M14 11v5" /></Icon>;
/** A pen on its tip: rename. */
export const PenIcon = (p: P) => <Icon {...p}><path d="M4 20h4L19 9l-4-4L4 16Z" /></Icon>;
export const PhoneIcon = (p: P) => <Icon {...p}><rect x="6.5" y="2.5" width="11" height="19" rx="2.5" /><path d="M11 18.5h2" /></Icon>;
export const FolderIcon = (p: P) => <Icon {...p}><path d="M3.5 6.5a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z" /></Icon>;
/** A sheet with its corner folded: a file. */
export const FileIcon = (p: P) => <Icon {...p}><path d="M6 3h8l4 4v14H6ZM14 3v4h4" /></Icon>;
/** A sheet with a zipper down its middle: a .zip. */
export const ZipIcon = (p: P) => <Icon {...p}><path d="M6 3h12v18H6Z" /><path d="M12 3v2M12 7v2M12 11v2M11 15h2v3h-2Z" /></Icon>;
export const GlobeIcon = (p: P) => <Icon {...p}><circle cx="12" cy="12" r="9" /><ellipse cx="12" cy="12" rx="3.8" ry="9" /><path d="M3 12h18" /></Icon>;
/** A laptop: this computer (the Internet panel's route). */
export const LaptopIcon = (p: P) => <Icon {...p}><rect x="5" y="5" width="14" height="10" rx="1.5" /><path d="M3 19h18" /></Icon>;
/** Two stacked units with their lights: a server. */
export const ServerIcon = (p: P) => <Icon {...p}><rect x="4" y="4" width="16" height="7" rx="1.5" /><rect x="4" y="13" width="16" height="7" rx="1.5" /><path d="M8 7.5h.01M8 16.5h.01" /></Icon>;
export const HeartIcon = (p: P) => <Icon {...p}><path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10Z" /></Icon>;
/** Two phones, one behind the other: the saved phones. */
export const PhonesIcon = (p: P) => <Icon {...p}><rect x="8.5" y="2.5" width="11" height="17" rx="2.2" /><path d="M5.5 6.5v12a3 3 0 0 0 3 3h7" /></Icon>;
/** A robot's head with its antenna: the AI (its tile, its panel, its steps). */
export const BotIcon = (p: P) => (
	<Icon {...p}><rect x="4.5" y="8" width="15" height="11.5" rx="3" /><path d="M12 8V5M9.3 12.8v1.7M14.7 12.8v1.7M1.8 12.5v3M22.2 12.5v3" /><circle cx="12" cy="3.6" r="1.2" /></Icon>
);
/** Two chain links: the AI link's own steps. */
export const LinkIcon = (p: P) => (
	<Icon {...p}><path d="M9.5 14.5l5-5" /><path d="M11 6.6l1.7-1.7a4 4 0 0 1 5.7 5.7l-1.7 1.7" /><path d="M13 17.4l-1.7 1.7a4 4 0 0 1-5.7-5.7l1.7-1.7" /></Icon>
);
/** A head and shoulders: the person's steps. */
export const PersonIcon = (p: P) => <Icon {...p}><circle cx="12" cy="8" r="4" /><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0" /></Icon>;
/** A raised hand: the AI needs the person. */
export const HandIcon = (p: P) => (
	<Icon {...p}>
		<path d="M18 11V6a2 2 0 0 0-4 0M14 10V4a2 2 0 0 0-4 0v2M10 10.5V6a2 2 0 0 0-4 0v8" />
		<path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15" />
	</Icon>
);
/** An arrow up: a swipe or a scroll. */
/** A bell: the notices (the android page's status bar). */
export const BellIcon = (p: P) => <Icon {...p}><path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15Z" /><path d="M10 20.5a2 2 0 0 0 4 0" /></Icon>;
/** A clock face: a wait. */
export const ClockIcon = (p: P) => <Icon {...p}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" /></Icon>;
/** A broken chain: the AI's connection dropped. */
export const UnlinkIcon = (p: P) => (
	<Icon {...p}><path d="M11 6.6l1.7-1.7a4 4 0 0 1 5.7 5.7l-1.7 1.7" /><path d="M13 17.4l-1.7 1.7a4 4 0 0 1-5.7-5.7l1.7-1.7" /><path d="M3.5 3.5l2.5 2.5M20.5 20.5 18 18M8.5 3v2M3 8.5h2" /></Icon>
);
/** Two arrows, one each way: the AI connecting. */
export const SwapIcon = (p: P) => <Icon {...p}><path d="M4 8h14M14.5 4.5 18 8l-3.5 3.5" /><path d="M20 16H6M9.5 12.5 6 16l3.5 3.5" /></Icon>;
/** An eye struck through: the AI sees nothing during the person's turn. */
export const EyeOffIcon = (p: P) => (
	<Icon {...p}><path d="M3.5 3.5l17 17M10.7 6.1A9.7 9.7 0 0 1 12 6c5.6 0 9 6 9 6a16 16 0 0 1-2.5 3.1M6.3 7.7A16 16 0 0 0 3 12s3.4 6 9 6a9.2 9.2 0 0 0 3.7-.8M9.9 10a3 3 0 0 0 4.1 4.1" /></Icon>
);
/** A map pin: an internet address. */
export const PlaceIcon = (p: P) => <Icon {...p}><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z" /><circle cx="12" cy="10" r="2.3" /></Icon>;
/** The kinds of the AI's ask: a lock (a password), a hash (a code), a card (a payment), a ticked box (a captcha), three dots (anything else). */
export const LockIcon = (p: P) => <Icon {...p}><rect x="5" y="10.5" width="14" height="9.5" rx="2" /><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" /></Icon>;
export const HashIcon = (p: P) => <Icon {...p}><path d="M5 9h14M5 15h14M10 4.5 8 19.5M16 4.5l-2 15" /></Icon>;
export const CardIcon = (p: P) => <Icon {...p}><rect x="2.5" y="5.5" width="19" height="13" rx="2" /><path d="M2.5 10h19M6 14.5h4" /></Icon>;
export const CaptchaIcon = (p: P) => <Icon {...p}><rect x="4" y="4" width="16" height="16" rx="2.5" /><path d="m8 12.2 2.8 2.8L16 9.5" /></Icon>;
export const DotsIcon = (p: P) => <Icon {...p}><path d="M6 12h.01M12 12h.01M18 12h.01" /></Icon>;
/** Two crossing arrows: the Save card's New name. */
export const NewNameIcon = (p: P) => <Icon {...p}><path d="M16 3.5h4.5V8M4 20 20.5 3.5M20.5 16v4.5H16M14.5 14.5l6 6M4 4l5 5" /></Icon>;
/** An arrow pointing left: Back (the android page's dock). */
export const BackIcon = (p: P) => <Icon {...p}><path d="M19.5 12h-15M10.5 6l-6 6 6 6" /></Icon>;
/** A house, as the Docs window's Home (Docs.tsx): Home (the android page's dock). */
export const HomeIcon = (p: P) => <Icon {...p}><path d="M3.5 11 12 4l8.5 7M5.5 9.5V20h13V9.5" /></Icon>;
/** Settings: the gear of the Settings app (SysIcon, sysapps.ts), for a Settings control outside the desktop (the android page's dock). */
export const SettingsIcon = (p: P) => <SysIcon {...p} />;
/** Two overlapping sheets: copy. */
export const CopyIcon = (p: P) => <Icon {...p}><rect x="8.5" y="8.5" width="12" height="12" rx="2" /><path d="M15.5 8.5V5.5a2 2 0 0 0-2-2h-8a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h3" /></Icon>;
/** A tick: done (a copy made). */
export const CheckIcon = (p: P) => <Icon {...p}><path d="m5 12.5 4.5 4.5L19 7.5" /></Icon>;
/** Two arrows, one up and one down: what moves between the host and the guest (the Transfers applet). */
export const TransferIcon = ({ size = 14, ...p }: P) => <Icon size={size} {...p}><path d="M8 20V4M8 4 4.5 7.5M8 4l3.5 3.5M16 4v16M16 20l-3.5-3.5M16 20l3.5-3.5" /></Icon>;
/** The About triangle (filled). */
export const Triangle = ({ size = 11 }: { size?: number }) => (
	<svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5 23 21.5H1Z" fill="currentColor" /></svg>
);

/** A pulse line: the System app (sysapps.ts). */
export const ActivityIcon = (p: P) => <Icon {...p}><path d="M3 12h4l2.5-6 5 12 2.5-6h4" /></Icon>;
/** Two switches, one on the right and one on the left: the top bar's Control Center (ControlCenter.tsx). */
export const ControlIcon = (p: P) => (
	<Icon {...p}>
		<rect x="2.5" y="4" width="19" height="7" rx="3.5" /><circle cx="17.5" cy="7.5" r="1.25" fill="currentColor" />
		<rect x="2.5" y="13" width="19" height="7" rx="3.5" /><circle cx="6.5" cy="16.5" r="1.25" fill="currentColor" />
	</Icon>
);
/** A globe (the network, the top bar), struck through when it is off. */
export const NetIcon = ({ off, size = 15, ...p }: P & { off?: boolean }) => (
	<Icon size={size} {...p}>
		<circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3Z" />
		{off && <path d="M4 4l16 16" />}
	</Icon>
);
/**
 * Tailscale's mark, a 3x3 grid of dots (the middle row and the centre of the bottom row
 * solid, the others faint), filled in currentColor at the bar's icon size: the top bar's
 * Tailscale item (TopBar.tsx). `kind` (tailscale.ts tailscaleKind()) changes its shape, not
 * only its colour: "pending" only the centre dot solid; "attention" a badge cut into the top
 * right corner; "error" struck through; "off" every dot faint.
 */
export function TailscaleMark({ kind = "ok", size = 14, className }: P & { kind?: "ok" | "pending" | "attention" | "error" | "off" }) {
	const solid = (x: number, y: number) => kind === "off" ? false : kind === "pending" ? x === 12 && y === 12 : y === 12 || (x === 12 && y === 19);
	const cut = kind === "attention" ? "kw-ts-cut-badge" : kind === "error" ? "kw-ts-cut-strike" : undefined;
	return (
		<svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className={className}>
			{cut && (
				<mask id={cut}>
					<rect width="24" height="24" fill="#fff" />
					{kind === "attention" ? <circle cx="20" cy="4" r="5.5" fill="#000" /> : <path d="M2.5 2.5l19 19" stroke="#000" strokeWidth="5" strokeLinecap="round" />}
				</mask>
			)}
			<g fill="currentColor" mask={cut ? `url(#${cut})` : undefined}>
				{[5, 12, 19].flatMap((y) => [5, 12, 19].map((x) => <circle key={`${x},${y}`} cx={x} cy={y} r="2.7" fillOpacity={solid(x, y) ? 1 : 0.35} />))}
			</g>
			{kind === "attention" && <circle cx="20" cy="4" r="3.6" fill="currentColor" />}
			{kind === "error" && <path d="M2.5 2.5l19 19" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />}
		</svg>
	);
}
/** Three stacked sheets: the distro (Settings). */
export const LayersIcon = ({ size = 14, ...p }: P) => <Icon size={size} {...p}><path d="M12 3 2.5 8 12 13l9.5-5L12 3Z" /><path d="m2.5 12 9.5 5 9.5-5M2.5 16l9.5 5 9.5-5" /></Icon>;
/** A compact keyboard, one row of keys and a space bar: the shortcuts (Settings' Keyboard). */
export const KeysIcon = ({ size = 14, ...p }: P) => <Icon size={size} {...p}><rect x="2.5" y="6" width="19" height="12" rx="2" /><path d="M6.5 10h.01M10 10h.01M14 10h.01M17.5 10h.01M8 14h8" /></Icon>;
/** A plug with its two pins and cable: the serial ports (Settings). */
export const PlugIcon = ({ size = 14, ...p }: P) => <Icon size={size} {...p}><path d="M9 3v5M15 3v5M6.5 8h11v3.5a5.5 5.5 0 0 1-11 0V8ZM12 17v4" /></Icon>;
/** A dot sending out two arcs to each side, a broadcast: the guest's listening servers (the Ports applet). */
export const BroadcastIcon = ({ size = 14, ...p }: P) => <Icon size={size} {...p}><circle cx="12" cy="12" r="2" /><path d="M8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7M5.6 5.6a9 9 0 0 0 0 12.8M18.4 5.6a9 9 0 0 1 0 12.8" /></Icon>;
/** The USB trident (Settings, the top bar). */
export const UsbIcon = ({ size = 14, ...p }: P) => <Icon size={size} {...p}><path d="M12 21V5M12 5 9.5 8M12 5l2.5 3M12 17l-5-3v-3M12 14l5-3V9" /><circle cx="7" cy="10" r="1.2" /><path d="M16 7h2v2h-2z" /></Icon>;
/** The Bluetooth rune (Settings, the top bar). */
export const BluetoothIcon = ({ size = 14, ...p }: P) => <Icon size={size} {...p}><path d="m7 7.5 10 9-5 4.5V3l5 4.5-10 9" /></Icon>;
/** A speaker (the top bar's Sound and media): with `waves` while it plays, a cross when `muted`. */
export const SpeakerIcon = ({ size = 14, waves, muted, ...p }: P & { waves?: boolean; muted?: boolean }) => (
	<Icon size={size} {...p}><path d="M3.5 9.5h3.5L11.5 5.5v13L7 14.5H3.5z" />{muted ? <path d="m15.5 9.5 5 5M20.5 9.5l-5 5" /> : waves && <path d="M15 9a4.2 4.2 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" />}</Icon>
);
/** A microphone: the capsule on its stand. */
export const MicIcon = ({ size = 14, ...p }: P) => <Icon size={size} {...p}><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7" /></Icon>;
/** A video camera (the guest's camera). */
export const CameraIcon = ({ size = 14, ...p }: P) => <Icon size={size} {...p}><rect x="2.5" y="6.5" width="13" height="11" rx="2" /><path d="m15.5 10.5 6-3.5v10l-6-3.5" /></Icon>;
/** Crossing arrows: another wallpaper (DesktopSettings). */
export const ShuffleIcon = ({ size = 16, ...p }: P) => <Icon size={size} {...p}><path d="M3 7h3.5c2 0 3.2 1 4.3 2.6l2.4 4.8C14.3 16 15.5 17 17.5 17H21M3 17h3.5c1.4 0 2.4-.5 3.2-1.4M14.3 8.4C15.1 7.5 16.1 7 17.5 7H21M18 4l3 3-3 3M18 14l3 3-3 3" /></Icon>;
/** A push pin: keep this wallpaper (DesktopSettings). */
export const PinIcon = (p: P) => <Icon {...p}><path d="M9 4h6l-1 6 3 3H7l3-3-1-6ZM12 13v7" /></Icon>;
/** An arrow out of a box: open in a new tab (the Browser). */
export const ExternalIcon = ({ size = 14, ...p }: P) => <Icon size={size} {...p}><path d="M14 4h6v6M20 4l-9 9" /><path d="M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10" /></Icon>;
/** A magnifier: the launcher's search field (a little heavier than the rest). */
export const SearchIcon = ({ size = 14, className }: P) => (
	<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true" className={className}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
);

// The Display window's controls (Display.tsx Pad), 14 px.
/** Full screen: corners out, or in while it is on. */
export const FullscreenIcon = ({ on, size = 14, ...p }: P & { on: boolean }) => (
	<Icon size={size} {...p}><path d={on ? "M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" : "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"} /></Icon>
);
/** Touch mode "mouse": the pointer goes to the finger (an arrow pointer). */
export const PointerIcon = ({ size = 14, ...p }: P) => <Icon size={size} {...p}><path d="M5 3l5.5 17 2.6-7.4L20.5 10z" /><path d="M13.1 12.6 19 18.5" /></Icon>;
/** Touch mode "trackpad": a pad with its two buttons. */
export const TrackpadIcon = ({ size = 14, ...p }: P) => <Icon size={size} {...p}><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 15h18M12 15v5" /></Icon>;
/** A full keyboard, two rows of keys and a space bar: the on-screen keyboard. */
export const KeyboardIcon = ({ size = 14, ...p }: P) => (
	<Icon size={size} {...p}><rect x="2" y="5" width="20" height="14" rx="2" /><path d="M6 9h.01M10 9h.01M14 9h.01M18 9h.01M6 13h.01M18 13h.01M10 13h4M7 16h10" /></Icon>
);
/** The stick and buttons on or off: a controller. */
export const GamepadIcon = ({ size = 14, ...p }: P) => (
	<Icon size={size} {...p}><path d="M7 7h10a5 5 0 0 1 4.6 7l-1 2.4a2.5 2.5 0 0 1-4.3.5L14.5 15h-5l-1.8 1.9a2.5 2.5 0 0 1-4.3-.5l-1-2.4A5 5 0 0 1 7 7z" /><path d="M7.5 10v3M6 11.5h3M16 11h.01M18 12.5h.01" /></Icon>
);
/** A phone on its side between two turning arrows: rotate the display. */
export const RotateIcon = ({ size = 14, ...p }: P) => (
	<Icon size={size} {...p}>
		<rect x="7" y="2.5" width="10" height="16" rx="1.5" transform="rotate(-90 12 12)" />
		<path d="M3 8a9 9 0 0 1 9-5l-2-1.5M21 16a9 9 0 0 1-9 5l2 1.5" />
	</Icon>
);

/**
 * A window's or a Dock tile's icon (apps/types.ts AppMeta.glyph), `size` px:
 * a stroke icon; an app's character (in a semibold face at 0.8 of the size)
 * or pictogram (AppGlyph); an image (a guest app's icon, a blob: URL, so an
 * SVG one runs nothing), in an <img>; else the title's first letter.
 */
export function MetaIcon({ meta, size = 18 }: { meta: AppMeta; size?: number }) {
	const g = meta.glyph;
	if (typeof g === "function") return <>{g({ size })}</>;
	if (typeof g === "string") return <span aria-hidden="true" className="leading-none font-semibold" style={{ fontSize: Math.round(size * 0.8) }}>{g}</span>;
	if (g && "src" in g) return <img src={g.src} alt="" aria-hidden="true" width={size} height={size} draggable={false} className="object-contain" />;
	if (g) return <AppGlyph icon={g} size={size} />;
	return <span aria-hidden="true" className="font-mono font-semibold leading-none" style={{ fontSize: size * 0.8 }}>{(meta.title.trim()[0] ?? "?").toUpperCase()}</span>;
}

/**
 * An app's or group's own icon (apps/types.ts): a character, as text in the
 * tile's font (in a span with `textClassName` if given, else bare), or a
 * pictogram filled in currentColor (its own fills stay), `size` px or sized
 * by `className`. The pictogram is static markup from the app files, never
 * user input, so it is set as inner HTML. The tile around it is the caller's.
 */
export function AppGlyph({ icon, size, className, textClassName }: { icon: string | AppIcon; size?: number; className?: string; textClassName?: string }) {
	if (typeof icon === "string") return textClassName ? <span aria-hidden="true" className={textClassName}>{icon}</span> : <>{icon}</>;
	return <svg width={size} height={size} viewBox={icon.viewBox ?? "0 0 24 24"} fill="currentColor" aria-hidden="true" className={className} dangerouslySetInnerHTML={{ __html: icon.svg }} />;
}
