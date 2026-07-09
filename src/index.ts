import {
	type ExtensionAPI,
	type ExtensionUIContext,
	type SessionEntry,
} from "@earendil-works/pi-coding-agent";
import type { KeyId } from "@earendil-works/pi-tui";
import { copyTextToClipboard } from "./clipboard.ts";
import { registerPromptCutShortcut } from "./cut-shortcut.ts";
import {
	type PromptHistorySearchContext,
	registerPromptHistorySearchLeader,
} from "./history-search.ts";
import type { WrapAutocomplete } from "./pi-fzfp-compat.ts";
import { registerPiFzfpCompatibility } from "./pi-fzfp-compat.ts";
import {
	getPromptRecallEntries,
	PROMPT_HISTORY_ENTRY_TYPE,
	type PromptHistorySource,
} from "./prompt-history.ts";
import {
	buildRememberClearedEditorFactory,
	type RememberClearedEditor,
} from "./remember-cleared-editor.ts";
import { composeRememberedSessionEditorComponent } from "./session-editor-component.ts";
import { loadPiInputErgonomicsSettings } from "./settings.ts";
import { registerUndo } from "./undo.ts";

type RememberClearedContext = {
	cwd?: string;
	sessionManager?: {
		getBranch?: () => SessionEntry[];
		getEntries: () => SessionEntry[];
		getSessionFile?: () => string | undefined;
		getSessionId?: () => string | undefined;
	};
	ui: Pick<ExtensionUIContext, "getEditorComponent" | "setEditorComponent">;
};

type RememberInput = (text: string, source: PromptHistorySource) => void;

function installRememberClearedEditor(
	ctx: RememberClearedContext,
	options: {
		setEditor: (editor: RememberClearedEditor) => void;
		historyPrevKey?: KeyId | undefined;
		historyNextKey?: KeyId | undefined;
		wrapAutocomplete?: WrapAutocomplete | undefined;
		onRemember?: RememberInput | undefined;
		suppressSubmittedReplay?: boolean | undefined;
	},
): void {
	const bootstrapHistory = ctx.sessionManager
		? getPromptRecallEntries(ctx.sessionManager, {
			includeRemembered: Boolean(options.onRemember),
		})
		: undefined;

	composeRememberedSessionEditorComponent(ctx, (previousFactory) => {
		return buildRememberClearedEditorFactory(previousFactory, {
			historyPrevKey: options.historyPrevKey,
			historyNextKey: options.historyNextKey,
			wrapAutocomplete: options.wrapAutocomplete,
			onEnhance: options.setEditor,
			onRemember: options.onRemember,
			bootstrapHistory,
			suppressSubmittedReplay: options.suppressSubmittedReplay,
		});
	});
}

export default function piInputErgonomics(pi: ExtensionAPI): void {
	const settings = loadPiInputErgonomicsSettings(process.cwd());
	let wrapAutocomplete: WrapAutocomplete | undefined;
	let editor: RememberClearedEditor | undefined;
	let historySearchContext: PromptHistorySearchContext | undefined;
	const stopHistorySearchLeader = registerPromptHistorySearchLeader(pi, {
		copyText: copyTextToClipboard,
		getContext: () => historySearchContext,
	});
	const stopPiFzfpCompatibility = registerPiFzfpCompatibility(pi, (nextWrapAutocomplete) => {
		wrapAutocomplete = nextWrapAutocomplete;
	});
	const stopUndo = registerUndo(pi);
	registerPromptCutShortcut(pi, {
		cutKey: settings.cutKey,
		copyText: copyTextToClipboard,
		getEditor: () => editor,
	});

	pi.on("session_start", (event, ctx) => {
		editor = undefined;
		historySearchContext = {
			ui: ctx.ui,
			sessionManager: ctx.sessionManager,
		};
		const sessionSettings = loadPiInputErgonomicsSettings(ctx.cwd);
		const onRemember: RememberInput | undefined = sessionSettings.inputSaveInSession
			? (text, source) => {
				pi.appendEntry(PROMPT_HISTORY_ENTRY_TYPE, { text, source });
			}
			: undefined;
		installRememberClearedEditor(ctx, {
			setEditor: (nextEditor) => {
				editor = nextEditor;
			},
			historyPrevKey: sessionSettings.historyPrevKey,
			historyNextKey: sessionSettings.historyNextKey,
			wrapAutocomplete,
			onRemember,
			suppressSubmittedReplay: event.reason !== "reload",
		});
	});

	pi.on("session_shutdown", () => {
		editor = undefined;
		historySearchContext = undefined;
		stopHistorySearchLeader();
		stopPiFzfpCompatibility();
		stopUndo();
	});
}
