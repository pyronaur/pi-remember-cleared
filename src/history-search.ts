import type {
	ExtensionAPI,
	ExtensionUIContext,
	SessionEntry,
	Theme,
} from "@mariozechner/pi-coding-agent";
import {
	fuzzyFilter,
	Input,
	Key,
	type KeybindingsManager,
	matchesKey,
	truncateToWidth,
	visibleWidth,
	wrapTextWithAnsi,
} from "@mariozechner/pi-tui";
import {
	getPromptRecallEntries,
	type PromptRecallEntry,
} from "./prompt-history.ts";

type SearchAction = "replace" | "append";

type SearchResult = {
	action: SearchAction;
	text: string;
};

type SearchItem = PromptRecallEntry & {
	summary: string;
	searchText: string;
};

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
	add: (key: string, label: string, run: () => void | Promise<void>) => void;
};

const MAX_RESULTS = 8;
const MAX_PREVIEW_LINES = 6;

function isPiLeaderOpenEvent(value: unknown): value is PiLeaderOpenEvent {
	if (typeof value !== "object" || value === null || !("add" in value)) {
		return false;
	}

	return typeof value.add === "function";
}

function summarizePrompt(text: string): string {
	return text.replace(/\s+/g, " ").trim();
}

function buildSearchItems(entries: PromptRecallEntry[]): SearchItem[] {
	return entries.slice().reverse().map((entry) => {
		const summary = summarizePrompt(entry.text);
		return {
			...entry,
			summary,
			searchText: `${entry.kind} ${summary}`,
		};
	});
}

function appendPromptText(current: string, next: string): string {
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

function getItemKindLabel(kind: PromptRecallEntry["kind"]): string {
	if (kind === "submitted") {
		return "sent";
	}

	return kind;
}

function padLine(text: string, width: number): string {
	const line = truncateToWidth(text, width);
	return `${line}${" ".repeat(Math.max(0, width - visibleWidth(line)))}`;
}

function frameLine(theme: Theme, width: number, text = ""): string {
	return `${theme.fg("border", "│")}${padLine(text, width)}${theme.fg("border", "│")}`;
}

function frameSeparator(theme: Theme, width: number): string {
	return `${theme.fg("border", "├")}${theme.fg("border", "─".repeat(width))}${
		theme.fg("border", "┤")
	}`;
}

function frameTop(theme: Theme, width: number): string {
	return `${theme.fg("border", "╭")}${theme.fg("border", "─".repeat(width))}${
		theme.fg("border", "╮")
	}`;
}

function frameBottom(theme: Theme, width: number): string {
	return `${theme.fg("border", "╰")}${theme.fg("border", "─".repeat(width))}${
		theme.fg("border", "╯")
	}`;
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
		const lines = [
			frameTop(this.theme, innerWidth),
			frameLine(
				this.theme,
				innerWidth,
				this.theme.fg("accent", this.theme.bold("History Search")),
			),
			frameLine(
				this.theme,
				innerWidth,
				this.theme.fg("dim", "Search prompt history from this session."),
			),
			frameSeparator(this.theme, innerWidth),
			frameLine(
				this.theme,
				innerWidth,
				this.theme.fg("dim", "Filter"),
			),
			...this.searchInput.render(innerWidth).map((line) => frameLine(this.theme, innerWidth, line)),
			frameSeparator(this.theme, innerWidth),
		];

		if (this.filteredItems.length === 0) {
			lines.push(frameLine(this.theme, innerWidth, this.theme.fg("dim", "No matching history.")));
		}

		if (this.filteredItems.length > 0) {
			for (const line of this.renderItems(innerWidth)) {
				lines.push(frameLine(this.theme, innerWidth, line));
			}
		}

		lines.push(frameSeparator(this.theme, innerWidth));
		lines.push(
			frameLine(
				this.theme,
				innerWidth,
				this.theme.fg("dim", "Preview"),
			),
		);
		for (const line of this.renderPreview(innerWidth)) {
			lines.push(frameLine(this.theme, innerWidth, line));
		}
		lines.push(frameSeparator(this.theme, innerWidth));
		lines.push(
			frameLine(
				this.theme,
				innerWidth,
				this.theme.fg(
					"dim",
					"↑↓ navigate • type filter • Enter replace • Shift+Enter append • c copy • Esc close",
				),
			),
		);
		lines.push(frameBottom(this.theme, innerWidth));
		return lines;
	}

	invalidate(): void {
		this.searchInput.invalidate();
	}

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

		return lines;
	}

	private renderPreview(width: number): string[] {
		const item = this.filteredItems[this.selectedIndex];
		if (!item) {
			return [this.theme.fg("dim", "No prompt selected.")];
		}

		const header = this.theme.fg("accent", `[${getItemKindLabel(item.kind)}] ${item.summary}`);
		const wrapped = wrapTextWithAnsi(item.text, width).slice(0, MAX_PREVIEW_LINES);
		return [truncateToWidth(header, width), ...wrapped];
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
		if (!result) {
			return;
		}

		if (result.action === "append") {
			ctx.ui.setEditorText(appendPromptText(ctx.ui.getEditorText(), result.text));
			ctx.ui.notify("prompt appended from history", "info");
			return;
		}

		const currentText = ctx.ui.getEditorText();
		if (currentText.trim() && currentText !== result.text) {
			const replace = await ctx.ui.confirm(
				"Replace current prompt?",
				"History search will replace the current prompt text.",
			);
			if (!replace) {
				continue;
			}
		}

		ctx.ui.setEditorText(result.text);
		ctx.ui.notify("prompt restored from history", "info");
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
			if (!ctx) {
				return;
			}

			await openPromptHistorySearch(ctx, deps);
		});
	});
}
