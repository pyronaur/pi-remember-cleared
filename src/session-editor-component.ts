import type { ExtensionUIContext } from "@earendil-works/pi-coding-agent";

export type SessionEditorComponentFactory = Parameters<ExtensionUIContext["setEditorComponent"]>[0];

type SessionEditorComponentContext = {
	ui: Pick<ExtensionUIContext, "getEditorComponent" | "setEditorComponent">;
};

export function composeRememberedSessionEditorComponent(
	ctx: SessionEditorComponentContext,
	buildFactory: (
		previousFactory: SessionEditorComponentFactory | undefined,
	) => SessionEditorComponentFactory,
): void {
	const previousFactory = ctx.ui.getEditorComponent();
	ctx.ui.setEditorComponent(buildFactory(previousFactory));
}
