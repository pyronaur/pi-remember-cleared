import { CustomEditor, type KeybindingsManager } from "@mariozechner/pi-coding-agent";
import type { EditorTheme, TUI } from "@mariozechner/pi-tui";
import type { SessionEditorComponentFactory } from "./session-editor-component.js";

type RememberClearedEditor = {
	handleInput: (data: string) => void;
	getText: () => string;
	addToHistory: (text: string) => void;
	setText: (text: string) => void;
	actionHandlers: Map<string, () => void>;
};

const ENHANCED = Symbol("remember-cleared-enhanced");

type EnhancedEditor<TEditor extends RememberClearedEditor> = TEditor & {
	[ENHANCED]?: boolean;
};

function rememberClearedInput(editor: RememberClearedEditor): void {
	const text = editor.getText();
	if (!text.trim()) {
		return;
	}

	editor.addToHistory(text);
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

function getRequestRender(editor: unknown): (() => void) | undefined {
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

function createRememberClearedEditor(
	tui: TUI,
	theme: EditorTheme,
	keybindings: KeybindingsManager,
): CustomEditor {
	return enhanceEditorWithRememberCleared(new CustomEditor(tui, theme, keybindings), keybindings);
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
): SessionEditorComponentFactory {
	return (tui: TUI, theme: EditorTheme, keybindings: KeybindingsManager) => {
		const editor = previousFactory?.(tui, theme, keybindings);
		if (isRememberClearedEditor(editor)) {
			return enhanceEditorWithRememberCleared(editor, keybindings);
		}
		if (editor) {
			return editor;
		}

		return createRememberClearedEditor(tui, theme, keybindings);
	};
}

export function enhanceEditorWithRememberCleared<TEditor extends RememberClearedEditor>(
	editor: TEditor,
	keybindings: Pick<KeybindingsManager, "matches">,
): TEditor {
	const enhancedEditor: EnhancedEditor<TEditor> = editor;
	if (enhancedEditor[ENHANCED]) {
		return editor;
	}

	enhancedEditor[ENHANCED] = true;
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
