---
title: Clearing Orphaned Bun Cache Entries
description: A small Bash script that removes only unused entries from the Bun install cache. It finds live packages through node_modules/.bun symlinks, deletes unreferenced global-store entries, then applies the hard-link test to extracted directories.
date: 2026-09-22
lastUpdated: 2026-12-10
authors:
  - localvoid
tags:
  - bun
  - javascript
  - disk-usage
  - tips
  - bash
excerpt: Surgical cleanup of the Bun install cache for the isolated linker. Delete unreferenced global-store entries first, then orphaned extracted packages.
---

The Bun install cache accumulates every downloaded package version. It lives at `~/.bun/install/cache` by default, or at `$BUN_INSTALL/install/cache` when `BUN_INSTALL` is set. Upgrades and removed dependencies leave stale versions behind, and the cache grows into gigabytes. `bun pm cache rm` deletes everything and forces a full re-download on the next install. The script below takes a surgical approach. It removes only the global-store entries and extracted packages that no project references.

## Updated

The original version of this post tested extracted packages with hard-link counts alone. That test stopped finding anything after Bun 1.4.

Bun 1.3 made the isolated linker the default for workspaces. Bun 1.4 made isolated installs use a global virtual store. Bun now materializes each package once under `cache/links/<entry>/` and hard-links the extracted `name@version@@@1/` copy from there. Projects hold no file hard links at all. Each project symlinks `node_modules/.bun/<entry>` to its store entry. Every extracted file therefore keeps a link count of at least 2 from inside the cache itself, even after the last project stops using it. On my cache the old test kept all 199 extracted directories and removed none. Most of the cache had also moved outside the old glob patterns, into 1,912 `links/` entries.

The script now finds live entries through project `.bun` symlinks, deletes unreferenced store entries first, and only then applies the hard-link test to extracted directories. With the dead store entries gone, a remaining extra hard link means a real project copy again.

The full script, for reference:

