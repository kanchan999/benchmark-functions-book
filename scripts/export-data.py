#!/usr/bin/env python3
"""Export all 68 catalog instances from the book's canonical NumPy evaluators.

Run from any directory with Python, NumPy and Matplotlib installed:
    python scripts/export-data.py --book-root /path/to/book-or-source-archive

No formulas are reimplemented here. Download files copy the evaluator and
its module-level helper dependencies verbatim using Python's AST. Saved
fingerprints are historical results, not recomputed on the plotting grids.
"""
from __future__ import annotations

import ast
import argparse
import base64
from collections import Counter
from contextlib import contextmanager
import hashlib
import importlib.util
from itertools import product
import json
import sys
import subprocess
import tempfile
import zipfile
from xml.sax.saxutils import escape
from pathlib import Path

sys.dont_write_bytecode = True
SITE = Path(__file__).resolve().parents[1]
ROOT = None

import numpy as np
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.colors import PowerNorm
from PIL import Image


PILOT_IDS = (
    "sphere", "rosenbrock", "rastrigin", "ackley", "griewank", "step",
    "absolute_value_sum", "hartmann3",
)
MODULES = []
REGISTRY = {}
DATA = SITE / "public" / "data"
PYTHON = SITE / "public" / "python"
IMAGES = SITE / "public" / "images"
GENERATED = SITE / "src" / "data" / "generated.json"
GRID_SIZE = 81


def valid_root(path):
    return all((path / "verification" / f"benchmarks_ch{n}.py").is_file()
               for n in (5, 6, 7)) and (path / "verification" / "results").is_dir()


@contextmanager
def book_source(argument):
    """Find an adjacent book tree, or read a supplied directory/ZIP archive."""
    if argument and Path(argument).is_file():
        archive = Path(argument).resolve()
        if not zipfile.is_zipfile(archive):
            raise ValueError("--book-root file must be a ZIP source archive")
        with tempfile.TemporaryDirectory(prefix="benchmark-source-") as temporary:
            target = Path(temporary)
            with zipfile.ZipFile(archive) as zipped:
                anchors = [n for n in zipped.namelist()
                           if n.endswith("verification/benchmarks_ch5.py")]
                if len(anchors) != 1:
                    raise ValueError("Archive must contain exactly one verification source tree")
                prefix = anchors[0][:-len("verification/benchmarks_ch5.py")]
                # Extract only evaluator/pipeline source and saved results; no paths escape.
                for name in zipped.namelist():
                    if not name.startswith(prefix + "verification/"):
                        continue
                    relative = Path(name[len(prefix):])
                    if relative.is_absolute() or ".." in relative.parts:
                        raise ValueError("Unsafe archive path")
                    if relative.suffix not in (".py", ".json") or name.endswith("/"):
                        continue
                    destination = target / relative
                    destination.parent.mkdir(parents=True, exist_ok=True)
                    destination.write_bytes(zipped.read(name))
            if not valid_root(target):
                raise ValueError("Archive does not contain the required canonical sources/results")
            yield target
        return
    candidates = [Path(argument).expanduser().resolve()] if argument else [SITE, *SITE.parents]
    for candidate in candidates:
        if candidate.name == "verification":
            candidate = candidate.parent
        if valid_root(candidate):
            yield candidate
            return
    raise FileNotFoundError("Canonical verification/ source tree not found. Supply --book-root PATH.")


def load_registry(root):
    global ROOT, MODULES, REGISTRY
    ROOT = root
    MODULES = []
    for n in (5, 6, 7):
        name = f"benchmarks_ch{n}"
        spec = importlib.util.spec_from_file_location(name, ROOT / "verification" / f"{name}.py")
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        MODULES.append(module)
    REGISTRY = {e["id"]: (e, m) for m in MODULES for e in m.BENCHMARKS}
    assert len(REGISTRY) == 68, "Unexpected canonical catalog size"


def plain(value):
    if isinstance(value, np.ndarray):
        return plain(value.tolist())
    if isinstance(value, np.generic):
        return value.item()
    if isinstance(value, (list, tuple)):
        return [plain(item) for item in value]
    if isinstance(value, dict):
        return {key: plain(item) for key, item in value.items()}
    return value


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def write_json(path, value):
    """Use strict JSON and retain double precision, including missing=null."""
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_text(json.dumps(plain(value), separators=(",", ":"), allow_nan=False)
                         + "\n", encoding="utf-8")
    temporary.replace(path)


