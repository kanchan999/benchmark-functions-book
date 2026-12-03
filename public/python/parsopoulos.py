"""Parsopoulos: the book's verified 2-D instance.

Requires NumPy only. Evaluate physical coordinates with evaluate(X), where
X has shape (number_of_points, 2). Returns one objective value per row.
Bounds and optimum metadata apply to this instance only.

Canonical source: verification/benchmarks_ch6.py
Canonical source SHA256: bbe3893c8cdfc7403ab9833673637f9e4345a937e56950668f829566e85caa9b
The evaluator and its helper definitions below are copied verbatim.
"""
from __future__ import annotations

from itertools import product
from math import factorial
import numpy as np

def parsopoulos(X):
    return np.cos(X[:, 0])**2 + np.sin(X[:, 1])**2


DIMENSION = 2
BOUNDS = np.array([(-5, 5), (-5, 5)], dtype=float)
OPTIMA = [[-4.71238898038469, -3.141592653589793], [-4.71238898038469, 0], [-4.71238898038469, 3.141592653589793], [-1.5707963267948966, -3.141592653589793], [-1.5707963267948966, 0], [-1.5707963267948966, 3.141592653589793], [1.5707963267948966, -3.141592653589793], [1.5707963267948966, 0], [1.5707963267948966, 3.141592653589793], [4.71238898038469, -3.141592653589793], [4.71238898038469, 0], [4.71238898038469, 3.141592653589793]]
OPTIMUM_VALUE = 0
PLOT_TARGET = 'objective'


def _validated_points(X):
    X = np.asarray(X, dtype=float)
    if X.ndim != 2 or X.shape[1] != DIMENSION:
        raise ValueError(f"Expected shape (N, {DIMENSION})")
    if not np.all(np.isfinite(X)):
        raise ValueError("Coordinates must be finite")
    if np.any(X < BOUNDS[:, 0]) or np.any(X > BOUNDS[:, 1]):
        raise ValueError("Coordinates must lie within BOUNDS")
    return X


def evaluate(X):
    """Evaluate the fixed instance (the expectation for a noisy objective)."""
    return parsopoulos(_validated_points(X))



if __name__ == "__main__":
    center = np.array(None, dtype=float) if False else BOUNDS.mean(axis=1)
    points = [center]
    if OPTIMA is not None:
        points.extend(OPTIMA[:3])
    for point, value in zip(points, evaluate(points)):
        print(f"x={np.asarray(point)}  f(x)={value:.15g}")
