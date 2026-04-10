import {
	copyToClipboard,
	type ExtensionAPI,
	type ExtensionUIContext,
} from "@mariozechner/pi-coding-agent";
import { registerPromptLeaderActions } from "./leader-prompt-actions.ts";
import type { WrapAutocomplete } from "./pi-fzfp-compat.ts";
import { registerPiFzfpCompatibility } from "./pi-fzfp-compat.ts";
import {
	buildRememberClearedEditorFactory,
	type RememberClearedEditor,
} from "./remember-cleared-editor.ts";
import { composeRememberedSessionEditorComponent } from "./session-editor-component.ts";

type RememberClearedContext = {
	cwd?: string;
	sessionManager?: {
		getSessionFile?: () => string | undefined;
		getSessionId?: () => string | undefined;
	};
	ui: Pick<ExtensionUIContext, "setEditorComponent">;
};

function installRememberClearedEditor(
	ctx: RememberClearedContext,
	setEditor: (editor: RememberClearedEditor) => void,
	wrapAutocomplete?: WrapAutocomplete,
): void {
	composeRememberedSessionEditorComponent(ctx, (previousFactory) => {
		return buildRememberClearedEditorFactory(previousFactory, {
			wrapAutocomplete,
			onEnhance: setEditor,
		});
	});
}

export default function piInputErgonomics(pi: ExtensionAPI): void {
	let wrapAutocomplete: WrapAutocomplete | undefined;
	let cwd: string | undefined;
	let editor: RememberClearedEditor | undefined;
	let ui: Pick<ExtensionUIContext, "getEditorText" | "notify" | "setEditorText"> | undefined;
	registerPromptLeaderActions(pi, {
		copyText: copyToClipboard,
		getCwd: () => cwd,
		getEditor: () => editor,
		getUi: () => ui,
	});

	registerPiFzfpCompatibility(pi, (nextWrapAutocomplete) => {
		wrapAutocomplete = nextWrapAutocomplete;
	});

	pi.on("session_start", (_event, ctx) => {
		cwd = ctx.cwd;
		editor = undefined;
		ui = ctx.ui;
		installRememberClearedEditor(ctx, (nextEditor) => {
			editor = nextEditor;
		}, wrapAutocomplete);
	});

	pi.on("session_shutdown", () => {
		cwd = undefined;
		editor = undefined;
		ui = undefined;
	});
}
