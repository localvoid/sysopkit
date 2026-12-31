# @sysopkit/linux

Linux operations for SysopKit. Peer dependency: `sysopkit` — every function runs inside the current execution context (connector + reporter), so call from `main()`/`start()` → `apply()` frames, under `sudo()` middleware for privileged work.

Docs in this directory:

- [Packages](packages.md) — apt/apk/dnf/pacman/rpm selection, install/remove/update semantics
- [Systemd](systemd.md) — services, host identity, unit files, `daemonReload`
- [Config serializers and kernel](config-and-kernel.md) — sysctl/limits/sudoers validation, `kexec` caution

## Entry pattern

```typescript
import { getOSInfo } from '@sysopkit/linux/os';
import { installPackages } from '@sysopkit/linux/pkg/apt';
import { serializeSudoersConf } from '@sysopkit/linux/sudoers';
import { service } from '@sysopkit/linux/systemd';

const os = await getOSInfo(); // { id: 'debian', versionId: '13', … }
await installPackages({ packages: ['nginx', 'curl'] });
await service({ name: 'nginx', state: 'started', enabled: true });
```

## Modules

| Import | Highlights |
| --- | --- |
| `@sysopkit/linux/os` | `getOSInfo()` — `/etc/os-release` |
| `@sysopkit/linux/cpu`, `/mem`, `/disk` | `lscpu()`, `getMemInfo()`, `lsblk()` — read-only host facts |
| `@sysopkit/linux/pkg/{apt,apk,dnf4,dnf5,pacman}` | **Idempotent** `installPackages`, `removePackages`, `updatePackages`, `getInstalledPackages()` |
| `@sysopkit/linux/pkg/rpm` | **Idempotent** `importRpmKey({ name, content })`; `hasRpmKey(key)`, `getRpmKeys()`, `getRpmVars(vars)` |
| `@sysopkit/linux/systemd` | **Idempotent** `service`, `setHostname`, `setTimezone`, `setLocale`; `daemonReload`, `getServiceInfo`, `isServiceRunning`, `isServiceEnabled`, `journalRead`, `journalVacuum`; unit-file, `sysusers.d`/`tmpfiles.d`, `networkd` types + parse/serialize helpers |
| `@sysopkit/linux/kernel` | `lsmod()`, `modinfo(module)`, `dmesg(opts?)`, `kexecLoad({ kernel, initrd?, cmdline?, syscall? })`, `kexecExec({ detach?, delaySec?, skipLoadedCheck? }?)` |
| `@sysopkit/linux/sysctl`, `/limits` | `parseSysctlConf`/`serializeSysctlConf`; `parseLimitsConf`/`serializeLimitsConf` (`/etc/security/limits.conf`) |
| `@sysopkit/linux/sudoers` | `serializeSudoersConf(rules)` |
| `@sysopkit/linux/tuned` | **Idempotent** `setTuneProfile({ profile })` (`null` disables) |
| `@sysopkit/linux/fwupd`, `/iwd` | `FwupdConf`, `IwdMainConf`, `IwdPskConf` types; `getIwdNetworkPath()` |
