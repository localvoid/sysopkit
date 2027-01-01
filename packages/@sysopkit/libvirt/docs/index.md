# @sysopkit/libvirt

Libvirt domain/network/storage ops over `virsh`, normalized TS configs instead of hand-written XML. **Bun-only** (`Bun.XML.parse`/`stringify`). Peer dep: `sysopkit`; every function runs in the ambient frame. All ops accept optional `{ uri?: string }` (`VirshOptions`, e.g. `'qemu:///system'`); omitted = virsh default connection.

## Docs in this directory

- [Matching, idempotency and boundaries](matching.md) — drift comparison, `undefined`=wildcard, `<uuid>` on redefine, raw-XML escape hatch, `DomainConf` coverage. Read when: a define redefines unexpectedly or rejects, or a device falls outside the model.
- [Lifecycle and inspection](lifecycle.md) — start/shutdown/snapshots/media, `updateNetwork` directives, pool/volume semantics, return values and no-op conditions. Read when: driving VM/network/storage state transitions.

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
| `@sysopkit/libvirt/domain` | **IDEMPOTENT** `defineDomain` (`{ domain: DomainConf }` or raw `{ name, xml, update? }`), `undefineDomain`; lifecycle/snapshots/media/inspection in [lifecycle](lifecycle.md); types `DomainConf`, `DomainDisk`, `DomainInterface`, `DomainFilesystem`, `DomainVideo`, `DomainInfo`; pure `serializeDomainXml`/`parseDomainXml`/`domainConfigMatches` |
| `@sysopkit/libvirt/network` | **IDEMPOTENT** `defineNetwork` (`{ network: NetworkConf }`, modes `nat\|isolated\|bridge`, or raw), `undefineNetwork`; always-acts `updateNetwork`; types `NetworkConf`, `NetworkDhcpRange`, `NetworkDhcpHost`, `NetworkInfo`; pure `serializeNetworkXml`/`parseNetworkXml`/`parseNetworkDhcpHosts`/`networkConfigMatches` |
| `@sysopkit/libvirt/storage` | **IDEMPOTENT** `definePool` (`{ pool: PoolConf }` — `dir` only — or raw), `undefinePool`, `buildPool`, `createVolume`, `deleteVolume`; types `PoolConf`, `VolumeConf`, `PoolInfo`, `VolumeInfo`; pure `serializePoolXml`/`parsePoolXml`/`serializeVolumeXml`/`parseVolumeInfo`/`poolConfigMatches` |

Pure helpers (`parse*`/`serialize*`/`*ConfigMatches`) run without a connector. Lifecycle/stateful ops need a frame.
