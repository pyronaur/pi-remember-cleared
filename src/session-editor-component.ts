import type { ExtensionUIContext } from "@mariozechner/pi-coding-agent";

export type SessionEditorComponentFactory = Parameters<ExtensionUIContext["setEditorComponent"]>[0];

type SessionEditorComponentContext = {
	cwd?: string;
	sessionManager?: {
		getSessionFile?: () => string | undefined;
		getSessionId?: () => string | undefined;
	};
};

const STORE_KEY = Symbol.for("@siddr/pi-shared-qna/session-editor-component/store");

type SessionEditorComponentStore = {
	rememberedSessionEditorComponents: Map<string, SessionEditorComponentFactory>;
};

function getStore(): SessionEditorComponentStore {
	const globalState: typeof globalThis & {
		[STORE_KEY]?: SessionEditorComponentStore;
	} = globalThis;

	if (!globalState[STORE_KEY]) {
		globalState[STORE_KEY] = {
			rememberedSessionEditorComponents: new Map<string, SessionEditorComponentFactory>(),
		};
	}

	return globalState[STORE_KEY];
}

function buildKey(ctx: SessionEditorComponentContext): string {
	const sessionFile = ctx.sessionManager?.getSessionFile?.();
	if (sessionFile) {
		return `session:${sessionFile}`;
	}

	const sessionId = ctx.sessionManager?.getSessionId?.();
	if (sessionId) {
		return `ephemeral:${sessionId}`;
	}

	return `cwd:${ctx.cwd ?? process.cwd()}`;
}

function getRememberedFactory(
	ctx: SessionEditorComponentContext,
): SessionEditorComponentFactory | undefined {
	return getStore().rememberedSessionEditorComponents.get(buildKey(ctx));
}

function setRememberedFactory(
	ctx: SessionEditorComponentContext & { ui: Pick<ExtensionUIContext, "setEditorComponent"> },
	factory: SessionEditorComponentFactory,
): void {
	getStore().rememberedSessionEditorComponents.set(buildKey(ctx), factory);
	ctx.ui.setEditorComponent(factory);
}

export function composeRememberedSessionEditorComponent(
	ctx: SessionEditorComponentContext & { ui: Pick<ExtensionUIContext, "setEditorComponent"> },
	buildFactory: (
		previousFactory: SessionEditorComponentFactory | undefined,
	) => SessionEditorComponentFactory,
): void {
	const previousFactory = getRememberedFactory(ctx);
	setRememberedFactory(ctx, buildFactory(previousFactory));
}
