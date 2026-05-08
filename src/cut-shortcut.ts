import type {
	ExtensionAPI,
	ExtensionContext,
	ExtensionUIContext,
} from "@earendil-works/pi-coding-agent";
import type { KeyId } from "@earendil-works/pi-tui";

import {
	getEditorPromptText,
	getRequestRender,
	rememberAndClearInput,
	type RememberClearedEditor,
} from "./remember-cleared-editor.ts";

type PromptCutUI = Pick<ExtensionUIContext, "getEditorText" | "notify" | "setEditorText">;

type RegisterPromptCutShortcutDeps = {
	cutKey: KeyId | undefined;
	copyText: (text: string) => Promise<void>;
	getEditor: () => RememberClearedEditor | undefined;
};

function getPromptText(ui: PromptCutUI, editor?: RememberClearedEditor): string {
	return editor ? getEditorPromptText(editor) : ui.getEditorText();
}

export function registerPromptCutShortcut(
	pi: Pick<ExtensionAPI, "registerShortcut">,
	deps: RegisterPromptCutShortcutDeps,
): void {
	if (!deps.cutKey) {
		return;
	}

	pi.registerShortcut(deps.cutKey, {
		description: "Copy prompt and clear",
		handler: async (ctx: Pick<ExtensionContext, "ui">) => {
			const editor = deps.getEditor();
			const ui: PromptCutUI = ctx.ui;
			const text = getPromptText(ui, editor);

			try {
				await deps.copyText(text);
				if (editor) {
					rememberAndClearInput(editor, "cut", getRequestRender(editor));
					ui.notify("prompt copied and cleared", "info");
					return;
				}

				ui.setEditorText("");
				ui.notify("prompt copied and cleared", "info");
			} catch (error) {
				ui.notify(`copy failed: ${String(error)}`, "error");
			}
		},
	});
}
