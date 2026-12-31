# SK-Music-Studio library mirror

This branch (`mirror`) hosts the static libraries SK-Music-Studio needs, on the
user's own GitHub, so the studio does not depend on opendaw.studio servers:
presets, soundfonts, WebCLAP plugins, community scripts and inference models.
The studio fetches them via raw.githubusercontent.com (CORS `*`).

Not mirrored, deliberately:
- The openDAW sample library (~5.5 GB): openDAW's manual states samples are
  royalty-free for music made in openDAW but not licensed for redistribution.
  It is still served through the studio's `/ext` proxy with graceful failure.
- Demo projects (428 MB of third-party music projects) and dynamic services
  (publish, live rooms, contest): still upstream via proxy / direct, optional.

See LICENSES.md for per-item licences and manifest.json for sizes/SHA-256.
