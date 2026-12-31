# sysopkit

Core of SysopKit: execution context, `apply()`, inventory, connectors, middleware, events, base ops. Zero runtime dependencies. Runs on Bun, or Node 22+ (`AbortSignal.any`).

Docs in this directory:

- [Operations](ops.md) — op import map, idempotent vs always-acting ops
- [Connectors and middleware](connectors-middleware.md) — transports, `sudo`/`trace`/`expect`/`chroot` wrappers
- [Inventory and apply](inventory-apply.md) — host selection, var precedence, batching, `ApplyError`

## Entry pattern

```typescript
import { apply } from 'sysopkit';
import { resolveInventory } from 'sysopkit/inventory';
import { sudo } from 'sysopkit/middleware/sudo';
import { createFile } from 'sysopkit/op/file';
import { sh } from 'sysopkit/op/sh';
import { main } from 'sysopkit/start';

await main(async () => {
  await using hosts = resolveInventory({
    groups: {
      web: { hosts: { 'web-1': { host: '192.168.1.10', options: { user: 'admin' } } } },
    },
  });

  await apply('setup', hosts.getByGroup('web'), async () => {
    await sudo(async () => {
      await sh('apt-get install -y nginx');
      await createFile({ path: '/etc/nginx/nginx.conf', content: '…' });
    });
  });
});
```

## Frames and rules

- **Stay in a frame.** `main()`/`start()` opens the root context; `task`, `utility`, middleware, and `apply` open child frames. Helpers called outside a frame throw `No context available`.
- **Converge.** A playbook is done when the second run changes nothing. Gate always-acting work (`sh`, `exec`, `tar`, `curl`, `touchFile`, restarts) behind change events or explicit flags.
- **Dispose what you open.** Inventory and connectors are `AsyncDisposable` — `await using`. A leaked SSH connector leaves its socket and tempdir behind.
- **Report through `ctx`.** Use the callback parameter from `start`/`task`/`utility`/`apply`; fall back to `context()` only in helpers that cannot take it. `console.*` bypasses hierarchy, verbosity, and reporters.
- **Check every host.** Multi-host `apply` below `maxFailPercent` returns mixed results without throwing — inspect each `r.success`. `connect()` failures abort the whole batch.

`start()` never throws (returns `{ success, result | error, duration }`); `main()` sets `process.exitCode = 1` on failure and rethrows at debug verbosity.

## Imports

| Subpath | Contents |
| --- | --- |
| `sysopkit` | `apply`, `emit`, `task`, `utility`, `context`, `retry`, `timeout`, `sleep`, `waitUntil`, `waitForReady`, error classes |
| `sysopkit/start` | `main`, `start` |
| `sysopkit/inventory` | `resolveInventory` |
| `sysopkit/connector/{local,ssh,podman}` | transports |
| `sysopkit/middleware/{sudo,expect,trace,transform-cmd,chroot}` | connector wrappers |
| `sysopkit/op/{exec,sh,bash,file,temp,users,rsync,tar,curl,ini,mount,net,ssh,which}` | operations |
| `sysopkit/reporter/{console,tui}` | reporters |
| `sysopkit/utils/gpg` | `parseGpgKey`, `showGpgKeys` |

## Changes

Idempotent ops call `emitChanged()` internally when they modify state. React to changes with a latch:

```typescript
import { latch, onChange, task } from 'sysopkit';

const restart = latch();
await onChange(restart, async () => {
  await task('configure', async () => {
    /* … */
  });
});
if (restart()) {
  /* restart the service */
}
```

`emit(event, data)` propagates up the context parent chain; `onChange(handler, fn)` subscribes to `CHANGE_EVENT` for the duration of `fn` only.

## Utilities, dry-run, errors

- `retry({ attempts, delay, backoff }, fn, { retryOn? })` — skips `AbortError`.
- `timeout(ms, fn)` — throws `TimeoutError`. `sleep(ms)` rejects with `signal.reason` on abort.
- `waitUntil(predicate, opts)` — reboot-tolerant polling; `waitForReady(connector)` — connector probe.
- Dry-run: `SYSOPKIT_DRY_RUN=1` or `start(fn, { dryRun: true })`. Idempotent ops emit changes and change nothing; guard the rest with `context().dryRun`.
- Verbosity: `SYSOPKIT_VERBOSITY` = `minimal` (0), `normal` (1, default), `trace` (2), `debug` (3).
- Errors: `OperationError` (op failure), `ConnectorError` (transport), `ExecError` (non-zero exit; carries `cmd`, `exitCode`, `stdout`, `stderr`), `AbortError` (`isAbortError(err)`), `TimeoutError`, `ApplyError`.
