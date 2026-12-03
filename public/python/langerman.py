"""Langerman (5-D, 5 centres): the book's verified 5-D instance.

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

LANGERMAN_C = np.array([.806,.517,.100,.908,.965])


LANGERMAN_A = np.array([[9.681,.667,4.783,9.095,3.517],[9.400,2.041,3.788,7.931,2.882],[8.025,9.152,5.114,7.621,4.564],[2.196,.415,5.649,6.979,9.510],[8.074,8.777,3.467,1.863,6.708]])


def langerman(X):
    d = np.sum((X[:,None,:]-LANGERMAN_A)**2, axis=2)
    return -np.sum(LANGERMAN_C*np.exp(-d/np.pi)*np.cos(np.pi*d), axis=1)


DIMENSION = 5
BOUNDS = np.array([(0, 10), (0, 10), (0, 10), (0, 10), (0, 10)], dtype=float)
OPTIMA = None
OPTIMUM_VALUE = None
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
    return langerman(_validated_points(X))



if __name__ == "__main__":
    center = np.array(None, dtype=float) if False else BOUNDS.mean(axis=1)
    points = [center]
    if OPTIMA is not None:
        points.extend(OPTIMA[:3])
    for point, value in zip(points, evaluate(points)):
        print(f"x={np.asarray(point)}  f(x)={value:.15g}")
