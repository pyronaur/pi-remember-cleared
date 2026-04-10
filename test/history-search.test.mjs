import assert from "node:assert/strict";
import test from "node:test";

import {
	openPromptHistorySearch,
	registerPromptHistorySearchLeader,
} from "../src/history-search.ts";
import { createFakePi, createUserEntry } from "./support.mjs";

function createFakeTheme() {
	return {
		fg(_color, text) {
			return text;
		},
		bg(_color, text) {
			return text;
		},
		bold(text) {
			return text;
		},
	};
}

function createFakeKeybindings() {
	return {
		matches(data, action) {
			if (action === "tui.select.up") {
				return data === "\u001b[A";
			}
			if (action === "tui.select.down") {
				return data === "\u001b[B";
			}

			return false;
		},
	};
}

async function runOverlay(factory, script) {
	let done;
	const result = new Promise((resolve) => {
		done = resolve;
	});
	const component = await factory(
		{ requestRender() {} },
		createFakeTheme(),
		createFakeKeybindings(),
		done,
	);
	await script(component);
	return await result;
}

async function renderOverlay(factory, width = 100) {
	let done;
	const result = new Promise((resolve) => {
		done = resolve;
	});
	const component = await factory(
		{ requestRender() {} },
		createFakeTheme(),
		createFakeKeybindings(),
		done,
	);
	const lines = component.render(width);
	done(undefined);
	await result;
	return lines;
}

async function renderOverlayAfterInput(factory, input, width = 100) {
	let done;
	const result = new Promise((resolve) => {
		done = resolve;
	});
	const component = await factory(
		{ requestRender() {} },
		createFakeTheme(),
		createFakeKeybindings(),
		done,
	);
	component.handleInput(input);
	const lines = component.render(width);
	done(undefined);
	await result;
	return lines;
}

void test("history search enter replaces the prompt after confirmation", async () => {
	let editorText = "draft prompt";
	const confirmCalls = [];
	const notifications = [];

	await openPromptHistorySearch({
		ui: {
			custom: async (factory) =>
				await runOverlay(factory, async (component) => {
					component.handleInput("\r");
				}),
			confirm: async (title, message) => {
				confirmCalls.push({ title, message });
				return true;
			},
			getEditorText: () => editorText,
			notify: (message, level) => {
				notifications.push({ message, level });
			},
			setEditorText: (text) => {
				editorText = text;
			},
		},
		sessionManager: {
			getEntries: () => [createUserEntry("older prompt"), createUserEntry("newest prompt")],
		},
	}, {
		copyText: async () => {},
	});

	assert.equal(editorText, "newest prompt");
	assert.deepEqual(confirmCalls, [{
		title: "Replace current prompt?",
		message: "History search will replace the current prompt text.",
	}]);
	assert.deepEqual(notifications.at(-1), {
		message: "prompt restored from history",
		level: "info",
	});
});

void test("history search shift+enter appends the selected prompt", async () => {
	let editorText = "draft prompt";

	await openPromptHistorySearch({
		ui: {
			custom: async (factory) =>
				await runOverlay(factory, async (component) => {
					component.handleInput("\u001b[13;2u");
				}),
			confirm: async () => true,
			getEditorText: () => editorText,
			notify() {},
			setEditorText: (text) => {
				editorText = text;
			},
		},
		sessionManager: {
			getEntries: () => [createUserEntry("history snippet")],
		},
	}, {
		copyText: async () => {},
	});

	assert.equal(editorText, "draft prompt\n\nhistory snippet");
});

void test("history search copies the selected prompt without closing immediately", async () => {
	let editorText = "draft prompt";
	const copies = [];
	const notifications = [];

	await openPromptHistorySearch({
		ui: {
			custom: async (factory) =>
				await runOverlay(factory, async (component) => {
					component.handleInput("c");
					await Promise.resolve();
					component.handleInput("\x1b");
				}),
			confirm: async () => true,
			getEditorText: () => editorText,
			notify: (message, level) => {
				notifications.push({ message, level });
			},
			setEditorText: (text) => {
				editorText = text;
			},
		},
		sessionManager: {
			getEntries: () => [createUserEntry("copy me")],
		},
	}, {
		copyText: async (text) => {
			copies.push(text);
		},
	});

	assert.deepEqual(copies, ["copy me"]);
	assert.equal(editorText, "draft prompt");
	assert.deepEqual(notifications.at(-1), {
		message: "history item copied",
		level: "info",
	});
});

