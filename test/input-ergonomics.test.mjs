import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { registerPromptCutShortcut } from "../src/cut-shortcut.ts";
import { registerPiFzfpCompatibility } from "../src/pi-fzfp-compat.ts";
import {
	buildPromptRecallEntries,
	PROMPT_HISTORY_ENTRY_TYPE,
} from "../src/prompt-history.ts";
import {
	buildRememberClearedEditorFactory,
	enhanceEditorWithRememberCleared,
} from "../src/remember-cleared-editor.ts";
import { composeRememberedSessionEditorComponent } from "../src/session-editor-component.ts";
import { loadPiInputErgonomicsSettings } from "../src/settings.ts";

const SHARED_STORE_KEY = Symbol.for("@siddr/pi-shared-qna/session-editor-component/store");

class FakeEditor {
	text = "";
	history = [];
	historyIndex = -1;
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
		const trimmed = text.trim();
		if (!trimmed) {
			return;
		}
		if (this.history[0] === trimmed) {
			return;
		}
		this.history.unshift(trimmed);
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

function restoreAgentDir(previousAgentDir) {
	if (previousAgentDir === undefined) {
		delete process.env.PI_CODING_AGENT_DIR;
		return;
	}

	process.env.PI_CODING_AGENT_DIR = previousAgentDir;
}

function setupSettingsFiles(options = {}) {
	const root = mkdtempSync(join(tmpdir(), "pi-input-ergonomics-"));
	const agentDir = join(root, "agent");
	const cwd = join(root, "project");
	mkdirSync(agentDir, { recursive: true });
	mkdirSync(join(cwd, ".pi"), { recursive: true });
	if (options.globalSettings) {
		writeFileSync(join(agentDir, "settings.json"), JSON.stringify(options.globalSettings));
	}
	if (options.projectSettings) {
		writeFileSync(join(cwd, ".pi", "settings.json"), JSON.stringify(options.projectSettings));
	}
	const previousAgentDir = process.env.PI_CODING_AGENT_DIR;
	process.env.PI_CODING_AGENT_DIR = agentDir;
	return {
		cwd,
		cleanup: () => {
			restoreAgentDir(previousAgentDir);
			rmSync(root, { recursive: true, force: true });
		},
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

function createFakePi() {
	const shortcuts = [];
	return {
		events: createFakeEventBus(),
		shortcuts,
		registerShortcut(key, options) {
			shortcuts.push({ key, ...options });
		},
	};
}

function createPromptHistoryEntry(text, source = "clear") {
	return {
		type: "custom",
		customType: PROMPT_HISTORY_ENTRY_TYPE,
		data: { text, source },
	};
}

function createUserEntry(text) {
	return {
		type: "message",
		message: {
			role: "user",
			content: text,
		},
	};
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

void test("clear can persist remembered input through the same path", () => {
	const editor = new FakeEditor();
	editor.text = "draft prompt";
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

	assert.deepEqual(editor.history, ["draft prompt"]);
	assert.deepEqual(remembered, [{ text: "draft prompt", source: "clear" }]);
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

void test("startup bootstrap injects remembered draft history without reordering submitted prompts", () => {
	const editor = new FakeEditor();
	const factory = buildRememberClearedEditorFactory(() => editor, {
		bootstrapHistory: [
			{ kind: "submitted", text: "A" },
			{ kind: "clear", text: "C" },
			{ kind: "submitted", text: "D" },
			{ kind: "cut", text: "E" },
		],
		suppressSubmittedReplay: true,
	});

	factory({}, {}, { matches: () => false });
	editor.addToHistory("A");
	editor.addToHistory("D");

	assert.deepEqual(editor.history, ["E", "D", "C", "A"]);
	assert.equal(editor.historyIndex, -1);
});

void test("startup bootstrap seeds history immediately when only drafts were remembered", () => {
	const editor = new FakeEditor();
	const factory = buildRememberClearedEditorFactory(() => editor, {
		bootstrapHistory: [
			{ kind: "clear", text: "draft one" },
			{ kind: "cut", text: "draft two" },
		],
	});

	factory({}, {}, { matches: () => false });

	assert.deepEqual(editor.history, ["draft two", "draft one"]);
	assert.equal(editor.historyIndex, -1);
});

void test("reload bootstrap seeds submitted history even when Pi does not replay populateHistory", () => {
	const editor = new FakeEditor();
	const factory = buildRememberClearedEditorFactory(() => editor, {
		bootstrapHistory: [
			{ kind: "submitted", text: "first prompt" },
			{ kind: "submitted", text: "second prompt" },
		],
	});

	factory({}, {}, { matches: () => false });

	assert.deepEqual(editor.history, ["second prompt", "first prompt"]);
	assert.equal(editor.historyIndex, -1);
});

void test("remembered editor composition keeps the previous factory available to later extensions", () => {
	let installedFactory;
	const ctx = {
		cwd: "/tmp/pi-input-ergonomics-test",
		sessionManager: {
			getSessionFile: () => "/tmp/pi-input-ergonomics-test/session.jsonl",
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
		cwd: "/tmp/pi-input-ergonomics-test-shared",
		sessionManager: {
			getSessionFile: () => "/tmp/pi-input-ergonomics-test-shared/session.jsonl",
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

	const installedFactory = buildRememberClearedEditorFactory(undefined, {
		wrapAutocomplete: capturedWrapAutocomplete,
	});

	const editor = installedFactory(
		{ requestRender() {} },
		{ borderColor: (text) => text, selectList: {} },
		{ matches: () => false },
	);
	const provider = { complete: () => [] };
	editor.setAutocompleteProvider(provider);

	assert.deepEqual(editor.autocompleteProvider, { wrappedFrom: provider });
});

void test("ctrl+x copies, clears, remembers, and persists through one shortcut surface", async () => {
	const pi = createFakePi();
	const editor = new FakeEditor();
	editor.text = "draft prompt";
	editor.actionHandlers.set("app.clear", () => {
		editor.setText("");
	});
	const copies = [];
	const entries = [];
	const notifications = [];
	enhanceEditorWithRememberCleared(editor, {
		matches: () => false,
	}, {
		onRemember: (text, source) => {
			entries.push({
				customType: PROMPT_HISTORY_ENTRY_TYPE,
				data: { text, source },
			});
		},
	});

	registerPromptCutShortcut(pi, {
		cutKey: "ctrl+x",
		copyText: async (text) => {
			copies.push(text);
		},
		getEditor: () => editor,
	});

	assert.deepEqual(pi.shortcuts.map((shortcut) => shortcut.key), ["ctrl+x"]);

	await pi.shortcuts[0].handler({
		ui: {
			getEditorText: () => editor.text,
			notify: (message, level) => {
				notifications.push({ message, level });
			},
			setEditorText: (text) => {
				editor.text = text;
			},
		},
	});

	assert.deepEqual(copies, ["draft prompt"]);
	assert.deepEqual(editor.history, ["draft prompt"]);
	assert.equal(editor.text, "");
	assert.deepEqual(entries, [{
		customType: PROMPT_HISTORY_ENTRY_TYPE,
		data: { text: "draft prompt", source: "cut" },
	}]);
	assert.deepEqual(notifications.at(-1), {
		message: "prompt copied and cleared",
		level: "info",
	});
});

void test("cut shortcut can be disabled with settings", (t) => {
	const settings = setupSettingsFiles({
		globalSettings: {
			"pi-input-ergonomics": {
				cutKey: "ctrl+x",
			},
		},
		projectSettings: {
			"pi-input-ergonomics": {
				cutKey: "none",
				inputSaveInSession: false,
			},
		},
	});
	t.after(settings.cleanup);

	assert.deepEqual(loadPiInputErgonomicsSettings(settings.cwd), {
		cutKey: undefined,
		inputSaveInSession: false,
	});

	const pi = createFakePi();
	registerPromptCutShortcut(pi, {
		cutKey: loadPiInputErgonomicsSettings(settings.cwd).cutKey,
		copyText: async () => {},
		getEditor: () => undefined,
	});

	assert.deepEqual(pi.shortcuts, []);
});

void test("session recall reconstruction keeps true chronology and append-only draft edits", () => {
	const recall = buildPromptRecallEntries([
		createUserEntry("A"),
		createUserEntry("B"),
		createPromptHistoryEntry("C", "clear"),
		createUserEntry("D"),
		createPromptHistoryEntry("BX", "clear"),
		createPromptHistoryEntry("BXY", "cut"),
	]);

	assert.deepEqual(recall, [
		{ kind: "submitted", text: "A" },
		{ kind: "submitted", text: "B" },
		{ kind: "clear", text: "C" },
		{ kind: "submitted", text: "D" },
		{ kind: "clear", text: "BX" },
		{ kind: "cut", text: "BXY" },
	]);
});

void test("session recall reconstruction ignores empty entries and adjacent duplicates", () => {
	const recall = buildPromptRecallEntries([
		createUserEntry("A"),
		createUserEntry("A"),
		createPromptHistoryEntry("   ", "clear"),
		createPromptHistoryEntry("B", "clear"),
		createPromptHistoryEntry("B", "cut"),
	]);

	assert.deepEqual(recall, [
		{ kind: "submitted", text: "A" },
		{ kind: "clear", text: "B" },
	]);
});
