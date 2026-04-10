import {
	type EventBus,
	type ExtensionUIContext,
	getAgentDir,
	SettingsManager,
	type Theme,
} from "@mariozechner/pi-coding-agent";
import type { TUI } from "@mariozechner/pi-tui";

import {
	clearInput,
	getRequestRender,
	type RememberClearedEditor,
	rememberClearedInput,
} from "./remember-cleared-editor.ts";

type LeaderKeySetting = string;
type PromptLeaderKeys = {
	copy?: LeaderKeySetting;
	cut?: LeaderKeySetting;
};
type PromptLeaderContext = Pick<ExtensionUIContext, "getEditorText" | "notify" | "setEditorText">;
type PromptLeaderDeps = {
	copyText: (text: string) => Promise<void>;
	getCwd: () => string | undefined;
	getEditor: () => RememberClearedEditor | undefined;
	getUi: () => PromptLeaderContext | undefined;
};
type PiInputErgonomicsSettings = {
	leaderKeys?: PromptLeaderKeys;
};
type PiLeaderAdd = (
	key: string,
	label: string | ((tui: TUI, theme: Theme) => string),
	run: () => void | Promise<void>,
) => void;
type PiLeaderOpenEvent = {
	add: PiLeaderAdd;
};
type ResolvedLeaderKey = string | null | undefined;

const DEFAULT_PROMPT_LEADER_KEYS: Required<Record<keyof PromptLeaderKeys, string>> = {
	copy: "c",
	cut: "x",
};

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

function isPiLeaderOpenEvent(event: unknown): event is PiLeaderOpenEvent {
	if (!isRecord(event)) {
		return false;
	}

	return typeof event.add === "function";
}

function isLeaderKeySetting(value: unknown): value is LeaderKeySetting {
	return value === "none" || typeof value === "string";
}

function normalizeLeaderKey(key: string): string | undefined {
	if (key.length !== 1) {
		return undefined;
	}

	const normalized = key.toLowerCase();
	if (normalized < " " || normalized > "~") {
		return undefined;
	}

	return normalized;
}

function normalizeLeaderKeySetting(value: LeaderKeySetting | undefined): ResolvedLeaderKey {
	if (value === undefined) {
		return undefined;
	}

	if (value === "none") {
		return null;
	}

	return normalizeLeaderKey(value);
}

function readPiInputErgonomicsSettings(value: unknown): PiInputErgonomicsSettings | undefined {
	if (!isRecord(value)) {
		return undefined;
	}

	const raw = value["pi-input-ergonomics"];
	if (!isRecord(raw)) {
		return undefined;
	}

	const leaderKeys = raw.leaderKeys;
	if (!isRecord(leaderKeys)) {
		return {};
	}

	const next: PromptLeaderKeys = {};
	if (isLeaderKeySetting(leaderKeys.copy)) {
		next.copy = leaderKeys.copy;
	}
	if (isLeaderKeySetting(leaderKeys.cut)) {
		next.cut = leaderKeys.cut;
	}

	return { leaderKeys: next };
}

function mergePiInputErgonomicsSettings(cwd: string): PiInputErgonomicsSettings | undefined {
	const settings = SettingsManager.create(cwd, getAgentDir());
	const global = readPiInputErgonomicsSettings(settings.getGlobalSettings());
	const project = readPiInputErgonomicsSettings(settings.getProjectSettings());

	if (!global && !project) {
		return undefined;
	}

	return {
		leaderKeys: {
			...global?.leaderKeys,
			...project?.leaderKeys,
		},
	};
}

function resolveLeaderKey(value: ResolvedLeaderKey, fallback: string): string | undefined {
	if (value === null) {
		return undefined;
	}

	return value ?? fallback;
}

function getPromptLeaderKeys(
	cwd: string | undefined,
): Record<keyof PromptLeaderKeys, string | undefined> {
	const settings = cwd ? mergePiInputErgonomicsSettings(cwd) : undefined;
	return {
		copy: resolveLeaderKey(
			normalizeLeaderKeySetting(settings?.leaderKeys?.copy),
			DEFAULT_PROMPT_LEADER_KEYS.copy,
		),
		cut: resolveLeaderKey(
			normalizeLeaderKeySetting(settings?.leaderKeys?.cut),
			DEFAULT_PROMPT_LEADER_KEYS.cut,
		),
	};
}

function getPromptText(ui: PromptLeaderContext, editor?: RememberClearedEditor): string {
	return editor?.getText() ?? ui.getEditorText();
}

async function copyPrompt(deps: PromptLeaderDeps): Promise<boolean> {
	const ui = deps.getUi();
	if (!ui) {
		return false;
	}

	try {
		await deps.copyText(getPromptText(ui, deps.getEditor()));
		ui.notify("prompt copied", "info");
		return true;
	} catch (error) {
		ui.notify(`copy failed: ${String(error)}`, "error");
		return false;
	}
}

async function cutPrompt(deps: PromptLeaderDeps): Promise<void> {
	const ui = deps.getUi();
	if (!ui) {
		return;
	}

	const editor = deps.getEditor();
	try {
		await deps.copyText(getPromptText(ui, editor));
		if (editor) {
			rememberClearedInput(editor);
			clearInput(editor, getRequestRender(editor));
			ui.notify("prompt copied and cleared", "info");
			return;
		}

		ui.setEditorText("");
		ui.notify("prompt copied and cleared", "info");
	} catch (error) {
		ui.notify(`copy failed: ${String(error)}`, "error");
	}
}

export function registerPromptLeaderActions(
	pi: { events: Pick<EventBus, "on"> },
	deps: PromptLeaderDeps,
): () => void {
	return pi.events.on("pi-leader", (event) => {
		if (!isPiLeaderOpenEvent(event)) {
			return;
		}

		const keys = getPromptLeaderKeys(deps.getCwd());
		if (keys.copy) {
			event.add(keys.copy, "copy prompt", async () => {
				await copyPrompt(deps);
			});
		}
		if (keys.cut) {
			event.add(keys.cut, "copy prompt and clear", async () => {
				await cutPrompt(deps);
			});
		}
	});
}
