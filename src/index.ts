import type { ExtensionAPI, ExtensionUIContext } from "@mariozechner/pi-coding-agent";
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

function installRememberClearedEditor(ctx: RememberClearedContext): void {
	composeRememberedSessionEditorComponent(ctx, (previousFactory) => {
		return buildRememberClearedEditorFactory(previousFactory);
	});
}

export default function piRememberCleared(pi: ExtensionAPI): void {
	pi.on("session_start", (_event, ctx) => {
		installRememberClearedEditor(ctx);
	});
}
