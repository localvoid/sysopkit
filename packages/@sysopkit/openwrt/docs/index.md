# @sysopkit/openwrt

Type-safe UCI types and serialization for OpenWrt. Peer dependencies: `sysopkit`, `@sysopkit/linux`. This package only builds config text — writing it to the device and reloading services are `sysopkit` ops (`createFile`, `sh`).

Docs in this directory:

- [Modules](modules.md) — per-file import map and key types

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
await sh('service network reload'); // confirm the reload command on the target
```

`UciSection<T>` is `{ type, name?, options?, lists? }` — `name` present makes a named section, absent makes an anonymous one. `options` values are strings on the wire (numbers serialize verbatim).

## Rules

- **Build the complete file.** `createFile` replaces the content, so a section left out of the array is a section deleted from the device. Carry over sections you are not changing.
- **Match `type` strings exactly.** They are the device contract; an unknown or misspelled type is silently ignored by the daemon.
- **`serializeUci` does not validate** against the device's UCI schema. Read the file back from the device when a field's spelling is in doubt.
- **Reload per subsystem, confirmed on the target.** Commands vary by OpenWrt version and installed packages (`service network reload`, `ubus call system reload`, …) — check what the device accepts before applying.
