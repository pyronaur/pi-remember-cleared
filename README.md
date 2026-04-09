# pi-remember-cleared

`pi-remember-cleared` keeps non-empty editor input in Pi's input history when `app.clear` runs.

## Behavior

- Press your configured `app.clear` shortcut.
- If the editor contains non-whitespace text, the extension pushes that text into the editor history first.
- Pi then clears the editor normally, so the input can be restored with the normal history/dequeue flow.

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