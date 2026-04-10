import { getAgentDir, SettingsManager } from "@mariozechner/pi-coding-agent";
import type { KeyId } from "@mariozechner/pi-tui";

type RawPiInputErgonomicsSettings = {
	cutKey?: string;
	inputSaveInSession?: boolean;
};

type PiInputErgonomicsSettings = {
	cutKey: KeyId | undefined;
	inputSaveInSession: boolean;
};

const DEFAULT_CUT_KEY = "ctrl+x";
const KEY_ID_PATTERN =
	/^(?:(?:ctrl|shift|alt)\+){0,3}[a-z0-9`\-=[\]\\;',./!@#$%^&*()_+|~{}:<>?]|(?:(?:ctrl|shift|alt)\+){0,3}(?:escape|esc|enter|return|tab|space|backspace|delete|insert|clear|home|end|pageUp|pageDown|up|down|left|right|f(?:[1-9]|1[0-2]))$/;

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

function isKeyId(value: string): value is KeyId {
	return KEY_ID_PATTERN.test(value);
}

function normalizeCutKey(value: unknown): KeyId | null | undefined {
	if (value === undefined) {
		return undefined;
	}

	if (value === "none") {
		return null;
	}

	if (typeof value !== "string") {
		return undefined;
	}

	const normalized = value.trim().toLowerCase();
	if (!normalized || !isKeyId(normalized)) {
		return undefined;
	}

	return normalized;
}

function readPiInputErgonomicsSettings(value: unknown): RawPiInputErgonomicsSettings | undefined {
	if (!isRecord(value)) {
		return undefined;
	}

	const raw = value["pi-input-ergonomics"];
	if (!isRecord(raw)) {
		return undefined;
	}

	const next: RawPiInputErgonomicsSettings = {};
	if (typeof raw.cutKey === "string") {
		next.cutKey = raw.cutKey;
	}
	if (typeof raw.inputSaveInSession === "boolean") {
		next.inputSaveInSession = raw.inputSaveInSession;
	}

	return next;
}

export function loadPiInputErgonomicsSettings(cwd: string): PiInputErgonomicsSettings {
	const settings = SettingsManager.create(cwd, getAgentDir());
	const global = readPiInputErgonomicsSettings(settings.getGlobalSettings());
	const project = readPiInputErgonomicsSettings(settings.getProjectSettings());
	const cutKey = normalizeCutKey(project?.cutKey ?? global?.cutKey);

	return {
		cutKey: cutKey === null ? undefined : cutKey ?? DEFAULT_CUT_KEY,
		inputSaveInSession: project?.inputSaveInSession ?? global?.inputSaveInSession ?? true,
	};
}
