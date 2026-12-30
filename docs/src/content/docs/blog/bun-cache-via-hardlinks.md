---
title: Clearing Orphaned Bun Cache Entries by Hard Link Count
description: The Bun install cache accumulates stale package versions from upgrades and removed dependencies until it grows into gigabytes, while bun pm cache rm deletes everything and forces full re-downloads. A surgical cleanup that removes only orphaned entries keeps the rest of the cache warm.
date: 2026-12-30
authors:
  - localvoid
tags:
  - bun
  - javascript
  - disk-usage
  - tips
  - bash
excerpt: Stale Bun cache versions pile up after upgrades and dependency removals. Remove only the orphaned entries instead of wiping the whole cache and re-downloading everything.
---

The Bun install cache accumulates every downloaded package version. It lives at `~/.bun/install/cache` by default, or at `$BUN_INSTALL/install/cache` when `BUN_INSTALL` is set. Upgrades and removed dependencies leave stale versions behind, and the cache grows into gigabytes. `bun pm cache rm` deletes everything and forces a full re-download on the next install. What you want instead is surgical cleanup: remove only the extracted packages that no project references anymore, and keep the rest warm in the cache.

Whether a cache entry is still in use turns out to be something the filesystem already tracks, as long as projects reference the cache with hard links. With `install.globalStore = false`, you can find orphaned entries by counting hard links alone. Disabling the global store does not disable the global cache. The cache remains the one shared download store for every project. Only how projects reference it changes, from symlinks to hardlinks. Each project materializes its packages locally by hardlinking files from the extracted cache copies, so a cache file's link count drops to 1 when the last project copy goes away. The script below deletes exactly those directories.

An earlier post, [Clearing Orphaned Bun Cache Entries](/blog/bun-clear-cache/), worked around the global store by scanning project symlinks to find live entries. That approach is only needed while the global store is enabled. The script below replaces it.

## Turn off the global store

Bun reads a global config file at `$HOME/.bunfig.toml`, or at `$XDG_CONFIG_HOME/.bunfig.toml` when `XDG_CONFIG_HOME` is set:

```toml title="$HOME/.bunfig.toml"
[install]
globalStore = false
```

With the global store enabled, Bun materializes each package once into a global virtual store at `<cache>/links/<entry>/`, and a project's `node_modules/.bun/<entry>` is a symlink into it. The extracted cache copy at `<name>@<version>@@@1/` is hardlinked from that store entry, so its files keep a link count of at least 2 from inside the cache itself. The hard link test can never fire.

With the global store disabled, the isolated linker materializes each entry under the project itself, at `node_modules/.bun/<entry>/node_modules/<name>/`. On Linux it hardlinks the files from the extracted cache copy, provided both live on the same filesystem. Top-level `node_modules/<name>` entries then symlink into the per-project `.bun` directory.

The cache stays global and shared in both modes. It holds the same extracted `@@@` copies and `.npm` manifests, downloaded once for all projects. The global store is only a materialization layer on top of it. Enabled, projects symlink into `<cache>/links/<entry>/`. Disabled, projects get real `.bun` directories whose files are hardlinks back to those same global cache copies. Same inodes either way. The difference is the link topology, and that difference is what makes the hard link count meaningful again.

:::note[Side benefit]
Paths get shorter and simpler. Enabled store entries carry a hash suffix, for example `typescript@7.1.2-be045da656760aa9`, and the real files sit one level deeper under `<cache>/links/<entry>/`. Disabled, the entry is just `typescript@7.1.2` under the project's own `.bun` directory. Only peer dependency variants keep a hash suffix in either mode. Shorter, predictable paths also cost fewer tokens when an AI agent lists, searches, or reads files, since every tool result repeats the full path.
:::

One filesystem is a hard requirement for that tracking to work. The cache and every project that uses it must live on the same filesystem. Hard links cannot cross filesystem boundaries, so Bun falls back to full copies for a project on another device or mount. A copied file shares no inode with the cache copy. Its cache entry stays at a link count of 1, and the count no longer tracks that project's usage at all.

Existing installs keep their old shape until you reinstall. For each project, remove `node_modules` and run `bun install` again:

```bash
rm -rf node_modules
bun install
```

