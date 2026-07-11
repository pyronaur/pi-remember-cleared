import type {
	ExtensionAPI,
	ExtensionUIContext,
	SessionEntry,
	Theme,
} from "@earendil-works/pi-coding-agent";
import {
	fuzzyFilter,
	Input,
	Key,
	type KeybindingsManager,
	matchesKey,
	truncateToWidth,
	wrapTextWithAnsi,
} from "@earendil-works/pi-tui";
import {
	fillLines,
	frameBottom,
	frameInsetLine,
	frameSectionLines,
	frameSeparator,
	frameTop,
	renderTrimmedLineCount,
} from "./history-search-frame.ts";
import {
	appendPromptText,
	buildSearchItems,
	getItemKindLabel,
	type SearchAction,
	type SearchItem,
	type SearchResult,
} from "./history-search-model.ts";
import { getPromptRecallEntries } from "./prompt-history.ts";

type PromptHistorySessionManager = {
	getBranch?: () => SessionEntry[];
	getEntries: () => SessionEntry[];
};

type PromptHistorySearchUI = Pick<
	ExtensionUIContext,
	"confirm" | "custom" | "getEditorText" | "notify" | "setEditorText"
>;

export type PromptHistorySearchContext = {
	ui: PromptHistorySearchUI;
	sessionManager: PromptHistorySessionManager;
};

type PromptHistorySearchLeaderDeps = {
	copyText: (text: string) => Promise<void>;
	getContext: () => PromptHistorySearchContext | undefined;
};

type PromptHistorySearchOverlayParams = {
	items: SearchItem[];
	onCopySelected: (text: string) => Promise<void>;
	done: (result: SearchResult | undefined) => void;
	keybindings: KeybindingsManager;
	theme: Theme;
};

type PiLeaderOpenEvent = {
	add: (
		...args: [
			key: string,
			label: string,
			run: () => void | Promise<void>,
			options?: {
				side?: "left" | "right";
				group?: string;
				groupOrder?: number;
				order?: number;
				keyLabel?: string;
			},
		]
	) => void;
};

const MAX_RESULTS = 8;
const MAX_PREVIEW_LINES = 6;
const HISTORY_STATUS_LINES = 1;
const TIGHT_SECTION = { top: 0, bottom: 0 };
const FILTER_LABEL_PADDING = { ...TIGHT_SECTION, left: 1, right: 2 };
const SHORTCUTS_PADDING = FILTER_LABEL_PADDING;
const FILTER_INPUT_PADDING = { ...TIGHT_SECTION, left: 0, right: 2 };
const HISTORY_LIST_PADDING = FILTER_INPUT_PADDING;

function isPiLeaderOpenEvent(value: unknown): value is PiLeaderOpenEvent {
	return typeof value === "object" && value !== null && "add" in value
		&& typeof value.add === "function";
}

function renderTightSection(
	theme: Theme,
	width: number,
	options: {
		lines: string[];
		padding?: typeof TIGHT_SECTION | undefined;
	},
): string[] {
	return frameSectionLines(theme, width, {
		lines: options.lines,
		padding: options.padding ?? TIGHT_SECTION,
	});
}

function renderTightLine(
	theme: Theme,
	width: number,
	options: {
		text: string;
		padding?: typeof TIGHT_SECTION;
	},
): string[] {
	if (!options.padding) {
		return renderTightSection(theme, width, {
			lines: [options.text],
		});
	}

	return renderTightSection(theme, width, {
		lines: [options.text],
		padding: options.padding,
	});
}

class PromptHistorySearchOverlay {
	private readonly theme: Theme;
	private readonly keybindings: KeybindingsManager;
	private readonly done: (result: SearchResult | undefined) => void;
	private readonly onCopySelected: (text: string) => Promise<void>;
	private readonly items: SearchItem[];
	private readonly searchInput = new Input();
	private filteredItems: SearchItem[];
	private selectedIndex = 0;
	private mode: "list" | "search" = "list";
	private _focused = false;

	get focused(): boolean {
		return this._focused;
	}

	set focused(value: boolean) {
		this._focused = value;
		this.searchInput.focused = value;
	}

	constructor(params: PromptHistorySearchOverlayParams) {
		this.theme = params.theme;
		this.keybindings = params.keybindings;
		this.done = params.done;
		this.onCopySelected = params.onCopySelected;
		this.items = params.items;
		this.filteredItems = params.items;
	}

	handleInput(data: string): void {
		if (this.handleNavigationInput(data)) {
			return;
		}
		if (this.handleSelectionInput(data)) {
			return;
		}
		if (this.handleOverlayInput(data)) {
			return;
		}

		this.searchInput.handleInput(data);
		this.mode = "search";
		this.refresh();
	}

