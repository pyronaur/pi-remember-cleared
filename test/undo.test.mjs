import assert from "node:assert/strict";
import test from "node:test";

import { registerUndo } from "../src/undo.ts";
import { createFakePi, createUserEntry } from "./support.mjs";

void test("leader u runs undo through the command path", () => {
	const pi = createFakePi();
	const added = [];

	registerUndo(pi);
	pi.events.emit("pi-leader", {
		add: (key, label, run) => {
			added.push({ key, label, run });
		},
	});

	const submissions = [];
	added[0].run({
		submitCommand: (command) => {
			submissions.push(command);
			return true;
		},
	});

	assert.deepEqual(added.map((entry) => ({ key: entry.key, label: entry.label })), [
		{ key: "u", label: "undo" },
	]);
	assert.deepEqual(submissions, ["undo"]);
});

void test("/undo navigates to the previous user prompt without summarizing", async () => {
	const pi = createFakePi();
	const navigations = [];
	registerUndo(pi);

	await pi.commands.get("undo").handler("", {
		waitForIdle: async () => {},
		navigateTree: async (entryId, options) => {
			navigations.push({ entryId, options });
			return { cancelled: false };
		},
		sessionManager: {
			getBranch: () => [
				createUserEntry("first prompt"),
				createUserEntry("last prompt"),
			],
		},
		ui: {
			notify() {},
		},
	});

	assert.deepEqual(navigations, [{
		entryId: "user:last prompt",
		options: { summarize: false },
	}]);
});
