#!/usr/bin/env python3
"""Export the website pilot from the book's canonical NumPy evaluators.

Run from any directory with Python, NumPy and Matplotlib installed:
    python website/scripts/export-data.py

No formulas are reimplemented here. Download files copy the evaluator and
its module-level helper dependencies verbatim using Python's AST. Saved
fingerprints are historical results, not recomputed on the plotting grids.
"""
from __future__ import annotations

import ast
import hashlib
import importlib
import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parents[2]
SITE = ROOT / "website"
sys.path.insert(0, str(ROOT / "verification"))

import numpy as np
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.colors import PowerNorm


PILOT_IDS = (
    "sphere", "rosenbrock", "rastrigin", "ackley", "griewank", "step",
    "absolute_value_sum", "hartmann3",
)
MODULES = [importlib.import_module(f"benchmarks_ch{n}") for n in (5, 6, 7)]
REGISTRY = {entry["id"]: (entry, module)
            for module in MODULES for entry in module.BENCHMARKS}
DATA = SITE / "public" / "data"
PYTHON = SITE / "public" / "python"
IMAGES = SITE / "public" / "images"
GENERATED = SITE / "src" / "data" / "generated.json"
GRID_SIZE = 81


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def write_json(path, value):
    """Use strict JSON and retain double precision, including missing=null."""
    path.write_text(json.dumps(value, separators=(",", ":"), allow_nan=False)
                    + "\n", encoding="utf-8")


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
    selected_nodes = sorted({definitions[name] for name in selected},
                            key=lambda node: node.lineno)
    body = "\n\n\n".join(ast.get_source_segment(source, node)
                             for node in selected_nodes)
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

import numpy as np

'''
    footer = f'''


DIMENSION = {dimension}
BOUNDS = np.array({entry['bounds']!r}, dtype=float)
OPTIMA = {entry['optima']!r}
OPTIMUM_VALUE = {entry['optimum_value']!r}


def evaluate(X):
    """Evaluate the verified instance; reject invalid or out-of-box points."""
    X = np.asarray(X, dtype=float)
    if X.ndim != 2 or X.shape[1] != DIMENSION:
        raise ValueError(f"Expected shape (N, {{DIMENSION}})")
    if not np.all(np.isfinite(X)):
        raise ValueError("Coordinates must be finite")
    if np.any(X < BOUNDS[:, 0]) or np.any(X > BOUNDS[:, 1]):
        raise ValueError("Coordinates must lie within BOUNDS")
    return {entry['func'].__name__}(X)


if __name__ == "__main__":
    center = BOUNDS.mean(axis=1)
    points = [center]
    if OPTIMA is not None:
        points.extend(OPTIMA)
    for point, value in zip(points, evaluate(points)):
        print(f"x={{np.asarray(point)}}  f(x)={{value:.15g}}")
