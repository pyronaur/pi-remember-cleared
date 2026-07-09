import { PROMPT_HISTORY_ENTRY_TYPE } from "../src/prompt-history.ts";

export function createFakeEventBus() {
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

export function createFakePi() {
	const shortcuts = [];
	const commands = new Map();
	return {
		commands,
		events: createFakeEventBus(),
		shortcuts,
		on() {},
		registerCommand: commands.set.bind(commands),
		registerShortcut(key, options) {
			shortcuts.push({ key, ...options });
		},
	};
}

export function createPromptHistoryEntry(text, source = "clear") {
	return {
		type: "custom",
		customType: PROMPT_HISTORY_ENTRY_TYPE,
		data: { text, source },
	};
}

export function createUserEntry(text) {
	return {
		id: `user:${text}`,
		type: "message",
		message: {
			role: "user",
			content: text,
		},
	};
}
