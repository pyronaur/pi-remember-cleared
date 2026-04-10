# pi-input-ergonomics

`pi-input-ergonomics` adds prompt-editor ergonomics to Pi.

## Behavior

- Press your configured `app.clear` shortcut.
- If the editor contains non-whitespace text, the extension pushes that text into the editor history first.
- Pi then clears the editor normally, so the input can be restored with the normal history/dequeue flow.
- If `pi-leader` is installed, `leader + c` copies the current prompt and `leader + x` copies then clears it.

## Settings

Configure leader keys in `~/.pi/agent/settings.json` or `.pi/settings.json`:

```json
{
	"pi-input-ergonomics": {
		"leaderKeys": {
			"copy": "c",
			"cut": "x"
		}
	}
}
```

Use `"none"` to disable either entry:

```json
{
	"pi-input-ergonomics": {
		"leaderKeys": {
			"copy": "none",
			"cut": "x"
		}
	}
}
```

## Compatibility

- `pi-input-ergonomics` participates in `pi-fzfp`'s editor handshake so both packages can run together.
- When `pi-input-ergonomics` owns the editor, it applies `pi-fzfp`'s autocomplete wrapper to preserve fuzzy `@file` matching.
- `pi-input-ergonomics` also composes through the shared session editor store used by `@siddr/pi-shared-qna` extensions such as `pi-skillrefs`.

## Development

```bash
npm install
gate
```

Pi can load the package from its local path:

```json
{
	"packages": ["/Users/n14/Projects/Tools/Pi/pi-input-ergonomics"]
}
```