def standalone_source(entry, module):
    """Copy a function's global source dependencies, never rewrite its math."""
    source_path = Path(module.__file__)
    source = source_path.read_text(encoding="utf-8")
    source_hash = sha256(source_path.read_bytes())
    tree = ast.parse(source)
    definitions = {}
    for node in tree.body:
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            definitions[node.name] = node
        elif isinstance(node, ast.Assign):
            for target in node.targets:
                if isinstance(target, ast.Name):
                    definitions[target.id] = node
    selected = set()

    def select(name):
        if name in selected:
            return
        selected.add(name)
        node = definitions[name]
        for dependency in ast.walk(node):
            if (isinstance(dependency, ast.Name)
                    and isinstance(dependency.ctx, ast.Load)
                    and dependency.id in definitions):
                select(dependency.id)

    select(entry["func"].__name__)
    if entry.get("sample_func") is not None:
        select(entry["sample_func"].__name__)
    selected_nodes = sorted({definitions[name] for name in selected},
                            key=lambda node: node.lineno)
    body = "\n\n\n".join(ast.get_source_segment(source, node)
                             for node in selected_nodes)
    # Preserve source imports, including math.factorial and itertools helpers.
    imports = "\n".join(ast.get_source_segment(source, node) for node in tree.body
                          if isinstance(node, (ast.Import, ast.ImportFrom))
                          and not (isinstance(node, ast.ImportFrom)
                                   and node.module == "__future__"))
    dimension = len(entry["bounds"])
    relative_source = source_path.relative_to(ROOT).as_posix()
    header = f'''"""{entry['name']}: the book's verified {dimension}-D instance.

Requires NumPy only. Evaluate physical coordinates with evaluate(X), where
X has shape (number_of_points, {dimension}). Returns one objective value per row.
Bounds and optimum metadata apply to this instance only.

Canonical source: {relative_source}
Canonical source SHA256: {source_hash}
The evaluator and its helper definitions below are copied verbatim.
"""
from __future__ import annotations

{imports}

'''
    footer = f'''


DIMENSION = {dimension}
BOUNDS = np.array({entry['bounds']!r}, dtype=float)
OPTIMA = {plain(entry['optima'])!r}
OPTIMUM_VALUE = {plain(entry['optimum_value'])!r}
PLOT_TARGET = {'expectation' if entry.get('stochastic') else 'objective'!r}


def _validated_points(X):
    X = np.asarray(X, dtype=float)
    if X.ndim != 2 or X.shape[1] != DIMENSION:
        raise ValueError(f"Expected shape (N, {{DIMENSION}})")
    if not np.all(np.isfinite(X)):
        raise ValueError("Coordinates must be finite")
    if np.any(X < BOUNDS[:, 0]) or np.any(X > BOUNDS[:, 1]):
        raise ValueError("Coordinates must lie within BOUNDS")
    return X


def evaluate(X):
    """Evaluate the fixed instance (the expectation for a noisy objective)."""
    return {entry['func'].__name__}(_validated_points(X))
'''
    if entry.get("sample_func") is not None:
        footer += f'''

def sample_evaluate(X, rng):
    """Sample the noisy objective using an explicit NumPy random generator."""
    return {entry['sample_func'].__name__}(_validated_points(X), rng)
'''
    example = plain(entry["optima"][0]) if entry["id"] == "helical_valley" else None
    footer += f'''


if __name__ == "__main__":
    center = np.array({example!r}, dtype=float) if {example is not None!r} else BOUNDS.mean(axis=1)
    points = [center]
    if OPTIMA is not None:
        points.extend(OPTIMA[:3])
    for point, value in zip(points, evaluate(points)):
        print(f"x={{np.asarray(point)}}  f(x)={{value:.15g}}")
'''
    if entry.get("sample_func") is not None:
        footer += '    print("One noisy observation:", sample_evaluate([center], np.random.default_rng(0)))\n'
    return header + body + footer, source_hash, relative_source


