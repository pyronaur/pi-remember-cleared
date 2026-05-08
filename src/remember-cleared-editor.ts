import { CustomEditor, type KeybindingsManager } from "@earendil-works/pi-coding-agent";
import {
	type AutocompleteProvider,
	type EditorTheme,
	type KeyId,
	matchesKey,
	type TUI,
} from "@earendil-works/pi-tui";
import type { WrapAutocomplete } from "./pi-fzfp-compat.ts";
import type { PromptHistorySource, PromptRecallEntry } from "./prompt-history.ts";
import type { SessionEditorComponentFactory } from "./session-editor-component.ts";

export type RememberClearedEditor = {
	handleInput: (data: string) => void;
	getText: () => string;
	getExpandedText?: () => string;
	addToHistory: (text: string) => void;
	setText: (text: string) => void;
	actionHandlers: Map<string, () => void>;
};

type AutocompleteCapableEditor = RememberClearedEditor & {
	setAutocompleteProvider: (provider: AutocompleteProvider) => void;
};

type RememberClearedBehaviorOptions = {
	historyPrevKey?: KeyId | undefined;
	historyNextKey?: KeyId | undefined;
	wrapAutocomplete?: WrapAutocomplete | undefined;
	onRemember?: ((text: string, source: PromptHistorySource) => void) | undefined;
	bootstrapHistory?: PromptRecallEntry[] | undefined;
	suppressSubmittedReplay?: boolean | undefined;
};

type RememberClearedEditorOptions = RememberClearedBehaviorOptions & {
	keybindings: KeybindingsManager;
};

type BuildRememberClearedEditorOptions = RememberClearedBehaviorOptions & {
	onEnhance?: ((editor: RememberClearedEditor) => void) | undefined;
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

type HistoryNavigableEditor = RememberClearedEditor & {
	navigateHistory: (direction: -1 | 1) => void;
};

type EnhanceRememberClearedOptions = RememberClearedBehaviorOptions;

function buildEnhanceOptions(
	options: RememberClearedBehaviorOptions,
): EnhanceRememberClearedOptions {
	return {
		historyPrevKey: options.historyPrevKey,
		historyNextKey: options.historyNextKey,
		wrapAutocomplete: options.wrapAutocomplete,
		onRemember: options.onRemember,
		bootstrapHistory: options.bootstrapHistory,
		suppressSubmittedReplay: options.suppressSubmittedReplay,
	};
}

function createRememberClearedEditor(
	tui: TUI,
	theme: EditorTheme,
	options: RememberClearedEditorOptions,
): CustomEditor {
	return enhanceEditorWithRememberCleared(
		new CustomEditor(tui, theme, options.keybindings),
		options.keybindings,
		buildEnhanceOptions(options),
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

function isHistoryNavigableEditor(editor: RememberClearedEditor): editor is HistoryNavigableEditor {
	if (!("navigateHistory" in editor)) {
		return false;
	}

	return typeof editor.navigateHistory === "function";
}

function navigatePromptHistory(
	editor: RememberClearedEditor,
	direction: -1 | 1,
): boolean {
	if (!isHistoryNavigableEditor(editor)) {
		return false;
	}

	editor.navigateHistory(direction);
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
	suppressSubmittedReplay = false,
): void {
	if (!history?.length) {
		return;
	}

	if (!isHistoryCapableEditor(editor)) {
		return;
	}

	setHistory(editor, history.map((entry) => entry.text).slice().reverse());

	const replayedSubmitted = history
		.filter((entry) => entry.kind === "submitted")
		.map((entry) => entry.text);
	if (!suppressSubmittedReplay || replayedSubmitted.length === 0) {
		return;
	}

	const baseAddToHistory = editor.addToHistory.bind(editor);
	let index = 0;
	editor.addToHistory = (text: string) => {
		const current = replayedSubmitted[index];
		if (current === text.trim()) {
			index += 1;
			if (index >= replayedSubmitted.length) {
				editor.addToHistory = baseAddToHistory;
			}
			return;
		}

		editor.addToHistory = baseAddToHistory;
		baseAddToHistory(text);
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
				buildEnhanceOptions(options),
			);
			options.onEnhance?.(enhancedEditor);
			return enhancedEditor;
		}
		if (editor) {
			return editor;
		}

		const createdEditor = createRememberClearedEditor(tui, theme, {
			keybindings,
			...buildEnhanceOptions(options),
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
	bootstrapHistory(editor, options.bootstrapHistory, options.suppressSubmittedReplay);
	const baseHandleInput = editor.handleInput.bind(editor);
	const requestRender = getRequestRender(editor);
	editor.handleInput = (data: string) => {
		if (options.historyPrevKey && matchesKey(data, options.historyPrevKey)) {
			if (navigatePromptHistory(editor, -1)) {
				return;
			}
		}

		if (options.historyNextKey && matchesKey(data, options.historyNextKey)) {
			if (navigatePromptHistory(editor, 1)) {
				return;
			}
		}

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
	const text = getEditorPromptText(editor).trim();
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

export function getEditorPromptText(editor: RememberClearedEditor): string {
	return editor.getExpandedText?.() ?? editor.getText();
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
