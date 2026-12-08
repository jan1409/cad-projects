"""geom.derive's numbers as JSON, for the browser port's check (Easter/web/node/bunny_check.mjs compares src/bunny.js's
bunnyEnv with them).

  .venv/Scripts/python.exe env_json.py '{"egg": {"style": "egg"}, "round_H100": {"style": "round", "H": 100}}'

Prints {case: {name: value}} with the scalars and the fitted values (ear_at, ear_sink, tongue_shift, u0, u_top, ...,
the boss blocks, the feet, the tail, the ears' dish); the pockets' frames and the samples are left out.
"""
import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import geom  # noqa: E402

sys.stdout.reconfigure(encoding="utf-8")


def plain(v):
    """v as JSON values (nested lists and dicts too), or ... where it has none."""
    if isinstance(v, bool) or v is None or isinstance(v, str):
        return v
    if isinstance(v, (int, float)):
        return float(v) if math.isfinite(v) else None
    if isinstance(v, (list, tuple)):
        out = [plain(x) for x in v]
        return out if all(x is not ... for x in out) else ...
    if isinstance(v, dict) and all(isinstance(k, (int, str)) for k in v):
        return {str(k): x for k, y in v.items() if (x := plain(y)) is not ...}
    return ...


def main():
    cases = json.loads(sys.argv[1])
    out = {}
    for case, p in cases.items():
        g = geom.derive(p)
        out[case] = {k: x for k, v in g.items() if k != "pocket" and not k.startswith("_") and (x := plain(v)) is not ...}
    print(json.dumps(out))


if __name__ == "__main__":
    main()
