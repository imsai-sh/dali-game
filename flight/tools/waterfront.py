"""Bake one waterfront detail layer. Run after extract.py and shore.py.

Coordinates are UTM offsets in the pack, except bank samples and design
offsets, which use that pack's surveyed road frame. No network at play time.
"""

import json
import math
from pathlib import Path
import sys

import numpy as np
import rasterio as rio
from rasterio.windows import Window, from_bounds

region = Path("public/world/regions") / sys.argv[1]
file = region / "region.json"
record = json.loads(file.read_text())
q = record["promenade"]
layer = q["waterfront"]
source = layer["source"]
u, v = q["anchor"]
cs, sn = math.cos(q["rotation"]), math.sin(q["rotation"])


def local(x, z):
    return (-(x - u) * cs + (z - v) * sn, (x - u) * sn + (z - v) * cs)


first, last = source["range"]
features = {}
trees = []
for fid, tags, pts in json.loads(Path(".cache/city/region.json").read_text()):
    if fid in (
        source["marsh"],
        source["plaza"],
        source["path"],
        source["park"],
        source["dryBuilding"],
    ):
        features[fid] = (tags, pts)
    elif tags.get("natural") == "tree" and fid.startswith("n"):
        x, s = local(*pts[0])
        if first <= s <= last and -145 <= x <= 18:
            trees.append([fid, *pts[0]])
layer["trees"] = sorted(trees)
for kind in ["marsh", "plaza", "park", "dryBuilding"]:
    tags, ring = features[source[kind]]
    assert ring[0] == ring[-1]
    layer[kind] = ring[:-1]
tags = features[source["path"]][0]
layer["surfaces"] = [tags["cycleway:surface"], tags["footway:surface"]]
# Sample only the necessary 10 m Sentinel-2 tiles. Cloud-optimized GeoTIFFs
# permit range reads. Keep the raw band crops outside the distributable pack.
s = np.arange(first, last + 1, 5)
xs = np.arange(-175, 80, 2.5)
x, z = np.meshgrid(xs, s)
E = 620000 + u - cs * x + sn * z
N = 2850000 - v - sn * x - cs * z


def band(key):
    cache = Path(".cache") / (source["tile"] + "-" + key + ".tif")
    # Only reuse a band crop covering this pack. Two districts can share
    # a satellite tile and still require different read windows.
    covered = False
    if cache.exists():
        with rio.open(cache) as ds:
            covered = (
                ds.bounds.left < E.min() - 10
                and ds.bounds.right > E.max() + 10
                and ds.bounds.bottom < N.min() - 10
                and ds.bounds.top > N.max() + 10
            )
    if not covered:
        tile = source["tile"]
        _, cell, date, *_ = tile.split("_")
        url = (
            f"https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/"
            f"{cell[:2]}/{cell[2]}/{cell[3:]}/{date[:4]}/{int(date[4:6])}/{tile}/{key}.tif"
        )
        with rio.Env(
            GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR",
            CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif",
        ):
            with rio.open(url) as ds:
                win = from_bounds(
                    E.min() - 30, N.min() - 30, E.max() + 30, N.max() + 30, ds.transform
                )
                win = Window(
                    int(win.col_off),
                    int(win.row_off),
                    math.ceil(win.width) + 1,
                    math.ceil(win.height) + 1,
                )
                pixels = ds.read(1, window=win)
                with rio.open(
                    cache,
                    "w",
                    driver="GTiff",
                    crs=ds.crs,
                    transform=ds.window_transform(win),
                    width=pixels.shape[1],
                    height=pixels.shape[0],
                    count=1,
                    dtype=pixels.dtype,
                ) as out:
                    out.write(pixels, 1)
    with rio.open(cache) as ds:
        assert ds.crs.to_epsg() == 32647 and ds.res == (10, 10)
        a = ds.read(1).astype(float)
        cols, rows = ~ds.transform * (E, N)
        i, j = np.floor(cols - 0.5).astype(int), np.floor(rows - 0.5).astype(int)
        assert (
            i.min() >= 0
            and j.min() >= 0
            and i.max() + 1 < ds.width
            and j.max() + 1 < ds.height
        )
        fx, fy = cols - 0.5 - i, rows - 0.5 - j
        return ((1 - fx) * a[j, i] + fx * a[j, i + 1]) * (1 - fy) + (
            (1 - fx) * a[j + 1, i] + fx * a[j + 1, i + 1]
        ) * fy


green, nir = band("B03"), band("B08")
ndwi = (green - nir) / np.maximum(1, green + nir)
# Estimate the *open water* margin separately from the walkable bank.
# Choose sustained transitions from land, ignoring isolated offshore trees.
cross = (ndwi > 0.04) & (nir < 650)
continuous = (
    cross[:, :-5]
    & cross[:, 1:-4]
    & cross[:, 2:-3]
    & cross[:, 3:-2]
    & cross[:, 4:-1]
    & cross[:, 5:]
)
assert continuous.any(axis=1).all()
open_water = xs[5:][len(xs) - 6 - continuous[:, ::-1].argmax(axis=1)]
open_water = np.convolve(
    np.pad(open_water, 2, mode="edge"), [0.1, 0.2, 0.4, 0.2, 0.1], mode="valid"
)
layer["openWater"] = np.round(open_water, 1).tolist()
file.write_text(json.dumps(record, ensure_ascii=False, indent=2) + "\n")
print(
    "OSM trees",
    len(trees),
    "NDWI transects",
    len(s),
    "sample range",
    (s.min(), s.max()),
)
