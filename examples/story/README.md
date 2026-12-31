# Story reader pilot

This private example reads synthetic, independently selected views of two cases. It runs locally
with Node 26 and the Rust toolchain from the [build guide](../../BUILDING.md). Use the repository
root for these commands.

[Architecture](ARCHITECTURE.md)

```sh
npm ci
npm run build:packages
cargo build --locked --manifest-path crates/astrok-semantic/Cargo.toml
npm run test:story -- fixtures compile adapters merge recovery
npm run build:story -- --case ferry --view r1
npm run build:story -- --case withdrawal --compare initial confirmed
```

Serve the resulting `examples/story/build/` directory as a static site. Each build selects one view
or an approved, ordered pair. Use separate empty `--out` directories to keep multiple builds. Keep
the adjacent private work directory outside the web root. Withdraw an older edition from hosting
before narrowing access. A toolchain failure can stop the command before the publisher starts.

| Case       | What to look for                                                                                                                                                                                                                                                |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ferry      | At `r1`, the porter and baker disagree. At `r3`, follow the manifest to the harbor nurse’s account. At `r6`, follow the harbor office’s decision back to the manifest.                                                                                          |
| Withdrawal | Compare `initial` with `confirmed` to hold effective time still while advancing the evidence cutoff. The receipt and independent readback establish a write. Compare `confirmed` with `deadline` to see why B’s publication counts at the later effective time. |

## Author and review a view

Start with [the two-file author example](fixtures/author/knowledge/crossing.md). Read the Markdown
alone and follow the link from the baker’s account to the report. Both claims are in one concept.
The optional `x-astrok-story` extension lets a reader distinguish them and follow the challenge
between them.

```yaml
x-astrok-story:
  version: 1
  claims:
    - { id: desertion, subject: ferry, value: allegation, fragment: report, order: 0 }
    - id: baker
      subject: ferry
      value: testimony
      fragment: witness
      order: 1
      links:
        - { predicate: 'scene:challenges', to: desertion }
```

- Give each claim a stable ID and a distinct nonnegative integer order across the edition. The
  heading fragment identifies the cited section in this concept. When a heading changes, update the
  fragment and keep the claim ID. The compiler uses the claim ID as its section source ID.
- Put each outgoing link on its originating claim. Its qualified predicate describes the relation.
  The target is a claim ID in this or another approved concept. A hidden or missing target stops
  compilation. Use `support` for additional section source IDs. A hypothetical observation belongs
  in a gap and supplies no evidence.
