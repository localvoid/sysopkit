# Config serializers and kernel

## Serializers

- Serializers (`sysctl`, `limits`, `sudoers`, fwupd/iwd types) are pure: parse/serialize without a connector, and they do not validate. A bad sudoers rule is written faithfully — validate after writing (`visudo -c` via `sh`) before reporting success.

## Kernel

- `kexecExec()` reboots the target into the loaded kernel and detaches by default. Run it only behind an explicit flag, and verify the result out-of-band (e.g. `/proc/cmdline`).
