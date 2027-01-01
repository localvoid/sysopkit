# Operations

Command-running ops need a frame; pure `parse*`/`serialize*` helpers run anywhere. Marked **IDEMPOTENT** = detects drift, emits `CHANGE_EVENT` only on change, dry-run emits predicted change and modifies nothing. Everything else acts every run. General exceptions in [context-events](context-events.md): `tar`/`untar`/`cp` skip the action in dry-run but always emit; stdout-mode `curl` always runs.

| Module | Import | Functions |
| --- | --- | --- |
| shell | `sysopkit/op/{exec,sh,bash}` | `spawn`, `exec`, `sh`, `bash`, `$_`, `ShellError`, `ExecError` |
| file | `sysopkit/op/file` | **IDEMPOTENT** `createFile`, `createDir`, `createLink`, `deleteFile`, `deleteDir`, `deleteLink`, `touchFile`; `readFile`/`tryReadFile`(+`Buffer`), `writeFile`, `getFileStat`, `getPathInfo`, `findFiles`, `sha256`, `sha512`, `cp` |
| users | `sysopkit/op/users` | **IDEMPOTENT** `createUser`, `deleteUser`, `createGroup`, `deleteGroup`; `getCurrentUser`, pure `parsePasswdFile`/`parseGroupFile` (+`PASSWD_PATH`/`GROUP_PATH`) |
| transfer | `sysopkit/op/{rsync,curl,tar}` | `rsyncPush`/`rsyncPull` (**IDEMPOTENT**), `curl`, `tar`/`untar` |
| temp | `sysopkit/op/temp` | `withTempFile`, `withTempDir` |
| system | `sysopkit/op/{mount,which}` | `mount`/`umount`/`mountInfo` (**IDEMPOTENT**), pure `parseFstab`/`serializeFstab`; `which`, `tryWhich`, `resolveTools` |
| serializers | `sysopkit/op/{ini,net,ssh}` | pure `serializeIni`, `parseHosts`/`serializeHosts` (+`HOSTS_PATH`), `serializeSshConf` (+`SSHD_CONF_PATH`) |

## Shell: `exec` / `sh` / `bash`

- `spawn(cmd: string[], signal?) → Promise<Process>` — raw connector spawn, argv semantics per transport (SSH joins+shell-quotes, podman verbatim). No frame of its own: throws in caller's frame.
- `exec(cmd, opts?) → { exitCode, stdout, stderr }`; throws `ExecError` (carries `cmd[]`, `exitCode`, `stdout`, `stderr`) on non-zero exit. `ExecOptions`: `stdin?: string|Uint8Array`, `stdout?/stderr?: 'text'|'buffer'` (default `'text'`), `signal?`.
- `sh(script, opts?)` / `bash(script, opts?)` — `sh -c` / `bash -c`; same opts/return; throws `ShellError extends ExecError` on non-zero exit **outside 64–78** (64–78 pass silently). No shell at all ⇒ no interpolation safety: quote interpolated values with `$_` from `sysopkit/op/sh` (`sh(\`cat ${$_(path)}\`)`).
- `which(name)` → absolute path, throws if missing (resolve at runtime, paths drift); `tryWhich(name)` → `undefined` if missing (still throws on malformed names); `resolveTools(names)` → paths in order, throws on first missing. All via `command -v`.

## File

Common create opts: `path*`, `mode?` (number, e.g. `0o644`), `user?`, `group?`, `atime?`, `mtime?`, `attributes?: string[]` (`chattr` flags).