'''
    return header + body + footer, source_hash, relative_source


def grid_view(entry, id, label, bounds, fixed=None, note=None):
    x = np.linspace(*bounds[0], GRID_SIZE)
    y = np.linspace(*bounds[1], GRID_SIZE)
    xx, yy = np.meshgrid(x, y, indexing="xy")
    points = np.column_stack([xx.ravel(), yy.ravel()])
    if fixed is not None:
        points = np.column_stack([points, np.full(len(points), fixed)])
    z = entry["func"](points).reshape(len(y), len(x))
    if not np.all(np.isfinite(z)):
        raise ValueError(f"Nonfinite grid: {entry['id']}/{id}")
    view = dict(id=id, label=label, bounds=bounds, x=x.tolist(), y=y.tolist(),
                z=z.tolist(), plotType="surface", gridKind="nodes",
                sampleCount=int(z.size),
                note=note or "A finite grid is a sampled view, not a count of local minima.")
    if fixed is not None:
        view["fixedCoordinates"] = {"x3": float(fixed)}
    return view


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
                note="Exact constant cells with half-integer boundaries. "
                     "Cells are left-closed and right-open; at a jump the "
                     "formula takes the value on the right. Boundary lines "
                     "have zero width. No interpolation or smoothing is used.")


def dataset(entry):
    bid = entry["id"]
    bounds = [list(pair) for pair in entry["bounds"]]
    point = None if entry["optima"] is None else entry["optima"][0]
    optimum = None if point is None else dict(point=point, value=entry["optimum_value"])
    data = dict(schemaVersion=1, id=bid, dimension=len(bounds), bounds=bounds,
                optimum=optimum, objectiveSense="minimize")
    if bid == "step":
        views = [step_view(entry, "local", "Plateaus near the optimum", -4.5, 4.5),
                 step_view(entry, "full", "Full declared domain", -100, 100)]
        data["optimumSet"] = dict(kind="box", bounds=[[-.5, .5]]*2,
                                  lowerClosed=True, upperClosed=False, value=0)
    elif bid == "hartmann3":
        fixed = float(point[2])
        values = sorted(set(np.linspace(0, 1, 21).tolist() + [fixed]))
        slices = []
        for value in values:
            view = grid_view(entry, "slice", f"x3 = {value:.9g}", bounds[:2], value)
            slices.append(dict(value=value, x=view["x"], y=view["y"], z=view["z"],
                               optimumOnSlice=(value == fixed)))
        data["slices"] = slices
        data["sliceAxis"] = "x3"
        data["defaultSliceValue"] = fixed
        views = [grid_view(entry, "reference-slice", "Slice through the reference optimum",
                           bounds[:2], fixed,
                           "This is a two-dimensional slice of a three-dimensional "
                           "function, with x3 fixed at the displayed value.")]
    else:
        full_note = ("This full-domain grid shows the broad envelope; it does not "
                     "resolve every oscillation. Use the local view for more detail."
                     if bid in ("ackley", "griewank") else None)
        full = grid_view(entry, "full", "Full declared domain", bounds, note=full_note)
        local_specs = {
            "rosenbrock": ([[-2, 2], [-1, 3]], "Valley near the optimum"),
            "ackley": ([[-5, 5], [-5, 5]], "Central basin and nearby oscillations"),
            "griewank": ([[-20, 20], [-20, 20]], "Oscillations near the optimum"),
            "rastrigin": ([[-1, 1], [-1, 1]], "Central minimum and nearby ridges"),
        }
        if bid in local_specs:
            local_bounds, label = local_specs[bid]
            local = grid_view(entry, "local", label, local_bounds)
            views = [full, local] if bid == "rastrigin" else [local, full]
        else:
            views = [full]
    data["views"] = views
    data["defaultViewId"] = views[0]["id"]
    for key in ("x", "y", "z", "plotType", "gridKind", "xEdges", "yEdges"):
        if key in views[0]:
            data[key] = views[0][key]
    return data


def thumbnail(entry, data, target):
    view = data["views"][0]
    x, y, z = np.asarray(view["x"]), np.asarray(view["y"]), np.asarray(view["z"])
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
        else:
            color = ax.contourf(x, y, z, levels=15, cmap="viridis")
            ax.contour(x, y, z, levels=8, colors="white", linewidths=.35, alpha=.35)
        fig.colorbar(color, ax=ax, label="f(x)", shrink=.85, format="%.3g")
        ax.set(xlabel="$x_1$", ylabel="$x_2$", xlim=view["bounds"][0],
               ylim=view["bounds"][1])
        if data["optimum"] is not None:
            p = data["optimum"]["point"]
            ax.scatter([p[0]], [p[1]], s=30, marker="o", facecolor="none",
                       edgecolor="white", linewidth=1.3)
        ax.set_aspect("equal", adjustable="box")
        fig.savefig(target, format="svg", metadata={"Date": None,
                    "Description": f"{entry['name']}; {view['label']}. {view['note']}"})
        fig.savefig(target.with_suffix(".png"), dpi=130)
        plt.close(fig)


def validate(entry, source, data):
    """Check download parity, reference values, grids and exceptional cells."""
    namespace = {"__name__": "download_validation"}
    exec(compile(source, f"{entry['id']}.py", "exec"), namespace)
    bounds = np.asarray(entry["bounds"], dtype=float)
    rng = np.random.default_rng(20261204)
    points = rng.uniform(bounds[:, 0], bounds[:, 1], size=(257, len(bounds)))
    points = np.vstack([points, bounds[:, 0], bounds[:, 1], bounds.mean(axis=1)])
    expected = entry["func"](points)
    np.testing.assert_array_equal(namespace["evaluate"](points), expected)
    if entry["optima"] is not None:
        optimum_points = np.asarray(entry["optima"], dtype=float)
        np.testing.assert_allclose(namespace["evaluate"](optimum_points),
                                   entry["optimum_value"], rtol=1e-10, atol=1e-10)
    views = list(data["views"])
    if "slices" in data:
        views += [dict(s, fixedCoordinates={"x3": s["value"]}) for s in data["slices"]]
        assert len(data["slices"]) == 22
        assert sum(s["optimumOnSlice"] for s in data["slices"]) == 1
    grid_points = 0
    for view in views:
        xx, yy = np.meshgrid(view["x"], view["y"], indexing="xy")
        points = np.column_stack([xx.ravel(), yy.ravel()])
        if "fixedCoordinates" in view:
            points = np.column_stack([points, np.full(len(points), view["fixedCoordinates"]["x3"])])
        actual = namespace["evaluate"](points).reshape(len(view["y"]), len(view["x"]))
        np.testing.assert_array_equal(actual, view["z"])
        assert np.isfinite(actual).all()
        grid_points += len(points)
    if entry["id"] == "step":
        eps = 1e-12
        probes = np.array([[.5-eps, 0], [.5, 0], [-.5, 0], [-.5-eps, 0]])
        np.testing.assert_array_equal(namespace["evaluate"](probes), [0, 1, 0, 1])
        for view in views:
            edges = np.asarray(view["xEdges"])
            assert np.all(np.diff(edges) > 0)
            assert np.all(edges[1:-1] % 1 == .5)
            assert len(edges) == len(view["x"]) + 1
    return dict(id=entry["id"], status="passed", parityPoints=260,
                gridPoints=grid_points, views=len(data["views"]),
                slices=len(data.get("slices", [])))


def main():
    for directory in (DATA, PYTHON, IMAGES, GENERATED.parent):
        directory.mkdir(parents=True, exist_ok=True)
    metadata, checks = [], []
    for bid in PILOT_IDS:
        entry, module = REGISTRY[bid]
        source, source_hash, source_file = standalone_source(entry, module)
        data = dataset(entry)
        # Round-trip strict JSON before verification, matching browser inputs.
        data = json.loads(json.dumps(data, allow_nan=False))
        checks.append(validate(entry, source, data))
        filename = f"{bid}.py"
        (PYTHON / filename).write_text(source, encoding="utf-8")
        data["sourceHash"] = source_hash
        data["pythonHash"] = sha256(source.encode("utf-8"))
        write_json(DATA / f"{bid}.json", data)
        thumbnail(entry, data, IMAGES / f"{bid}.svg")
        result_path = ROOT / "verification" / "results" / f"{bid}.json"
        result = json.loads(result_path.read_text(encoding="utf-8"))
        for name, recorded_hash in result["protocol"]["source_sha256"].items():
            assert sha256((ROOT / "verification" / name).read_bytes()) == recorded_hash
        feature_scope = "Historical full-domain measurements; not recalculated for a view or slice."
        write_json(DATA / f"{bid}-features.json", dict(
            schemaVersion=1, id=bid, dimension=len(entry["bounds"]),
            bounds=entry["bounds"], sourceHash=source_hash,
            featureSummary=result["summary"], featureProtocol=result["protocol"],
            featureDiagnostics=result["diagnostics"], featureScope=feature_scope,
        ))
        metadata.append(dict(
            id=bid, name=entry["name"], chapter=int(module.__name__[-1]),
            dimension=len(entry["bounds"]), bounds=entry["bounds"],
            optima=entry["optima"], optimumValue=entry["optimum_value"],
            notes=entry["notes"], pythonFilename=filename, pythonSource=source,
            sourceHash=source_hash, sourceFile=source_file,
            pythonHash=data["pythonHash"], dataUrl=f"/data/{bid}.json",
            thumbnailUrl=f"/images/{bid}.svg", defaultViewId=data["defaultViewId"],
            featuresUrl=f"/data/{bid}-features.json",
            featureSummary=result["summary"], featureProtocol=result["protocol"],
            featureDiagnostics=result["diagnostics"],
            featureScope=feature_scope,
        ))
        print(f"{bid}: {checks[-1]['gridPoints']:,} grid points checked; download parity passed")
    write_json(GENERATED, metadata)
    write_json(DATA / "verification.json", dict(schemaVersion=1, status="passed",
               canonicalDefinitionsUnchanged=True, checks=checks,
               gridSize=GRID_SIZE, pilotIds=list(PILOT_IDS)))
    print(f"Exported {len(metadata)} instances to {SITE}")


if __name__ == "__main__":
    main()
