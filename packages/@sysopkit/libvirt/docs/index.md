# @sysopkit/libvirt

Libvirt operations (domains, networks, storage pools/volumes) over `virsh`, with normalized TypeScript configs instead of hand-written XML. **Bun-only** — XML goes through `Bun.XML.parse`/`stringify`. Peer dependency: `sysopkit`; every function runs inside the current execution context.

Docs in this directory:

- [Matching, idempotency and boundaries](matching.md) — wildcard field matching, `<uuid>` on redefine, raw-XML escape hatch

All `virsh` operations accept an optional connection URI (`{ uri: 'qemu:///system' }`); omitted means the virsh default.

## Pattern

```typescript
import { defineDomain, setDomainAutostart, startDomain } from '@sysopkit/libvirt/domain';
import { defineNetwork, startNetwork } from '@sysopkit/libvirt/network';
import { buildPool, createVolume, definePool, startPool } from '@sysopkit/libvirt/storage';

await defineNetwork({
  network: {
    name: 'default',
    mode: 'nat',
    ip: '192.168.122.1',
    netmask: '255.255.255.0',
    dhcpRanges: [{ start: '192.168.122.2', end: '192.168.122.254' }],
  },
});
await startNetwork({ name: 'default' });

await definePool({ pool: { name: 'default', path: '/var/lib/libvirt/images' } });
await buildPool({ name: 'default' });
await startPool({ name: 'default' });

await createVolume({ pool: 'default', volume: { name: 'guest.qcow2', capacityMiB: 20480 } });

await defineDomain({
  domain: {
    name: 'guest',
    memoryMiB: 2048,
    vcpus: 2,
    firmware: {
      loader: '/usr/share/edk2/ovmf/OVMF_CODE.fd',
      template: '/usr/share/edk2/ovmf/OVMF_VARS.fd',
    },
    disks: [{ source: '/var/lib/libvirt/images/guest.qcow2' }],
    networks: [{ source: 'default' }],
    agent: true,
  },
});
await setDomainAutostart({ name: 'guest', autostart: true });
await startDomain({ name: 'guest' });
```

## Modules

| Import | Contents |
| --- | --- |
| `@sysopkit/libvirt/domain` | **Idempotent** `defineDomain` (`DomainConf` incl. `cdrom` devices, or raw `xml`), `undefineDomain` (`removeNvram?`, `snapshotsMetadata?`), `startDomain`, `shutdownDomain`, `destroyDomain`, `setDomainAutostart`, snapshots (`createSnapshot` with `memspec?`/`diskspecs?`, `revertSnapshot`), `changeDomainMedia` (`eject`/`insert`/`update`); `listDomains`, `listSnapshots`, `snapshotExists`, `getDomain`, `getDomainXml` (`inactive?`), `getDomainInfo`, `getDomainIfAddr` |
| `@sysopkit/libvirt/network` | **Idempotent** `defineNetwork`, `undefineNetwork`, `startNetwork`, `destroyNetwork`, `setNetworkAutostart`; always-acts `updateNetwork` (`net-update`, all sections/commands, `live`/`config`/`current`, `parentIndex?`); `NetworkConf` (`nat`/`isolated`/`bridge`), `serializeNetworkXml`, `parseNetworkXml`, `parseNetworkDhcpHosts`, `listNetworks`, `getNetworkInfo` |
| `@sysopkit/libvirt/storage` | **Idempotent** `definePool`, `undefinePool`, `buildPool`, `startPool`, `destroyPool`, `setPoolAutostart`, `createVolume`, `deleteVolume`; `PoolConf` (`dir`), `VolumeConf`, `listPools`, `listVolumes`, `getVolumeInfo` |

Pure helpers (`parse*`/`serialize*`, config matching) run without a connector; lifecycle ops need a frame.
