# Operations

Idempotent where marked; everything else runs on every pass. Pure helpers (`parse*`/`serialize*`) run anywhere; command-running ops need a frame. `sh`/`exec` throw `ExecError` on non-zero exit except exit codes 64–78.

| Module | Import | Highlights |
| --- | --- | --- |
| `exec` | `sysopkit/op/exec` | `spawn(cmd, signal?)`, `exec(cmd, opts?)` |
| `sh` / `bash` | `sysopkit/op/sh`, `sysopkit/op/bash` | `sh(script, opts?)` via `sh -c` |
| `file` | `sysopkit/op/file` | **Idempotent** `createFile`, `createDir`, `createLink`; `readFile`, `writeFile`, `deleteFile`, `deleteDir`, `touchFile`, `sha256` |
| `users` | `sysopkit/op/users` | **Idempotent** `createUser`, `deleteUser`, `createGroup`, `deleteGroup`; `getCurrentUser`, `parsePasswdFile`, `parseGroupFile` |
| `rsync` | `sysopkit/op/rsync` | `rsyncPush(options)`, `rsyncPull(options)` |
| `curl`, `tar` | `sysopkit/op/curl`, `sysopkit/op/tar` | `curl({ url, … })`; `tar`, `untar` |
| `temp` | `sysopkit/op/temp` | `withTempFile(fn, opts?)`, `withTempDir(fn, opts?)` — scoped cleanup |
| `ini`, `mount`, `net`, `ssh` | `sysopkit/op/ini` etc. | serializers (`serializeIni`, `parseFstab`/`serializeFstab`, `parseHosts`/`serializeHosts`, `serializeSshConf`) + `mount`/`umount`/`mountInfo` |
| `which` | `sysopkit/op/which` | `which(name)`, `tryWhich(name)`, `resolveTools(names)` via `command -v` |
