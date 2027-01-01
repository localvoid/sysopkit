# @sysopkit/linux

Linux ops for SysopKit. Peer dep: `sysopkit` — every function runs in the ambient frame (connector + reporter); privileged work belongs under `sudo()` middleware (sysopkit core). All systemd types/services import from the single `@sysopkit/linux/systemd` subpath (no per-file subpaths in `exports`).

## Docs in this directory

- [Packages](packages.md) — apt/apk/dnf4/dnf5/pacman selection and per-manager install/remove/update semantics, RPM keys. Read when: installing/removing/upgrading packages on any distro.
- [Systemd](systemd.md) — service lifecycle ops, hostname/locale/timezone, journal, `daemonReload`, path helpers, unit-file types. Read when: starting/enabling services, writing unit files.
- [Systemd config types](systemd-config.md) — `journald`/`logind`/`resolved`/`timesyncd`/`sleep`/`system.conf`/`coredump`/`zram-generator` conf types, `sysusers.d`/`tmpfiles.d` parse/serialize, networkd `.link`/`.network`/`.netdev`. Read when: writing daemon config files.
- [Config serializers, kernel, system info](config-and-kernel.md) — sysctl/limits/sudoers, `kexec`, fwupd/iwd conf types, `tuned`, host facts (`os`/`cpu`/`mem`/`disk`). Read when: kernel parameters, resource limits, firmware/Wi-Fi daemon config, booting a loaded kernel.

## Entry pattern

```typescript
import { getOSInfo } from '@sysopkit/linux/os';
import { installPackages } from '@sysopkit/linux/pkg/apt';
import { startService } from '@sysopkit/linux/systemd';

const os = await getOSInfo(); // selects the pkg/* module — branch on os.id, don't probe with which()
await installPackages({ packages: ['nginx', 'curl'] });
await startService({ name: 'nginx.service' });
```

## Modules

| Import | Contents |
| --- | --- |
| `@sysopkit/linux/os` | `getOSInfo()` → `{ id, versionId, name, version, … }` from `/etc/os-release` |
| `@sysopkit/linux/cpu` / `mem` / `disk` | `lscpu()`, `getMemInfo()` (`/proc/meminfo`), `lsblk()` — read-only facts |
| `@sysopkit/linux/pkg/{apt,apk,dnf4,dnf5,pacman}` | `installPackages`, `removePackages`, `updatePackages` (→ `{ updated, installed, removed }`), `getInstalledPackages()` — see [packages](packages.md) |
| `@sysopkit/linux/pkg/rpm` | `importRpmKey({ name, content })`, `hasRpmKey(key)`, `getRpmKeys()`, `getRpmVars(vars)` + `RPM_*` macro consts |
| `@sysopkit/linux/systemd` | `enableService`/`disableService`/`startService`/`stopService`/`restartService`/`reloadService`/`getServiceInfo`, `daemonReload`, `journalRead`/`journalVacuum`, `setHostname`/`setTimezone`/`setLocale`, path helpers, all conf/unit types — see [systemd](systemd.md), [systemd-config](systemd-config.md) |
| `@sysopkit/linux/kernel` | `lsmod()`, `modinfo(m)`, `dmesg(opts?)`, `kexecLoad(…)`, `kexecExec(…)` — see [config-and-kernel](config-and-kernel.md) |
| `@sysopkit/linux/sysctl` / `limits` / `sudoers` | pure parse/serialize (`serializeSudoersConf` is serialize-only) + path consts |
| `@sysopkit/linux/fwupd` / `iwd` | conf **types only** + path consts; serialize with `serializeIni` (sysopkit core) |
| `@sysopkit/linux/tuned` | `setTuneProfile({ profile: string \| null })` — `null` disables |
