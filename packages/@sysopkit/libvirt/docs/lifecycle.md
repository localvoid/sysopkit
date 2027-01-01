# Lifecycle and inspection

Conventions: start-like ops return `true` when they acted, `false` on no-op. Destroy/undefine/autostart ops are no-ops when already in the target state. Every op also accepts `{ uri? }`.

## Domains (`@sysopkit/libvirt/domain`)

| Op | Behaviour |
| --- | --- |
| `startDomain({ name })` | `true` when started |
| `shutdownDomain({ name })` | graceful ACPI shutdown; no-op unless running |
| `destroyDomain({ name })` | force off; no-op unless active |
| `undefineDomain({ name, removeNvram?, snapshotsMetadata? })` | no-op when undefined; `removeNvram` drops UEFI vars; `snapshotsMetadata` required to undefine an inactive domain that has snapshots |
| `setDomainAutostart({ name, autostart })` |  |

Snapshots — `createSnapshot` is idempotent **by name** (snapshots are immutable, existence ⇒ identity), returns `true` when created: `createSnapshot({ name, snapshot?, description?, diskOnly?, quiesce?, atomic?, memspec?, diskspecs? })`. Constraints: `memspec` incompatible with `diskOnly`; `quiesce` requires `diskOnly`. `revertSnapshot({ name, snapshot?, running?: 'running'\|'paused', force?, resetNvram? })` — destructive, **always acts**; omitted `snapshot` = current; `resetNvram` needed to revert UEFI guests whose firmware vars changed since the snapshot. `listSnapshots({ name })`, `snapshotExists({ name, snapshot })`.

Media — `changeDomainMedia({ name, target, action: 'eject'|'insert'|'update', source?, live? = true, config? = true, force? })`: returns `true` when changed, no-op when already in desired state (ejected, or same source). `insert`/`update` require `source`, `eject` forbids it (validated client-side). Throws when no cdrom with `target` exists (floppy drives unmodeled).

Inspection: `listDomains()` → `{ name, state }[]`; `getDomainState({ name })` → normalized state (`'running'|'shutoff'|…`); `getDomain({ name })` → modeled-subset `DomainConf` (carry its `uuid` into redefines); `getDomainXml({ name, inactive? })` → raw XML (persistent config when inactive); `getDomainInfo({ name })` → `{ id, state, vcpus, maxMemoryMiB, memoryMiB, persistent, autostart }`; `domainExists({ name })`; `getDomainIfAddr({ name, source?: 'lease'|'agent'|'arp' = 'lease', interface?, full? })` → `[{ interface, mac, protocol, address }]`. Pure parsers: `parseDomainList`, `parseDomainInfo`, `parseSnapshotList`, `parseDomainIfAddr`, `normalizeDomainState`.

## Networks (`@sysopkit/libvirt/network`)

Lifecycle mirrors domains: `startNetwork` (→`boolean`), `destroyNetwork`, `undefineNetwork`, `setNetworkAutostart({ name, autostart })` — all no-op-safe.

`updateNetwork({ name, command, section, xml, live?, config?, current?, parentIndex? })` — **always acts**, no idempotency check: adding an existing entry or deleting a missing one **throws** (gate on observed state when convergence matters). `command` ∈ `add-first|add-last|add|delete|modify`; `section` ∈ `bridge|domain|ip|ip-dhcp-host|ip-dhcp-range|forward|forward-interface|forward-pf|portgroup|dns-host|dns-txt|dns-srv`; `modify` is rejected by libvirt for `ip-dhcp-range` and `forward-interface`. Omitting `live`/`config`/`current` targets current state (virsh default); `current: true` is exclusive with `live`/`config`; `parentIndex` (0-based) picks among multiple parent elements (e.g. several `<ip>`). Network must exist; `live` requires it active. `xml` is one complete element, e.g. `<host mac='…' name='…' ip='…'/>`.

Inspection: `listNetworks()` → `{ name, active, autostart, persistent }[]`; `getNetwork({ name })` → `NetworkConf`; `getNetworkXml({ name })`; `getNetworkInfo({ name })` → `{ name, active, autostart, persistent, bridge }`; `networkExists({ name })`. `parseNetworkDhcpHosts(xml)` reads static reservations from `<ip><dhcp><host>` across all `<ip>` elements (`<dns>` hosts excluded).

## Storage (`@sysopkit/libvirt/storage`)

Pools (`dir` only in the normalized model): `definePool` (drift-compared), `buildPool({ name })` → `boolean`, reads path from pool XML, creates target dir, no-op when built; `startPool` → `boolean`; `destroyPool`, `undefinePool` no-op-safe; `setPoolAutostart({ name, autostart })`. Inspection: `listPools()`, `getPool({ name })` → `PoolConf`, `getPoolXml({ name })`, `getPoolInfo({ name })` → `{ name, active, autostart, persistent }`, `poolExists({ name })`.

Volumes: `createVolume({ pool, volume: VolumeConf })` — `VolumeConf { name, capacityMiB, format?: 'qcow2'|'raw' = 'qcow2', backingPath?, backingFormat? }`. No-op when same name+capacity+format exists; **throws** when the existing volume differs (no in-place resize — `deleteVolume` first). `deleteVolume({ pool, name })` no-op when absent. `listVolumes({ pool })` → `string[]`; `getVolumeInfo({ pool, name })` → `{ name, capacityMiB, format, path }`.
