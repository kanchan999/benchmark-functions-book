"""Biggs EXP5: the book's verified 5-D instance.

Requires NumPy only. Evaluate physical coordinates with evaluate(X), where
X has shape (number_of_points, 5). Returns one objective value per row.
Bounds and optimum metadata apply to this instance only.

Canonical source: verification/benchmarks_ch6.py
Canonical source SHA256: bbe3893c8cdfc7403ab9833673637f9e4345a937e56950668f829566e85caa9b
The evaluator and its helper definitions below are copied verbatim.
"""
from __future__ import annotations

from itertools import product
from math import factorial
import numpy as np

def biggs_exp5(X):
    t = .1*np.arange(1, 12)
    y = np.exp(-t)-5*np.exp(-10*t)+3*np.exp(-4*t)
    residual = X[:, 2, None]*np.exp(-X[:, 0, None]*t)-X[:, 3, None]*np.exp(-X[:, 1, None]*t)+3*np.exp(-X[:, 4, None]*t)-y
    return np.sum(residual**2, axis=1)


DIMENSION = 5
BOUNDS = np.array([(0, 20), (0, 20), (0, 20), (0, 20), (0, 20)], dtype=float)
OPTIMA = [[1, 10, 1, 5, 4]]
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
    return biggs_exp5(_validated_points(X))



if __name__ == "__main__":
    center = np.array(None, dtype=float) if False else BOUNDS.mean(axis=1)
    points = [center]
    if OPTIMA is not None:
        points.extend(OPTIMA[:3])
    for point, value in zip(points, evaluate(points)):
        print(f"x={np.asarray(point)}  f(x)={value:.15g}")