```bash
#!/usr/bin/env bash
set -euo pipefail
shopt -s nullglob

# Remove obsolete entries from Bun's install cache.
#
# Bun's isolated linker (the default for workspaces) materializes packages
# once into a global store at $BUN_CACHE_DIR/links/<entry>/ and projects
# symlink node_modules/.bun/<entry> -> <entry>. Extracted cache copies
# (<name>@<version>@@@1/) are hardlinked from links/, so their files always
# have nlink >= 2 while a links entry exists and the old hardlink test alone
# can never fire. So: collect the links entries referenced by project .bun
# symlinks (plus entries reachable from those entries' internal symlinks),
# delete unreferenced links entries first, then apply the hardlink test to
# @@@ dirs -- with dead links entries gone, a remaining extra hardlink means
# a real project copy (hoisted or per-project isolated install).
#
# Hash-named *.npm tarball blobs are left alone: the cache records no
# package mapping for them that can be read back portably.
#
# Usage: bun-clear-cache [--dry-run] [PROJECT_ROOT ...]
# Default PROJECT_ROOT is $HOME, scanned with find(1) while pruning VCS,
# dependency and other generated directories. Requires only bash + GNU
# find/readlink (no plocate database, no btrfs ioctls).

usage() {
    echo "Usage: bun-clear-cache [--dry-run] [PROJECT_ROOT ...]"
    echo "  --dry-run     print what would be removed, remove nothing"
    echo "  PROJECT_ROOT  project trees to scan for node_modules/.bun symlinks"
    echo "                (default: \$HOME; the global install dir and the"
    echo "                cache's own .bunx-* dirs are always scanned)"
}

dry_run=0
roots=()
for arg in "$@"; do
    case "$arg" in
        -n | --dry-run) dry_run=1 ;;
        -h | --help)
            usage
            exit 0
            ;;
        --) ;;
        -*)
            echo "Error: unknown option: $arg" >&2
            usage >&2
            exit 2
            ;;
        *) roots+=("$arg") ;;
    esac
done

[ -n "${HOME:-}" ] || {
    echo "Error: HOME is not set" >&2
    exit 1
}

BUN_CACHE_DIR="${BUN_CACHE_DIR:-${BUN_INSTALL_CACHE_DIR:-${BUN_INSTALL:-$HOME/.bun}/install/cache}}"
BUN_GLOBAL_DIR="${BUN_INSTALL:-$HOME/.bun}/install/global"

if [ ! -d "$BUN_CACHE_DIR" ]; then
    echo "Error: Bun cache directory not found: $BUN_CACHE_DIR" >&2
    exit 1
fi

# Canonicalize so prefix/path checks against find and readlink -f output
# hold even when BUN_CACHE_DIR itself contains symlinked components.
BUN_CACHE_DIR=$(readlink -f "$BUN_CACHE_DIR")
BUN_LINKS_DIR="$BUN_CACHE_DIR/links"

if [ "$dry_run" -eq 0 ] && [ -d "$BUN_GLOBAL_DIR" ]; then
    bun prune --cwd "$BUN_GLOBAL_DIR"
fi

# --- Discover node_modules/.bun directories -------------------------------

declare -A bun_dirs=()

add_bun_dir() {
    if [ -d "$1" ]; then
        bun_dirs["$1"]=1
    fi
}

# Global installs.
add_bun_dir "$BUN_GLOBAL_DIR/node_modules/.bun"

# bunx execution caches live inside the cache dir itself; scan only them,
# bounded by depth, so links entries they reference stay live.
for bunx in "$BUN_CACHE_DIR"/.bunx-*; do
    [ -d "$bunx" ] || continue
    while IFS= read -r -d '' d; do
        bun_dirs["$d"]=1
    done < <(find "$bunx" -maxdepth 6 -type d -name .bun -path '*/node_modules/.bun' -print0 2>/dev/null)
done

# Project roots: report every node_modules dir without descending into it,
# keeping only those with a .bun child. Prune VCS/dependency/generated
# trees (and the cache/global dirs handled above) to keep the walk small.
if [ "${#roots[@]}" -eq 0 ]; then
    roots=("$HOME")
fi

for root in "${roots[@]}"; do
    if [ ! -d "$root" ]; then
        echo "Warning: skipping missing root: $root" >&2
        continue
    fi
    while IFS= read -r -d '' nm; do
        add_bun_dir "$nm/.bun"
    done < <(find "$root" \
        \( -name .git -o -name .hg -o -name .svn \
        -o -name .cache -o -name .local -o -name .cargo -o -name .rustup \
        -o -name .mozilla -o -name .npm -o -name .pnpm-store \
        -o -name .venv -o -name venv -o -name target \
        -o -name __pycache__ -o -name .tox -o -name '.bunx-*' \
        -o -path "$BUN_CACHE_DIR" -o -path "$BUN_GLOBAL_DIR" \) -prune \
        -o -type d -name node_modules -print0 -prune 2>/dev/null)
done

# --- Collect live links entries -------------------------------------------

declare -A live=()

for bun_dir in "${!bun_dirs[@]}"; do
    for link in "$bun_dir"/*; do
        [ -L "$link" ] || continue
        target=$(readlink "$link") || continue
        entry=${target%/}
        entry=${entry##*/}
        if [ -d "$BUN_LINKS_DIR/$entry" ]; then
            live["$entry"]=1
        fi
    done
done

# Expand through symlinks inside live entries (a live entry links its
# dependencies as ../../<dep-entry>/node_modules/<dep>).
queue=("${!live[@]}")
declare -A scanned=()
i=0
while [ "$i" -lt "${#queue[@]}" ]; do
    entry="${queue[$i]}"
    i=$((i + 1))
    [ -n "${scanned[$entry]:-}" ] && continue
    scanned["$entry"]=1
    entry_dir="$BUN_LINKS_DIR/$entry"
    [ -d "$entry_dir" ] || continue
    while IFS= read -r -d '' link; do
        resolved=$(readlink -f "$link" 2>/dev/null) || continue
        case "$resolved" in
            "$BUN_LINKS_DIR"/*)
                rest="${resolved#"$BUN_LINKS_DIR"/}"
                dep="${rest%%/*}"
                if [ -n "$dep" ] && [ -z "${live[$dep]:-}" ]; then
                    live["$dep"]=1
                    queue+=("$dep")
                fi
                ;;
        esac
    done < <(find "$entry_dir" -type l -print0 2>/dev/null)
done

# --- Remove unreferenced links entries ------------------------------------

if [ -d "$BUN_LINKS_DIR" ]; then
    link_entries=("$BUN_LINKS_DIR"/*)
    if [ "${#link_entries[@]}" -gt 0 ] && [ "${#live[@]}" -eq 0 ]; then
        echo "Error: found no live cache/links references under: ${roots[*]}" >&2
        echo "Refusing to delete $BUN_LINKS_DIR entries; pass project roots explicitly." >&2
        exit 1
    fi

    removed_links=0
    kept_links=0
    for entry_dir in "${link_entries[@]}"; do
        [ -d "$entry_dir" ] || continue
        entry=${entry_dir##*/}
        if [ -n "${live[$entry]:-}" ]; then
            kept_links=$((kept_links + 1))
            continue
        fi
        if [ "$dry_run" -eq 1 ]; then
            echo "Would remove: $entry_dir"
        else
            echo "Removing: $entry_dir"
            rm -rf -- "$entry_dir"
        fi
        removed_links=$((removed_links + 1))
    done
    if [ "$dry_run" -eq 1 ]; then
        echo "links: kept $kept_links, would remove $removed_links"
    else
        echo "links: kept $kept_links, removed $removed_links"
    fi
fi

# --- Remove obsolete extracted @@@ dirs ------------------------------------
# Real run: dead links entries are already gone, so nlink is ground truth.
# Dry run: links entries still exist, so an @@@ dir whose only extra links
# come from a dead entry cannot be judged yet; report it as pending instead
# of removable (unless a live entry references it, in which case keep).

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
            continue
        fi

        if [ "$dry_run" -eq 1 ]; then
            # Pending unless a live links entry shares this package.
            base=${dir%/}
            key=${base##*/}
            key=${key%@@@1}
            parent=${base%/*}
            parent=${parent##*/}
            case "$parent" in
                @*) key="$parent+$key" ;;
            esac
            has_live=0
            for cand in "$BUN_LINKS_DIR/$key-"* "$BUN_LINKS_DIR/$key+"*; do
                [ -d "$cand" ] || continue
                cand_entry=${cand##*/}
                if [ -n "${live[$cand_entry]:-}" ]; then
                    has_live=1
                    break
                fi
            done
            if [ "$has_live" -eq 0 ]; then
                echo "Would re-check after links cleanup: $dir"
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

## Bun cache layout

The cache directory contains four kinds of entries:

- `<hash>.npm` files. Registry manifest metadata (`bun-npm-manifest-cache` format: version lists and tarball URLs), keyed by content hash (for example, `009c472d14d8a98f.npm`). These are not package archives. No local tarballs are stored in the cache.
- Extracted directories. Unpacked packages named `name@version@@@1` (for example, `acorn@8.18.0@@@1`). Scoped packages nest one level deeper: `@scope/name@version@@@1` (for example, `@openai/codex@0.153.4@@@1`).
- Global-store entries in `links/`. Each entry is named `<name>@<version>-<hash>`, with `+` replacing `/` in scoped names. The hash encodes the resolved dependencies of that entry. Inside, the package files sit at `links/<entry>/node_modules/<name>/...`. A project references the entry with a symlink, `node_modules/.bun/<entry> -> $BUN_CACHE_DIR/links/<entry>`, and its top-level `node_modules/<name>` symlinks into that entry.
- Alias symlinks. Version aliases such as `oxlint/1.83.0@@@1 -> ../oxlint@1.83.0@@@1` that Bun uses to resolve version ranges.

The store files are hard links to the extracted copy. Both paths name the same inode:

```text
$ stat -c '%h %i %n' ~/.bun/install/cache/ansis@4.2.0@@@1/package.json \
    ~/.bun/install/cache/links/ansis@4.2.0-822b25e943a4f4e3/node_modules/ansis/package.json
