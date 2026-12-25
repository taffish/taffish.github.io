# TAFFISH Hub

[简体中文](README.cn.md) · [Website](https://taffish.github.io/) · [TAFFISH](https://taffish.com/) · [App Reader](AI-CONTRACT.md)

Explore tools and workflows, choose an exact package release, and check installation instructions, dependencies, platform support and test evidence. Search by App, task, command or parameter. The bilingual interface keeps the original help text in English. The command builder prepares editable shell drafts; it does not run software or read local inputs.

## What the site publishes

- Start at `/en/` or `/zh/`. Old links to the root, `/browse/` and `/flows/` support the existing language and listing preferences. Explicit language links take precedence. Original Flow articles and reports keep their paths.
- For readers without JavaScript, start with `/llms.txt`, then `/ai/{app}/index.json`. Resolve links relative to the file that contains them. Check the full version, source and digest before using a guide.
- HTML only? Follow **AI reference** → [App directory](https://taffish.github.io/en/ai/) or [Find by task](https://taffish.github.io/en/ai/tasks/). The bilingual task list reuses search matches. A matched use links to one exact release and its command sheet; a metadata match alone does not establish support. Release pages show selected inputs, not a complete invocation.
- The build pins [TAFFISH Index](https://github.com/taffish/taffish-index) and its declared [Interface Catalog](https://github.com/taffish/interface-catalog) snapshot. Each release has exactly one binding: a bundled description, a catalog archive or explicit absence. Only verified, ready English help-v1 descriptions produce structured guides. Other releases remain browsable; the site never borrows a different version's guide. Unresolved bindings fail the build.
- Check `/build-receipt.json` for provenance and coverage. `bindings_verified` refers to declared bindings, not to full library coverage. A release appearing in the Index is enough for automatic discovery; teaching pages, diagrams and public example reports are curated.

## Build and verify

Use Node.js 24 and GitHub API/raw access. No npm installation is needed. A read-only `GITHUB_TOKEN` is optional.

```sh
node build.mjs --live --cold
node tests/full.mjs
node serve.mjs
```

Open [the preview](http://127.0.0.1:49864/en/). In another terminal run `node browser/check.mjs` with Chrome ([checks](browser/README.md)). Use `node build.mjs --live` to reuse verified inputs. Local builds have `localOnly: true`. Keep work directories, browser profiles and receipts out of source control.

## Refresh and deployment

Use [the Pages workflow](.github/workflows/hub-pages.yml) with Pages set to **GitHub Actions**, not a source branch. It checks main pushes and pull requests. Manual runs default to validation only (`check_only`); `cold_cache` ignores restored inputs and output. Only the official repository's main branch with `HUB_PAGES_ENABLED=true` can deploy. Only the verified `.work/github/current/site` is uploaded.

Once [Index notifications](https://github.com/taffish/taffish-index/blob/main/README.md#notify-hub-after-publication) are configured, each new Index publication requests a check on Hub's `main` via `workflow_dispatch` with `index_refresh=true`, `check_only=false` and the default `cold_cache=false`. Leave the defaults in place for an ordinary manual check. Validation-only and cold-cache runs always perform a full check. Hub needs no cross-repository secret.

Notifications and hourly checks (minute 43 UTC) compare the latest Index with the **published** receipt. A timestamp-only change may keep the previous build. A new App, release, binding, catalog revision or generator change triggers validation. The deployment job rechecks both repository heads. Hourly checks cover missed notifications. Invalid sources stop publication and failed deployments remain retryable.

Check the [Pages runs](https://github.com/taffish/taffish.github.io/actions/workflows/hub-pages.yml) and [live receipt](https://taffish.github.io/build-receipt.json). Use `node health.mjs` from the deployed revision to check the last completed scheduled run and public receipt independently. [GitHub schedules](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule) can be delayed or disabled. The check does not enable them.

## Citation, contact and licenses

Kaiyuan Han et al. [TAFFISH: shell-native command-level reproducibility for bioinformatics](https://doi.org/10.1093/bioinformatics/btag825). *Bioinformatics*. 2026;42(12):btag825.

Contact: [support@taffish.com](mailto:support@taffish.com)

Website code: [Apache-2.0](LICENSE). Original website text and documentation: [CC BY 4.0](CONTENT-LICENSE). See the [Index data license](shells/index-license.txt), [Interface Catalog license](shells/catalog-license.txt) and [icon notice](portal/static/assets/official/lucide-LICENSE.txt). Third-party software, descriptions, reports and assets retain their respective terms and attribution.
