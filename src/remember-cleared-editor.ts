import { CustomEditor, type KeybindingsManager } from "@mariozechner/pi-coding-agent";
import type { AutocompleteProvider, EditorTheme, TUI } from "@mariozechner/pi-tui";
import type { WrapAutocomplete } from "./pi-fzfp-compat.ts";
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
	wrapAutocomplete: WrapAutocomplete | undefined;
};

type BuildRememberClearedEditorOptions = {
	wrapAutocomplete?: WrapAutocomplete | undefined;
	onEnhance?: ((editor: RememberClearedEditor) => void) | undefined;
};

const ENHANCED = Symbol("remember-cleared-enhanced");

type EnhancedEditor<TEditor extends RememberClearedEditor> = TEditor & {
	[ENHANCED]?: boolean;
};

function createRememberClearedEditor(
	tui: TUI,
	theme: EditorTheme,
	options: RememberClearedEditorOptions,
): CustomEditor {
	return enhanceEditorWithRememberCleared(
		new CustomEditor(tui, theme, options.keybindings),
		options.keybindings,
		options.wrapAutocomplete,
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

export function buildRememberClearedEditorFactory(
	previousFactory: SessionEditorComponentFactory | undefined,
	options: BuildRememberClearedEditorOptions = {},
): SessionEditorComponentFactory {
	return (tui: TUI, theme: EditorTheme, keybindings: KeybindingsManager) => {
		const editor = previousFactory?.(tui, theme, keybindings);
		if (isRememberClearedEditor(editor)) {
			const enhancedEditor = enhanceEditorWithRememberCleared(
				editor,
				keybindings,
				options.wrapAutocomplete,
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
		});
		if (isRememberClearedEditor(createdEditor)) {
			options.onEnhance?.(createdEditor);
		}
		return createdEditor;
	};
}

export function enhanceEditorWithRememberCleared<TEditor extends RememberClearedEditor>(
	editor: TEditor,
	keybindings: Pick<KeybindingsManager, "matches">,
	wrapAutocomplete?: WrapAutocomplete,
): TEditor {
	const enhancedEditor: EnhancedEditor<TEditor> = editor;
	if (enhancedEditor[ENHANCED]) {
		return editor;
	}

	enhancedEditor[ENHANCED] = true;
	wrapEditorAutocomplete(editor, wrapAutocomplete);
	const baseHandleInput = editor.handleInput.bind(editor);
	const requestRender = getRequestRender(editor);
	editor.handleInput = (data: string) => {
		if (!keybindings.matches(data, "app.clear")) {
			baseHandleInput(data);
			return;
		}

		rememberClearedInput(editor);
		clearInput(editor, requestRender);
	};

	return editor;
}

export function rememberClearedInput(editor: RememberClearedEditor): void {
	const text = editor.getText();
	if (!text.trim()) {
		return;
	}

	editor.addToHistory(text);
}

export function clearInput(editor: RememberClearedEditor, requestRender?: () => void): void {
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
