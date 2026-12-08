# Package lanes

DEV publishes two packages, and the split between them is a product boundary,
not a build convenience. Beneath both sit shared SEIHouse infrastructure
packages — SEIHouse Front Desk and SEIHouse HARNESS core — built in their own
private repositories and installed here from `vendor/` like the UI kit.

| Directory | Package | What it is |
| --- | --- | --- |
| [`sen/`](./sen/README.md) | `@seihouse/sen` | **The portable engine.** SEIHouse Expanded Novels: an embeddable expanded-narrative engine another author or company installs in their own application, supplying their own writing, branding, storage, authentication, and generation method. |
| [`library/`](./library/README.md) | `@seihouse/library` | **The first-party host application.** SEIHouse's own branded implementation of SEN: permanent DAO XP cultivation, spendable QI, the relic economy, and Library-specific presentation. |
| `vendor/seihouse-front-desk-*.tgz` | `@seihouse/front-desk` | **SEIHouse Front Desk**, shared SEIHouse infrastructure beneath both, from the private `SENSEIDUKES/seihouse-front-desk` repository: an app's front desk in one character (help, guides, actions it asks before taking, look-ups, voice and live talk). Novel Expanded's character on it is the Familiar. |
| `vendor/seihouse-harness-*.tgz` | `@seihouse/harness` | **SEIHouse HARNESS core**, shared SEIHouse infrastructure beneath SEN and SEA/Riff, from the private `SENSEIDUKES/seihouse-harness` repository: plain TypeScript with zero peers owning CAPA catalog/loadout/assembly, section budgeting, prompt skeleton parts-list composition, and pure runtime/ID helpers. |

**Library may depend on SEN. SEN must never depend on Library.** **Front Desk and
HARNESS core depend on neither (nor on each other); SEN and the Library use them as
declared peers, by package name.** Their source is not in this repository, so nothing
here can reach past their entries; their own repositories prove they run with nothing
else from SEIHouse. SEN is built first, then the Library.

## Canonical UI owners

The UI repository owns `@seihouse/ui@0.25.0`: universal primitives and experience tokens at its root, and the stateless Celestial Library presentation at its `@seihouse/ui/sen` entry (with `@seihouse/ui/sen.css`), which replaced the retired `@seihouse/library-ui` in UI 0.21.0. Development pins reproducible private tarballs in `vendor/`. SEN depends on universal UI, exposes `NarrativePresentationProvider`, and has no Library UI (`@seihouse/ui/sen`) import, re-export, or dependency. Library's `LibraryPresentationProvider` supplies the branded components and host asset locations without copying either into SEN.

The old `@seihouse/sen/ui` and `@seihouse/sen/library` UI entries are removed in SEN 0.4.0; import components directly from Library UI. All narrative feature entries remain. See [migration evidence](../../docs/archive/library-ui-migration.md).

## Which lane does a surface belong to?

Ask what an outside author installing SEN would need:

- **SEN** — reusable narrative systems: expanded reading behavior, structured
  chapter contracts, scoring, Color Codes, Codex behavior, cards, and the
  narrative surfaces built on them. AI chapter generation is one optional
  content source here, never a requirement.
- **Library** — SEIHouse's own product: Library visuals and language,
  permanent DAO XP cultivation, spendable QI, hub behavior, economy, services, and
  infrastructure.

When a surface mixes the two — reusable behavior wearing a Library skin — the
behavior goes to SEN and the skin stays in Library. It is never copied into
both.

## How the lanes stay separated

Neither directory holds components. Both hold entry barrels that re-export
`development/` and `shared/` code from `src/components/<feature>/`, so the
Workshop and the packages always render the same source.

- `scripts/packageTargets.mjs` — one descriptor per package: entry directory,
  output directory, stylesheet, assets, forbidden bundle contents, and the
  smoke-test contract. The build, boundary check, finalize step, and smoke
  test all read it.
- `scripts/ownershipInventory.mjs` and `scripts/ownershipGraph.mjs` — classify
  every production source file before checking public closures. They reject
  unowned/unexported capabilities, cross-owner source imports, Workshop/mock
  or host defaults, undeclared dependencies, cycles and wrong dependency
  direction. `checkPackageBoundaries.mjs` runs this same check; no waivers remain.
- `vite.package.shared.ts` — the shared build; each package's entry list comes
  from its own `package.json` `exports`, so the manifest is the single source
  of truth for what ships.
- `scripts/finalizePackage.mjs` / `scripts/smokePackage.mjs` — verify the built
  artifact, then pack it, install it into a fresh consumer (Library alongside
  the packed SEN tarball), type-check the public contracts, and bundle every
  entry.
- `scripts/requirePackageTypes.mjs` — Library type-checks against SEN's
  *published* declarations rather than SEN source, so it never re-emits a copy
  of the engine's types. That makes SEN's build a prerequisite; this guard says
  so plainly instead of letting `tsc` fail on a missing module.

The Library package also has one explicit server-only entry,
`@seihouse/library/model-router-server`. Its browser export resolves to a guard;
the normal client entries do not import it. It is the exception to the
client-only entry rule and contains no app route, prompt, or credential value.

```bash
npm run check:package-boundaries
npm run build:package
npm run test:package
```