void test("history search render uses padded sections and plain preview text", async () => {
	let capturedFactory;

	await openPromptHistorySearch({
		ui: {
			custom: async (factory) => {
				capturedFactory = factory;
				return undefined;
			},
			confirm: async () => true,
			getEditorText: () => "",
			notify() {},
			setEditorText() {},
		},
		sessionManager: {
			getEntries: () => [createUserEntry("preview body only")],
		},
	}, {
		copyText: async () => {},
	});

	const lines = await renderOverlay(capturedFactory, 80);
	const text = lines.join("\n");
	const previewLine = lines.findIndex((line) => line.includes("Preview"));
	const previewText = previewLine >= 0 ? lines.slice(previewLine).join("\n") : text;

	assert.match(text, /│ {2}History Search/);
	assert.match(text, /│ Filter/);
	assert.match(text, /│> /);
	assert.match(text, /│ {2}Preview/);
	assert.match(previewText, /│ {2}preview body only/);
	assert.doesNotMatch(previewText, /\[sent\]|\[clear\]|\[cut\]/);
	assert.match(lines[previewLine + 1] ?? "", /^│\s*│$/);
	assert.match(lines[previewLine + 2] ?? "", /│ {2}preview body only/);
});

void test("history search keeps a fixed height across result counts", async () => {
	let capturedFactory;

	await openPromptHistorySearch({
		ui: {
			custom: async (factory) => {
				capturedFactory = factory;
				return undefined;
			},
			confirm: async () => true,
			getEditorText: () => "",
			notify() {},
			setEditorText() {},
		},
		sessionManager: {
			getEntries: () => [
				createUserEntry("first prompt"),
				createUserEntry("second prompt"),
				createUserEntry("third prompt"),
			],
		},
	}, {
		copyText: async () => {},
	});

	const initialLines = await renderOverlay(capturedFactory, 80);
	const emptyLines = await renderOverlayAfterInput(capturedFactory, "zzzzzz", 80);

	assert.equal(initialLines.length, emptyLines.length);
});

void test("history search preview shows how many lines were trimmed", async () => {
	let capturedFactory;
	const longPrompt = [
		"line 1",
		"line 2",
		"line 3",
		"line 4",
		"line 5",
		"line 6",
		"line 7",
	].join("\n");

	await openPromptHistorySearch({
		ui: {
			custom: async (factory) => {
				capturedFactory = factory;
				return undefined;
			},
			confirm: async () => true,
			getEditorText: () => "",
			notify() {},
			setEditorText() {},
		},
		sessionManager: {
			getEntries: () => [createUserEntry(longPrompt)],
		},
	}, {
		copyText: async () => {},
	});

	const lines = await renderOverlay(capturedFactory, 80);
	const previewLine = lines.findIndex((line) => line.includes("Preview"));
	const previewText = previewLine >= 0 ? lines.slice(previewLine).join("\n") : lines.join("\n");

	assert.match(previewText, /line 1/);
	assert.match(previewText, /line 5/);
	assert.doesNotMatch(previewText, /line 6/);
	assert.match(previewText, /\[\+2 lines trimmed\]/);
});

void test("leader up opens history search from pi-input-ergonomics", async () => {
	const pi = createFakePi();
	let editorText = "draft prompt";
	const added = [];
	registerPromptHistorySearchLeader(pi, {
		copyText: async () => {},
		getContext: () => ({
			ui: {
				custom: async (factory) =>
					await runOverlay(factory, async (component) => {
						component.handleInput("\r");
					}),
				confirm: async () => true,
				getEditorText: () => editorText,
				notify() {},
				setEditorText: (text) => {
					editorText = text;
				},
			},
			sessionManager: {
				getEntries: () => [createUserEntry("history item")],
			},
		}),
	});

	pi.events.emit("pi-leader", {
		add: (key, label, run) => {
			added.push({ key, label, run });
		},
	});

	assert.deepEqual(added.map((entry) => entry.key), ["up"]);
	await added[0].run();
	assert.equal(editorText, "history item");
});
