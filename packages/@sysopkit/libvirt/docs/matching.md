# Matching, idempotency and boundaries

## Drift comparison (all `define*`)

- Normalized defines compare `virsh *dumpxml` against the desired config **field-by-field** and redefine **only on drift**.
- Fields left `undefined` in the desired config are **wildcards**: libvirt-assigned values (generated MACs, emulator path, auto-added video/memballoon devices, auto `virbrN` bridge names) never count as drift.
- Serializer output is fully explicit (defaulted bus/model/format written out); parsers (`parseDomainXml`, `parseNetworkXml`, `parsePoolXml`) keep only the modeled subset, so read-modify-write through the normalized model **drops unmodeled fields**.
- Disk targets default to `vdX`/`sdX` in order; unset interface models default to `virtio`; graphics default to spice with no listener; omitted `video` writes no `<video>` (libvirt adds its default, usually `cirrus` — set `video.model: 'virtio'` for modern guests).
- An ejected cdrom parses as `source: ''`.

## Boundaries / raw XML

Devices outside the normalized model — PCI passthrough, TPM, NUMA tuning, non-`dir` pools (storage), static DHCP hosts/DNS forwarders/portgroups/`route`|`open` forwarding (network) — go through the raw path `{ name, xml, update? }`: defines by **existence only** (libvirt reformats XML on define, so raw XML can't be compared semantically); pass `update: true` to force redefine over an existing definition.

## Domain specifics

- Replacement define over an existing name requires the same explicit `<uuid>` — carry `uuid` from `getDomain()` into the new config, otherwise libvirt rejects the redefine.
- `DomainConf` covers: type/arch/machine, `uuid`, UEFI via `firmware { loader, template, secure? }` (`secure: 'yes'|'no'` → `<loader secure=…>`; `undefined` omits the attribute), direct kernel boot (`kernel`/`initrd`/`cmdline`), CPU mode, boot order, `virtio|scsi|sata|ide` `disk`+`cdrom` devices, network/bridge interfaces, 9p shares (`filesystems: [{ source, target, readonly? }]` → passthrough mount), spice/vnc graphics, `video { model, vramKiB?, heads?, primary? }`, serial consoles, guest-agent channel (`agent: true`). Firmware-autoselection markup (`os/@firmware='efi'`) parses via its explicit loader/nvram pair and is never serialized.
- Switching secure-boot firmware variants: `getDomain()` → rewrite `firmware.loader`/`template`, set `secure: false`, `defineDomain` with the round-tripped `uuid`; `undefineDomain({ removeNvram: true })` first — VARS contents are incompatible across secboot/non-secboot builds.
