# Context, events, utilities, errors

## Frames

Tree: `root ⇐ connector ⇐ [middleware] ⇐ task/utility ⇐ …`. Children inherit reporter, connector, dry-run; signals compose (parent abort cascades); vars resolve up the parent chain.

| Creator | Frame | Notes |
| --- | --- | --- |
| `start(fn, opts?)` / `main(fn, opts?)` (`sysopkit/start`) | root | `opts`: `reporter` (default `ConsoleReporter`), `dryRun` (default `SYSOPKIT_DRY_RUN`), `signal`, `vars`. Never throws → `{ success, result\|error, duration }`. `main` additionally sets `process.exitCode` (1 on failure; never `process.exit()`), rethrows at debug verbosity. |
| `apply(name, conn(s), fn, opts?)` | connector | see [inventory-apply](inventory-apply.md) |
| `task(name, fn, opts?)` | task | user-facing, shown at normal verbosity. `opts`: `details` (`string \| () => string\|Record`), `verbosity`, `vars`, `signal` |
| `utility(name, fn, opts?)` | utility | internal, shown at debug. `opts`: `vars`, `signal` |
| `middleware(name, fn, wrap, opts?)` | middleware | see [connectors-middleware](connectors-middleware.md) |

Entry/exit call `reporter.ctxStart/ctxEnd`; on error `reporter.ctxError(ctx, e)` + abort cascade — so validate op inputs **inside** the `task`/`utility` callback, computing name/details defensively first, or the failure loses its task frame. Task-less primitives (pure parsers, `spawn`, temp guards) throw in the caller's frame by design.

`context(): ExecutionContext` — ambient ctx, throws outside a frame. Props: `type` (`root|apply|connector|middleware|utility|task`), `parent`, `reporter`, `conn` (`null` at root), `dryRun`, `name`, `details`, `vars`, `signal`, `verbosity`. Methods: `tryGet(key)` → `T|undefined`, `get(key)` → throws if absent, `abort(reason?)`, `on(event, handler)`, `info/warn/error(msg)`.

**Logging:** prefer the callback `ctx` param over `context()` in helpers that can take it. `ctx.*` buffers per-context, flushes hierarchically, filters by verbosity, routes info→stdout / warn+error→stderr, cooperates with the TUI footer, honours custom `Reporter`s. `console.*` bypasses all of it.

## Vars

`Var<T>` = branded symbol; lookup walks ancestors. Set at context creation (`start`/`task`/`utility`/`apply` `vars`, via computed keys), read via `ctx.tryGet/get`.

| Var (from `sysopkit/middleware/sudo`) | Type                  | Use                        |
| ------------------------------------- | --------------------- | -------------------------- |
| `SUDO_USER`                           | `string`              | default sudo target user   |
| `SUDO_PASSWORD`                       | `string`              | sudo password              |
| `SUDO_ROLE`                           | `string`              | SELinux role               |
| `SUDO_PRESERVE_ENV`                   | `boolean \| string[]` | env preserved through sudo |

`SSH_AUTH_SOCKET` is an environment key, not a var — set internally by `SSHConnector` from its `authSocket` option. Inventory host/group `vars` live on the connector object only; context lookup does **not** see them — set vars on `start`/`apply`/`task` for middleware consumption.

## Events and changes

`Event<T>` = branded symbol (`Symbol('name')`). `emit(event, data)` propagates up the parent chain, invoking `ctx.on(event, handler)` at each level. `CHANGE_EVENT` payload: `ChangeEntry { type, resource, property?, from?, to? }` (`from` omitted on create, `to` on delete). `emitChanged(entry | entry[])` emits it; idempotent ops call it internally only on actual change.

Gate follow-ups with a latch — subscribes only for the duration of `fn` (`handler` also accepts a plain `(entries) => void`):

```typescript
import { latch, onChange } from 'sysopkit';

const restart = latch(); // () => boolean, flips true on first change
await onChange(restart, async () => {
  await createFile({ path: '/etc/foo.conf', content: 'bar' });
});
if (restart()) {
  /* restart the service */
}
```