def grid_view(entry, id, label, bounds, fixed=None, note=None):
    x = np.linspace(*bounds[0], GRID_SIZE)
    y = np.linspace(*bounds[1], GRID_SIZE)
    xx, yy = np.meshgrid(x, y, indexing="xy")
    fixed = {} if fixed is None else ({"x3": float(fixed)} if np.isscalar(fixed) else fixed)
    points = points_for_grid(x, y, len(entry["bounds"]), fixed)
    excluded = excluded_points(entry, points)
    z = np.full(len(points), np.nan)
    z[~excluded] = entry["func"](points[~excluded])
    if not np.all(np.isfinite(z[~excluded])):
        raise ValueError(f"Nonfinite grid: {entry['id']}/{id}")
    z = z.reshape(len(y), len(x))
    view = dict(id=id, label=label, bounds=bounds, x=x.tolist(), y=y.tolist(),
                z=masked_values(z), plotType="surface", gridKind="nodes",
                sampleCount=int(z.size),
                validSampleCount=int((~excluded).sum()),
                axisIndices=[0, 1], axisLabels=["x1", "x2"], fixedCoordinates=fixed,
                plotTarget="expectation" if entry.get("stochastic") else "objective",
                note=note or "A finite grid is a sampled view, not a count of local minima.")
    if entry["id"] == "helical_valley":
        view["masks"] = [{"reason": "excluded_axis", "condition": "x1=0 and x2=0",
                          "count": int(excluded.sum())}]
        view["nonfiniteReasons"] = ["Null cells are excluded-axis points, which are never evaluated."]
        view["discontinuities"] = [{"condition": "x1=0 and x2<0", "rendering": "separate-regions",
                                    "note": "Never connect a surface cell across the angle branch cut."}]
        # Rectangles do not share a surface cell across the negative-x2 cut.
        # The left trace stops at its last negative-x1 sample; no left limit
        # is fabricated at the cut, whose actual value belongs to the right.
        regions = []
        for region_id, ys, xs in [("upper", y >= 0, np.ones(len(x), dtype=bool)),
                                  ("lower-left", y <= 0, x < 0),
                                  ("lower-right", y <= 0, x >= 0)]:
            regions.append(dict(id=region_id, x=x[xs].tolist(), y=y[ys].tolist(),
                                z=masked_values(z[np.ix_(ys, xs)])))
        view["regions"] = regions
    return view


def points_for_grid(x, y, dimension, fixed):
    xx, yy = np.meshgrid(x, y, indexing="xy")
    points = np.empty((xx.size, dimension))
    points[:, 0], points[:, 1] = xx.ravel(), yy.ravel()
    assert set(fixed) == {f"x{i+1}" for i in range(2, dimension)}
    for i in range(2, dimension):
        points[:, i] = fixed[f"x{i+1}"]
    return points


def excluded_points(entry, points):
    if entry["id"] == "helical_valley":
        return (points[:, 0] == 0) & (points[:, 1] == 0)
    return np.zeros(len(points), dtype=bool)


def masked_values(z):
    return [[None if not np.isfinite(value) else float(value) for value in row] for row in z]


def optimum_set(entry):
    bid = entry["id"]
    if bid == "step":
        return dict(kind="box", bounds=[[-.5, .5]]*2, lowerClosed=True, upperClosed=False, value=0)
    if bid == "mishra1":
        return dict(kind="manifold", description="x1=1, with x2 free in [0,1].", value=2)
    if bid == "mishra7":
        return dict(kind="manifold", description="x1*x2=2 within the declared box.", value=0)
    if bid == "mishra11":
        return dict(kind="manifold", description="|x1|=|x2| within the declared box.", value=0)
    if entry["optima"] is None:
        return dict(kind="unknown", description="No certified global optimum set or value supplied.")
    return dict(kind="finite", count=len(entry["optima"]),
                description="Recorded minimizers for this exact instance; numerical coordinates are approximate.")


def fixed_values(values):
    return {f"x{i+3}": float(value) for i, value in enumerate(values)}


