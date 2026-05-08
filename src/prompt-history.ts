import type { SessionEntry } from "@earendil-works/pi-coding-agent";

export const PROMPT_HISTORY_ENTRY_TYPE = "pi-input-ergonomics.prompt-history";

export type PromptHistorySource = "clear" | "cut";

export type PromptRecallEntry = {
	kind: "submitted" | PromptHistorySource;
	text: string;
};

type PromptHistorySessionManager = {
	getBranch?: () => SessionEntry[];
	getEntries: () => SessionEntry[];
};

type PromptHistoryData = {
	text?: unknown;
	source?: unknown;
};

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

function isPromptHistorySource(value: unknown): value is PromptHistorySource {
	return value === "clear" || value === "cut";
}

function normalizePromptText(value: unknown): string | undefined {
	if (typeof value !== "string") {
		return undefined;
	}

	const trimmed = value.trim();
	if (!trimmed) {
		return undefined;
	}

	return trimmed;
}

function getSubmittedPrompt(entry: SessionEntry): PromptRecallEntry | undefined {
	if (entry.type !== "message") {
		return undefined;
	}

	if (entry.message.role !== "user") {
		return undefined;
	}

	const content = entry.message.content;
	const text = typeof content === "string"
		? normalizePromptText(content)
		: normalizePromptText(
			content
				.filter((item) => item.type === "text")
				.map((item) => item.text)
				.join(""),
		);
	if (!text) {
		return undefined;
	}

	return {
		kind: "submitted",
		text,
	};
}

function getRememberedPrompt(entry: SessionEntry): PromptRecallEntry | undefined {
	if (entry.type !== "custom" || entry.customType !== PROMPT_HISTORY_ENTRY_TYPE) {
		return undefined;
	}

	if (!isRecord(entry.data)) {
		return undefined;
	}

	const data: PromptHistoryData = entry.data;
	if (!isPromptHistorySource(data.source)) {
		return undefined;
	}

	const text = normalizePromptText(data.text);
	if (!text) {
		return undefined;
	}

	return {
		kind: data.source,
		text,
	};
}

function pushRecallEntry(entries: PromptRecallEntry[], entry: PromptRecallEntry | undefined): void {
	if (!entry) {
		return;
	}

	if (entries.at(-1)?.text === entry.text) {
		return;
	}

	entries.push(entry);
}

export function buildPromptRecallEntries(
	entries: readonly SessionEntry[],
	options: { includeRemembered?: boolean | undefined } = {},
): PromptRecallEntry[] {
	const includeRemembered = options.includeRemembered ?? true;
	const recall: PromptRecallEntry[] = [];
	for (const entry of entries) {
		pushRecallEntry(recall, getSubmittedPrompt(entry));
		if (!includeRemembered) {
			continue;
		}
		pushRecallEntry(recall, getRememberedPrompt(entry));
	}

	return recall;
}

export function getPromptRecallEntries(
	sessionManager: PromptHistorySessionManager,
	options: { includeRemembered?: boolean | undefined } = {},
): PromptRecallEntry[] {
	const entries = sessionManager.getBranch?.() ?? sessionManager.getEntries();
	return buildPromptRecallEntries(entries, options);
}