2 17538163 /home/user/.bun/install/cache/ansis@4.2.0@@@1/package.json
2 17538163 /home/user/.bun/install/cache/links/ansis@4.2.0-822b25e943a4f4e3/node_modules/ansis/package.json
```

That second link is the problem described in the update note above. It lives inside the cache, so the extracted copy never drops to a link count of 1 while its store entry exists.

The `.npm` files match none of the script patterns and stay untouched. This is deliberate. Their hash-based filenames carry no package mapping, and they are needed for dependency resolution. On my machine today, 1,749 of them total 118 MB out of a 3.2 GB cache.

## Detection: project symlinks first, hard links second

The script resolves usage in two phases. It reads live store entries from project symlinks first. Then it deletes the dead entries. Only then does it test extracted directories by hard-link count.

### Find live store entries

No filesystem API answers "which symlinks point at this entry". Linux does not index symlink targets, and btrfs backrefs cover hard links and shared extents only. The script therefore enumerates the one place Bun creates these symlinks, the `node_modules/.bun` directory of each project. A pruned `find` over the roots reports every `node_modules` directory without descending into it. The script keeps the ones with a `.bun` child:

```bash
find "$root" \
    \( -name .git -o -name .cache -o -name .local -o -name target \
    -o -path "$BUN_CACHE_DIR" \) -prune \
    -o -type d -name node_modules -print0 -prune