Deleting the whole cache directory once is the faster migration if you reinstall everything anyway. Projects whose `.bun` entries symlink into the old `links/` store stay broken until their reinstall recreates them.

You can confirm the mechanism on any installed package. Both paths name the same inode:

```text
$ stat -c '%h %i %n' \
    ~/project/node_modules/.bun/is-number@7.0.0/node_modules/is-number/package.json \
    ~/.bun/install/cache/is-number@7.0.0@@@1/package.json
2 19949271 /home/user/project/node_modules/.bun/is-number@7.0.0/node_modules/is-number/package.json
2 19949271 /home/user/.bun/install/cache/is-number@7.0.0@@@1/package.json
```

Remove the project's `node_modules` and the cache file drops to a link count of 1. Nothing references it anymore, so the script can delete its directory.

## The script

```bash
#!/usr/bin/env bash
set -euo pipefail
shopt -s nullglob

# Remove obsolete entries from Bun's install cache.
#
# Assumes install.globalStore = false (~/.config/.bunfig.toml): Bun's
# isolated linker materializes each project under node_modules/.bun/ by
# hardlinking files from the extracted cache copies
# (<name>@<version>@@@1/) on the same filesystem, so a cache file's nlink
# drops to 1 once no project copy remains and the hardlink test below is
# ground truth. Projects on another filesystem get full copies instead
# (nlink == 1 while still in use; deleting the cache entry then only loses
# the cache, the project copy is independent).
#
# Hash-named *.npm tarball blobs are left alone: the cache records no
# package mapping for them that can be read back portably.
#
# Usage: bun-clear-cache [--dry-run]

usage() {
    echo "Usage: bun-clear-cache [--dry-run]"
    echo "  --dry-run     print what would be removed, remove nothing"
}

dry_run=0
for arg in "$@"; do
    case "$arg" in
        -n | --dry-run) dry_run=1 ;;
        -h | --help)
            usage
            exit 0
            ;;
        --) ;;
        *)
            echo "Error: unknown argument: $arg" >&2
            usage >&2
            exit 2
            ;;
    esac
done

[ -n "${HOME:-}" ] || {
    echo "Error: HOME is not set" >&2
    exit 1
}

BUN_CACHE_DIR="${BUN_CACHE_DIR:-${BUN_INSTALL_CACHE_DIR:-${BUN_INSTALL:-$HOME/.bun}/install/cache}}"

if [ ! -d "$BUN_CACHE_DIR" ]; then
    echo "Error: Bun cache directory not found: $BUN_CACHE_DIR" >&2
    exit 1
fi

# --- Remove obsolete extracted @@@ dirs ------------------------------------
# A cache file with no extra hardlinks is referenced by no project copy.

patterns=(
    "$BUN_CACHE_DIR/*@@@*/"
    "$BUN_CACHE_DIR/@*/*@@@*/"
)

for pattern in "${patterns[@]}"; do
    # shellcheck disable=SC2086 -- intentional glob expansion
    for dir in $pattern; do
        [ -d "$dir" ] || continue
        linked_files=$(find "$dir" -type f -links +1 2>/dev/null | wc -l) || continue

        if [ "$linked_files" -eq 0 ]; then
            if [ "$dry_run" -eq 1 ]; then
                echo "Would remove: $dir"
            else
                echo "Removing: $dir"
                rm -rf -- "$dir"
            fi
        fi
    done
done

# --- Clean up dangling index symlinks and empty dirs -----------------------

if [ "$dry_run" -eq 1 ]; then
    find "$BUN_CACHE_DIR" -mindepth 1 -xtype l -print 2>/dev/null
    find "$BUN_CACHE_DIR" -mindepth 1 -type d -empty -print 2>/dev/null
else
    find "$BUN_CACHE_DIR" -mindepth 1 -xtype l -delete
    find "$BUN_CACHE_DIR" -mindepth 1 -type d -empty -delete
fi
```

## How detection works

The two patterns cover unscoped packages (`name@version@@@1/`) and scoped packages (`@scope/name@version@@@1/`). For each extracted directory, the script counts files with more than one hard link:

```bash
linked_files=$(find "$dir" -type f -links +1 | wc -l)

if [ "$linked_files" -eq 0 ]; then
    echo "Removing: $dir"
    rm -rf -- "$dir"
fi
```

