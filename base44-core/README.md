# Norte Clinical Core — Base44 prototype (separate from Lovable)

App: https://app.base44.com/apps/6afdf175de22182e7a22d1c6/editor/preview

This folder mirrors the **new Base44 app source files** within a separate GitHub branch, without modifying the legacy Norte Clinical Compass app. The Base44 framework itself is TanStack Start; copy the corresponding files into an independent Base44 starter repository to reconstruct.

## Included in Base44
- Five literature-sourced reference substances: methylphenidate IR (oral and **non-approved intranasal tablet administration**), clonazepam oral, venlafaxine XR oral, clonidine IR oral (µg), methadone oral tablets.
- Six route-specific profiles and initial evidence-labelled interaction rules.
- Individual patients, sessions, administrations, treatment entries, inventory lots/movements, mood check-ins.
- Interactive timeline with automatic extent, time cursor, PK **population shape proxy only** where documented, and event markers where PK is not defensible.
- A pharmacology editor that requires administrative permission; imported monographs remain pending review.

## Important clinical limitations
- This is an **early prototype** and not validated for clinical deployment or clinical decision automation.
- Normalized shape proxies do **not** estimate personal concentrations, bioavailability, sedation, intoxication, receptor occupancy or a valid individual risk score. Intranasal IR tablet uses **no** invented plasma PK curve.
- Stock movement balance is checked by UI but **not transactionally protected against concurrent edits**; before production, implement a backend atomic ledger and stronger cross-entity authorization.
- Redosing and interaction evaluations use conservative temporal rules but need medical review and broader coverage. Absence of an alert is not a safety guarantee.
- No clinical data from the Lovable app has been migrated and neither account data nor patient records were copied into GitHub.

## Sync
The Base44 workspace reports HTTP 402: GitHub integration requires the Builder plan, so updates must be explicitly mirrored via MCP. The old repository's `main` branch remains unchanged by this Base44 snapshot.

## Checkpoint
Base44 checkpoint: `6afdf62e6a04b7422d74b514` (Core v0.1).

## Test
`node --test tests/pharmacology.test.mjs` (five tests passed at snapshot) and `npm run build` (passed). Both were run in Base44's app sandbox.
