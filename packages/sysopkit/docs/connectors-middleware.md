# Connectors and middleware

## Connector interface

```typescript
interface Connector extends AsyncDisposable {
  readonly host: string;
  readonly name: string;
  readonly vars: Record<string | symbol, any> | undefined;
  readonly rsh: string[]; // prefix for rsync-style transports
  connect(signal?): Promise<void>;
  isReady(signal?): Promise<boolean>; // side-effect-free probe (waitForReady)
  spawn(cmd: string[], signal?): Promise<Process>;
}
interface Process {
  stdin: WritableStream;
  stdout: ReadableStream;
  stderr: ReadableStream;
  exited: Promise<number>;
  kill(code?): void;
}
```

`ConnectorBase` provides default `connect`/`isReady`/`asyncDispose` no-ops; subclass it for custom transports. `ConnectorMiddleware` delegates everything to `next` by default.

| Connector (import) | Spawn semantics | Notes |
| --- | --- | --- |
| `LocalConnector` (`connector/local`) | argv executed directly, no shell | control-plane / local work |
| `SSHConnector` (`connector/ssh`) | argv joined into one shell string — quote args with `$_` (see [ops](ops.md)) | system `ssh`, BatchMode; ControlMaster multiplexing (default on, `controlPersist: '5m'`) + temp socket cleaned on dispose |
| `PodmanConnector` (`connector/podman`) | `podman exec` with verbatim argv | `connect()` validates container is running; no shell, no rsync `rsh` — pass shell strings through `sh`, move files via `tar` |

`SSHOptions`: `host*`, `port=22`, `user='root'`, `key`, `password` (via `SSH_ASKPASS_REQUIRE=force`), `timeout=5` (ConnectTimeout), `strictHostKeyChecking`, `controlMaster=true`, `controlPersist='5m'`, `authSocket` (→ `SSH_AUTH_SOCKET` env; not a context var).

**Rotating host keys** (reinstall/kexec-rescue flows): `conn.disableStrictHostKeyChecking()` — one-way, affects only subsequently established connections (live master untouched); equivalent to `strictHostKeyChecking: false` (`StrictHostKeyChecking=no` + `UserKnownHostsFile=/dev/null`). Log the downgrade via `ctx.warn`. Ambient-frame form (unwraps middleware to the base connector; single-connector flows only — mutating a connector shared across parallel batches is unsafe):

```typescript
import { updateConnectorOptions } from 'sysopkit';
updateConnectorOptions((conn) => {
  if (conn instanceof SSHConnector) conn.disableStrictHostKeyChecking();
  else throw new Error(`unsupported connector '${conn.name}'`);
});
```

Also exported: `removeKnownHost(host, file?)` (`connector/ssh`).

## Middleware

`middleware(name, fn, wrap, opts?)` runs `fn` in a child context whose connector is `wrap(current, ctx)`. Helpers below compose by nesting (`sudo({ trace({ … }) })` → chain `sudo → trace → connector`).

| Helper (import) | Effect | Options / behaviour |
| --- | --- | --- |
| `sudo(fn, opts?)` (`middleware/sudo`) | prepends `sudo`; validates once (`sudo -v -S` via stdin), then `sudo -n` within cache timeout | `opts`: `user`, `password`, `role`, `preserveEnv: boolean\|string[]`; each falls back to `SUDO_USER`/`SUDO_PASSWORD`/`SUDO_ROLE`/`SUDO_PRESERVE_ENV` vars (see [context-events](context-events.md)). Target user defaults to root. |
| `trace(fn, opts?)` (`middleware/trace`) | buffers stdout/stderr, reports once on stream close (stdout→reporter info, stderr→error) | `opts`: `stdout=true`, `stderr=true`, `on(type, content)` custom handler. Whitespace-only output suppressed. |
| `expectStderrPrompt(fn, { pattern, response })` (`middleware/expect`) | watches stderr for `pattern` (string\|RegExp), writes `response` to stdin, strips matched text | responds **once** only |
| `chroot(root, fn)` (`middleware/chroot`) (`fn` is 2nd — argument order differs) | prefixes every spawn with `chroot <root>`; absolute paths resolve inside the root | path setup/mounts under root are the caller's job |
| `TransformCmdMiddleware(next, transform)` (`middleware/transform-cmd`) via `middleware(name, fn, next => new …)` | rewrites `cmd[]` before spawn, e.g. `(cmd) => ['env', 'X=1', ...cmd]` | class only — no helper fn |

```typescript
await middleware(
  'no-log',
  fn,
  (next) => new TransformCmdMiddleware(next, (cmd) => ['env', 'DISABLE_LOGGING=1', ...cmd]),
);
```
