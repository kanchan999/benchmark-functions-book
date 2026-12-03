"""Absolute Value Sum: the book's verified 2-D instance.

Requires NumPy only. Evaluate physical coordinates with evaluate(X), where
X has shape (number_of_points, 2). Returns one objective value per row.
Bounds and optimum metadata apply to this instance only.

Canonical source: verification/benchmarks_ch7.py
Canonical source SHA256: 7490423be84afef48e721c65ded13016517053c442c876489a364dd95cb6fa40
The evaluator and its helper definitions below are copied verbatim.
"""
from __future__ import annotations

import numpy as np

def _points(X, dimension=None):
    X = np.asarray(X, dtype=float)
    if X.ndim != 2 or X.shape[1] < 1:
        raise ValueError("X must have shape (N, D) with D >= 1")
    if dimension is not None and X.shape[1] != dimension:
        raise ValueError(f"This function requires dimension {dimension}")
    if not np.all(np.isfinite(X)):
        raise ValueError("Coordinates must be finite")
    return X


def absolute_value_sum(X):
    """L1 norm, with the unique global minimum zero at the origin."""
    return np.sum(np.abs(_points(X)), axis=1)


DIMENSION = 2
BOUNDS = np.array([(-100, 100), (-100, 100)], dtype=float)
OPTIMA = [[0, 0]]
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
    return absolute_value_sum(_validated_points(X))



if __name__ == "__main__":
    center = np.array(None, dtype=float) if False else BOUNDS.mean(axis=1)
    points = [center]
    if OPTIMA is not None:
        points.extend(OPTIMA[:3])
    for point, value in zip(points, evaluate(points)):
        print(f"x={np.asarray(point)}  f(x)={value:.15g}")
