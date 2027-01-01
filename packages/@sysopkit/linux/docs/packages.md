# Packages

Select the module from `getOSInfo().id` (debian/ubuntu→apt, fedora→dnf5, rhel-family→dnf4, arch→pacman, alpine→apk) or pin per inventory group. Branching on OS identity beats probing (`sh('which dnf')` hides unsupported distros).

Common surface (all managers):

- `getInstalledPackages()` — local DB only, no repo metadata load. apt: `dpkg-query` → `{ name, version, arch }`; dnf4/5: `rpm -qa` → `{ name, epoch, version, release, arch }`; pacman: `pacman -Q` → `{ name, version }`; apk: `/lib/apk/db/installed` → `{ name, version }`.
- `installPackages({ packages, … })`, `removePackages({ packages, … })` — **IDEMPOTENT**: snapshot installed set, run manager, `emitChanged()` the diff. Dry-run = requested names ∩ snapshot, no solver run (pulled deps not predicted, names not repo-validated).
- `updatePackages({ packages? }?)` → `{ updated, installed, removed }`, emits one change per group. No/empty `packages` = full upgrade; named = only those packages (never installs missing names — apt `--only-upgrade`, pacman skips missing). Snapshot-diff detection; dry-run previews from the manager's upgradable listing mapped against snapshot+scope (new deps/removals not predicted).
- Pure parsers exported alongside (`parseDpkgQuery`, `parsePacmanList`, `parseApkDb`, …) — no connector needed.

## Per-manager deltas

| Manager (import) | install | remove | update |
| --- | --- | --- | --- |
| apt (`pkg/apt`) | `apt-get install` | `apt-get remove` (keeps config files); `autoremove: true` → `--auto-remove` | `apt-get update` first, then `full-upgrade` (full) / `install --only-upgrade` (named); dry-run preview via `apt list --upgradable` |
| dnf5 (`pkg/dnf5`, Fedora) | `dnf install`; `weakDependencies?: boolean = false` | `dnf remove` (cleans unused deps natively) | `dnf upgrade`; dry-run via `repoquery --upgrades` |
| dnf4 (`pkg/dnf4`, RHEL) | as dnf5 | as dnf5 | as dnf5; `DnfMainConf` differs from dnf5 (boolean `cacheonly`, `deltarpm`/`retries`/`strict`, extra `color_list_installed_*`) |
| pacman (`pkg/pacman`, Arch) | `pacman -Sy --needed` (refreshes DBs; up-to-date = no-op) | `pacman -R`; `autoremove: true` → `-Rs` | full: `pacman -Syu`; named: `-Sy --needed` for installed ones only; dry-run `pacman -Qu` |
| apk (`pkg/apk`, Alpine) | `apk add -U` (refreshes indexes) | `apk del` (purges orphaned deps) | `apk update` first, then upgrade (named also pulls needed deps); dry-run via `apk list --upgradable` (name-matched, no version parsing) |

Kernels on dnf are installonly — a kernel update lands under `installed`, not `updated`.

## Config types / RPM keys

- dnf4/dnf5 also export `DnfMainConf` (`[main]` of `/etc/dnf/dnf.conf`, all-optional INI-verbatim strings) and `DnfRepoConf` (`.repo` sections) — serialize via `serializeIni` (sysopkit), write with `createFile`.
- apt exports `AptRepo` (`{ line, type: 'deb'|'deb-src', url, distribution, components }`) for `sources.list` entries.
- `pkg/rpm` is lower-level RPM-DB plumbing, not an installer: `importRpmKey({ name, content })` writes to `/etc/pki/rpm-gpg/` then imports — **IDEMPOTENT**, skips if present; `hasRpmKey(key)`, `getRpmKeys()`; `getRpmVars(['%_arch', '%fedora'])` evaluates macros (consts `RPM_ARCH`, `RPM_HOST_CPU`, `RPM_OS`, `RPM_VENDOR`, `RPM_HOST`, `RPM_FEDORA_VERSION`).
