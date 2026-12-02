# Juan's Tube Cleaner

[Tube Cleaner](https://github.com/0xCUB3/wBlock-userscripts/tree/main/packages/tube-cleaner) for wBlock, plus:

- `<` / `>` change playback speed (0.25×–2×), with a short on-screen badge.

Install: https://raw.githubusercontent.com/jipumarino/tube-cleaner/main/dist/tube-cleaner.user.js

A daily GitHub Action rebuilds `dist/` from the latest upstream release with the patches in
`build.mjs`. If upstream changes the code a patch depends on, the run fails instead of publishing
a broken script; update the patch in `build.mjs` and push.

When changing the patches without an upstream release, bump `PATCH_REVISION` so installed copies update.
