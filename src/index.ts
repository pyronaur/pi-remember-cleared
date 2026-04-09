import type { ExtensionAPI, ExtensionUIContext } from "@mariozechner/pi-coding-agent";
import type { WrapAutocomplete } from "./pi-fzfp-compat.js";
import { registerPiFzfpCompatibility } from "./pi-fzfp-compat.js";
import { buildRememberClearedEditorFactory } from "./remember-cleared-editor.js";
import { composeRememberedSessionEditorComponent } from "./session-editor-component.js";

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
	wrapAutocomplete?: WrapAutocomplete,
): void {
	composeRememberedSessionEditorComponent(ctx, (previousFactory) => {
		return buildRememberClearedEditorFactory(previousFactory, wrapAutocomplete);
	});
}

export default function piRememberCleared(pi: ExtensionAPI): void {
	let wrapAutocomplete: WrapAutocomplete | undefined;
	registerPiFzfpCompatibility(pi, (nextWrapAutocomplete) => {
		wrapAutocomplete = nextWrapAutocomplete;
	});

	pi.on("session_start", (_event, ctx) => {
		installRememberClearedEditor(ctx, wrapAutocomplete);
	});
}
