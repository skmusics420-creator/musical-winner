# SK-Music-Studio — source

This branch (`source`) holds the full source code of SK-Music-Studio, the
browser DAW live at https://sk-music-studio.onrender.com. It exists so the
studio can always be rebuilt and fixed by its owner, independent of any one
machine or workspace.

The `main` branch of this repository holds the deployed prebuilt build
(what Render serves). This branch holds the source that build came from.

## What it is

A patched fork of [openDAW](https://github.com/andremichelle/openDAW)
(upstream commit `9be7212`), licensed under the **AGPL v3** (see `LICENSE`).
SK-Music-Studio changes on top of upstream include:

- SK-Music-Studio branding, dashboard (Quick Start, templates, presets,
  genre packs), rewritten welcome tour
- AI Operator panel (`packages/app/studio/src/ui/operator/`) — built-in,
  offline command/voice control of the studio
- Sample/preset/soundfont/model API roots pointed at same-origin `/ext/...`
  paths (proxied to the upstream asset servers by Render rewrites, see
  `render.yaml` on the `main` branch)
- PWA manifest, service worker and icons (`packages/app/studio/public/`)
- Stem-splitter model preload button, model size corrections
  (`packages/lib/inference/`)

## How to build

Requirements: Node 24, npm. (Rebuilding the Rust/WASM packages from scratch
additionally needs Rust + the `wasm32-unknown-unknown` target; the prebuilt
WASM artifacts in the tree are enough for a normal app build.)

```bash
# from the repository root
npm install

# build the studio app (needs a large heap)
cd packages/app/studio
NODE_OPTIONS=--max-old-space-size=6144 npm run build
```

The production build lands in `packages/app/studio/dist/`. TypeScript runs
as part of the build, so type errors (including unused imports) fail it.

## How it deploys

The contents of `dist/` (excluding `*.map` files), plus the static extras
(`songs/`, `helper/`, `master-check/`, `chopper/`, `files/`, icons,
`manifest.webmanifest`, `sw.js`) and `render.yaml`, form the root of the
`main` branch. Render serves `main` as a static site and auto-deploys on
every push to it. Do not push source changes to `main` — build first, then
commit the build output there.
