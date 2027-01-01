# Production workspace: manuscripts, series library, story graphs, canvas

Covers issues #45, #46, #47 and #48. Status: implemented on `feat/dramaclaw-features`.

## Why one design

The four features share the same needs: a document that outlives a page load, checks that code (not a model) performs, and a write to an episode only after the user confirms. They are built on one small core instead of four separate stacks.

```
site/studio_core/*.mjs        pure rules, no DOM, no network, no storage
        |
        |-- service*.mjs      one operation table over two ports (docs, episodes)
        |
cloud/studio_production.mjs   Worker: ports = R2 + studio_store.mjs
site/studio_production.js     Browser: calls the Worker, or runs the same service over IndexedDB when no Worker is set
wasm/ops/comic_story_graph.aln  Pure-Alien story checker, exported by aikit-world-si.wasm
```

`site/studio_core` sits under `site/` because static assets are served from there; the Worker bundles the same files. There is no second copy of any rule. Nothing in `src/world/` gains an import edge, so `architecture.spec.json` does not change.

## Rules every operation follows

1. **Compare before writing.** Documents carry `revision`; a write names the revision it read. A stale write returns 409 and changes nothing.
2. **Episodes change only through an explicit commit.** Commits touch the named panels only. If the episode moved on since it was read, the commit returns 409.
3. **No silent truncation.** Input over a limit is refused with the limit in the message.
4. **Ids stay distinct.** Episode ids made here fit the episode store (48 characters); a longer one is shortened with a hash, never cut.
5. **Old data stays valid.** Every new field is optional. An episode without a library, graph or canvas behaves as before.

## Manuscripts (#45)

- The original bytes are stored unchanged with their SHA-256. Chapters are a list of start offsets, so joining them always gives the original back; this is re-hashed after every boundary change.
- Offsets are UTF-16 code units, the unit JavaScript strings use.
- Limits: 2 MiB, 400 chapters, 6,000 characters per chunk, 60 items per chunk, 3,000 items in total.
- An item is kept only if its quote is found verbatim in its own chunk **and** contains the item's name or one of its aliases. A wrong offset with a real quote is corrected by searching; a quote that is not there is dropped with a reason.
- Chunks have their own status, so one failed chunk is retried alone.
- Same kind and same name (ignoring case and spacing) merge automatically. A shared alias, or one name inside another, becomes a question. Commit is refused while questions are open.
- A chapter becomes as many draft episodes as it needs (24 panels each). Each panel records its source range.
- A speaker is named only when simple rules find one character directly before or after a verb of speech. Otherwise the panel is left blank and reported. The rules can still be wrong on unusual sentences, so the user checks the draft.
- The model runs in the browser with the user's own engine. The Worker never sees a key. Without an engine, a rule-based scan proposes capitalised names and is labelled as such.

## Series library (#46)

- `series.library.v1`, one document per `seriesSlug`: characters with looks, scenes, props. IDs never change on rename.
- Every edit bumps the item's version. Panels hold `libraryRefs` with IDs, versions, and a copy of the resolved visual fields, so a panel draws the same until its own episode accepts the change. The library itself keeps only the current version.
- **Impact** compares what a panel resolves to before and after. A look that overrides the outfit is not affected by a change to the base outfit, and a rename affects nothing.
- The preview returns a token. Applying needs that token, so the applied set is the previewed set or the call fails.
- Published episodes are reported but never changed.
- Applying a change re-pins only the changed item; the other references of a panel keep the version they were drawn from.
- Saving an item again without a change lists the panels that still hold an older version, for example after "from this episode on" or after an episode refused the write.
- An item in use can be deleted only with a replacement of the same kind, in every draft panel. The item is removed last, so a partly refused change can be repeated.

## Story graphs (#47)

- `story.graph.v1` describes what the **reader** chooses. It is unrelated to A/B/C production options.
- The checker walks reachable states (segment plus variable values) with a fixed ceiling. Past the ceiling the verdict is `incomplete`, never `pass`.
- Errors: dead end, missing target, automatic loop. Warnings: unreachable segment or ending, choice never shown, no ending reached.
- The JavaScript interpreter used for play-testing is tested against the Alien checker on random graphs.

## Canvas (#48)

- `canvas.v1`: cards (note, image, panel, 3D scene), edges, groups, view. Card history is stored with the card.
- Viewport maths, hit testing, keyboard movement and drawing only visible cards come from AGUL's `canvas` package, vendored as one file.
- Commit replaces one panel, keeps the old one in `panel.alternates`, and records enough to undo. Undo is refused if the panel was edited afterwards.
- The canvas records a change before the episode is written, and takes the record back if the write is refused, so every change can be undone.
- Variants and assistant proposals are added as `planned` cards. Nothing runs until the user presses run and confirms.
