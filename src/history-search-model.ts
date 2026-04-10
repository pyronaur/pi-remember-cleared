import type { PromptRecallEntry } from "./prompt-history.ts";

export type SearchAction = "replace" | "append";

export type SearchResult = {
	action: SearchAction;
	text: string;
};

export type SearchItem = PromptRecallEntry & {
	summary: string;
	searchText: string;
};

function summarizePrompt(text: string): string {
	return text.replace(/\s+/g, " ").trim();
}

export function buildSearchItems(entries: PromptRecallEntry[]): SearchItem[] {
	return entries.slice().reverse().map((entry) => {
		const summary = summarizePrompt(entry.text);
		return {
			...entry,
			summary,
			searchText: `${entry.kind} ${summary}`,
		};
	});
}

export function appendPromptText(current: string, next: string): string {
	if (!current.trim()) {
		return next;
	}

	if (current.endsWith("\n\n")) {
		return `${current}${next}`;
	}
	if (current.endsWith("\n")) {
		return `${current}\n${next}`;
	}

	return `${current}\n\n${next}`;
}

export function getItemKindLabel(kind: PromptRecallEntry["kind"]): string {
	if (kind === "submitted") {
		return "sent";
	}

	return kind;
}
