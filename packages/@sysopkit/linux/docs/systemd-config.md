# Systemd config types

All types import from `@sysopkit/linux/systemd` (single subpath). Pattern for every conf below: build the object `satisfies XConf`, `serializeIni(conf)` (sysopkit core), `createFile` to the target/drop-in path, then `daemonReload()` (if manager-visible) + restart the owning unit. Types are **not validated** — unknown/miscased keys serialize verbatim and are ignored by the daemon.

## Daemon confs (`*.conf`, one section each)

| Type | Section | Path | Notable fields |
| --- | --- | --- | --- |
| `JournaldConf` | `Journal` | `getSystemdConfigPath('journald.conf')` | `Storage: 'volatile'\|'persistent'\|'auto'\|'none'`, `SystemMaxUse`/`SystemKeepFree` (K/M/G suffixes), `ForwardToSyslog`/`ForwardToKMsg`, `RateLimitIntervalSec`/`RateLimitBurst`, `Compress`, `MaxLevel*` |
| `LogindConf` | `Login` | `LOGIND_CONF_PATH` | `HandleLidSwitch`/`HandlePowerKey`/`HandleSuspendKey`/`HandleHibernateKey` (+`LongPress`, `*IgnoreInhibited`), `KillUserProcesses`, `IdleAction`/`IdleActionSec`, `NAutoVTs`, `RemoveIPC`; action unions `LogindIdleAction`/`LogindHandleAction` |
| `ResolvedConf` / `ResolvedLinkConf` | `Resolve` | `RESOLVED_CONF_PATH` / per-link drop-in | `DNS` (space-sep, port/interface/SNI ok), `FallbackDNS`, `DNSSEC: 'yes'\|'no'\|'allow-downgrade'`, `DNSOverTLS: 'yes'\|'no'\|'opportunistic'`, `DNSStubListener` (`'no'` when a local forwarder owns :53), `Cache: 'yes'\|'no'\|'no-negative'`, `LLMNR`/`MulticastDNS` |
| `TimesyncdConf` | `Time` | `TIMESYNCD_CONF_PATH` | `NTP`/`FallbackNTP` (string or string[]), `RootDistanceMaxSec` (default 5s), `PollIntervalMinSec`/`MaxSec` (32/2048), `ConnectionRetrySec` (30) |
| `SleepConf` | `Sleep` | `SLEEP_CONF_PATH` | `AllowSuspend`/`AllowHibernation`/`AllowHybridSleep`/`AllowSuspendThenHibernate`, `SuspendState` (`mem`/`standby`/`freeze`), `HibernateMode`, `HibernateDelaySec` |
| `SystemManagerConf` | `Manager` | `SYSTEM_CONF_PATH` / `USER_CONF_PATH` — prefer a `*.conf.d/` drop-in | `LogTarget`, `CrashAction` (`freeze` default), `DefaultTimeoutStartSec`/`StopSec` (90s), `DefaultLimitNOFILE` et al., `DefaultEnvironment`/`ManagerEnvironment`, watchdog secs, pressure watches. `ProtectSystem` is manager-subset only (`'yes'\|'auto'`, no `'full'`/`'strict'`) |
| `CoredumpConf` | `Coredump` | `getSystemdConfigPath('coredump.conf')` | `Storage: 'external'\|'journal'\|'none'`, `ProcessSizeMax`/`ExternalSizeMax`/`JournalSizeMax`, `MaxUse`/`KeepFree`, `EnterNamespace` |
| `ZramGeneratorConf` | `zram<N>` sections + `set!<name>` vars | `ZRAM_GENERATOR_CONF_PATH` (drop-in variant `ZRAM_GENERATOR_DROP_IN_PATH`) | `zram-size` (expression over `ram`, default `min(ram / 2, 4096)`), `zram-resident-limit`, `host-memory-limit` (MB or `'none'`), `compression-algorithm`, `swap-priority` (-1..32767, default 100), `mount-point`/`fs-type` (default `ext2` with mount point, else `swap`). Zero-size devices are discarded |

## sysusers.d — parse/serialize

`parseSysusersConf(text)` / `serializeSysusersConf(entries)` (`SysusersEntry { type: 'u'|'u!'|'g'|'m'|'r', name, id?, gecos?, home?, shell? }`): `u` user+group, `u!` fully locked user, `g` group only, `m` add user to group (`id` = group name), `r` UID/GID range. `id` is UID/GID, `'-'` (auto), or `'uid:gid'`; `gecos`/`home`/`shell` only on `u`/`u!`. Write to `/etc/sysusers.d/*.conf`; applied at boot (or `systemd-sysusers` manually).

## tmpfiles.d — parse/serialize

`parseTmpFilesConf(text)` / `serializeTmpFilesConf(entries)` (`TmpFilesEntry { type, path, mode?, user?, group?, age?, argument? }`). Types: `f`/`f+` create-or-truncate file, `w`/`w+` write existing, `d`/`D` dir (D also removes on `--remove`), `e` clean dir, `L`/`L+`/`L?` symlink, `c`/`b` device node, `C`/`C+` copy tree, `x`/`X` ignore on cleanup, `r`/`R` remove, `z`/`Z` mode/owner fix, `t`/`T` xattrs, `h`/`H` file attrs, `a`/`A` ACLs. Modifiers may suffix the type: `!` boot-only, `-` ignore errors, `=` check type, `~` base64 argument, `^` credential, `$` purge. Write to `/etc/tmpfiles.d/*.conf`.

## networkd — types only

Serialize with `serializeIni`, write to `/etc/systemd/network/<name>.{link,network,netdev}`, restart `systemd-networkd`.

- `LinkConf` (`.link`, udev-time device config) = `Partial<LinkMatch> & Partial<LinkLink> & Partial<LinkSRIOV> & Partial<LinkEnergyEfficientEthernet>`. `LinkMatch` keys: `MACAddress`, `PermanentMACAddress`, `Path`, `Driver`, `Type`, `Kind`, `Property`, `OriginalName`, `Host`, `Virtualization`, `KernelCommandLine`, `KernelVersion`, `Architecture`, `Firmware`. `LinkLink`: `Name`, `MACAddress`, `MTUBytes`, `Duplex`, `WakeOnLan`, `RequiredForOnline`, …
- `NetworkConf` (`.network`) = `Partial<NetworkMatch> & Partial<NetworkLink> & Partial<NetworkSRIOV> & NetworkNetwork & Partial<NetworkAddress> & Partial<NetworkRoute> & Partial<NetworkDHCPv4> & Partial<NetworkDHCPv6> & …`. Core `[Network]` (`NetworkNetwork`): `DHCP: 'yes'|'no'|'ipv4'|'ipv6'`, `Address`/`DNS`/`NTP` (string or string[]), `Gateway`, `VLAN`/`Bridge`/`Bond` (string[]), `IPForward`, `Domains`.
- `NetDevConf` (`.netdev`) = `Partial<NetDevMatch> & NetDevNetDev & Partial<NetDevBridge|NetDevBond|NetDevVLAN|NetDevMACVLAN|NetDevIPVLAN|NetDevVXLAN|NetDevGENEVE|NetDevTunnel|NetDevWireGuard|NetDevVRF|NetDevBatmanAdvanced|…>` — virtual-device kind selected by the `[NetDev] Kind=` inside `NetDevNetDev`.
