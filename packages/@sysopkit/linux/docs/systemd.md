# Systemd

All imports from `@sysopkit/linux/systemd`. `ServiceOptions = { name: string | readonly string[], scope?: 'system'|'user' = 'system', user?: string }` (`user` = username for user-scope units/paths). Array `name` = one queued `systemctl` call (systemd v262 `EnqueueUnitJobMany`).

## Service ops

| Op | Idempotent | Returns / notes |
| --- | --- | --- |
| `enableService(opts)` / `disableService(opts)` | yes | skip when already enabled/disabled |
| `startService(opts)` | yes | `true` if started, `false` if already running; array input → `boolean[]` in input order |
| `stopService(opts)` | yes | no-op when stopped |
| `restartService(opts)` / `reloadService(opts)` | **no** | always act (start-if-stopped / reload-if-loaded). Gate behind `onChange` latch or services bounce every run. |
| `getServiceInfo({ name, … })` | — | `systemctl show` → `{ LoadState, ActiveState, SubState, UnitFileState, MainPID, … }` |

Start/stop-style ops emit a change **and** return whether they acted — gate downstream work on the return value instead of emitting again. There is no combined `service({state, enabled})` op.

## System identity

- `setHostname({ name })`, `setTimezone({ name })` — **IDEMPOTENT** (`hostnamectl`/`timedatectl`, no-op when already set).
- `setLocale({ name, value })` (`localectl set-locale LANG=…`) or bare `setLocale({ locale })` sets `LANG`.

## Journal / reload

- `daemonReload({ scope?, user? }?)` — required after creating/modifying/deleting unit files; without it systemd never sees the change. Write unit files with `createFile` (path from `getUnitPath`), then reload.
- `journalRead({ afterCursor?, lines? })` — cursor-based incremental reads; output ends with a `-- cursor: …` footer (`--show-cursor`) — feed it back as `afterCursor`.
- `journalVacuum({ size?, time?, files? })` — throws when called with no option.

## Path helpers (pure)

- `getUnitPath(name, { scope?, user? }?)` — `/etc/systemd/system/<name>` (system); user+`user` given → `/home/<user>/.config/systemd/user/<name>`; user without `user` → relative to target user's home.
- `getSystemdConfigPath('journald.conf')` → `/etc/systemd/journald.conf`; `getSystemdConfigDropInPath('journald.conf', 'sysops')` → `/etc/systemd/journald.conf.d/sysops.conf` (daemon-conf drop-ins only — not unit `foo.service.d/` drop-ins under `/etc/systemd/system/`).
- Consts: `SYSTEMD_SYSTEM_PATH`, `SYSTEMD_USER_PATH`, `SYSTEM_CONF_PATH`, `USER_CONF_PATH`, `LOGIND_CONF_PATH`, `RESOLVED_CONF_PATH`, `SLEEP_CONF_PATH`, `TIMESYNCD_CONF_PATH`, `ZRAM_GENERATOR_CONF_PATH`, `ZRAM_GENERATOR_DROP_IN_PATH`.

## Unit-file and conf types

Type-only exports (serialize with `serializeIni` from `sysopkit/op/ini`, write via `createFile`, then `daemonReload()` + restart the owning unit):

- Units: `ServiceUnitConf`/`ServiceUnitDropIn`, `TimerUnitConf`, `SocketUnitConf`, `MountUnitConf`, `SwapUnitConf`, `PathUnitConf`, `SliceUnitConf`, `AutomountUnitConf`, `DeviceUnitConf`, `TargetUnitConf`, `ScopeUnitConf` (+ `*SectionOptions`, `UnitType`, `ServiceType`/`ServiceRestart`/`OomPolicy` unions).
- Daemon confs and networkd/sysusers/tmpfiles: see [systemd-config](systemd-config.md).

```typescript
await createFile({ path: getUnitPath('app.service'), content: serializeIni(conf) });
await daemonReload();
```