Custom events: define `const MY: Event<T> = Symbol('my.event')`, `ctx.on(MY, handler)` in an ancestor, `emit(MY, data)` in descendants.

## Dry-run, verbosity, TUI

- Dry-run: `SYSOPKIT_DRY_RUN=1` or `start(fn, { dryRun: true })`. Global flag, per-op enforcement: idempotent ops emit changes, skip modifications. Exceptions: `tar`/`untar`/`cp` skip the action but **always** emit; `curl` with `path` skips download but emits, stdout-mode `curl` always runs; task-less plumbing (`writeFile`, temp helpers) ignores the flag — guard with `ctx.dryRun`.
- Non-idempotent one-offs (notify, append, migrate): guard manually with `if (!ctx.dryRun)`.
- Verbosity: `SYSOPKIT_VERBOSITY=minimal|normal|trace|debug` → `VERBOSITY_MINIMAL(0)…VERBOSITY_DEBUG(3)`; default `normal`; invalid value warns + falls back to `normal`. Built-in ops are trace-level.
- TUI footer: auto on TTY (`stderr`), off when piped or `TERM=dumb`; `ConsoleReporter` option `tui: true|false|'auto'` overrides. One live line per concurrent branch (e.g. per host).

## Utilities

- `retry({ attempts, delay?, backoff?: 'fixed'|'exponential', maxDelay?, retryOn? }, fn)` — calls `fn` once, then up to `attempts` **additional** retries; skips `AbortError`. Gotcha: `timeout()` expiry (`TimeoutError`) **is** retried by default; filter with `retryOn` to stop.
- `timeout(ms, fn)` — `AbortController` timer; surfaces as `TimeoutError` or `signal.reason` depending on where the inner op checks cancellation (`sleep` rejects with the reason).
- `sleep(ms)` — rejects with `signal.reason` on abort.
- `waitUntil(predicate, opts?)` — reboot-tolerant poll: `false` or `retryOn`-matching throws = "not yet", anything else propagates; fails closed with labelled `TimeoutError`. Defaults: `intervalMs 1000`, `timeoutMs 600000`, `describe: 'condition'`, `retryOn` = `ConnectorError` + `ExecError`/`ShellError` (ssh 255 while down). Fail-fast: `retryOn: () => false`.
- `waitForReady(connector, { timeoutMs = 300000, intervalMs = 5000, signal? })` — polls `isReady()` on a **live** connector instance (not a factory).

```typescript
await waitUntil(async () => (await bootId()) !== before, { describe: 'reboot to complete' });
await waitUntil(async () => ((await tryReadFile('/proc/cmdline')) ?? '').includes('x'), {
  timeoutMs: 20 * 60_000,
  describe: 'rescue cmdline',
});
```

## Errors

| Class | Import | Identity / fields |
| --- | --- | --- |
| `ConnectorError(message, conn)` | `sysopkit` | `.conn`; transport/auth failures |
| `OperationError(message, cause?)` | `sysopkit` | `.cause`; wraps op failures |
| `ExecError(message, cmd, exitCode, stdout, stderr)` | `sysopkit`, `sysopkit/op/exec` | non-zero exit from `exec` |
| `ShellError extends ExecError` | `sysopkit/op/sh` (also `op/bash`) | `sh`/`bash` non-zero exit **outside 64–78**; codes 64–78 pass silently |
| `AbortError`, `isAbortError(err)` | `sysopkit` | cancellation; `isAbortError` is realm-safe |
| `TimeoutError` | `sysopkit` | from `timeout`/`waitUntil` |
| `ApplyError extends AggregateError` | `sysopkit` | `.results: ApplyResult[]` — see [inventory-apply](inventory-apply.md) |

Cancelled ops reject with `AbortError` or `signal.reason` wherever cancellation is checked — catch with `isAbortError` selectively, rethrow everything else.
