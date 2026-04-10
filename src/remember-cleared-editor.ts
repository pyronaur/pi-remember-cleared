import { CustomEditor, type KeybindingsManager } from "@mariozechner/pi-coding-agent";
import type { AutocompleteProvider, EditorTheme, TUI } from "@mariozechner/pi-tui";
import type { WrapAutocomplete } from "./pi-fzfp-compat.ts";
import type { PromptHistorySource, PromptRecallEntry } from "./prompt-history.ts";
import type { SessionEditorComponentFactory } from "./session-editor-component.ts";

export type RememberClearedEditor = {
	handleInput: (data: string) => void;
	getText: () => string;
	addToHistory: (text: string) => void;
	setText: (text: string) => void;
	actionHandlers: Map<string, () => void>;
};

type AutocompleteCapableEditor = RememberClearedEditor & {
	setAutocompleteProvider: (provider: AutocompleteProvider) => void;
};

type RememberClearedEditorOptions = {
	keybindings: KeybindingsManager;
	wrapAutocomplete?: WrapAutocomplete | undefined;
	onRemember?: ((text: string, source: PromptHistorySource) => void) | undefined;
	bootstrapHistory?: PromptRecallEntry[] | undefined;
};

type BuildRememberClearedEditorOptions = {
	wrapAutocomplete?: WrapAutocomplete | undefined;
	onEnhance?: ((editor: RememberClearedEditor) => void) | undefined;
	onRemember?: ((text: string, source: PromptHistorySource) => void) | undefined;
	bootstrapHistory?: PromptRecallEntry[] | undefined;
};

const ENHANCED = Symbol("remember-cleared-enhanced");
const REMEMBER_CALLBACKS = Symbol("remember-cleared-callbacks");

type EnhancedEditor<TEditor extends RememberClearedEditor> = TEditor & {
	[ENHANCED]?: boolean;
	[REMEMBER_CALLBACKS]?: {
		onRemember?: ((text: string, source: PromptHistorySource) => void) | undefined;
	};
};

type HistoryCapableEditor = RememberClearedEditor & {
	history: string[];
	historyIndex: number;
};

type EnhanceRememberClearedOptions = {
	wrapAutocomplete?: WrapAutocomplete | undefined;
	onRemember?: ((text: string, source: PromptHistorySource) => void) | undefined;
	bootstrapHistory?: PromptRecallEntry[] | undefined;
};

function createRememberClearedEditor(
	tui: TUI,
	theme: EditorTheme,
	options: RememberClearedEditorOptions,
): CustomEditor {
	return enhanceEditorWithRememberCleared(
		new CustomEditor(tui, theme, options.keybindings),
		options.keybindings,
		{
			wrapAutocomplete: options.wrapAutocomplete,
			onRemember: options.onRemember,
			bootstrapHistory: options.bootstrapHistory,
		},
	);
}

function isAutocompleteCapableEditor(
	editor: RememberClearedEditor,
): editor is AutocompleteCapableEditor {
	if (!("setAutocompleteProvider" in editor)) {
		return false;
	}

	return typeof editor.setAutocompleteProvider === "function";
}

function wrapEditorAutocomplete(
	editor: RememberClearedEditor,
	wrapAutocomplete?: WrapAutocomplete,
): void {
	if (!wrapAutocomplete || !isAutocompleteCapableEditor(editor)) {
		return;
	}

	const baseSetAutocompleteProvider = editor.setAutocompleteProvider.bind(editor);
	editor.setAutocompleteProvider = (provider: AutocompleteProvider) => {
		baseSetAutocompleteProvider(wrapAutocomplete(provider));
	};
}

function isRememberClearedEditor(editor: unknown): editor is RememberClearedEditor {
	if (!editor || typeof editor !== "object") {
		return false;
	}

	if (!("handleInput" in editor) || typeof editor.handleInput !== "function") {
		return false;
	}
	if (!("getText" in editor) || typeof editor.getText !== "function") {
		return false;
	}
	if (!("addToHistory" in editor) || typeof editor.addToHistory !== "function") {
		return false;
	}
	if (!("setText" in editor) || typeof editor.setText !== "function") {
		return false;
	}
	if (!("actionHandlers" in editor) || !(editor.actionHandlers instanceof Map)) {
		return false;
	}

	return true;
}

function isHistoryCapableEditor(editor: RememberClearedEditor): editor is HistoryCapableEditor {
	if (!("history" in editor) || !Array.isArray(editor.history)) {
		return false;
	}

	if (!("historyIndex" in editor) || typeof editor.historyIndex !== "number") {
		return false;
	}

	return true;
}

function setHistory(editor: RememberClearedEditor, history: string[]): void {
	if (!isHistoryCapableEditor(editor)) {
		return;
	}

	editor.history = [...history];
	editor.historyIndex = -1;
}

