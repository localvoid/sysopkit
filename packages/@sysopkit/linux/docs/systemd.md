# Systemd

- `restart`/`reload` states are unconditional — gate them behind `onChange` latches (core `sysopkit`), or services bounce on every run.
- Start/stop-style ops emit a change and return `true` when they act, `false` on no-op (arrays return `boolean[]` in input order). Gate downstream work on the return value instead of emitting again.
- Write unit files with `createFile`, then `daemonReload()` — without it systemd never sees the change.