	render(width: number): string[] {
		const innerWidth = Math.max(1, width - 2);
		const shortcutHint = this.theme.fg(
			"dim",
			"↑↓ navigate • type filter • Enter replace • Shift+Enter append • c copy • Esc close",
		);
		const lines = [frameTop(this.theme, innerWidth)];
		lines.push(...frameSectionLines(this.theme, innerWidth, {
			lines: [
				this.theme.fg("accent", this.theme.bold("History Search")),
				this.theme.fg("dim", "Search prompt history from this session."),
			],
		}));
		lines.push(frameSeparator(this.theme, innerWidth));
		lines.push(...renderTightLine(this.theme, innerWidth, {
			text: this.theme.fg("dim", "Filter"),
			padding: FILTER_LABEL_PADDING,
		}));
		lines.push(...renderTightSection(this.theme, innerWidth, {
			lines: this.searchInput.render(Math.max(1, innerWidth - 2)),
			padding: FILTER_INPUT_PADDING,
		}));
		lines.push(frameSeparator(this.theme, innerWidth));
		lines.push(...renderTightSection(this.theme, innerWidth, {
			lines: this.renderItems(innerWidth - 2),
			padding: HISTORY_LIST_PADDING,
		}));

		lines.push(frameSeparator(this.theme, innerWidth));
		lines.push(...this.renderPreviewSection(innerWidth));
		lines.push(frameSeparator(this.theme, innerWidth));
		lines.push(...renderTightLine(this.theme, innerWidth, {
			text: shortcutHint,
			padding: SHORTCUTS_PADDING,
		}));
		lines.push(frameBottom(this.theme, innerWidth));
		return lines;
	}

	invalidate = this.searchInput.invalidate.bind(this.searchInput);

	dispose(): void {}

	private handleNavigationInput(data: string): boolean {
		if (this.keybindings.matches(data, "tui.select.up")) {
			this.mode = "list";
			this.moveSelection(-1);
			return true;
		}
		if (this.keybindings.matches(data, "tui.select.down")) {
			this.mode = "list";
			this.moveSelection(1);
			return true;
		}

		return false;
	}

	private handleSelectionInput(data: string): boolean {
		if (matchesKey(data, Key.enter)) {
			this.select("replace");
			return true;
		}
		if (matchesKey(data, Key.shift("enter"))) {
			this.select("append");
			return true;
		}

		return false;
	}

	private handleOverlayInput(data: string): boolean {
		if (matchesKey(data, Key.escape)) {
			this.done(undefined);
			return true;
		}
		if (matchesKey(data, Key.ctrl("c"))) {
			return this.handleClearOrCancel();
		}
		if (this.mode === "list" && matchesKey(data, "c")) {
			void this.copySelected();
			return true;
		}

		return false;
	}

	private handleClearOrCancel(): boolean {
		if (this.searchInput.getValue()) {
			this.searchInput.setValue("");
			this.mode = "list";
			this.refresh();
			return true;
		}

		this.done(undefined);
		return true;
	}

	private moveSelection(delta: number): void {
		if (this.filteredItems.length === 0) {
			return;
		}

		const next = this.selectedIndex + delta;
		if (next < 0) {
			this.selectedIndex = this.filteredItems.length - 1;
			return;
		}
		if (next >= this.filteredItems.length) {
			this.selectedIndex = 0;
			return;
		}

		this.selectedIndex = next;
	}

	private refresh(): void {
		const query = this.searchInput.getValue();
		this.filteredItems = query
			? fuzzyFilter(this.items, query, (item) => item.searchText)
			: this.items;
		this.selectedIndex = Math.min(this.selectedIndex, Math.max(0, this.filteredItems.length - 1));
	}

	private async copySelected(): Promise<void> {
		const item = this.filteredItems[this.selectedIndex];
		if (!item) {
			return;
		}

		await this.onCopySelected(item.text);
	}

	private select(action: SearchAction): void {
		const item = this.filteredItems[this.selectedIndex];
		if (!item) {
			return;
		}

		this.done({
			action,
			text: item.text,
		});
	}

