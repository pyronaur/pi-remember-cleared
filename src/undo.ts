import {
	type ExtensionAPI,
	type ExtensionCommandContext,
	type ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import type { KeyId } from "@earendil-works/pi-tui";

const UNDO_COMMAND_NAME = "undo";

type PiLeaderAddOptions = {
	side?: "left" | "right";
	group?: string;
	groupOrder?: number;
	order?: number;
	keyLabel?: string;
};

type PiLeaderActionContext = {
	submitText?: (text: string) => boolean;
	submitCommand?: (command: string) => boolean;
};

type PiLeaderOpenEvent = {
	add: (
		...args: [
			key: KeyId,
			label: string,
			run: (ctx: PiLeaderActionContext) => void | Promise<void>,
			options?: PiLeaderAddOptions,
		]
	) => void;
};

function isPiLeaderOpenEvent(event: unknown): event is PiLeaderOpenEvent {
	return typeof event === "object"
		&& event !== null
		&& "add" in event
		&& typeof event.add === "function";
}

function previousUserEntryId(ctx: ExtensionContext): string | undefined {
	return [...ctx.sessionManager.getBranch()]
		.reverse()
		.find((entry) => entry.type === "message" && entry.message.role === "user")?.id;
}

async function runUndoCommand(args: string, ctx: ExtensionCommandContext): Promise<void> {
	if (args.trim()) {
		ctx.ui.notify(`Usage: /${UNDO_COMMAND_NAME}`, "warning");
		return;
	}

	await ctx.waitForIdle();
	const entryId = previousUserEntryId(ctx);
	if (!entryId) {
		ctx.ui.notify("No previous prompt to undo.", "warning");
		return;
	}

	const result = await ctx.navigateTree(entryId, { summarize: false });
	if (result.cancelled) {
		ctx.ui.notify("Undo cancelled", "info");
	}
}

export function registerUndo(pi: ExtensionAPI): () => void {
	let ctx: ExtensionContext | undefined;
	const offLeader = pi.events.on("pi-leader", (event) => {
		if (!isPiLeaderOpenEvent(event)) {
			return;
		}

		event.add("u", "undo", (leaderCtx) => {
			const submitted = leaderCtx.submitCommand?.(UNDO_COMMAND_NAME)
				?? leaderCtx.submitText?.(`/${UNDO_COMMAND_NAME}`)
				?? false;
			if (submitted) {
				return;
			}

			ctx?.ui.setEditorText(`/${UNDO_COMMAND_NAME}`);
			ctx?.ui.notify("Press Enter to run /undo.", "info");
		}, {
			side: "right",
			group: "default",
			order: 15,
		});
	});

	pi.registerCommand(UNDO_COMMAND_NAME, {
		description: "Edit the previous prompt",
		handler: async (args, commandCtx) => await runUndoCommand(args, commandCtx),
	});

	pi.on("session_start", (_event, nextCtx) => {
		ctx = nextCtx;
	});

	return () => {
		ctx = undefined;
		offLeader();
	};
}