- `createFile({ path, content: string|Uint8Array, type?: 'file', ...common })` — SHA256 content compare; metadata (mode/owner/times/attrs) updated only when drifted.
- `createDir({ path, recursive?, ...common })`, `createLink({ path, target*, ...common })` (target compared via `readlink`).
- `deleteFile({ path })`, `deleteDir({ path, recursive? })`, `deleteLink({ path })` — no-ops when absent.
- `readFile(path)` throws if missing; `tryReadFile(path)` → `undefined` (+ `readFileBuffer`/`tryReadFileBuffer`). `writeFile(path, content)` — `cat >`, **not** idempotent, ignores dry-run (bare plumbing).
- `touchFile({ path })` — `touch`, creates if missing.
- `getFileStat(path)` → type/user/group/mode/timestamps/size. `getPathInfo(path)` → `PathInfo | undefined` + `PathType`, `PATH_READABLE|PATH_WRITABLE|PATH_EXECUTABLE` masks.
- `findFiles({ dir, minDepth?, maxDepth?, name?, type?, followSymlinks? = false })` → `FoundFile[]`; missing dir → `[]`.
- `sha256(path)` / `sha512(path)`.
- `cp({ src: string|string[], dst, recursive?, force?, archive?, preserve?, reflink?/sparse?: 'always'|'auto'|'never' })` — always copies + emits (non-idempotent; dry-run skips action, still emits). Multi-src copies into a `dst` directory. GNU coreutils flags only for reflink/sparse.

## Users

- `createUser({ user, uid?, gid?, home?, shell?, gecos?, system?, groups?: string[] })` — `groups` ensures membership via `usermod -aG` (append-only, never removes; groups **must already exist** — `createGroup` first). Exact member lists ⇒ `createGroup({ members })`.
- `createGroup({ name, gid?, members?, system? })` — creates or reconciles gid/members. `deleteUser({ user })` / `deleteGroup({ name })`.
- `parsePasswdFile(text)` / `parseGroupFile(text)` — pure (`UserInfo`/`GroupInfo`); `PASSWD_PATH = '/etc/passwd'`, `GROUP_PATH = '/etc/group'`. `getCurrentUser()` runtime fact (no exported `getUserInfo` — parse `PASSWD_PATH` via `readFile` yourself).

## Transfer / temp / mount

- `rsyncPush({ src, dst, flags?, remove? = true, user?, group?, usermap?, groupmap?, rsyncPath? })` / `rsyncPull(...)` → `RsyncEntry[] { type: 'file'|'directory'|'symlink', action: 'sent'|'created'|'touched'|'deleted', path }`. Defaults: `-a` when `flags` unset, `--delete` unless `remove: false`; `--dry-run` auto-appended in dry-run. Runs locally with `conn.rsh` as `-e` — SSH-style transports only; podman ⇒ use `sh`/`tar`.
- `curl({ url, path?, user?, headers?: string[], cookies?, insecure?, fail?, followRedirects?, silent? = true })` — with `path`: downloads to file (`-sS` default; progress silenced, errors shown; `silent: false` restores), skips in dry-run, emits `curl downloaded`; without `path`: returns body as `string`, always runs (even dry-run). Trace verbosity.
- `tar({ src, dst, exclude?: string[] })` / `untar({ src, dst, exclude? })` — `-ac` / `-ax` with `--exclude`s; emits on **every** run (dry-run: emits only). Trace verbosity.
- `withTempFile(fn, { content?, template? })` / `withTempDir(fn, { template? })` — `mktemp`/`mktemp -d`, callback gets path, cleanup in `finally` (needs a live connection; connection loss orphans the file to `/tmp` aging). No dry-run check, no change events — gate/report yourself. Use when a command needs a real path (`cmd <file>`), since stdin can't be reopened by path on every transport.
- `mount({ src?, path, fstype?, bind?, rbind?, rslave?, mkdir?, noCanonicalize?, propagation? })` — idempotent via `findmnt`/file identity (bind mounts compare inode). Propagation-only remount: omit `src`. `umount({ path, recursive?, lazy?, ignoreErrors? })` — submount-aware pre-check (detaches orphaned children even if `path` itself is unmounted). `mountInfo({ path })` → `MountInfo | null` (pure `parseFindmntInfo`). `parseFstab`/`serializeFstab(entries, opts?)` + `FSTAB_PATH` — pure.

## Serializers (pure, no validation)

Write output with `createFile`, then restart/reload the owning service yourself (see `@sysopkit/linux` docs for per-daemon specifics).

- `serializeIni(data)` (`op/ini`) — objects → INI text; section values `string|number`.
- `parseHosts(text)` → `HostsEntry[]`; `serializeHosts(entries)` (`op/net`). Entry: `{ ip, aliases }`.
- `serializeSshConf(config)` (`op/ssh`) — `{ 'Host x': { Key: value } }` → `ssh_config` text (serialize-only; no parser).
