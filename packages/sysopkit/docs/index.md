# sysopkit

Core: execution context (`AsyncLocalStorage`), `apply()`, inventory, connectors, middleware, events, base ops. Zero runtime deps. Bun or Node 22+ (`AbortSignal.any`, `await using`). Peer package for `@sysopkit/*` — their ops run in this context.

## Docs in this directory

- [Context, events, utilities, errors](context-events.md) — frames/`task`/`utility`, vars, `onChange`/`latch`, dry-run/verbosity, `retry`/`waitUntil`/`timeout`, error classes. Read when: logging, gating follow-up work, polling after reboot, catching failures.
- [Inventory and apply](inventory-apply.md) — host/group selection, var precedence, custom connectors, batching, `ApplyError`. Read when: targeting hosts, configuring SSH auth, handling multi-host failures.
- [Connectors and middleware](connectors-middleware.md) — `Connector`/`Process` interfaces, local/SSH/podman transports, `sudo`/`trace`/`expect`/`chroot`/transform wrappers. Read when: privilege escalation, interactive prompts, host-key rotation, custom transports.
- [Operations](ops.md) — per-op signatures, idempotency, options, dry-run behaviour. Read when: picking/using any `sysopkit/op/*` function.

## Entry pattern

```typescript
import { apply } from 'sysopkit';
import { resolveInventory } from 'sysopkit/inventory';
import { sudo } from 'sysopkit/middleware/sudo';
import { createFile } from 'sysopkit/op/file';
import { main } from 'sysopkit/start';

await main(async () => {
  await using hosts = resolveInventory({
    groups: { web: { hosts: { 'web-1': { host: '192.168.1.10', options: { user: 'admin' } } } } },
  });

  await apply('setup', hosts.getByGroup('web'), async () => {
    await sudo(async () => {
      await createFile({ path: '/etc/nginx/nginx.conf', content: '…' });
    });
  });
});
```

## Always

- **Stay in a frame.** `main()`/`start()` opens the root; `apply`, middleware, `task`, `utility` open children. Outside a frame `context()` throws. Built-in ops run at trace verbosity — wrap them in `task('…')` for a summary line at default verbosity (`SYSOPKIT_VERBOSITY=trace` shows each op).
- **Converge.** Done = second run changes nothing. Gate always-acting work (`sh`, `exec`, `restartService`, `tar`, `cp`, stdout-mode `curl`) behind `latch`/`onChange` or an explicit flag.
- **Dispose what you open.** `await using` inventory/connectors; a leaked SSH connector strands its ControlMaster socket + tempdir.
- **Report via `ctx`.** Use the callback `ctx` param (`info`/`warn`/`error`); `context()` only in helpers that can't take it. `console.*` only outside `start()`, after it returns.
- **Inspect every host.** Multi-host `apply` below `maxFailPercent` returns mixed `ApplyResult[]` without throwing — check each `r.success`. `connect()` failures abort the whole batch (see [inventory-apply](inventory-apply.md)).

## Imports

| Subpath | Contents |
| --- | --- |
| `sysopkit` | `apply`, `task`, `utility`, `context`, `emit`, `emitChanged`, `onChange`, `latch`, `middleware`, `updateConnectorOptions`, `retry`, `timeout`, `sleep`, `waitUntil`, `waitForReady`, `ConnectorBase`, error classes, `VERBOSITY_*` |
| `sysopkit/start` | `main`, `start` |
| `sysopkit/inventory` | `resolveInventory` |
| `sysopkit/connector/{local,ssh,podman}` | transports |
| `sysopkit/middleware/{sudo,expect,trace,transform-cmd,chroot}` | connector wrappers |
| `sysopkit/op/{exec,sh,bash,file,temp,users,rsync,tar,curl,ini,mount,net,ssh,which}` | operations (see [ops](ops.md)) |
| `sysopkit/reporter/{console,tui}` | `ConsoleReporter` (+options/TUI), TUI helpers |
| `sysopkit/utils/gpg` | `parseGpgKey`, `showGpgKeys` (pure) |

Full signatures/types/endpoints: follow the topic file, then the `.d.ts` in the installed package.
