# @sysopkit/cli

Interactive terminal prompts for SysopKit workflows: password input, selection menus, confirmations. No dependencies. Requires a TTY — prompts put local `process.stdin` in raw mode and write to `process.stdout`, so call them at the local entry point (`main()`/`start()` body, before `apply()`), never inside a remote connector scope, and never concurrently (one raw-mode stdin owner at a time).

## Pattern

```typescript
import { confirm, InterruptError, multiselect, password, select } from '@sysopkit/cli';

try {
  const pwd = await password('Enter sudo password: ');
  const env = await select('Choose a target:', { Production: 'prod', Staging: 'staging' });
  const gpus = await multiselect('Choose GPUs:', { AMD: 'amd', Intel: 'intel', Nvidia: 'nvidia' });
  if (!(await confirm('Apply changes?'))) return;
} catch (err) {
  if (err instanceof InterruptError) return; // Ctrl+C — abort cleanly
  throw err;
}
```

## API

| Function | Behaviour |
| --- | --- |
| `password(query, silent = false)` | Raw-mode input; `*` echo unless `silent` (then no feedback). Enter submits, Ctrl+U clears line, Ctrl+W deletes word, Backspace deletes char. |
| `select<T>(query, options: Record<string, T>)` | Arrow-key menu (Up/Down wrap around, Enter confirms); resolves the chosen **value**; first option preselected. |
| `multiselect<T>(query, options: Record<string, T>)` | Checkbox menu (Space toggles **and advances** to next item, Enter confirms); resolves checked values in option order, `[]` when none. |
| `confirm(query)` | `select` wrapper over `{ Yes: true, No: false }`. |
| `InterruptError` | Thrown on Ctrl+C from any prompt. |

ANSI helpers exported for custom rendering: `CURSOR_START/HIDE/SHOW/UP/DOWN/PREV_LINE/NEXT_LINE/SAVE/RESTORE`, `cursorMove(x, y)`, `cursorMoveTo/Up/Down/Forward/Backward`, `ERASE_SCREEN/UP/DOWN/LINE/LINE_END/LINE_START`, `SCROLL_UP/DOWN`, `CLEAR_SCREEN`, `eraseLines(count)`.

## Rules

- **Catch `InterruptError` once, around the whole prompt sequence**; treat as clean abort, rethrow everything else. Feed collected secrets into context vars (`SUDO_PASSWORD`), never into logs.
- **Prompt before `apply()`.** Inside a remote task scope there is no operator TTY to answer on; collected values flow into inventory/vars instead.
- **Labels are display, values are data.** `select`/`multiselect` resolve record values (`'prod'`), so keys carry wording, values carry machine identifiers.
- **`options` must be non-empty** — an empty record has no preselected index and Enter resolves `undefined`.