```

The global install dir and the cache's own `.bunx-*` execution caches are always scanned in addition to the roots. Each direct child of a `.bun` directory that is a symlink names a store entry by its basename:

```bash
target=$(readlink "$link")
entry=${target##*/}
live["$entry"]=1
```

A live entry also symlinks its dependencies as `../../<dep-entry>/node_modules/<dep>`. The script follows those internal symlinks until the live set stops growing, so a dependency reachable only through a live entry survives. If the scan finds no live references at all while `links/` is non-empty, the script aborts instead of deleting the whole store. That guard catches a wrong root before it can do damage.

### Delete dead store entries, then test extracted directories

Every `links/` entry outside the live set goes first:

```text
$ bun-clear-cache --dry-run
links: kept 648, would remove 1264
```

That summary is from my cache. Deleting a dead entry drops its hard link from the extracted copy. The original test then works as written:

```bash
linked_files=$(find "$dir" -type f -links +1 | wc -l)

if [ "$linked_files" -eq 0 ]; then
    echo "Removing: $dir"
    rm -rf "$dir"
fi
```

`find -links +1` lists files with more than one hard link. In a real run a leftover hard link means a project copy outside the store, from a hoisted install or a per-project isolated install that the global store does not cover. A count of zero means nothing references the directory, so the script deletes it. The check is per file, so a partially shared directory is never removed.

A dry run cannot judge extracted directories the same way, because the dead store entries still exist during the scan. It prints `Would re-check after links cleanup` for each directory whose only extra links come from a dead entry, instead of listing it as removable. On my cache that was 50 directories.

## Cleanup: dangling symlinks and empty directories

Deleting a store entry or an extracted directory orphans the symlinks that pointed at it. Alias symlinks can dangle, and so can the dependency symlinks inside surviving store entries. The first `find` pass removes them:

```bash
find "$BUN_CACHE_DIR" -mindepth 1 -xtype l -delete
```

`-xtype l` matches symlinks whose target no longer exists, as opposed to `-type l`, which matches all symlinks. Only dangling links go. Healthy links to still-used versions stay. `-mindepth 1` keeps the cache root itself out of range on both `find` passes, so the script can never delete the root even if it were somehow empty.

Removing entries and symlinks can leave empty parent directories behind. A scope directory such as `@openai/codex/` is one example. The second pass clears those:

```bash
find "$BUN_CACHE_DIR" -mindepth 1 -type d -empty -delete
```

In a dry run both passes print their candidates instead of deleting them.

## What the script leaves alone

The `.npm` manifest files are never evaluated and remain in the cache. The cache holds no local tarballs, so reinstalling a deleted version re-downloads the archive from the registry. That network cost is why the script stays conservative. It deletes an entry only when no scanned project references it, and it deletes an extracted directory only when zero files in it carry a hard link from anywhere else.

Projects outside the scanned roots are invisible to the script. An archived tree on another mount is the common case. Its store entries look dead and the script deletes them. The project still recovers with a `bun install`, but pass the tree as a root if you want its entries kept. On my machine, passing `/mnt/external/work` as an extra root kept 27 such entries.

## Safety notes and limits

- Run `--dry-run` first. It prints every candidate and changes nothing, not even the global `node_modules` prune.
- The live set is only as complete as the scanned roots. The default root is `$HOME`, scanned with the prunes shown in the script. A project under a pruned directory such as `.local` needs an explicit root argument.
- `BUN_CACHE_DIR` resolves from the environment in this order: `BUN_CACHE_DIR`, then `BUN_INSTALL_CACHE_DIR`, then `${BUN_INSTALL}/install/cache`, then the Bun default `~/.bun/install/cache`. The script aborts with an error if the resolved directory does not exist, instead of running `find` against a bad path. It also canonicalizes the cache path, so symlinked prefixes do not break its comparisons.
- The check is idempotent. Re-running the script after a cleanup finds zero candidates and changes nothing.
- The scan needs only bash, `find`, and `readlink`. It needs no `plocate` database and no btrfs tooling or privileges. On my machine a full dry run over `$HOME` plus the dependency closure took under 4 seconds.
- Filenames with newlines would inflate the `wc -l` count in the hard-link test. That failure pushes toward keeping a directory, not deleting it.
- `rm -rf --` uses an end-of-options marker, so a pathological name starting with `-` can never be parsed as a flag.
- Do not run the script while `bun install` runs. A package mid-extraction has no references yet and would look like an orphan.
- Deletion is irreversible outside of re-download.

## Usage

```bash
chmod +x ~/.local/bin/bun-clear-cache
bun-clear-cache --dry-run
bun-clear-cache
bun-clear-cache ~/work /mnt/external/work
```

The cache location resolves from `BUN_CACHE_DIR`, `BUN_INSTALL_CACHE_DIR`, and `BUN_INSTALL` automatically. Override it per-run with `BUN_CACHE_DIR=/path/to/cache bun-clear-cache` when needed.

Running it after dependency upgrades or removals keeps the cache proportional to the actually installed dependency set.
