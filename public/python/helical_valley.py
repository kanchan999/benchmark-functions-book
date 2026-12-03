"""Helical Valley: the book's verified 3-D instance.

Requires NumPy only. Evaluate physical coordinates with evaluate(X), where
X has shape (number_of_points, 3). Returns one objective value per row.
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


def helical_angle(X):
    """MINPACK angle in turns, with range [-1/4, 3/4) off the z-axis.

    At x1=0 and x2<0, theta=-1/4. Its limit from x1<0 is 3/4.
    No continuous angle extension exists on the entire punctured plane.
    """
    X = _points(X, 3)
    if np.any((X[:, 0] == 0) & (X[:, 1] == 0)):
        raise ValueError("Helical Valley excludes the axis x1=x2=0")
    theta = np.arctan2(X[:, 1], X[:, 0]) / (2*np.pi)
    return np.where(theta < -0.25, theta + 1.0, theta)


def helical_valley(X):
    """Sum of squared MINPACK helical residuals; axis points are rejected."""
    X = _points(X, 3)
    theta = helical_angle(X)
    radius = np.hypot(X[:, 0], X[:, 1])
    return 100*((X[:, 2] - 10*theta)**2 + (radius-1)**2) + X[:, 2]**2


DIMENSION = 3
BOUNDS = np.array([(-10, 10), (-10, 10), (-10, 10)], dtype=float)
OPTIMA = [[1, 0, 0]]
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
    return helical_valley(_validated_points(X))



if __name__ == "__main__":
    center = np.array([1, 0, 0], dtype=float) if True else BOUNDS.mean(axis=1)
    points = [center]
    if OPTIMA is not None:
        points.extend(OPTIMA[:3])
    for point, value in zip(points, evaluate(points)):
        print(f"x={np.asarray(point)}  f(x)={value:.15g}")
