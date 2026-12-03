"""Vincent: the book's verified 2-D instance.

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

def vincent(X):
    return -np.mean(np.sin(10*np.log(X)), axis=1)


DIMENSION = 2
BOUNDS = np.array([(0.25, 10), (0.25, 10)], dtype=float)
OPTIMA = [[0.33301843547196486, 0.33301843547196486], [0.33301843547196486, 0.6242284336485697], [0.33301843547196486, 1.1700887874964219], [0.33301843547196486, 2.1932800507380152], [0.33301843547196486, 4.111207142885353], [0.33301843547196486, 7.706277256305775], [0.6242284336485697, 0.33301843547196486], [0.6242284336485697, 0.6242284336485697], [0.6242284336485697, 1.1700887874964219], [0.6242284336485697, 2.1932800507380152], [0.6242284336485697, 4.111207142885353], [0.6242284336485697, 7.706277256305775], [1.1700887874964219, 0.33301843547196486], [1.1700887874964219, 0.6242284336485697], [1.1700887874964219, 1.1700887874964219], [1.1700887874964219, 2.1932800507380152], [1.1700887874964219, 4.111207142885353], [1.1700887874964219, 7.706277256305775], [2.1932800507380152, 0.33301843547196486], [2.1932800507380152, 0.6242284336485697], [2.1932800507380152, 1.1700887874964219], [2.1932800507380152, 2.1932800507380152], [2.1932800507380152, 4.111207142885353], [2.1932800507380152, 7.706277256305775], [4.111207142885353, 0.33301843547196486], [4.111207142885353, 0.6242284336485697], [4.111207142885353, 1.1700887874964219], [4.111207142885353, 2.1932800507380152], [4.111207142885353, 4.111207142885353], [4.111207142885353, 7.706277256305775], [7.706277256305775, 0.33301843547196486], [7.706277256305775, 0.6242284336485697], [7.706277256305775, 1.1700887874964219], [7.706277256305775, 2.1932800507380152], [7.706277256305775, 4.111207142885353], [7.706277256305775, 7.706277256305775]]
OPTIMUM_VALUE = -1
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
    return vincent(_validated_points(X))



if __name__ == "__main__":
    center = np.array(None, dtype=float) if False else BOUNDS.mean(axis=1)
    points = [center]
    if OPTIMA is not None:
        points.extend(OPTIMA[:3])
    for point, value in zip(points, evaluate(points)):
        print(f"x={np.asarray(point)}  f(x)={value:.15g}")
