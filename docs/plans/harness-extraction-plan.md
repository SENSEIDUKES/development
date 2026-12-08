# Pulling the HARNESS core out of SEN (`@seihouse/harness`)

- **Created:** 2026-12-08
- **Owner:** SENSEI
- **Status:** Step 1a built (2026-12-08); step 1b in progress (lift to private repository and vendor back).
- **Precedent:** [`docs/plans/front-desk-plan.md`](./front-desk-plan.md) (steps 1 and 2, 2026-11-08).

## Decisions locked by SENSEI (2026-12-08)

1. **Two steps, like Front Desk:** separate the neutral core inside `development`
   first (step 1a) with its own boundary rule and golden snapshot proof, then
   lift it into its own private repository and install it back from `vendor/`
   (step 1b) so Riff and other hosts can install the same tarball.
2. **PR 1 stays small:** lift only what Riff's PR 2 needs — pure runtime/ID
   helpers, generic skill/request-measurement contracts, CAPA slot definitions,
   validation, catalog, loadout freezing, in-order CAPA Prompt assembly,
   section budgeting, and prompt skeleton parts-list machinery. Leave
   checkpoints, commits, durable story state, Codex, tagger, and reader UI in
   SEN.
3. **Package name:** `@seihouse/harness`, plain TypeScript, zero dependencies,
   zero peers, Node-safe.
4. **No new word for the packet:** the core budgets generic "sections" and names
   no packet. SEN keeps *Story Information Packet*; Riff names its own in PR 2.

## Boundaries and invariants

- **Behavior identical:** golden snapshots captured before extraction cover
  Regular Reader, Fate Survival, every Reading Mode, English and non-English
  stories with and without Translation packages and glossaries, Blueprint
  skills, managed-slot signatures, error messages, and the full
  `@seihouse/sen/harness-generation` export surface.
- **Storage untouched:** `HARNESS_GENERATION_SCHEMA_VERSION` stays `50` with no
  migration; a saved schema-50 workspace fixture opens and writes cleanly after
  extraction.
- **Existing guards preserved:** `check:app` is not widened; `smokePackage.mjs`
  keeps SEN's and Library's `smokeExports` unchanged; `HARNESS_BOUNDARY` forbids
  `@seihouse/harness` from importing anything outside itself.
- **Front Desk stays a sibling:** `@seihouse/harness` and `@seihouse/front-desk`
  never import each other; each host connects them at the app boundary.
- **UI untouched in PR 1:** existing generic `@seihouse/ui` SPP plugin
  components (`SPPPluginCard`, `SPPPluginShelf`, `SPPPluginRail`,
  `SPPPluginDetail`, `SPPPluginBrowser`, and `SPPPluginLoadout` once approved)
  remain the UI layer for later PRs.

## Steps

- **Step 1a (built 2026-12-08):** Separated `src/harness-core/` and
  `@seihouse/harness` inside `development` with `harness` ownership and
  `HARNESS_BOUNDARY`, wired SEN and `src/server/harness-generation/prompt.ts` to
  consume it, updated vocabulary implementation owners and docs, and verified
  against golden snapshots and CI.
- **Step 1b (next):** Lift `@seihouse/harness` to its own private repository
  with standalone tests and a non-novel sample host, pack with `npm pack`,
  vendor into `vendor/seihouse-harness-0.1.0.tgz` with provenance in
  `vendor/harness-artifacts.json`, and verify the full suite against the
  vendored package.