def higher_dimensional_views(entry):
    bid = entry["id"]
    bounds = plain(entry["bounds"])
    reference = None if entry["optima"] is None else entry["optima"][0]
    specifications = []
    if bid == "helical_valley":
        specifications = [
            ("reference-local", "Reference slice near the optimum", [[-2, 2]]*2, {"x3": 0.0}),
            ("reference-full", "Full-domain reference slice", bounds[:2], {"x3": 0.0}),
            ("lower-slice", "Slice at x3 = -5", bounds[:2], {"x3": -5.0}),
            ("upper-slice", "Slice at x3 = 5", bounds[:2], {"x3": 5.0}),
        ]
    elif bid == "langerman":
        module = REGISTRY[bid][1]
        specifications = [("centre", "Domain-centre slice", bounds[:2], fixed_values(np.mean(bounds[2:], axis=1)))]
        for index in (0, 3):
            specifications.append((f"component-{index+1}",
                f"Fixed coordinates from component centre {index+1}", bounds[:2],
                fixed_values(module.LANGERMAN_A[index, 2:])))
    else:
        specifications.append(("reference-slice", "Slice through the reference optimum",
                               bounds[:2], fixed_values(reference[2:])))
        for name, fraction in (("centre", .5), ("lower-quarter", .25), ("upper-quarter", .75)):
            limits = np.asarray(bounds[2:])
            fixed = fixed_values(limits[:, 0] + fraction*(limits[:, 1]-limits[:, 0]))
            if fixed not in [item[3] for item in specifications]:
                specifications.append((name, f"{name.replace('-', ' ').title()} slice", bounds[:2], fixed))
    note = (f"A two-coordinate slice of the {len(bounds)}-dimensional objective. "
            "All other coordinates are fixed at the displayed values; this is not a separate 2D benchmark.")
    if bid == "langerman":
        note += " Component centres are not asserted to be optima. The global target remains unknown."
    if bid == "helical_valley":
        note += " The axis is excluded and separate trace regions prevent interpolation across the branch cut."
    return [grid_view(entry, id, label, window, fixed, note)
            for id, label, window, fixed in specifications]


def step_view(entry, id, label, lo, hi):
    # The function is constant on [k-.5,k+.5), so use exact cell edges.
    inner = np.arange(np.floor(lo - .5) + 1, np.ceil(hi - .5)) + .5
    edges = np.concatenate([[lo], inner[(inner > lo) & (inner < hi)], [hi]])
    centers = (edges[:-1] + edges[1:]) / 2
    xx, yy = np.meshgrid(centers, centers, indexing="xy")
    z = entry["func"](np.column_stack([xx.ravel(), yy.ravel()]))
    return dict(id=id, label=label, bounds=[[lo, hi], [lo, hi]],
                x=centers.tolist(), y=centers.tolist(),
                xEdges=edges.tolist(), yEdges=edges.tolist(),
                z=z.reshape(len(centers), len(centers)).tolist(),
                plotType="heatmap", gridKind="cells", sampleCount=int(z.size),
                validSampleCount=int(z.size), axisIndices=[0, 1], axisLabels=["x1", "x2"],
                fixedCoordinates={}, plotTarget="objective",
                note="Exact constant cells with half-integer boundaries. "
                     "Cells are left-closed and right-open; at a jump the "
                     "formula takes the value on the right. Boundary lines "
                     "have zero width. No interpolation or smoothing is used.")


