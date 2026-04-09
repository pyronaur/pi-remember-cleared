import assert from "node:assert/strict";
import test from "node:test";
import { registerPiFzfpCompatibility } from "../src/pi-fzfp-compat.ts";
import {
	buildRememberClearedEditorFactory,
	enhanceEditorWithRememberCleared,
} from "../src/remember-cleared-editor.ts";
import { composeRememberedSessionEditorComponent } from "../src/session-editor-component.ts";

const SHARED_STORE_KEY = Symbol.for("@siddr/pi-shared-qna/session-editor-component/store");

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

function createFakeEventBus() {
	const handlers = new Map();

	return {
		on(channel, handler) {
			const channelHandlers = handlers.get(channel) ?? [];
			channelHandlers.push(handler);
			handlers.set(channel, channelHandlers);
			return () => {
				const current = handlers.get(channel) ?? [];
				handlers.set(channel, current.filter((item) => item !== handler));
			};
		},
		emit(channel, data) {
			for (const handler of handlers.get(channel) ?? []) {
				handler(data);
			}
		},
	};
}

function createFakePi() {
	return {
		events: createFakeEventBus(),
	};
}

function clearSharedStore() {
	delete globalThis[SHARED_STORE_KEY];
}

function rememberSharedFactory(ctx, factory) {
	const globalState = globalThis;
	if (!globalState[SHARED_STORE_KEY]) {
		globalState[SHARED_STORE_KEY] = {
			rememberedSessionEditorComponents: new Map(),
		};
	}

	const sessionFile = ctx.sessionManager?.getSessionFile?.();
	const key = sessionFile ? `session:${sessionFile}` : `cwd:${ctx.cwd ?? process.cwd()}`;
	globalState[SHARED_STORE_KEY].rememberedSessionEditorComponents.set(key, factory);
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

void test("remembered editor composition sees factories from the shared qna store", () => {
	clearSharedStore();

	let installedFactory;
	const previousFactory = () => new FakeEditor();
	const ctx = {
		cwd: "/tmp/pi-remember-cleared-test-shared",
		sessionManager: {
			getSessionFile: () => "/tmp/pi-remember-cleared-test-shared/session.jsonl",
		},
		ui: {
			setEditorComponent: (factory) => {
				installedFactory = factory;
			},
		},
	};

	rememberSharedFactory(ctx, previousFactory);
	composeRememberedSessionEditorComponent(ctx, (rememberedFactory) => {
		assert.equal(rememberedFactory, previousFactory);
		return previousFactory;
	});

	assert.equal(installedFactory, previousFactory);
	clearSharedStore();
});

void test("pi-fzfp handshake keeps remember-cleared as editor owner and wraps autocomplete", () => {
	const pi = createFakePi();
	let capturedWrapAutocomplete;
	registerPiFzfpCompatibility(pi, (nextWrapAutocomplete) => {
		capturedWrapAutocomplete = nextWrapAutocomplete;
	});

	let acked = false;
	pi.events.emit("pi-fzfp:check-editor", () => {
		acked = true;
	});

	const providerWrapper = (provider) => ({ wrappedFrom: provider });
	pi.events.emit("pi-fzfp:provider", providerWrapper);

	assert.equal(acked, true);
	assert.equal(capturedWrapAutocomplete, providerWrapper);

	const installedFactory = buildRememberClearedEditorFactory(undefined, capturedWrapAutocomplete);

	const editor = installedFactory(
		{ requestRender() {} },
		{ borderColor: (text) => text, selectList: {} },
		{ matches: () => false },
	);
	const provider = { complete: () => [] };
	editor.setAutocompleteProvider(provider);

	assert.deepEqual(editor.autocompleteProvider, { wrappedFrom: provider });
});
