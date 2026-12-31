# Build and test

Use Node 26 and npm. Run these commands from the repository root:

```sh
npm ci
npm run dev
```

Open `http://127.0.0.1:4341/workspace/`. For a production build with the sample JSON/SSE service,
run `npm run build` then `npm run preview` and open `http://127.0.0.1:4338/workspace/`.

The documentation site uses `npm run dev:docs`, or `npm run build:docs` followed by
`npm run preview:docs`.

To run all checks:

```sh
npx playwright install chromium
npm run verify
```

If Chrome is already installed, set `CHROME_PATH` to its executable instead. The checks include
types, unit and browser tests, both sites, and installation of packed packages into a temporary
consumer. They do not publish anything. For shorter runs, use `npm test` or `npm run validate:okf`.

Dependencies, generated pages, build directories, archives and test reports stay local and are
ignored by Git. Keep source files and `package-lock.json`.

`npm run format` formats supported source, configuration and documentation files throughout the
repository; `npm run format:check` checks them in CI. The pinned `prettier-plugin-astro` development
dependency adds `.astro` support. Both commands honor `.gitignore` and `.prettierignore`, including
private `.local` discussions.

Repository tests and commands import the built package exports. `npm test`, `npm run validate:okf`,
`npm run graph -- …` and `npm run generate:okf` build their package prerequisites automatically,
including after a fresh `npm ci`.

`npm run validate:okf` checks every maintained bundle in strict link mode, and CI runs it through
`npm run verify`. The strict validator uses the default publication filters. Repeat
`--app-route /editor/` with each exact host route used by the bundle. For minimum conformance with
link warnings on the entire source bundle, run `node scripts/validate-okf.mjs knowledge` after
building packages. Consumer Astro builds also fail on invalid internal links by default. Set
`strictLinks: false` on `okfIntegration` to retain warnings without failing. Strict links are a
publishing policy, not an extra OKF schema rule.

The documentation example opts into the JSON graph. SQLite generation is off by default; use
`OKF_SQLITE=1 npm run build:docs` or `npm run index:sqlite` to request it. The plain workspace also
enables the JSON graph, with SQLite disabled.

To try unreleased workspace changes in another local project, run `npm run build:packages` and pack
the eight packages as shown in [Releasing](RELEASING.md). Install the resulting eight `.tgz` paths
together with `npm install /absolute/path/to/artifacts/release/<file>.tgz …` in that project.
Install the Astro/Solid peer dependencies matching the workspace manifests for the features you use.
`npm run verify:packages` exercises this workflow in an automatically created independent consumer.

## Worker and interaction checks

Run `npm run build:packages` then `npm run test:properties` for the worker and command models
included in verification. Fast-check prints the seed, shrink path and minimized action schedule on
failure. Set `FC_SEED` and `FC_PATH` when repeating the affected file with Node's test runner and
`--conditions=browser`.

`npm run bench:workers` writes `harness/workers.json`. Chromium compares the same synthetic
30,000-term indexing task on the main thread, one worker, two workers and a blocked worker. Cold
time includes the first computation. Request bytes count encoded JSON. Heap is the sampled main page
heap, excluding worker isolates. Latency measures a queued synthetic input during indexing. Fourfold
CPU throttling at phone dimensions is an approximation. Test physical devices separately.

After `npm run build`, run `npm run bench:outline` to measure the built editor in Chromium. The
benchmark serves the workspace on loopback port 4366 and writes `harness/outline.json`. It measures
first opening, paste and 24 edits per draft at widths of 1,280 and 390 pixels. Each sample starts at
input dispatch and records when the highlighted source matches the draft, then waits two animation
frames. The median and p95 include those frames. This approximates a chance to paint. Compare builds
on the same host and check actual phones separately.

After `npm run build`, use `npm run test:explore` for a 15-second loopback editor campaign. Set
`SECONDS_LIMIT` from 1 to 600. Use `INJECT_FAULT=1` for the duplicate save negative control. Use
`REPLAY=path/to/capture.bin` or `SHRINK=path/to/capture.bin` with the same command, keeping the
fault setting to reproduce it. A detected violation exits nonzero. Each attempt writes a new private
directory under `harness/exploration`. Keep the original if a replay diverges. Stable browser and
model regressions run in verification. Exploration is opt-in and requires a platform supported by
the pinned Bombadil CLI.

The benchmark also compares five shared-neighbor counts against a JavaScript reference. Its fixed
WebAssembly module accepts two 32-bit link masks. It has no imports, loops or linear memory and runs
inside a worker with a 32-byte input budget and three-second timeout. The browser must support
WebAssembly and module workers. Keep WASI components and any verification authority on the native
host.

The example campaign writes an offline `claims.json` next to its trace. It records scoped browser
observations for properties declared in the reviewed workspace guide. A missing required action
fails exploration. Replays and shrinking cannot produce passing evidence.

For the editor interruption cases in WebKit, install the matching browser with
`npx playwright install webkit`, run `npm run build` and then `npm run test:editor:webkit`. The
phone and tablet profiles exercise the same draft, preview, search, help and retry checks.

## Semantic story reader

Use Node 26 and `npm ci` at the repository root. Start with the ferry example. For local builds of
the native reader, install Rust 1.101.0 and select it for the shell.

```sh
rustup toolchain install 1.101.0 --profile minimal --component rustfmt,clippy
export RUSTUP_TOOLCHAIN=1.101.0
npm run test:story -- scene native
npm run build:story -- --case ferry --compare r1 r3
```

Serve only `examples/story/build/` as the site root. The sibling staging and approval directories
contain private build inputs. The default HTML works without scripts. Pass `--enhance` for the
keyboard timeline. A build at a subpath needs the matching `--base /lab/`. The
[example guide](examples/story/README.md) lists the available cuts, recovery steps and approval
rules.

The optional `--explore` build and full story checks need the browser target and a matching
wasm-bindgen CLI. The CI job provisions its own pinned tools. For a local installation use these
commands.

```sh
rustup target add wasm32-unknown-unknown
cargo install --locked wasm-bindgen-cli --version 0.2.130
npx playwright install --with-deps chromium webkit
npm run verify:story
npm run bench:story
```

Use `CHROME_PATH` or `WEBKIT_PATH` to select an installed browser executable. The separate
`npm run test:story -- host-contract` reports pending independent application exports. The ordinary
`npm run verify` and eight core package archives remain independent of Rust.
