// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The errors an agent's tool call can answer: one code for each case, a text that says what to do next.

export type AgentCode =
	| "link_bad" | "link_ended" | "link_lost" | "refused" | "no_path" | "site_unreachable" | "program_old"
	| "relay_not_running" | "relay_old" | "no_phone" | "name_taken" | "not_allowed" | "phone_busy" | "browser_full" | "open_failed" | "tab_waiting"
	| "paused_by_person" | "stopped_by_person" | "person_turn" | "not_found" | "ambiguous" | "not_actionable" | "stale_ref" | "password_field"
	| "bad_target" | "file_refused" | "install_failed" | "timeout";

/** A tool call's error: the code, the text for the agent and, for the structured answer, data such as refs. */
export class AgentError extends Error {
	readonly code: AgentCode;
	readonly data?: Record<string, unknown>;
	constructor(code: AgentCode, text: string, data?: Record<string, unknown>) {
		super(text);
		this.name = "AgentError";
		this.code = code;
		this.data = data;
	}
}
