# Config serializers, kernel, system info

## Serializers (pure — parse/serialize need no connector, no output is validated)

| Import | API | Target |
| --- | --- | --- |
| `@sysopkit/linux/sysctl` | `parseSysctlConf(text)` → `Record<string,string>`; `serializeSysctlConf(conf)`; consts `SYSCTL_CONF_PATH`, `SYSCTL_DROP_IN_PATH` | `/etc/sysctl.conf` / `/etc/sysctl.d/*.conf` |
| `@sysopkit/linux/limits` | `parseLimitsConf(text)` / `serializeLimitsConf(entries)` → `LimitsEntry[] = { domain, limitType: 'soft'\|'hard'\|'-', item, value }` | `/etc/security/limits.conf` |
| `@sysopkit/linux/sudoers` | `serializeSudoersConf(rules)` only (no parser); `SudoersConfRule { user, hosts, runas, commands, nopasswd?, … }`; consts `SUDOERS_CONF_PATH`, `SUDOERS_DROP_IN_PATH` | `/etc/sudoers(.d)` |

A bad sudoers rule is written faithfully and breaks sudo on the target — validate after writing (`visudo -c` via `sh`) before reporting success. Same caution, lesser blast radius, for sysctl/limits keys: the daemon accepts verbatim what you serialize.

## Kernel (`@sysopkit/linux/kernel`)

- `lsmod()` → parsed `/proc/modules` (`{ module, size, usedBy, count }`); `modinfo(module)` → `{ filename, license, description, … }` (`parseLsmodOutput`/`parseModinfoResults` pure).
- `dmesg({ level?, since?, … }?)` → `DmesgEntry[] { facility, level, timestamp, message }` (JSON parsed when available).
- `kexecLoad({ kernel, initrd?, cmdline?, syscall? })` — `kexec -l`-family, loads without executing. `syscall`: `'file'` (`-s`, `KEXEC_FILE_LOAD` — required under Secure Boot lockdown), `'load'` (`-c`, classic `KEXEC_LOAD`), `'auto'` (`-a`, file-then-fallback; default when omitted).
- `kexecExec({ detach? = true, delaySec? = 3, skipLoadedCheck? }?)` — fails fast unless `/sys/kernel/kexec_loaded` is `1` (run `kexecLoad` first), unless `skipLoadedCheck`. Detached (default): remote-backgrounded with stdio detached, returns on handoff — the jump severs transport by design, so success is **unobservable from the call**; `detach: false` surfaces the severed transport as an error indistinguishable from failure. Gate behind an explicit flag; verify out-of-band (`waitUntil` boot-id change or `/proc/cmdline` via a fresh connection).

## System info (read-only facts)

| Import | Call | Source / shape |
| --- | --- | --- |
| `@sysopkit/linux/os` | `getOSInfo()` | `/etc/os-release` → `{ id, versionId, name, version, … }` |
| `@sysopkit/linux/cpu` | `lscpu()` | `lscpu --json` → `{ architecture, modelName, vendor, cores, sockets, coresPerSocket, threadsPerCore, … }` |
| `@sysopkit/linux/mem` | `getMemInfo()` | `/proc/meminfo` → `{ total, available, used, free, … }` (bytes) |
| `@sysopkit/linux/disk` | `lsblk()` | `lsblk --json` → `BlockDeviceEntry[] { name, size, type, mountpoint, fstype, children }` |

## fwupd / iwd (types + paths only)

Serialize with `serializeIni` (sysopkit core), `createFile`, restart the daemon (`fwupd` / `iwd`). No runtime ops, no validation.

- `@sysopkit/linux/fwupd`: `FwupdConf = { fwupd: { … } }` (`fwupd.conf(5)` — all options under `[fwupd]`), `FWUPD_CONF_PATH = /etc/fwupd/fwupd.conf`. Key fields: `DisabledDevices`/`DisabledPlugins`, `UpdateMotd`, `OnlyTrusted` (default `'true'` — don't disable in prod), `UriSchemes`, `IdleTimeout`, `P2pPolicy`. Booleans are `'true'|'false'` strings.
- `@sysopkit/linux/iwd`: `IwdMainConf` (`main.conf(5)`; sections `General`/`Network`/`Blacklist`/`Rank`/`Scan`/`IPv4`/`DriverQuirks`), `IwdPskConf` (`.psk`; `[Settings]`/`[Network]`/`[IPv4]`/`[IPv6]` shared with `.open`/`.8021x`, `[Security]` holds passphrase/EAP), paths `IWD_MAIN_CONF_PATH = /etc/iwd/main.conf`, `IWD_NETWORK_DIR = /var/lib/iwd`. Key traps: `General.EnableNetworkConfiguration` defaults off (iwd won't assign IPs); `Security.Passphrase` is 8–63 chars or `PreSharedKey` 64-hex; embedded PEM groups (`[@pem@<name>]`, referenced as `embed:<name>`) are raw multi-line payloads `serializeIni` cannot emit — append manually. `getIwdNetworkPath(ssid, 'open'|'psk'|'8021x')` applies the `iwd.network(5)` naming rule (`=` + lowercase hex of UTF-8 bytes unless SSID is `[A-Za-z0-9 _-]` only); `encodeIwdSsid(ssid)` exposes the encoding alone.

## tuned

`setTuneProfile({ profile: string | null })` (`@sysopkit/linux/tuned`) — **IDEMPOTENT**: reads `/etc/tuned/active_profile`, runs `tuned-adm profile <p>` only on drift; `null` disables tuned.
