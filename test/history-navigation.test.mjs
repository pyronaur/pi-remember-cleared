import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { enhanceEditorWithRememberCleared } from "../src/remember-cleared-editor.ts";
import { loadPiInputErgonomicsSettings } from "../src/settings.ts";

class HistoryEditor {
	text = "";
	history = [];
	historyIndex = -1;
	actionHandlers = new Map();
	baseInputs = [];
	navigateCalls = [];

	handleInput = (data) => void this.baseInputs.push(data);

	getText() {
		return this.text;
	}

	addToHistory() {}

	setText(text) {
		this.text = text;
	}

	navigateHistory = (direction) => void this.navigateCalls.push(direction);
}

function restoreAgentDir(previousAgentDir) {
	if (previousAgentDir === undefined) {
		delete process.env.PI_CODING_AGENT_DIR;
		return;
	}

	process.env.PI_CODING_AGENT_DIR = previousAgentDir;
}

function setupSettingsFiles(options = {}) {
	const root = mkdtempSync(join(tmpdir(), "pi-input-ergonomics-history-nav-"));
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

void test("history navigation shortcuts navigate prompt history directly", () => {
	const editor = new HistoryEditor();

	enhanceEditorWithRememberCleared(editor, {
		matches: () => false,
	}, {
		historyPrevKey: "ctrl+up",
		historyNextKey: "ctrl+down",
	});

	editor.handleInput("\u001b[1;5A");
	editor.handleInput("\u001b[1;5B");

	assert.deepEqual(editor.navigateCalls, [-1, 1]);
	assert.deepEqual(editor.baseInputs, []);
});

void test("settings default prompt history navigation to ctrl+up and ctrl+down", (t) => {
	const settings = setupSettingsFiles();
	t.after(settings.cleanup);

	assert.deepEqual(loadPiInputErgonomicsSettings(settings.cwd), {
		cutKey: "ctrl+x",
		historyPrevKey: "ctrl+up",
		historyNextKey: "ctrl+down",
		inputSaveInSession: true,
	});
});

void test("settings can remap or disable prompt history navigation keys", (t) => {
	const settings = setupSettingsFiles({
		globalSettings: {
			"pi-input-ergonomics": {
				historyPrevKey: "alt+up",
				historyNextKey: "alt+down",
			},
		},
		projectSettings: {
			"pi-input-ergonomics": {
				historyPrevKey: "up",
				historyNextKey: "none",
			},
		},
	});
	t.after(settings.cleanup);

	assert.deepEqual(loadPiInputErgonomicsSettings(settings.cwd), {
		cutKey: "ctrl+x",
		historyPrevKey: "up",
		historyNextKey: undefined,
		inputSaveInSession: true,
	});
});
