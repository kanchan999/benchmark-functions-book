"""Perm: the book's verified 2-D instance.

Requires NumPy only. Evaluate physical coordinates with evaluate(X), where
X has shape (number_of_points, 2). Returns one objective value per row.
Bounds and optimum metadata apply to this instance only.

Canonical source: verification/benchmarks_ch5.py
Canonical source SHA256: 6ffcb41dceb580c258427a2cea36d3e24f0df673d7b505660ab1a4f1fc037f18
The evaluator and its helper definitions below are copied verbatim.
"""
from __future__ import annotations

import numpy as np

def perm(X, beta=10.0):
    j = np.arange(1, X.shape[1] + 1, dtype=float)
    return sum(np.sum((j**i + beta) * ((X / j)**i - 1), axis=1)**2
               for i in range(1, X.shape[1] + 1))


DIMENSION = 2
BOUNDS = np.array([(-2, 2), (-2, 2)], dtype=float)
OPTIMA = [[1, 2], [1.1610738255033557, 1.7046979865771812]]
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
    return perm(_validated_points(X))



if __name__ == "__main__":
    center = np.array(None, dtype=float) if False else BOUNDS.mean(axis=1)
    points = [center]
    if OPTIMA is not None:
        points.extend(OPTIMA[:3])
    for point, value in zip(points, evaluate(points)):
        print(f"x={np.asarray(point)}  f(x)={value:.15g}")
