"""Quartic with Noise (expectation): the book's verified 2-D instance.

Requires NumPy only. Evaluate physical coordinates with evaluate(X), where
X has shape (number_of_points, 2). Returns one objective value per row.
Bounds and optimum metadata apply to this instance only.

Canonical source: verification/benchmarks_ch5.py
Canonical source SHA256: 6ffcb41dceb580c258427a2cea36d3e24f0df673d7b505660ab1a4f1fc037f18
The evaluator and its helper definitions below are copied verbatim.
"""
from __future__ import annotations

import numpy as np

def quartic_expectation(X):
    return np.sum(X**4 * np.arange(1, X.shape[1] + 1), axis=1)


def quartic_noise_sample(X, rng):
    return quartic_expectation(X) + rng.uniform(-0.5, 0.5, len(X))


DIMENSION = 2
BOUNDS = np.array([(-1.28, 1.28), (-1.28, 1.28)], dtype=float)
OPTIMA = [[0, 0]]
OPTIMUM_VALUE = 0
PLOT_TARGET = 'expectation'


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
    return quartic_expectation(_validated_points(X))


def sample_evaluate(X, rng):
    """Sample the noisy objective using an explicit NumPy random generator."""
    return quartic_noise_sample(_validated_points(X), rng)



if __name__ == "__main__":
    center = np.array(None, dtype=float) if False else BOUNDS.mean(axis=1)
    points = [center]
    if OPTIMA is not None:
        points.extend(OPTIMA[:3])
    for point, value in zip(points, evaluate(points)):
        print(f"x={np.asarray(point)}  f(x)={value:.15g}")
    print("One noisy observation:", sample_evaluate([center], np.random.default_rng(0)))
