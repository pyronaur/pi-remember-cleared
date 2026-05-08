import { execFileSync } from "node:child_process";
import { platform } from "node:os";

import { copyToClipboard as piCopyToClipboard } from "@earendil-works/pi-coding-agent";

type ClipboardDeps = {
	platform: () => NodeJS.Platform;
	writeMacClipboard: (text: string) => void;
	copyWithPi: (text: string) => Promise<void>;
};

const CLIPBOARD_TIMEOUT_MS = 5000;

const systemClipboardDeps: ClipboardDeps = {
	platform,
	writeMacClipboard: (text) => {
		execFileSync("pbcopy", [], {
			input: text,
			stdio: ["pipe", "ignore", "pipe"],
			timeout: CLIPBOARD_TIMEOUT_MS,
		});
	},
	copyWithPi: piCopyToClipboard,
};

export async function copyTextToClipboard(
	text: string,
	deps: ClipboardDeps = systemClipboardDeps,
): Promise<void> {
	if (deps.platform() === "darwin") {
		deps.writeMacClipboard(text);
		return;
	}

	await deps.copyWithPi(text);
}
