import assert from "node:assert/strict";
import test from "node:test";
import {
	buildRememberClearedEditorFactory,
	enhanceEditorWithRememberCleared,
} from "../src/remember-cleared-editor.ts";
import { composeRememberedSessionEditorComponent } from "../src/session-editor-component.ts";

class FakeEditor {
	text = "";
	history = [];
	actionHandlers = new Map();
	baseInputs = [];
	renderCalls = 0;
	tui = {
		requestRender: () => {
			this.renderCalls += 1;
		},
	};

	handleInput(data) {
		this.baseInputs.push(data);
	}

	getText() {
		return this.text;
	}

	addToHistory(text) {
		this.history.push(text);
	}

	setText(text) {
		this.text = text;
	}

	render() {
		return [];
	}

	invalidate() {
		this.renderCalls += 1;
	}
}

void test("clear remembers non-empty input before invoking the clear action", () => {
	const editor = new FakeEditor();
	editor.text = "restore me";
	let clearCalls = 0;
	editor.actionHandlers.set("app.clear", () => {
		clearCalls += 1;
		editor.setText("");
	});

	enhanceEditorWithRememberCleared(editor, {
		matches: (data, action) => data === "ctrl+c" && action === "app.clear",
	});

	editor.handleInput("ctrl+c");

	assert.deepEqual(editor.history, ["restore me"]);
	assert.equal(clearCalls, 1);
	assert.equal(editor.text, "");
	assert.deepEqual(editor.baseInputs, []);
});

void test("factory composition preserves the previous editor instance", () => {
	const previousEditor = new FakeEditor();
	const previousFactory = () => previousEditor;
	const factory = buildRememberClearedEditorFactory(previousFactory);
	const keybindings = {
		matches: (data, action) => data === "ctrl+c" && action === "app.clear",
	};

	const editor = factory({}, {}, keybindings);

	assert.equal(editor, previousEditor);
});

void test("fallback clear requests a render when no clear action is registered", () => {
	const editor = new FakeEditor();
	editor.text = "restore me";

	enhanceEditorWithRememberCleared(editor, {
		matches: (data, action) => data === "ctrl+c" && action === "app.clear",
	});

	editor.handleInput("ctrl+c");

	assert.deepEqual(editor.history, ["restore me"]);
	assert.equal(editor.text, "");
	assert.equal(editor.renderCalls, 1);
});

void test("remembered editor composition keeps the previous factory available to later extensions", () => {
	let installedFactory;
	const ctx = {
		cwd: "/tmp/pi-remember-cleared-test",
		sessionManager: {
			getSessionFile: () => "/tmp/pi-remember-cleared-test/session.jsonl",
		},
		ui: {
			setEditorComponent: (factory) => {
				installedFactory = factory;
			},
		},
	};
	const previousFactory = () => new FakeEditor();

	composeRememberedSessionEditorComponent(ctx, () => previousFactory);
	composeRememberedSessionEditorComponent(ctx, (rememberedFactory) => {
		assert.equal(rememberedFactory, previousFactory);
		return previousFactory;
	});

	assert.equal(installedFactory, previousFactory);
});
