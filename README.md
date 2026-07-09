# pi-input-ergonomics

`pi-input-ergonomics` adds prompt-editor ergonomics to Pi.

## Behavior

- Press your configured `app.clear` shortcut.
- If the editor contains non-whitespace text, the extension pushes that text into the editor history first.
- Pi then clears the editor normally, so the input can be restored with the normal Up-history flow.
- `Ctrl+X` copies the current prompt, clears it, and stores it in the same recall history.
- `Ctrl+Up` and `Ctrl+Down` navigate prompt history directly, without walking through multiline editor rows first.
- `leader + up` opens a history-search overlay for submitted prompts plus remembered clears and cuts from the current session.
- `leader + u` runs `/undo`, navigating to the previous user prompt so Pi restores it into the editor.
- Inside history search, `Enter` replaces the current prompt, `Shift+Enter` appends the selected history item, and `c` copies the selected history item.
- Replacing a non-empty prompt asks for confirmation before overwriting the editor.
- Remembered clears and cuts are persisted in the session by default, so they survive Pi restarts without reordering submitted user-message history.

## Settings

Configure `pi-input-ergonomics` in `~/.pi/agent/settings.json` or `.pi/settings.json`:

```json
{
	"pi-input-ergonomics": {
		"cutKey": "ctrl+x",
		"historyPrevKey": "ctrl+up",
		"historyNextKey": "ctrl+down",
		"inputSaveInSession": true
	}
}
```

Use `"none"` to disable the cut shortcut:

```json
{
	"pi-input-ergonomics": {
		"cutKey": "none"
	}
}
```

Set `"inputSaveInSession": false` to keep clear and cut recall in the live editor history only.

Set `"historyPrevKey"` and `"historyNextKey"` to any key id Pi accepts. Bind them to `"up"` and `"down"` if you want arrow keys to always navigate prompt history. Use `"none"` to disable either shortcut.

## Compatibility

- `pi-input-ergonomics` participates in `pi-fzfp`'s editor handshake so both packages can run together.
- When `pi-input-ergonomics` owns the editor, it applies `pi-fzfp`'s autocomplete wrapper to preserve fuzzy `@file` matching.
- `pi-input-ergonomics` composes through Pi's session editor component store so later editor extensions can wrap the current editor factory.

## Development

```bash
pnpm install
gate
```

Pi can load the package from its local path:

```json
{
	"packages": ["/Users/n14/Projects/Tools/Pi/pi-input-ergonomics"]
}
```