A count of zero means no project copy hardlinks any file in the directory. The version is orphaned, usually after an upgrade or a dependency removal, and the script deletes it. Any nonzero count keeps the whole directory, so a partially shared package is never removed.

The link count comes from the inode itself, maintained by the filesystem on every link and unlink. No reverse index of who links where is needed, and no filesystem specific tooling either. Btrfs backrefs can list the paths behind an inode, but `find -links +1` reads the count directly, so this script never needs the paths.

The last pass cleans up what deletion leaves behind. Version alias symlinks such as `name/1.2.3@@@1` dangle when their target goes away, and `-xtype l` matches only symlinks whose target no longer exists. A second pass removes directories that deletion left empty, such as a scope directory whose last package was removed. Both passes print their candidates under `--dry-run` instead of deleting them.

The hash-named `.npm` manifest files in the cache match neither pattern and stay untouched. Their filenames carry no package mapping that can be read back portably, and Bun needs them for resolution.

## Limits

- The cache and your projects must share one filesystem for the count to track usage. A project on another device or mount gets full copies instead of hardlinks, so its cache entries show a link count of 1 while the project still uses its copy. Deleting such an entry only loses the cache. The installed project keeps its independent copy and recovers it with a reinstall if a later `bun install` needs the cache entry again.
- Re-enabling the global store breaks the assumption. Store entries under `links/` then hold a second hardlink on every extracted file, and the test degenerates into a conservative no-op for those packages.
- Do not run the script while `bun install` runs. A package mid-extraction has no project references yet and looks orphaned.
- Run `--dry-run` first. It prints every candidate and changes nothing. The script is idempotent, so a second run after a cleanup finds nothing.

## Global packages belong in their own project

Registering a local package with `bun link` creates a symlink in the global install dir, at `$BUN_INSTALL/install/global/node_modules/<name>`, pointing at the source directory. That registration is not a dependency in the global `package.json` and not an entry in the global lockfile.

This matters if your cache cleanup also prunes the global dir. `bun prune` deletes everything in `node_modules` that the lockfile would not install, and it treats link registrations exactly like stray packages. A project with `"some-package": "link:some-package"` then fails to resolve the link on its next install. The script above therefore does not prune the global dir.

The cleaner setup is to stop using `bun install -g` for your tools. Create an ordinary project for them, install into it, and put its `.bin` directory on your `PATH`:

```bash
mkdir -p ~/tools/bun-global
cd ~/tools/bun-global
printf '{"name":"bun-global","private":true}\n' > package.json
bun add oxlint typescript
```

```bash
export PATH="$HOME/tools/bun-global/node_modules/.bin:$PATH"
```

Put the `export` line in your shell startup file. The tools then run by name from any directory, and you manage them like any other project with `bun add`, `bun update`, and `bun remove` inside `~/tools/bun-global`. Two things fall out of this layout:

- `bun prune` is safe to run in that project. It prunes against the project's own lockfile, and your `bun link` registrations live in the separate global install dir, untouched.
- Cache cleanup needs no special case for global tools. Their files materialize under the tools project's `node_modules/.bun/` and hardlink from the cache like any other project's, so the hard link test covers them with no scanning.

If you do not use `bun link` registrations at all, you can skip the separate project and keep the global prune instead. Add this before the cache scan, guarded so a dry run stays read-only:

```bash
if [ "$dry_run" -eq 0 ]; then
    bun prune --cwd "${BUN_INSTALL:-$HOME/.bun}/install/global"
fi
```

Pruning the global dir drops stale global packages first, so their hardlinks disappear and the cache test reclaims their entries in the same run. Accept the trade-off knowingly: the prune also deletes any `bun link` registrations in that dir, and you re-register them by running `bun link` in each source package afterwards.

## Usage

```bash
chmod +x ~/.local/bin/bun-clear-cache
bun-clear-cache --dry-run
bun-clear-cache
```

The cache location resolves from `BUN_CACHE_DIR`, then `BUN_INSTALL_CACHE_DIR`, then `${BUN_INSTALL}/install/cache`, then the Bun default `~/.bun/install/cache`. The script aborts if the resolved directory does not exist. Override it per run with `BUN_CACHE_DIR=/path/to/cache bun-clear-cache` when needed.
