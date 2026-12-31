# @sysopkit/cli

Interactive terminal prompts for SysopKit workflows: password input, selection menus, confirmations. Requires a TTY — prompts use raw-mode local stdin, so call them at the local entry point (`main()`/`start()` body, before `apply()`), never inside a remote connector scope.

## Pattern

```typescript
import { confirm, InterruptError, multiselect, password, select } from '@sysopkit/cli';

try {
  const pwd = await password('Enter sudo password: ');
  const env = await select('Choose a target:', { Production: 'prod', Staging: 'staging' });
  const gpus = await multiselect('Choose GPUs:', { AMD: 'amd', Intel: 'intel', Nvidia: 'nvidia' });
  if (!(await confirm('Apply changes?'))) return;
} catch (err) {
  if (err instanceof InterruptError) return; // user pressed Ctrl+C — abort cleanly
  throw err;
}
```

## API

| Function | Behaviour |
| --- | --- |
| `password(query, silent = false)` | Raw-mode input; `*` echo unless `silent`. Enter submits, Ctrl+U clears, Ctrl+W deletes a word, Backspace deletes a char. |
| `select<T>(query, options: Record<string, T>)` | Arrow-key menu (Up/Down wrap, Enter confirms); resolves the chosen **value**. |
| `multiselect<T>(query, options: Record<string, T>)` | Checkbox menu (Space toggles, Enter confirms); resolves checked values in option order, empty array when none. |
| `confirm(query)` | `select` wrapper over `{ Yes: true, No: false }`. |
| `InterruptError` | Thrown on Ctrl+C from any prompt. |

ANSI cursor/erase helpers (`CURSOR_*`, `ERASE_*`, `cursorMove*`, `eraseLines`) are exported from `@sysopkit/cli` for custom prompt rendering.

## Rules

- **Catch `InterruptError` once, around the whole prompt sequence**, and treat it as a clean abort — rethrow everything else.
- **Prompt before `apply()`.** Prompts talk to the operator's terminal; inside a remote task scope there is no TTY to answer on. The collected values then flow into inventory/vars.
- **Labels are display, values are data.** `select`/`multiselect` resolve the record's values (`'prod'`), so keys carry the human wording and values carry machine identifiers.
