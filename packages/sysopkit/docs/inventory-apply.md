# Inventory and apply

## Inventory

```typescript
import { resolveInventory } from 'sysopkit/inventory';

await using hosts = resolveInventory(
  {
    vars: { env: 'production' }, // inventory-level
    groups: {
      web: {
        vars: { role: 'webserver' },
        tags: ['frontend'],
        hosts: {
          'web-1': { host: '10.0.1.1', options: { user: 'admin' } }, // type absent → ssh
          'db-1': { host: '10.0.1.2', type: 'pod' }, // PodmanConnector
          'web-2': {}, // host defaults to name
        },
      },
    },
  },
  { connectors: {/* custom factories, see below */} },
);
```

| Host field | Meaning |
| --- | --- |
| `host?: string` | address; defaults to the host name. `ssh:host` / `pod:container` prefixes also select the connector. |
| `type?: string` | connector type; default `'ssh'` (`pod` = podman). Unknown type throws at `resolveInventory` time. |
| `options?: Record<string, any>` | passed verbatim to the connector constructor (SSH: `user`, `key`, `password`, `port`, … — see [connectors-middleware](connectors-middleware.md)) |
| `vars?` / `tags?` | merged (below) / unioned with group tags |

Merge precedence: **inventory → group → host** (host wins). `resolveInventory` merges vars+tags eagerly, creates connectors **lazily** on first access, caches them, and bulk-disposes via `AsyncDisposable` (`await using`).

Selection: `getByGroup(name)`, `getByTag(tags)` (any-match union), `getByName(name)`, `getAll()`, `match(glob)` (`web-*`, `db?`).

Custom connector types: register a factory per type and type the config union:

```typescript
interface K8sHostConfig extends BaseHostConfig { readonly type: 'k8s'; readonly options?: { readonly namespace?: string }; }
await using hosts = resolveInventory<Inventory<SshHostConfig | K8sHostConfig>>(inv, {
  connectors: { k8s: (h) => new MyConnector({ name: h.name, host: h.host }) — (h: ResolvedHost) },
});
```

SSH auth: prefer agent/`~/.ssh/config` (inventory runs the system `ssh` non-interactively, so `ssh user@host exit` working ⇒ SysopKit works). Explicit `key`/`password` in `options` only when needed. One-off scripts may construct `SSHConnector` directly and skip inventory.

## apply

Single host: connects, opens connector context, runs `fn`. Returns `{ success: true, conn, result }` on success; on failure throws `ApplyError` wrapping the single result (`err.results[0].error` is the cause).

Multi-host (`apply(name, connectors[], fn, opts)`): parallel batches, returns `ApplyResult[]` (`{ success: true, conn, result } | { success: false, conn, error }`).

| Option | Default | Meaning |
| --- | --- | --- |
| `batchSize` | 5 | hosts per parallel batch (`>= 1`, or `Infinity` for one batch) |
| `maxFailPercent` | 100 | failure budget: limit = `ceil(n × pct / 100)`; exceeding it aborts remaining batches |
| `vars` | — | extra context vars for the scope |

Failure semantics:

- Past budget (`failCount > limit`) → throws `ApplyError extends AggregateError` carrying **all** per-host `results`; un-run hosts are filled in as failures with `Error('Aborted due to max failures exceeded')`. Inspect `err.results`, then rethrow as appropriate.
- Within budget (default 100% ⇒ never past budget) → returns mixed `ApplyResult[]` **without throwing** — inspect each `r.success` yourself.
- A `connect()` failure is **not** a per-host result: it propagates raw out of `apply`, rejecting the in-flight batch (`Promise.all`) and aborting everything after it.

```typescript
try {
  await apply('setup', hosts.getAll(), fn, { maxFailPercent: 20 });
} catch (err) {
  if (err instanceof ApplyError)
    for (const r of err.results) if (!r.success) ctx.error(`${r.conn.name}: ${r.error}`);
  throw err;
}
```

`apply` requires an ambient frame (`start`/`main`).