	private renderItems(width: number): string[] {
		if (this.filteredItems.length === 0) {
			return fillLines([
				this.theme.fg("dim", "No matching history."),
			], MAX_RESULTS + HISTORY_STATUS_LINES);
		}

		const start = Math.max(
			0,
			Math.min(this.selectedIndex - Math.floor(MAX_RESULTS / 2),
				this.filteredItems.length - MAX_RESULTS),
		);
		const end = Math.min(start + MAX_RESULTS, this.filteredItems.length);
		const lines: string[] = [];

		for (let index = start; index < end; index += 1) {
			const item = this.filteredItems[index];
			if (!item) {
				continue;
			}
			const selected = index === this.selectedIndex;
			const prefix = selected ? this.theme.fg("accent", "→ ") : "  ";
			const tag = this.theme.fg("dim", `[${getItemKindLabel(item.kind)}]`);
			const body = selected ? this.theme.fg("accent", item.summary) : item.summary;
			lines.push(truncateToWidth(`${prefix}${tag} ${body}`, width));
		}

		if (this.filteredItems.length > MAX_RESULTS) {
			lines.push(
				this.theme.fg(
					"dim",
					`Showing ${Math.min(end, this.filteredItems.length)} of ${this.filteredItems.length}`,
				),
			);
		}

		if (this.filteredItems.length <= MAX_RESULTS) {
			lines.push("");
		}

		return fillLines(lines, MAX_RESULTS + HISTORY_STATUS_LINES);
	}

	private renderPreviewSection(width: number): string[] {
		const lines = [
			frameInsetLine(this.theme, width, { text: "", left: 0, right: 0 }),
			frameInsetLine(this.theme, width, { text: this.theme.fg("dim", "Preview") }),
			frameInsetLine(this.theme, width, { text: "", left: 0, right: 0 }),
		];

		for (const line of fillLines(this.renderPreview(Math.max(1, width - 4)), MAX_PREVIEW_LINES)) {
			lines.push(frameInsetLine(this.theme, width, { text: line }));
		}

		lines.push(frameInsetLine(this.theme, width, { text: "", left: 0, right: 0 }));
		lines.push(frameInsetLine(this.theme, width, { text: "", left: 0, right: 0 }));
		return lines;
	}

	private renderPreview(width: number): string[] {
		const item = this.filteredItems[this.selectedIndex];
		if (!item) {
			return [this.theme.fg("dim", "No prompt selected.")];
		}

		const lines = wrapTextWithAnsi(item.text, width);
		if (lines.length <= MAX_PREVIEW_LINES) {
			return lines;
		}

		const visibleLines = Math.max(1, MAX_PREVIEW_LINES - 1);
		const trimmedCount = lines.length - visibleLines;
		return [
			...lines.slice(0, visibleLines),
			renderTrimmedLineCount(this.theme, trimmedCount),
		];
	}
}

async function showPromptHistorySearch(
	ui: PromptHistorySearchUI,
	params: {
		items: SearchItem[];
		onCopySelected: (text: string) => Promise<void>;
	},
): Promise<SearchResult | undefined> {
	return await ui.custom<SearchResult | undefined>(
		(...args) => {
			const [_tui, theme, keybindings, done] = args;
			return new PromptHistorySearchOverlay({
				items: params.items,
				onCopySelected: params.onCopySelected,
				done,
				keybindings,
				theme,
			});
		},
		{
			overlay: true,
			overlayOptions: {
				width: "70%",
				minWidth: 60,
				maxHeight: "85%",
				anchor: "center",
				margin: 1,
			},
		},
	);
}

export async function openPromptHistorySearch(
	ctx: PromptHistorySearchContext,
	deps: Pick<PromptHistorySearchLeaderDeps, "copyText">,
): Promise<void> {
	const items = buildSearchItems(getPromptRecallEntries(ctx.sessionManager));
	if (items.length === 0) {
		ctx.ui.notify("history search: no prompt history yet", "info");
		return;
	}

	while (true) {
		const result = await showPromptHistorySearch(ctx.ui, {
			items,
			onCopySelected: async (text) => {
				try {
					await deps.copyText(text);
					ctx.ui.notify("history item copied", "info");
				} catch (error) {
					ctx.ui.notify(`copy failed: ${String(error)}`, "error");
				}
			},
		});
		if (result) {
			if (result.action === "append") {
				ctx.ui.setEditorText(appendPromptText(ctx.ui.getEditorText(), result.text));
				ctx.ui.notify("prompt appended from history", "info");
				return;
			}

			const currentText = ctx.ui.getEditorText();
			const shouldRestore = !currentText.trim()
				|| currentText === result.text
				|| await ctx.ui.confirm(
					"Replace current prompt?",
					"History search will replace the current prompt text.",
				);
			if (shouldRestore) {
				ctx.ui.setEditorText(result.text);
				ctx.ui.notify("prompt restored from history", "info");
				return;
			}

			continue;
		}

		return;
	}
}

export function registerPromptHistorySearchLeader(
	pi: Pick<ExtensionAPI, "events">,
	deps: PromptHistorySearchLeaderDeps,
): () => void {
	return pi.events.on("pi-leader", (event) => {
		if (!isPiLeaderOpenEvent(event)) {
			return;
		}

		event.add("up", "history search", async () => {
			const ctx = deps.getContext();
			return ctx ? await openPromptHistorySearch(ctx, deps) : undefined;
		}, {
			side: "right",
			group: "default",
			order: 10,
		});
	});
}