def dataset(entry):
    bid = entry["id"]
    bounds = plain(entry["bounds"])
    point = None if entry["optima"] is None else plain(entry["optima"][0])
    optimum = None if point is None else dict(point=point, value=entry["optimum_value"])
    data = dict(schemaVersion=2, id=bid, dimension=len(bounds), bounds=bounds,
                optimum=optimum, optima=plain(entry["optima"]), optimumValue=entry["optimum_value"],
                optimumSet=optimum_set(entry), objectiveSense="minimize",
                plotTarget="expectation" if entry.get("stochastic") else "objective")
    if bid == "step":
        views = [step_view(entry, "local", "Plateaus near the optimum", -4.5, 4.5),
                 step_view(entry, "full", "Full declared domain", -100, 100)]
    elif bid == "hartmann3":
        fixed = float(point[2])
        values = sorted(set(np.linspace(0, 1, 21).tolist() + [fixed]))
        slices = []
        for value in values:
            view = grid_view(entry, "slice", f"x3 = {value:.9g}", bounds[:2], value)
            slices.append(dict(value=value, x=view["x"], y=view["y"], z=view["z"],
                               fixedCoordinates={"x3": value}, axisIndices=[0, 1],
                               optimumOnSlice=(value == fixed)))
        data["slices"] = slices
        data["sliceAxis"] = "x3"
        data["defaultSliceValue"] = fixed
        views = [grid_view(entry, "reference-slice", "Slice through the reference optimum",
                           bounds[:2], fixed,
                           "This is a two-dimensional slice of a three-dimensional "
                           "function, with x3 fixed at the displayed value.")]
    elif len(bounds) > 2:
        views = higher_dimensional_views(entry)
    else:
        full_note = ("This full-domain grid shows the broad envelope; it does not "
                     "resolve every oscillation. Use the local view for more detail."
                     if bid in ("ackley", "griewank", "salomon", "schaffer_f6", "schaffer_f7") else None)
        if bid == "weierstrass":
            full_note = "The finite 21-term function is smooth. This grid cannot resolve its highest frequencies; interpolated detail is not a resolved oscillation count."
        elif bid == "csendes":
            full_note = "Oscillations accumulate near zero while their amplitude vanishes. No finite plot resolves every oscillation. The continuous extension is used at zero."
        elif bid == "quartic_noise":
            full_note = "This plot is the deterministic expected objective. It does not visualize random observations; the download includes a separate explicit-generator sampler."
        full = grid_view(entry, "full", "Full declared domain", bounds, note=full_note)
        local_specs = {
            "rosenbrock": ([[-2, 2], [-1, 3]], "Valley near the optimum"),
            "ackley": ([[-5, 5], [-5, 5]], "Central basin and nearby oscillations"),
            "griewank": ([[-20, 20], [-20, 20]], "Oscillations near the optimum"),
            "rastrigin": ([[-1, 1], [-1, 1]], "Central minimum and nearby ridges"),
            "brown": ([[-1, 1], [-1, 1]], "Central structure without the extreme corner values"),
            "eavd": ([[-5, 5], [-5, 5]], "Structure near the recorded minimum"),
            "bartels_conn": ([[-5, 5], [-5, 5]], "Structure near the minimum"),
            "dixon_price": ([[-2, 2], [-2, 2]], "Both recorded minima"),
            "zakharov": ([[-2, 2], [-2, 2]], "Central basin"),
            "salomon": ([[-5, 5], [-5, 5]], "Central rings"),
            "schaffer_f6": ([[-5, 5], [-5, 5]], "Central rings"),
            "schaffer_f7": ([[-2, 2], [-2, 2]], "Central oscillations"),
            "bohachevsky1": ([[-5, 5], [-5, 5]], "Quadratic basin and oscillations"),
        }
        if bid in local_specs:
            local_bounds, label = local_specs[bid]
            local = grid_view(entry, "local", label, local_bounds)
            views = [full, local] if bid == "rastrigin" else [local, full]
        else:
            views = [full]
    data["views"] = views
    data["defaultViewId"] = views[0]["id"]
    for key in ("x", "y", "z", "plotType", "gridKind", "xEdges", "yEdges",
                "axisIndices", "axisLabels", "fixedCoordinates", "masks", "nonfiniteReasons", "regions"):
        if key in views[0]:
            data[key] = views[0][key]
    return data


