"""Shubert: the book's verified 2-D instance.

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

def shubert(X):
    k = np.arange(1,6)
    return np.prod(np.sum(k*np.cos((k+1)*X[:,:,None]+k), axis=2), axis=1)


DIMENSION = 2
BOUNDS = np.array([(-10, 10), (-10, 10)], dtype=float)
OPTIMA = [[-7.708313735499347, -7.0835064076515595], [-7.708313735499347, -0.8003211004719731], [-7.708313735499347, 5.482864206707613], [-1.425128428319761, -7.0835064076515595], [-1.425128428319761, -0.8003211004719731], [-1.425128428319761, 5.482864206707613], [4.858056878859825, -7.0835064076515595], [4.858056878859825, -0.8003211004719731], [4.858056878859825, 5.482864206707613], [-7.0835064076515595, -7.708313735499347], [-7.0835064076515595, -1.425128428319761], [-7.0835064076515595, 4.858056878859825], [-0.8003211004719731, -7.708313735499347], [-0.8003211004719731, -1.425128428319761], [-0.8003211004719731, 4.858056878859825], [5.482864206707613, -7.708313735499347], [5.482864206707613, -1.425128428319761], [5.482864206707613, 4.858056878859825]]
OPTIMUM_VALUE = -186.73090883102384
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
    return shubert(_validated_points(X))



if __name__ == "__main__":
    center = np.array(None, dtype=float) if False else BOUNDS.mean(axis=1)
    points = [center]
    if OPTIMA is not None:
        points.extend(OPTIMA[:3])
    for point, value in zip(points, evaluate(points)):
        print(f"x={np.asarray(point)}  f(x)={value:.15g}")
