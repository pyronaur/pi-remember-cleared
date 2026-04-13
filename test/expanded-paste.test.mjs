import assert from "node:assert/strict";
import test from "node:test";

import { registerPromptCutShortcut } from "../src/cut-shortcut.ts";
import { enhanceEditorWithRememberCleared } from "../src/remember-cleared-editor.ts";
import { createFakePi } from "./support.mjs";

class ExpandedPasteEditor {
	text = "";
	expandedText;
	history = [];
	actionHandlers = new Map();

	handleInput() {}

	getText() {
		return this.text;
	}

	getExpandedText() {
		return this.expandedText ?? this.text;
	}

	addToHistory(text) {
		const trimmed = text.trim();
		if (!trimmed) {
			return;
		}

		this.history.unshift(trimmed);
	}

	setText(text) {
		this.text = text;
		this.expandedText = undefined;
	}
}

void test("clear remembers expanded text when editor contains a large-paste marker", () => {
	const editor = new ExpandedPasteEditor();
	editor.text = "[paste #1 +35 lines]";
	editor.expandedText = "alpha\nbeta\ngamma";
	const remembered = [];
	editor.actionHandlers.set("app.clear", () => {
		editor.setText("");
	});

	enhanceEditorWithRememberCleared(editor, {
		matches: (data, action) => data === "ctrl+c" && action === "app.clear",
	}, {
		onRemember: (text, source) => {
			remembered.push({ text, source });
		},
	});

	editor.handleInput("ctrl+c");

	assert.deepEqual(editor.history, ["alpha\nbeta\ngamma"]);
	assert.deepEqual(remembered, [{ text: "alpha\nbeta\ngamma", source: "clear" }]);
});

void test("ctrl+x copies expanded text when editor contains a large-paste marker", async () => {
	const pi = createFakePi();
	const editor = new ExpandedPasteEditor();
	editor.text = "[paste #1 +35 lines]";
	editor.expandedText = "alpha\nbeta\ngamma";
	editor.actionHandlers.set("app.clear", () => {
		editor.setText("");
	});
	const copies = [];

	enhanceEditorWithRememberCleared(editor, {
		matches: () => false,
	});

	registerPromptCutShortcut(pi, {
		cutKey: "ctrl+x",
		copyText: async (text) => {
			copies.push(text);
		},
		getEditor: () => editor,
	});

	await pi.shortcuts[0].handler({
		ui: {
			getEditorText: () => editor.text,
			notify: () => {},
			setEditorText: (text) => {
				editor.text = text;
			},
		},
	});

	assert.deepEqual(copies, ["alpha\nbeta\ngamma"]);
});