def thumbnail(entry, data, target):
    view = data["views"][0]
    x, y, z = np.asarray(view["x"]), np.asarray(view["y"]), np.asarray(view["z"], dtype=float)
    with plt.rc_context({"font.family": "DejaVu Sans", "font.size": 8,
                         "svg.fonttype": "none", "svg.hashsalt": entry["id"]}):
        fig, ax = plt.subplots(figsize=(4.5, 3.4), layout="constrained")
        fig.patch.set_facecolor("#fbfaf6")
        ax.set_facecolor("#fbfaf6")
        if view["gridKind"] == "cells":
            color = ax.pcolormesh(view["xEdges"], view["yEdges"], z,
                                 shading="flat", cmap="viridis", rasterized=False)
        elif entry["id"] == "rosenbrock":
            # Raw objective labels, with denser levels near the narrow valley.
            levels = np.r_[0, np.geomspace(.01, z.max(), 18)]
            color = ax.contourf(x, y, z, levels=levels, cmap="viridis",
                                norm=PowerNorm(gamma=.25, vmin=0, vmax=z.max()))
            ax.contour(x, y, z, levels=[.1, 1, 10, 100, 1000], colors="white",
                       linewidths=.4, alpha=.55)
        elif view.get("regions"):
            levels = np.linspace(np.nanmin(z), np.nanmax(z), 16)
            for region in view["regions"]:
                color = ax.contourf(region["x"], region["y"],
                                    np.ma.masked_invalid(np.asarray(region["z"], dtype=float)),
                                    levels=levels, cmap="viridis")
        else:
            color = ax.contourf(x, y, z, levels=15, cmap="viridis")
            ax.contour(x, y, z, levels=8, colors="white", linewidths=.35, alpha=.35)
        color_label = "E[Y | x]" if entry.get("stochastic") else "f(x)"
        fig.colorbar(color, ax=ax, label=color_label, shrink=.85, format="%.3g")
        ax.set(xlabel="$x_1$", ylabel="$x_2$", xlim=view["bounds"][0],
               ylim=view["bounds"][1])
        for p in data["optima"] or []:
            in_window = all(view["bounds"][i][0] <= p[i] <= view["bounds"][i][1] for i in (0, 1))
            on_slice = all(abs(p[int(key[1:])-1]-value) <= 1e-10
                           for key, value in view["fixedCoordinates"].items())
            if in_window and on_slice:
                ax.scatter([p[0]], [p[1]], s=24, marker="o", facecolor="none",
                           edgecolor="white", linewidth=1.1)
        ax.set_aspect("equal", adjustable="box")
        if view["fixedCoordinates"]:
            labels = [f"{key}={value:.5g}" for key, value in view["fixedCoordinates"].items()]
            slice_label = ", ".join(labels[:2])
            if len(labels) > 2:
                slice_label += "\n" + ", ".join(labels[2:])
            ax.set_title("Slice: " + slice_label, fontsize=8)
        png_path = target.with_suffix(".png")
        fig.savefig(png_path, dpi=130)
        # A palette keeps small previews compact; exact numeric colors/values
        # are reconstructed by the interactive renderer from the JSON arrays.
        with Image.open(png_path) as rendered:
            compact = rendered.convert("RGB").quantize(
                colors=256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
            compact.save(png_path, optimize=True)
        # Bound preview size even for highly oscillatory landscapes. The SVG
        # contains the same pre-rendered PNG; exact values remain in the JSON.
        pixels = base64.b64encode(png_path.read_bytes()).decode("ascii")
        description = escape(f"{entry['name']}; {view['label']}. {view['note']}")
        target.write_text(
            '<svg xmlns="http://www.w3.org/2000/svg" width="585" height="442" viewBox="0 0 585 442">'
            f'<title>{escape(entry["name"])}</title><desc>{description}</desc>'
            f'<image width="585" height="442" href="data:image/png;base64,{pixels}"/></svg>\n',
            encoding="utf-8")
        plt.close(fig)


def validate(entry, source, data):
    """Check download parity, reference values, grids and exceptional cells."""
    namespace = {"__name__": "download_validation"}
    exec(compile(source, f"{entry['id']}.py", "exec"), namespace)
    bounds = np.asarray(entry["bounds"], dtype=float)
    rng = np.random.default_rng(20261204)
    points = rng.uniform(bounds[:, 0], bounds[:, 1], size=(257, len(bounds)))
    points = np.vstack([points, np.array(list(product(*bounds))), bounds.mean(axis=1)])
    points = points[~excluded_points(entry, points)]
    parity_points = len(points)
    expected = entry["func"](points)
    np.testing.assert_array_equal(namespace["evaluate"](points), expected)
    max_reference_error = None
    if entry["optima"] is not None:
        optimum_points = np.asarray(entry["optima"], dtype=float)
        actual = namespace["evaluate"](optimum_points)
        np.testing.assert_allclose(actual, entry["optimum_value"], rtol=1e-10, atol=1e-9)
        max_reference_error = float(np.max(np.abs(actual-entry["optimum_value"])))
    for invalid in (np.zeros(len(bounds)), np.zeros((1, len(bounds)+1)),
                    np.full((1, len(bounds)), np.nan), np.array([bounds[:, 1]+1])):
        try:
            namespace["evaluate"](invalid)
        except ValueError:
            pass
        else:
            raise AssertionError(f"Invalid input accepted: {entry['id']}")
    views = list(data["views"])
    if "slices" in data:
        views += data["slices"]
        assert len(data["slices"]) == 22
        assert sum(s["optimumOnSlice"] for s in data["slices"]) == 1
    grid_points = masked_points = 0
    for view in views:
        points = points_for_grid(view["x"], view["y"], len(bounds), view["fixedCoordinates"])
        excluded = excluded_points(entry, points)
        exported = np.asarray(view["z"], dtype=float).ravel()
        assert np.array_equal(~np.isfinite(exported), excluded)
        actual = namespace["evaluate"](points[~excluded])
        np.testing.assert_array_equal(actual, exported[~excluded])
        assert np.isfinite(actual).all()
        if entry["optimum_value"] is not None:
            target = entry["optimum_value"]
            assert np.all(actual >= target - 1e-8*max(1, abs(target)))
        grid_points += len(points)
        masked_points += int(excluded.sum())
        if view.get("regions"):
            assert entry["id"] == "helical_valley" and len(view["regions"]) == 3
            assert view["masks"] and view["nonfiniteReasons"]
            for region in view["regions"]:
                rx, ry = np.asarray(region["x"]), np.asarray(region["y"])
                # A region may cross x1=0 only on the upper half-plane.
                assert np.all(ry >= 0) or np.all(rx < 0) or np.all(rx >= 0)
                rp = points_for_grid(rx, ry, len(bounds), view["fixedCoordinates"])
                excluded_region = excluded_points(entry, rp)
                rz = np.asarray(region["z"], dtype=float).ravel()
                assert np.array_equal(~np.isfinite(rz), excluded_region)
                np.testing.assert_array_equal(namespace["evaluate"](rp[~excluded_region]), rz[~excluded_region])
    if entry["id"] == "step":
        eps = 1e-12
        probes = np.array([[.5-eps, 0], [.5, 0], [-.5, 0], [-.5-eps, 0]])
        np.testing.assert_array_equal(namespace["evaluate"](probes), [0, 1, 0, 1])
        for view in views:
            edges = np.asarray(view["xEdges"])
            assert np.all(np.diff(edges) > 0)
            assert np.all(edges[1:-1] % 1 == .5)
            assert len(edges) == len(view["x"]) + 1
    if entry["id"] == "helical_valley":
        try:
            namespace["evaluate"]([[0, 0, 0]])
        except ValueError:
            pass
        else:
            raise AssertionError("Excluded axis accepted")
        cut = np.array([[-1e-9, -1, 0], [0, -1, 0], [1e-9, -1, 0]])
        np.testing.assert_array_equal(namespace["evaluate"](cut), entry["func"](cut))
    if entry["id"] in ("csendes", "keane"):
        np.testing.assert_array_equal(namespace["evaluate"]([[0, 0], [1e-320, -1e-320]]
                                      if entry["id"] == "csendes" else [[0, 0]]), 0)
    manifold_probes = {"mishra1": [[1, 0], [1, .3], [1, 1]],
                       "mishra7": [[1, 2], [-1, -2]],
                       "mishra11": [[0, 0], [1, -1], [-3, 3]]}
    if entry["id"] in manifold_probes:
        np.testing.assert_allclose(namespace["evaluate"](manifold_probes[entry["id"]]), entry["optimum_value"])
    if entry.get("sample_func"):
        r1, r2 = np.random.default_rng(73), np.random.default_rng(73)
        np.testing.assert_array_equal(namespace["sample_evaluate"](points[:17], r1),
                                      entry["sample_func"](points[:17], r2))
    return dict(id=entry["id"], status="passed", parityPoints=parity_points,
                gridPoints=grid_points, views=len(data["views"]),
                finiteGridPoints=grid_points-masked_points, maskedGridPoints=masked_points,
                slices=len(data.get("slices", [])),
                referenceOptimaChecked=len(entry["optima"] or []),
                maxReferenceAbsoluteError=max_reference_error,
                referenceTolerance={"relative": 1e-10, "absolute": 1e-9},
                invalidInputChecks=4)


def export_catalog():
    for directory in (DATA, PYTHON, IMAGES, GENERATED.parent):
        directory.mkdir(parents=True, exist_ok=True)
    metadata, checks = [], []
    original_hashes = {Path(m.__file__).name: sha256(Path(m.__file__).read_bytes()) for m in MODULES}
    for bid in REGISTRY:
        entry, module = REGISTRY[bid]
        source, source_hash, source_file = standalone_source(entry, module)
        data = dataset(entry)
        # Round-trip strict JSON before verification, matching browser inputs.
        data = json.loads(json.dumps(plain(data), allow_nan=False))
        checks.append(validate(entry, source, data))
        filename = f"{bid}.py"
        (PYTHON / filename).write_text(source, encoding="utf-8")
        example = subprocess.run([sys.executable, str(PYTHON / filename)],
                                 capture_output=True, text=True, check=True)
        assert "f(x)=" in example.stdout
        checks[-1]["standaloneMain"] = "passed"
        data["sourceHash"] = source_hash
        data["pythonHash"] = sha256(source.encode("utf-8"))
        write_json(DATA / f"{bid}.json", data)
        thumbnail(entry, data, IMAGES / f"{bid}.svg")
        result_path = ROOT / "verification" / "results" / f"{bid}.json"
        result = json.loads(result_path.read_text(encoding="utf-8"))
        for name, recorded_hash in result["protocol"]["source_sha256"].items():
            assert sha256((ROOT / "verification" / name).read_bytes()) == recorded_hash
        feature_scope = "Historical full-domain measurements; not recalculated for a view or slice."
        if entry.get("stochastic"):
            feature_scope += " These features describe the expected objective, not noisy observations."
        write_json(DATA / f"{bid}-features.json", dict(
            schemaVersion=1, id=bid, dimension=len(entry["bounds"]),
            bounds=entry["bounds"], sourceHash=source_hash,
            featureSummary=result["summary"], featureProtocol=result["protocol"],
            featureDiagnostics=result["diagnostics"], featureScope=feature_scope,
            plotTarget=data["plotTarget"],
        ))
        metadata.append(dict(
            id=bid, name=entry["name"], chapter=int(module.__name__[-1]),
            dimension=len(entry["bounds"]), bounds=entry["bounds"],
            optima=entry["optima"], optimumValue=entry["optimum_value"],
            optimumSet=data["optimumSet"], plotTarget=data["plotTarget"],
            samplePythonAPI=(f"{entry['sample_func'].__name__}(X, rng)" if entry.get("sample_func") else None),
            domainExclusion=entry.get("domain_exclusion"), angleConvention=entry.get("angle_convention"),
            sourceUrls=entry.get("source_urls", []),
            notes=entry["notes"], pythonFilename=filename, pythonSource=source,
            sourceHash=source_hash, sourceFile=source_file,
            pythonHash=data["pythonHash"], dataUrl=f"/data/{bid}.json",
            thumbnailUrl=f"/images/{bid}.svg", defaultViewId=data["defaultViewId"],
            featuresUrl=f"/data/{bid}-features.json",
            featureSummary=result["summary"], featureProtocol=result["protocol"],
            featureDiagnostics=result["diagnostics"],
            featureScope=feature_scope,
        ))
        print(f"{bid}: {checks[-1]['gridPoints']:,} grid points; download parity and main passed", flush=True)
    assert original_hashes == {Path(m.__file__).name: sha256(Path(m.__file__).read_bytes()) for m in MODULES}
    write_json(GENERATED, metadata)
    write_json(DATA / "verification.json", dict(schemaVersion=2, status="passed",
               canonicalDefinitionsUnchanged=True, checks=checks,
               canonicalSourceHashes=original_hashes,
               gridSize=GRID_SIZE, pilotIds=list(PILOT_IDS), catalogIds=list(REGISTRY),
               catalogCount=len(REGISTRY),
               dimensions=dict(Counter(str(len(entry["bounds"])) for entry, _ in REGISTRY.values())),
               totals={key: sum(check[key] for check in checks) for key in (
                   "parityPoints", "gridPoints", "finiteGridPoints", "maskedGridPoints",
                   "views", "slices", "referenceOptimaChecked", "invalidInputChecks")},
               scientificExceptions={
                   "helical_valley": "Excluded axis is never evaluated; null cells and three trace regions prevent connections across the branch cut.",
                   "langerman": "No certified global optimum or value; FDC remains unavailable.",
                   "mishra7": "Continuous optimum set; nearest-set distance and FDC unavailable.",
                   "quartic_noise": "Plots and features describe the expectation; a separate canonical sample function requires an explicit generator.",
                   "step": "Exact constant cells; half-open optimal plateau and right-side jump convention.",
                   "weierstrass": "Finite21-term function; visual grids do not resolve its highest frequencies.",
               }))
    print(f"Exported {len(metadata)} instances to {SITE}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--book-root", help="Book directory, verification directory, or ZIP source archive")
    args = parser.parse_args()
    with book_source(args.book_root) as root:
        load_registry(root)
        export_catalog()


if __name__ == "__main__":
    main()
