import type { Theme } from "@earendil-works/pi-coding-agent";
import { truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";

type FrameInsets = {
	top?: number;
	right?: number;
	bottom?: number;
	left?: number;
};

function padLine(text: string, width: number): string {
	const line = truncateToWidth(text, width);
	return `${line}${" ".repeat(Math.max(0, width - visibleWidth(line)))}`;
}

function frameLine(theme: Theme, width: number, text = ""): string {
	return `${theme.fg("border", "│")}${padLine(text, width)}${theme.fg("border", "│")}`;
}

export function frameSeparator(theme: Theme, width: number): string {
	return `${theme.fg("border", "├")}${theme.fg("border", "─".repeat(width))}${
		theme.fg("border", "┤")
	}`;
}

export function frameTop(theme: Theme, width: number): string {
	return `${theme.fg("border", "╭")}${theme.fg("border", "─".repeat(width))}${
		theme.fg("border", "╮")
	}`;
}

export function frameBottom(theme: Theme, width: number): string {
	return `${theme.fg("border", "╰")}${theme.fg("border", "─".repeat(width))}${
		theme.fg("border", "╯")
	}`;
}

export function frameInsetLine(
	theme: Theme,
	width: number,
	options: {
		text?: string;
		left?: number;
		right?: number;
	},
): string {
	const left = options.left ?? 2;
	const right = options.right ?? left;
	const innerWidth = Math.max(0, width - left - right);
	const text = `${" ".repeat(left)}${truncateToWidth(options.text ?? "", innerWidth)}${
		" ".repeat(right)
	}`;
	return frameLine(theme, width, text);
}

export function frameSectionLines(
	theme: Theme,
	width: number,
	options: {
		lines: string[];
		padding?: FrameInsets;
	},
): string[] {
	const left = options.padding?.left ?? 2;
	const right = options.padding?.right ?? 2;
	const top = options.padding?.top ?? 1;
	const bottom = options.padding?.bottom ?? 1;
	const framed: string[] = [];

	for (let index = 0; index < top; index += 1) {
		framed.push(frameLine(theme, width));
	}
	for (const line of options.lines) {
		framed.push(frameInsetLine(theme, width, { text: line, left, right }));
	}
	for (let index = 0; index < bottom; index += 1) {
		framed.push(frameLine(theme, width));
	}

	return framed;
}

export function fillLines(lines: string[], count: number): string[] {
	if (lines.length >= count) {
		return lines.slice(0, count);
	}

	return [...lines, ...Array.from({ length: count - lines.length }, () => "")];
}

export function renderTrimmedLineCount(theme: Theme, count: number): string {
	const suffix = count === 1 ? "line" : "lines";
	return theme.fg("dim", `[+${count} ${suffix} trimmed]`);
}
