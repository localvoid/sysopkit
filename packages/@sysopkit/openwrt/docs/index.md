# @sysopkit/openwrt

Type-safe UCI types + serialization for OpenWrt. Peer deps: `sysopkit`, `@sysopkit/linux`. This package only builds config text — writing to the device and reloading services are sysopkit ops (`createFile`, `sh`).

## Docs in this directory

- [Modules](modules.md) — per-file import map, section `type:` literals, key types. Read when: choosing the subpath/type for a given `/etc/config/*` file.

## Pattern

```typescript
import { serializeUci } from '@sysopkit/openwrt/uci';
import type { UciNetwork } from '@sysopkit/openwrt/uci/network';
import { createFile } from 'sysopkit/op/file';
import { sh } from 'sysopkit/op/sh';

const config: UciNetwork = [
  {
    type: 'interface',
    name: 'lan',
    options: { device: 'br-lan', proto: 'static', ipaddr: '192.168.1.1', netmask: '255.255.255.0' },
  },
  {
    type: 'device',
    name: 'br-lan',
    options: { type: 'bridge' },
    lists: { ports: ['lan1', 'lan2'] },
  },
];

await createFile({ path: '/etc/config/network', content: serializeUci(config) });
await sh('service network reload'); // confirm the reload command on the target first
```

`UciSection<T> = { type: T, name?, options?: Record<string, string|number>, lists?: Record<string, string[]> }` — `name` present ⇒ named section, absent ⇒ anonymous. `serializeUci` emits `\toption k 'v'` / `\tlist k 'v'` lines, values single-quoted **without escaping** — a value containing `'` corrupts the file; numbers serialize verbatim.

## Always

- **Build the complete file.** `createFile` replaces content wholesale — a section left out of the array is deleted from the device. Carry over untouched sections (read the current file back first when unsure).
- **Match `type` strings exactly** (see [modules](modules.md)). They are the device contract; an unknown/misspelled type is silently ignored by the daemon.
- **`serializeUci` performs no schema validation.** Types check shapes at compile time only; read the on-device file back when a field's spelling is in doubt.
- **Reload per subsystem, confirmed on the target.** Commands vary by OpenWrt release/packages (`service network reload`, `service dnsmasq reload`, `ubus call system reload`, …) — check what the device accepts before applying.