- Keep ordinary Markdown links for navigation. Use OKF `sources` and footnotes for attribution.
  [OKF 0.3](https://github.com/open-knowledge-format/open-knowledge-format/blob/main/SPEC.md#41-frontmatter)
  allows producer extensions. Its
  [deferred features](https://github.com/open-knowledge-format/open-knowledge-format/blob/main/SPEC.md#122-considered-and-deferred)
  include typed concept relationships. Astrok interprets these claim links only in the story reader.

### OKF compatibility

The
[OKF consumer rules](https://github.com/open-knowledge-format/open-knowledge-format/blob/main/SPEC.md#112-consumer-rules)
apply before story compilation. No special concept type or bundle declaration is needed. The
extension applies to concepts only. A plain reader can ignore it. Null, an empty string or an empty
list in place of the annotation means there is no story contribution.

The story compiler reads the integer `version` and the `claims` list. Write list fields in this
profile as YAML sequences. Omit `from` on links and `sourceId` on claims. Both are derived.
Unrecognized keys at any depth stay in the original Markdown and are excluded from the edition.
Anyone receiving the Markdown can read every field. Include only content approved for that audience.

A malformed annotation, an unsupported story version or a missing section stops story compilation.
The OKF document remains readable. A claim link is a reference within the edition. It carries no OKF
trust tier, attestation or access rights. The [compatibility tests](tests/compile.test.mjs) exercise
both readers and the strict JSON exchange.

### Application exports

An application can instead supply a complete `knowledge/` tree and one sibling `public.json` for
each cut. The [ferry](fixtures/ferry/r1/public.json) and
[withdrawal](fixtures/withdrawal/initial/public.json) bindings take ordered public rows. Their
inputs omit future scenes, hidden evidence and application triggers. The host chooses the audience,
policy, branch, revision or both UTC cutoffs. The host also decides which questions remain open and
which sources support each answer. A scope string cannot grant access. Review every source, file,
link and generated output before authorizing a view or comparison. Changes require a new immutable
edition and fresh approval. Keep the private inventory, report and `story.json` outside the served
tree.

The exchange uses `astrok-story/1`. Its optional Gamma layer uses `gamma34-eq21/1`. Only selected
semantic assertions with declared endpoint kinds and provenance qualify. The signed families are
proximity (0), succession (1), containment (2) and expression (3). An incoming read reverses the
sign of the original edge. Domain links and directory navigation stay separate. See
[the matrix tests](tests/gamma.test.mjs).

Allow up to 1 MiB per edition, 500 claims and anchors combined, 1,000 sources, 2,000 links including
Gamma and 8 KiB per excerpt. Each claim can have eight gaps with eight explanations and eight
observations apiece. Invalid timestamps, duplicate keys, broken citations, references to undisclosed
claims and oversized editions stop the build. Recheck the approved input. Keep static pages
available if optional exploration fails.

## Merge a correction

Export the four reviewed snapshots as private `story.json` files. Resolve any Git or JJ text
conflicts before checking the semantic result. Give the candidate a fresh edition ID. Preserve the
host’s approved clock when rewriting source history.

```sh
node scripts/check-story-merge.mjs base.json left.json right.json candidate.json
node scripts/check-story-merge.mjs base.json left.json right.json candidate.json choices.json
```

A clean result prints `[]`. The check rejects missing edits, changes to the prior-predicate policy
and unreviewed content. If two edits disagree, supply a JSON array of choices. Each object has
`kind` (`claim`, `links`, `source`, `anchor`, `gamma` or `edition`), `id` and `value`. Select the
entire reviewed value from one side, using `null` for deletion. For `links`, select the ordered
outgoing list for that claim. For `edition`, the ID is `position`. Rebuild from the approved
Markdown and review the complete inventory again before publishing.

## Rehearse offline recovery

```sh
npm run test:story -- recovery
```

The [local recovery example](src/bindings/recovery.ts) uses a private directory for one audience.
The caller supplies an independently approved release manifest binding the source revision, host
build, renderer, edition, position, scope and every path, byte count and SHA-256 digest. Retain the
approved Markdown with its exact `story.json`. Keep source history and any maintainer Git bundle
separate. Never synchronize live `.git` or `.jj` directories.

`publish` copies immutable objects, seals their manifest and advances the current pointer only if
its previous value still matches. Use `null` for a new store. A stale pointer requires another
review. `restore` takes the approved manifest and returns the verified file map for that exact
release. Recheck entitlement before replaying an older edition. Missing or altered objects block
restoration. The exercise uses local files only. After a process crash, confirm the writer has
stopped and inspect the incomplete private copy before clearing a stale lock.

## Check independent adoption

```sh
npm run test:story -- host-contract
```

The host comparison check rejects reader-authored synthetic evidence. Independent scene and audit
exports are pending. A skipped check leaves production adoption unverified.

For review, place each independently generated, normalized edition at
`fixtures/hosts/<host>/<sample>.json` in a private checkout. In
[the review manifest](fixtures/hosts/manifest.json), record the source and adapter revisions,
scenario, producing party, synthetic status, edition IDs and approved byte digests. Verify
provenance separately before accepting the pins. The scene must demonstrate disclosure,
disagreement, another branch and rewind. The audit must supply evaluated receipt and readback
references, both clocks, an independent coverage gap and completed audience and release reviews.

## Scene compatibility

Run `npm run test:story -- scene` to replay the
[synthetic ferry rows](fixtures/hosts/scene-crossing.json). The [adapter](src/bindings/hosts.ts)
checks their order, wording, kinds and links against each approved source tree. It rejects missing
rows, future revisions, unexpected fields and changes to text or links. To check a fresh synthetic
capture, set `ASTROK_SCENE_CAPTURE` to the absolute path of a JSON file with the same four arrays.
The host owns the scene rules and location mapping. Only compare branches cleared for the same
reader. Never pass a complete story definition to the publisher.

## Reader limits

One edition can contain up to 500 claims and anchors combined, 1,000 sources and 2,000 links
including Gamma edges. Each excerpt is limited to 8 KiB. An edition must fit in 1 MiB, a request in
3 MiB and a response in 2 MiB. An oversized edition fails in full. A walk can stop after its depth,
node or edge budget and reports that reason. A stopped walk says nothing about whether an open
question is resolved.

The optional browser exploration starts on request. If the worker or WebAssembly fails, follow the
static citations. The separate SQLite index has a 4 MiB limit. Direct queries work without the
index. Pilot storage reserves up to 64 MiB per output workspace, including staged copies.