function bootstrapHistory(
	editor: RememberClearedEditor,
	history: PromptRecallEntry[] | undefined,
): void {
	if (!history?.length) {
		return;
	}

	if (!isHistoryCapableEditor(editor)) {
		return;
	}

	const submitCount = history.filter((entry) => entry.kind === "submitted").length;
	if (submitCount === 0) {
		setHistory(editor, history.map((entry) => entry.text).slice().reverse());
		return;
	}

	const baseAddToHistory = editor.addToHistory.bind(editor);
	let index = 0;
	let remainingSubmits = submitCount;
	editor.addToHistory = (text: string) => {
		while (index < history.length) {
			const entry = history[index];
			if (!entry || entry.kind === "submitted") {
				break;
			}

			baseAddToHistory(entry.text);
			index += 1;
		}

		baseAddToHistory(text);
		const current = history[index];

		if (current?.kind === "submitted" && current.text === text.trim()) {
			index += 1;
			remainingSubmits -= 1;
		}

		if (remainingSubmits > 0) {
			return;
		}

		while (index < history.length) {
			const entry = history[index];
			if (!entry) {
				break;
			}

			baseAddToHistory(entry.text);
			index += 1;
		}

		editor.historyIndex = -1;
		editor.addToHistory = baseAddToHistory;
	};
}

function buildRememberClearedEditorFactoryImpl(
	previousFactory: SessionEditorComponentFactory | undefined,
	options: BuildRememberClearedEditorOptions = {},
): SessionEditorComponentFactory {
	return (tui: TUI, theme: EditorTheme, keybindings: KeybindingsManager) => {
		const editor = previousFactory?.(tui, theme, keybindings);
		if (isRememberClearedEditor(editor)) {
			const enhancedEditor = enhanceEditorWithRememberClearedImpl(
				editor,
				keybindings,
				{
					wrapAutocomplete: options.wrapAutocomplete,
					onRemember: options.onRemember,
					bootstrapHistory: options.bootstrapHistory,
				},
			);
			options.onEnhance?.(enhancedEditor);
			return enhancedEditor;
		}
		if (editor) {
			return editor;
		}

		const createdEditor = createRememberClearedEditor(tui, theme, {
			keybindings,
			wrapAutocomplete: options.wrapAutocomplete,
			onRemember: options.onRemember,
			bootstrapHistory: options.bootstrapHistory,
		});
		if (isRememberClearedEditor(createdEditor)) {
			options.onEnhance?.(createdEditor);
		}
		return createdEditor;
	};
}

function enhanceEditorWithRememberClearedImpl<TEditor extends RememberClearedEditor>(
	editor: TEditor,
	keybindings: Pick<KeybindingsManager, "matches">,
	options: EnhanceRememberClearedOptions = {},
): TEditor {
	const enhancedEditor: EnhancedEditor<TEditor> = editor;
	if (enhancedEditor[ENHANCED]) {
		return editor;
	}

	enhancedEditor[ENHANCED] = true;
	enhancedEditor[REMEMBER_CALLBACKS] = {
		onRemember: options.onRemember,
	};
	wrapEditorAutocomplete(editor, options.wrapAutocomplete);
	bootstrapHistory(editor, options.bootstrapHistory);
	const baseHandleInput = editor.handleInput.bind(editor);
	const requestRender = getRequestRender(editor);
	editor.handleInput = (data: string) => {
		if (!keybindings.matches(data, "app.clear")) {
			baseHandleInput(data);
			return;
		}

		rememberAndClearInputImpl(editor, "clear", requestRender);
	};

	return editor;
}

function rememberClearedInput(
	editor: RememberClearedEditor,
	source: PromptHistorySource = "clear",
): string | undefined {
	const text = editor.getText().trim();
	if (!text) {
		return undefined;
	}

	editor.addToHistory(text);
	const enhancedEditor: EnhancedEditor<RememberClearedEditor> = editor;
	enhancedEditor[REMEMBER_CALLBACKS]?.onRemember?.(text, source);
	return text;
}

function rememberAndClearInputImpl(
	editor: RememberClearedEditor,
	source: PromptHistorySource = "clear",
	requestRender?: () => void,
): string | undefined {
	const text = rememberClearedInput(editor, source);
	clearInput(editor, requestRender);
	return text;
}

function clearInput(editor: RememberClearedEditor, requestRender?: () => void): void {
	const clear = editor.actionHandlers.get("app.clear");
	if (clear) {
		clear();
		return;
	}

	editor.setText("");
	requestRender?.();
}

export function getRequestRender(editor: unknown): (() => void) | undefined {
	if (!editor || typeof editor !== "object" || !("tui" in editor)) {
		return undefined;
	}

	const { tui } = editor;
	if (!tui || typeof tui !== "object" || !("requestRender" in tui)) {
		return undefined;
	}

	if (typeof tui.requestRender !== "function") {
		return undefined;
	}

	return tui.requestRender.bind(tui);
}

export function buildRememberClearedEditorFactory(
	previousFactory: SessionEditorComponentFactory | undefined,
	options: BuildRememberClearedEditorOptions = {},
): SessionEditorComponentFactory {
	return buildRememberClearedEditorFactoryImpl(previousFactory, options);
}

export function enhanceEditorWithRememberCleared<TEditor extends RememberClearedEditor>(
	editor: TEditor,
	keybindings: Pick<KeybindingsManager, "matches">,
	options: EnhanceRememberClearedOptions = {},
): TEditor {
	return enhanceEditorWithRememberClearedImpl(editor, keybindings, options);
}

export function rememberAndClearInput(
	editor: RememberClearedEditor,
	source: PromptHistorySource = "clear",
	requestRender?: () => void,
): string | undefined {
	return rememberAndClearInputImpl(editor, source, requestRender);
}
