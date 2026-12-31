# Matching, idempotency and boundaries

## Matching and idempotency

- Define ops compare `virsh dumpxml` field-by-field and redefine **only on drift**. Fields left `undefined` in the desired config act as wildcards, so libvirt-assigned values (generated MACs, emulator paths, auto-added video/memballoon devices) never count as drift.
- Serializer output is fully explicit (defaulted bus/model/format written out); the parser keeps only the modeled subset. Disk targets default to `vdX`/`sdX` in order.
- A replacement define over an existing name requires the same explicit `<uuid>` — pass the `uuid` from `getDomain()` when redefining, otherwise libvirt rejects it.
- An ejected cdrom parses as `source: ''`.

## Boundaries

- Devices outside the normalized model (PCI passthrough, TPM, NUMA, …) and non-`dir` pools go through the raw XML path (`{ name, xml, update? }`) — the normalized model throws on them rather than guessing.
- `updateNetwork` always acts (live `net-update`); gate it on observed state when convergence matters.
- `deleteVolume` is a no-op when the volume is absent; `buildPool` reads the path from the pool XML and no-ops when built.
