"""Hartmann 6-D: the book's verified 6-D instance.

Requires NumPy only. Evaluate physical coordinates with evaluate(X), where
X has shape (number_of_points, 6). Returns one objective value per row.
Bounds and optimum metadata apply to this instance only.

Canonical source: verification/benchmarks_ch6.py
Canonical source SHA256: bbe3893c8cdfc7403ab9833673637f9e4345a937e56950668f829566e85caa9b
The evaluator and its helper definitions below are copied verbatim.
"""
from __future__ import annotations

from itertools import product
from math import factorial
import numpy as np

HARTMANN_ALPHA = np.array([1., 1.2, 3., 3.2])


HARTMANN_A3 = np.array([[3,10,30],[.1,10,35],[3,10,30],[.1,10,35.]])


HARTMANN_P3 = 1e-4*np.array([[3689,1170,2673],[4699,4387,7470],[1091,8732,5547],[381,5743,8828]])


HARTMANN_A6 = np.array([[10,3,17,3.5,1.7,8],[.05,10,17,.1,8,14],[3,3.5,1.7,10,17,8],[17,8,.05,10,.1,14]])


HARTMANN_P6 = 1e-4*np.array([[1312,1696,5569,124,8283,5886],[2329,4135,8307,3736,1004,9991],[2348,1451,3522,2883,3047,6650],[4047,8828,8732,5743,1091,381]])


def hartmann(X):
    A, P = (HARTMANN_A3, HARTMANN_P3) if X.shape[1] == 3 else (HARTMANN_A6, HARTMANN_P6)
    return -np.sum(HARTMANN_ALPHA*np.exp(-np.sum(A*(X[:,None,:]-P)**2, axis=2)), axis=1)


DIMENSION = 6
BOUNDS = np.array([(0, 1), (0, 1), (0, 1), (0, 1), (0, 1), (0, 1)], dtype=float)
OPTIMA = [[0.20168952, 0.15001069, 0.47687398, 0.27533243, 0.31165162, 0.65730054]]
OPTIMUM_VALUE = -3.322368011415515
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
    return hartmann(_validated_points(X))



if __name__ == "__main__":
    center = np.array(None, dtype=float) if False else BOUNDS.mean(axis=1)
    points = [center]
    if OPTIMA is not None:
        points.extend(OPTIMA[:3])
    for point, value in zip(points, evaluate(points)):
        print(f"x={np.asarray(point)}  f(x)={value:.15g}")
