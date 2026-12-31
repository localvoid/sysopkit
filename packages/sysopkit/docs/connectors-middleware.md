# Connectors and middleware

## Connectors

- `LocalConnector` — raw `spawn`, no shell. Use for control-plane work.
- `SSHConnector` — default inventory type. `spawn` joins argv into one shell string, so quote arguments accordingly.
- `PodmanConnector` (`type: pod`) — verbatim argv into the container; pass shell strings through `sh`. No `rsync`.

Connectors implement `connect(signal?)`, `spawn(cmd[], signal?)`, `AsyncDisposable`.

## Middleware

Wrap the current connector for the scope of `fn`:

- `sudo(fn, options?)` — prepends `sudo`; honors `SUDO_USER`, `SUDO_PASSWORD`, `SUDO_PRESERVE_ENV`, `SUDO_ROLE` vars.
- `trace(fn, options?)` — streams stdout/stderr to the reporter.
- `expectStderrPrompt(fn, { pattern, response })` — watches stderr, writes the response to stdin.
- `chroot(fn, root)` — confines argv to `chroot <root>`; path setup and mounts are yours.
- `TransformCmdMiddleware` — rewrites `cmd[]` before spawn.
