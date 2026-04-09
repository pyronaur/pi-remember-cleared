# pi-remember-cleared

`pi-remember-cleared` keeps non-empty editor input in Pi's input history when `app.clear` runs.

## Behavior

- Press your configured `app.clear` shortcut.
- If the editor contains non-whitespace text, the extension pushes that text into the editor history first.
- Pi then clears the editor normally, so the input can be restored with the normal history/dequeue flow.

## Compatibility

- `pi-remember-cleared` participates in `pi-fzfp`'s editor handshake so both packages can run together.
- When `pi-remember-cleared` owns the editor, it applies `pi-fzfp`'s autocomplete wrapper to preserve fuzzy `@file` matching.
- `pi-remember-cleared` also composes through the shared session editor store used by `@siddr/pi-shared-qna` extensions such as `pi-skillrefs`.

## Development

```bash
npm install
gate
```

Pi can load the package from its local path:

```json
{
	"packages": ["/Users/n14/Projects/Tools/Pi/pi-remember-cleared"]
}
```