"""Rebuild street-level dry land from the game's offline regional data.

Run from flight/ with Python, NumPy and OpenCV. Output is in the street
frame, metres. The first ring of a patch is land, other rings are water.
"""
import gzip
import json
from pathlib import Path
import sys

import cv2
import numpy as np

base = Path("public/world")
shore = cv2.imread(str(base / "shore.png"), cv2.IMREAD_GRAYSCALE)


def landscape(profile, streets, town):
    city = profile["city"]
    summit = city["setting"] == "summit"
    # A smaller grid captures the outline of a tarn. For the lake start
    # with the same satellite shoreline as the high altitude renderer.
    scale, radius = (0.5, 192) if summit else (2, 3200)
    size = round(2 * radius / scale) + 1
    c, s = np.cos(profile["rotation"]), np.sin(profile["rotation"])
    axes = np.array([[-c, s], [s, c]])
    anchor = np.array(profile["anchor"])
    matrix = np.column_stack(
        (axes * (scale / 20), (anchor - radius * axes.sum(axis=1)) / 20 + [999.5, 1199.5])
    )
    mask = cv2.warpAffine(
        shore, matrix, (size, size), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP
    )
    dry = np.uint8(mask < 64)

    def chain(points):
        return np.rint(((points - anchor) @ axes + radius) / scale).astype(np.int32)

    if summit:
        for pts, area in streets["water"]:
            if area:
                cv2.fillPoly(dry, [chain(pts)], 0)
    else:
        # Where remote sensing loses a river mouth, follow the mapped
        # centreline. Width is an approximation, tapered from the bridge.
        if town["bridges"]:
            for pts, area in streets["water"]:
                if area or len(pts) < 100:
                    continue
                for bridge in town["bridges"]:
                    mid = np.mean(bridge[:4], axis=0)
                    if np.linalg.norm(np.array(pts) - mid, axis=1).min() > 160:
                        continue
                    for a, b in zip(pts, pts[1:]):
                        dist = np.linalg.norm(a - mid)
                        width = max(26, 141 - dist * 0.21)
                        cv2.line(dry, *chain([a, b]), 0, round(width / scale))
        # Surveyed island outlines supersede satellite pixels. A narrow
        # buffer along the roads keeps walking paths on dry land.
        for ring in town["terraces"]:
            cv2.fillPoly(dry, [chain(ring)], 1)
        for way, _, pts, w, _, area in streets["roads"]:
            if len(pts) < 2:
                continue
            if way == profile["way"]:
                w = city["width"]
            if area:
                cv2.fillPoly(dry, [chain(pts)], 1)
            else:
                cv2.polylines(dry, [chain(pts)], False, 1, round((w + 4) / scale))
        for _, ring in town["plans"]:
            cv2.fillPoly(dry, [chain(ring)], 1)
        for x, z, w, d, _ in town["pavilions"]:
            cv2.circle(dry, tuple(chain([[x, z]])[0]), round(max(w, d) * 0.8 / scale), 1)
        dry = cv2.morphologyEx(dry, cv2.MORPH_CLOSE, np.ones((4, 4), np.uint8))
    rings, tree = cv2.findContours(dry, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_SIMPLE)

    def polygon(i):
        pts = cv2.approxPolyDP(rings[i], 0.87, True).reshape(-1, 2)
        if len(pts) < 3 or cv2.contourArea(pts) < 9:
            return []
        return (pts * scale - radius).reshape(-1).tolist()

    patches = []
    for i, (_, _, child, parent) in enumerate(tree[0]):
        if parent >= 0 or not (ring := polygon(i)):
            continue
        patch = [ring]
        while child >= 0:
            if hole := polygon(child):
                patch.append(hole)
            child = tree[0][child][0]
        patches.append(patch)
    return patches


def bake(name):
    path = base / "regions" / name
    out = path / "region.json"
    data = json.loads(out.read_text())
    profile = data.get("promenade", {})
    city = profile.get("city", {})
    if not city.get("setting"):
        return
    with gzip.open(path / "town.bin") as f:
        patches = landscape(profile, json.loads((path / "streets.json").read_text()), json.load(f))
    if not patches:
        raise ValueError("No land: " + name)
    city["ground"] = "RINGS"
    text = json.dumps(data, ensure_ascii=False, indent=2)
    lines = [json.dumps(patch, separators=(",", ":")) for patch in patches]
    out.write_text(text.replace('"RINGS"', "[\n        " + ",\n        ".join(lines) + "\n      ]") + "\n")
    print(name, len(patches), "patches", sum(map(len, lines)), "bytes")


if __name__ == "__main__":
    for region in sys.argv[1:] or json.loads((base / "regions/index.json").read_text())["packs"]:
        bake(region)
