# Packages

- Choose the manager from `getOSInfo()` or pin it per inventory group — branch on OS identity, probing with `sh('which dnf')` hides unsupported distros.
- `installPackages`/`removePackages` snapshot the installed set, run the manager, and `emitChanged()` the diff; dry-run emits the predicted diff without running the solver (pulled dependencies are not predicted).
- `updatePackages()` with no `packages` is a full upgrade; with names it upgrades only those already installed. Returns `{ updated, installed, removed }`. Kernels on dnf/fedora land under `installed`.
- Manager specifics: apt `removePackages({ autoremove: true })`; dnf `installPackages({ weakDependencies? })`, removal cleans unused deps natively; pacman `removePackages({ autoremove? })`; apk remove/install are busybox-safe and dry-run via `--simulate`.
- `pkg/rpm` is lower-level RPM database helpers (`importRpmKey`, `getRpmKeys`, `getRpmVars`), not a full installer.
