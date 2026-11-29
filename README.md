# IPOOLGO Studio — deployment package

Prebuilt static build of the music studio (based on openDAW, commit
9be7212ee1357a1dec4d172b5d43685aa6d9fc1e — https://github.com/andremichelle/openDAW,
AGPL v3). Verified before packaging: Gate 2 and Gate 3 measurement reports
(import/export, volume/pan/mute/EQ, Demucs stems, save/reload bit-identical,
production build boots with zero page errors).

## Deploy on Render

1. New → Static Site → connect this repo.
2. Build command: `echo "prebuilt - nothing to build"` — Publish directory: `.`
   (or just apply the included `render.yaml` blueprint; it sets everything,
   including the cross-origin isolation headers the audio engine requires).
3. Add the custom domain (e.g. studio.ipoolgo.website) in Render →
   Settings → Custom Domains, then add the DNS CNAME Render shows you.

No build step runs on Render: the compiled studio is committed as-is,
because compiling it needs more memory than free builder machines have.

## Updating

Rebuild locally (`build_prod.sh` in the build workspace), copy the new
`dist/` over this folder (excluding `*.map`), commit, push — Render
redeploys automatically.

## Content proxy fix (2026-11-29)

The app fetches its sample library, soundfonts, presets, demo projects and AI
models (stem separation, basic pitch, tempo) from openDAW's servers, which send
`Access-Control-Allow-Origin: https://opendaw.studio` only — from any other
origin those features spin forever. The modified build points those requests
at same-origin paths (`/ext/assets/...`, `/ext/api/...`) and `render.yaml`
rewrites them server-side to the real hosts, removing the CORS block. The
patched source files are in `proxy-source/` (AGPL source offer). Verified live:
all three library indexes return 200 through the proxy.
