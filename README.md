# Benchmark Functions companion

A static companion for exploring benchmark landscapes, inspecting saved features, and downloading executable Python definitions. Companion v0.2 contains all 68 verified benchmark instances from Chapters 5–7: 25 from Chapter 5, 41 from Chapter 6, and two from Chapter 7. Astro builds the pages; React and Plotly provide the interactive views. The site can run from ordinary static hosting. It does not distribute the unpublished book or its full manuscript.

Website: [Benchmark Explorer](https://kanchan999.github.io/benchmark-functions-book/).

The earlier website is preserved under `legacy/initial-site/` and in Git history. Its Sphere URL redirects to the revised interactive page. Only the generated `dist/` directory is deployed.

## Run locally

The delivered ZIP includes a ready-built `dist/` directory. A fresh GitHub clone does not include `dist/`; build it using the development steps below first. When `dist/` is available, double-click `Start Preview.command` on macOS, then open `http://127.0.0.1:4321/`. Keep its terminal window open while using the site. Press Control-C to stop it. Python 3 must be available.

The equivalent command from this folder is:

```sh
python3 -m http.server 4321 --bind 127.0.0.1 --directory dist
```

For development or a fresh build, follow the steps below.

Use Node.js 24 and the pnpm version pinned in `package.json`. Install pnpm using its [official installation instructions](https://pnpm.io/installation) if it is not already available.

From this directory:

```sh
pnpm install --frozen-lockfile
pnpm run dev
```

Open the local address printed by Astro. The development server binds to `127.0.0.1`.

To check and preview the production build:

```sh
pnpm run check
pnpm run build
pnpm run verify
pnpm run preview
```

The output is in `dist/`. Serve that directory through HTTP; opening an HTML file directly from disk does not reproduce normal asset and data loading. Commit `pnpm-lock.yaml` with `package.json` so local builds and CI use the same dependency resolution.

## Deploy the standalone repository to GitHub Pages

The supplied workflow assumes that **the contents of this directory are at the repository root**. The repository should contain `package.json`, `pnpm-lock.yaml`, `astro.config.mjs`, `src/`, `public/`, and `.github/workflows/deploy.yml`. Do not add a second enclosing `website/` directory in that standalone repository.

When ready to publish:

1. Place these files in the intended GitHub repository, including the generated public data and downloads.
2. Under **Settings → Pages → Build and deployment**, choose **GitHub Actions** as the source.
3. Use the `main` branch, or change the workflow's branch filter to match your publishing branch.
4. Push the prepared source or run **Deploy companion to GitHub Pages** from the Actions tab.

The workflow installs the pinned pnpm version, checks the source, builds, verifies the output, and uploads only `dist/`. The deployment job uses GitHub's `github-pages` environment. No personal access token is required for this workflow.

The public path is derived from the repository name:

| Repository | `BASE_PATH` | Public address |
| --- | --- | --- |
| `owner/benchmark-functions` | `/benchmark-functions/` | `https://owner.github.io/benchmark-functions/` |
| `owner/owner.github.io` | `/` | `https://owner.github.io/` |

These instructions follow [Astro's GitHub Pages guide](https://docs.astro.build/en/guides/deploy/github/) and [GitHub's custom-workflow documentation](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages). The workflow uses the version in `packageManager`, as documented by [pnpm/action-setup](https://github.com/pnpm/action-setup).

Creating these files does not publish the site. Deployment begins only when the workflow runs in a repository configured for Pages.

## Base paths and other static hosts

Astro reads two build-time environment variables:

- `BASE_PATH`: the URL path prefix, with leading and trailing slashes. Default: `/`.
- `SITE_URL`: the public origin, such as `https://owner.github.io`. Put the path in `BASE_PATH`, not in this value.

To test a project-page build before publishing:

```sh
BASE_PATH=/benchmark-functions/ SITE_URL=https://owner.github.io pnpm run build
BASE_PATH=/benchmark-functions/ SITE_URL=https://owner.github.io pnpm run verify
BASE_PATH=/benchmark-functions/ SITE_URL=https://owner.github.io pnpm run preview
```

Open `/benchmark-functions/` at the preview address. Test navigation, plot data, and downloads there. An origin-root build alone cannot reveal broken project-page asset paths.

The GitHub workflow also accepts optional repository **Actions variables** named `BASE_PATH` and `SITE_URL`. For a custom domain at its root, set `BASE_PATH=/` and `SITE_URL=https://your-domain.example`, then configure that domain in Pages settings. Follow [GitHub's custom-domain guide](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site). For another static host, build with its origin and path, then publish the contents of `dist/`.

## Scientific scope

The plots are views of specified formulas on finite grids. A finite grid can miss narrow basins, sharp changes, or fine oscillations. A two-dimensional slice does not describe every point of a higher-dimensional function. Reference optimum markers are supplied metadata, not optima proved by the plot.

Feature values come from saved measurements under a stated sampling protocol. They are not recomputed by the browser. Comparisons require matching dimensions, domains, scaling, and feature definitions. Missing features remain unavailable; they must not be interpreted as zero. Feature patterns do not guarantee solver performance or prove a function's modality.

The parent verification archive records 1024-point scrambled Sobol designs for seeds 0–19, normalized decision coordinates for ELA, original objective values, and a separate raw-domain distance convention for known-optimum FDC. Native dimensions and exceptions are recorded per function. Quartic-with-Noise fingerprints describe the expected objective. See the site's method notes and the exported provenance for the exact displayed records.

The collection includes 62 two-dimensional instances and six higher-dimensional instances. Higher-dimensional views hold the remaining coordinates fixed and label those values. All supplied finite reference optima can be marked. Continuous optimum sets and unknown targets are described separately. Helical Valley leaves the excluded axis and angle branch cut unconnected. Quartic-with-Noise plots the expected objective; its Python download also provides random observations with an explicit generator.

The homepage searches all 68 entries and filters by chapter, dimension, and landscape category. It initially shows 12 cards, with a button to reveal more. Without JavaScript, all function links remain available.

## Python downloads and reproducibility

Python downloads are executable benchmark definitions, separate from the browser interface. Install Python 3 and NumPy to use the exported numerical functions:

```sh
python3 -m venv .venv
.venv/bin/python -m pip install numpy
```

On Windows, the virtual-environment interpreter is `.venv\Scripts\python.exe`. Each downloaded `.py` file documents its dimension, bounds, source hash, and input convention. Import it as a module and call `evaluate(X)` with a two-dimensional array of shape `(number_of_points, dimension)`. The function returns one objective value per row and rejects nonfinite or out-of-domain inputs. NumPy is sufficient for evaluating the exported objectives; reproducing the full landscape-feature pipeline requires the additional scientific dependencies in the parent archive.

The scientific source of record is the parent book workspace's `verification/` directory. Its benchmark registries, saved per-seed JSON results, protocols, and hashes precede the website export. The standalone site contains generated public artifacts so ordinary site builds do not need the private manuscript or the full scientific runtime.

The exporter is `scripts/export-data.py`. It finds the parent book workspace’s `verification/` directory automatically. Use `--book-root` to specify a book directory, a verification directory, or its ZIP archive. It copies the canonical evaluator and its helper definitions into each standalone Python download. It also checks downloaded-code parity, grid values, and the hashes attached to saved feature results. To regenerate the public artifacts from this repository, use an environment with NumPy and Matplotlib:

```sh
python3 scripts/export-data.py --book-root /path/to/book
```

Its outputs are:

- `public/data/{id}.json`: plot coordinates, evaluated values, views, and source hashes.
- `public/data/{id}-features.json`: saved feature summaries, protocols, and diagnostics.
- `public/data/verification.json`: export validation results.
- `public/python/{id}.py`: the standalone NumPy evaluator and instance metadata.
- `public/images/{id}.svg` and `.png`: static landscape previews.
- `src/data/generated.json`: catalog metadata and saved feature summaries with their protocols.

A standalone website checkout can build from these committed outputs. Regeneration requires the parent verification directory or archive; it is not part of the ordinary website build.

To reproduce the scientific calculations in that parent workspace, use `verification/README.txt`, its pinned environment, `recompute.py`, `recompute_ch7.py`, and the independent tests. Re-export the site data after intentional scientific changes. Do not edit a displayed number independently of its saved source record. Preserve missing-value reasons and provenance when updating the export.

The site and downloadable objective code are a companion, not a replacement for the complete verification archive. The website build validates its static output; it does not rerun all benchmark experiments or establish new global-optimality proofs.
