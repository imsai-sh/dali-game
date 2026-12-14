"""Compile one scene pack. Run from flight/ after tools/extract.py.
All plan coordinates in local metres (x east, z south). See extract.py.
"""

from pathlib import Path
import random as rng, json, math, re, gzip
import numpy as np
import shapely as shp
import cv2

rng.seed(3479)
gen = np.random.default_rng(10)
R = rng.random
U = rng.uniform
import sys

if len(sys.argv) != 2 or not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,62}", sys.argv[1]):
    sys.exit("请指定一个区域目录名，例如 tools/town.py old-town")
root = Path("public/world")
out = root / "regions" / sys.argv[1]
config = json.loads((out / "region.json").read_text())
if config["id"] != sys.argv[1] or config["version"] != 1:
    sys.exit("数据包标识与目录或版本不一致")
if "area" not in config:
    sys.exit(0)
area = config["area"]
opts = config.get("bake", {})
profile = area["profile"]
X, Z = area["center"]
size = area["size"]
N = opts.get("resolution", 2048)
O = np.array([X - size / 2, Z - size / 2])
S = N / size
degrees = opts.get("alignment", 0)
cosine = math.cos(math.radians(degrees))
sine = math.sin(math.radians(degrees))
src = json.load(open(".cache/city/region.json"))


def crop(file):
    im = cv2.imread(str(root / file), -1)
    height, width = im.shape[:2]
    trans = np.float32(
        [
            [40000 * S / width, 0, S * (-20000 - O[0])],
            [0, 48000 * S / height, S * (-24000 - O[1])],
        ]
    )
    return cv2.warpAffine(im, trans, (N, N), flags=cv2.INTER_LINEAR)


def pix(p):
    return np.int32(np.rint((np.array(p) - O) * S))


def valid(a, b=0):
    return np.min(a) >= b and np.max(a) < N - b


def intersects(p):
    v = pix(p)
    return (v.max(0) > 0).all() and (v.min(0) < N).all()


def fill(a, p, value):
    cv2.fillPoly(a, [p], value)


def mask():
    return np.zeros((N, N), np.uint8)


def line(a, p, value, w):
    cv2.polylines(a, [p], False, value, max(1, round(S * w)))


def rect(x, z, l, b, deg):
    return cv2.boxPoints(((float(x), float(z)), (float(l), float(b)), float(deg)))


def pts(p):
    return np.round(p, 1).tolist()


def poly(p):
    q = shp.Polygon(p).buffer(0)
    if q.geom_type == "MultiPolygon":
        q = max(q.geoms, key=lambda g: g.area)
    return q


def paint(a, p, value, area, w=1):
    if area:
        fill(a, p, value)
    else:
        line(a, p, value, w)


features = [
    (i, t, p) for i, t, p in src if i[0] == "w" and len(p) > 1 and intersects(p)
]
# A separate ODbL layer keeps source coordinates accessible apart from the art.
index = {i: (t, p) for i, t, p in src}
places = {}
for item in config["guide"]:
    i = item["id"]
    t, p = index[i]
    c = (
        p[0]
        if len(p) == 1
        else (
            poly(p).centroid.coords[0]
            if p[0] == p[-1]
            else shp.LineString(p).interpolate(0.5, normalized=True).coords[0]
        )
    )
    places[i] = [t["name"], *pts(c)]
# Limit attribution dataset to public mapped features used by the scene.
roads = []
walls = []
house = []
gates = []
trees = []
water = []
parks = []
kinds = {
    "trunk": 13,
    "secondary": 12,
    "primary": 13,
    "tertiary": 9,
    "residential": 5.6,
    "track": 3.1,
    "service": 4,
    "unclassified": 5.1,
    "pedestrian": 6,
    "living_street": 5,
    "trunk_link": 5,
    "secondary_link": 5,
    "tertiary_link": 5,
    "steps": 2.2,
    "footway": 2.1,
    "cycleway": 2.6,
    "path": 1.6,
    "bridleway": 2.5,
}
major = opts.get("widths", {})
# Material masks, coordinates of roads, open space and area polygons.
grown = mask()
blocked = mask()
urban = mask()
wet = mask()
street = mask()
ground = np.full((N, N, 3), [115, 124, 82], np.uint8)
for i, t, p in features:
    v = pix(p)
    lu = t.get("landuse")
    n = t.get("name", "")
    if (
        lu in ["residential", "retail", "commercial", "religious", "industrial"]
        or t.get("amenity") in ["school", "university", "marketplace"]
        or n in opts.get("infill", [])
    ):
        fill(urban, v, 1)
    if (
        lu in ["grass", "forest", "farmland", "recreation_ground"]
        or t.get("leisure")
        in ["park", "garden", "pitch", "stadium", "track", "playground"]
        or t.get("natural") in ["wood", "grassland", "scrub"]
    ):
        fill(
            grown,
            v,
            2
            if lu == "farmland" or t.get("leisure") in ["stadium", "pitch", "track"]
            else 1,
        )
        parks.append(p)
    if t.get("historic") == "citywalls":
        walls.append([p, int(t.get("area") == "yes")])
    if t.get("natural") == "water" or t.get("waterway") in [
        "canal",
        "river",
        "stream",
        "ditch",
    ]:
        area = int(t.get("natural") == "water")
        water.append([p, area])
        paint(wet, v, 1, area, 3.4 if t.get("waterway") != "ditch" else 1.4)
    h = t.get("highway", "")
    if h in kinds and t.get("tunnel") != "yes" and t.get("historic") != "citywalls":
        width = major.get(n, kinds[h])
        if t.get("width", "").replace(".", "", 1).isdigit():
            width = min(20, max(float(t["width"]), width))
        foot = h in ["footway", "path", "pedestrian", "steps"]
        roads.append([i, n, p, width, int(foot), int(t.get("area") == "yes")])
# In rural tiles the satellite settlement mask supplements sparse mapped land use.
waterline = crop("shore.png")
patches = [index[i][1] for i in opts.get("raised", [])]
docks = [p for _, t, p in features if t.get("man_made") == "pier"] + opts.get(
    "docks", []
)
island = mask()
for patch_id, shape in zip(opts.get("raised", []), patches):
    fill(island, pix(shape), 1)
    # Small groves keep the margins of the islets clear of infill.
    line(grown, pix(shape), 1, 8)
    line(blocked, pix(shape), 1, 7)
    if profile == "wetland" or patch_id in opts.get("wooded", []):
        fill(grown, pix(shape), 1)
if profile != "historic":
    satellite = crop("aerial.jpg")[:, :, ::-1]
    ground[:] = np.clip(satellite.astype("float32") * 0.78 + [32, 35, 16], 0, 255)
    if profile != "alpine":
        urban[crop("habitat.png") > 139] = 1
        if profile == "farmland":
            # Long agricultural plots oriented on the local street axis.
            for j in range(65):
                for k in range(31):
                    u, v = 114 * (k - 15), 49 * (j - 32)
                    px, pz = X + u * cosine - v * sine, Z + u * sine + v * cosine
                    q = pix(rect(px, pz, 112, 47, degrees))
                    fill(
                        ground,
                        q,
                        rng.choice(
                            [
                                (132, 150, 77),
                                (163, 161, 79),
                                (118, 143, 63),
                                (166, 161, 92),
                                (185, 165, 82),
                                (103, 134, 70),
                            ]
                        ),
                    )
    else:
        # Avoid washing out the original relief and rock strata in high country.
        ground[:] = satellite
    wet[(waterline >= 62) & (island == 0)] = 1
    if profile == "wetland":
        urban[:] = 0
    for linepts in docks:
        line(blocked, pix(linepts), 1, 8)
    for id in opts.get("rails", []):
        line(blocked, pix(index[id][1]), 1, 6)
    for x, z, l, b, a in opts.get("pavilions", []):
        fill(blocked, pix(rect(x, z, l + 4, b + 4, a)), 1)
    for x, z, l, b, a in opts.get("groves", []):
        fill(grown, pix(rect(x, z, l, b, a)), 1)
for p, ar in walls:
    paint(blocked, pix(p), 1, ar, 8)
ground[urban == 1] = [161, 151, 133]
ground[grown == 1] = [83, 110, 64]
if profile != "farmland":
    ground[grown == 2] = [116, 136, 76]
ground[wet == 1] = [57, 112, 114]
if profile != "historic":
    blocked[wet == 1] = 1
    # Smooth the transition within a strip of shore vegetation.
    bank = (
        (cv2.distanceTransform(1 - np.uint8(waterline >= 62), cv2.DIST_L2, 3) < 5 * S)
        & (wet == 0)
        & (island == 0)
    )
    grown[bank] = 1
    ground[bank] = [103, 126, 73]
blocked[(wet + grown) > 0] = 1
# Separate shoulders from the road bed; do not draw interior outlines at joins.
roads.sort(key=lambda r: r[3])
for shoulder in [True, False]:
    for i, n, p, w, foot, area in roads:
        v = pix(p)
        if shoulder:
            paint(street, v, 1, area, w + 1.4)
            paint(
                ground, v, (199, 191, 168) if w > 4 else (156, 146, 128), area, w + 1.9
            )
        else:
            paint(
                ground,
                v,
                (193, 183, 159)
                if foot
                else (112, 112, 105)
                if w >= 8
                else (155, 151, 137),
                area,
                w,
            )
            if w > 8 and not area and not foot:
                path = shp.LineString(p)
                for d in np.arange(0, path.length, 9):
                    line(
                        ground,
                        pix(
                            [
                                path.interpolate(d).coords[0],
                                path.interpolate(d + 4.2).coords[0],
                            ]
                        ),
                        (216, 199, 156),
                        0.5,
                    )
            if n in opts.get("streams", []):
                line(ground, v, (69, 109, 109), 1.5)
# Recessed stone edging on the long pedestrian avenues.
for _, n, p, w, foot, area in roads:
    if not foot or area or w < 6.5:
        continue
    path = shp.LineString(p)
    for offset in [-0.39, 0.39]:
        part = path.offset_curve(offset * w)
        if part.geom_type != "LineString":
            continue
        line(ground, pix(part.coords), (148, 134, 112), 0.72)
    for step in np.arange(0, path.length, 8.4):
        a = path.interpolate(step)
        b = path.interpolate(step + 0.3)
        theta = math.atan2(b.y - a.y, b.x - a.x)
        dz = math.cos(theta) * w * 0.39
        dx = -math.sin(theta) * w * 0.39
        line(
            ground,
            pix([[a.x + dx, a.y + dz], [a.x - dx, a.y - dz]]),
            (165, 151, 134),
            0.55,
        )
blocked[street > 0] = 1
occupy = mask()


def height(t, wide):
    if profile == "city" and not ("height" in t or "building:levels" in t):
        return rng.choice([13, 16, 18, 20, 25, 34, 46] if wide else [6, 9, 12, 16, 18])
    try:
        value = (
            float(t["height"]) if "height" in t else float(t["building:levels"]) * 3.3
        )
        return min(20, max(3, value))
    except (ValueError, KeyError):
        return rng.choice(
            [3.6, 5.9, 6.4, 6.7, 7.1, 7.7, 8.5, 9.3, 10.5]
            if wide
            else [3.2, 3.4, 4.1, 5.7, 6.4, 6.8, 7.4]
        )


def register(x, z, l, b, a, h, style, shape=None):
    v = pix(rect(x, z, l, b, a)) if shape is None else pix(shape)
    fill(occupy, v, 1)
    house.append(([x, z, l, b, a, h, style, rng.randrange(1000)], shape))


measured = []
for i, t, p in features:
    if (
        not t.get("building")
        or len(p) < 4
        or p[0] != p[-1]
        or t.get("building") == "construction"
    ):
        continue
    q = poly(p).simplify(0.32)
    if q.area < 7 or not valid(pix(q.centroid.coords[0]), 20):
        continue
    (x, z), (l, b), a = cv2.minAreaRect(np.float32(p))
    if l < b:
        l, b, a = b, l, a + 90
    if t.get("name", "") in opts.get("gates", []):
        gates.append(
            [i, round(x, 1), round(z, 1), round(l, 1), round(b, 1), round(a, 1)]
        )
        fill(blocked, pix(rect(x, z, l + 4, b + 5, a)), 1)
        continue
    if not valid(pix([x, z])) or any(
        abs(x - a) < l1 / 2 and abs(z - c) < w1 / 2
        for a, c, l1, w1, _ in opts.get("pavilions", [])
    ):
        continue
    if (
        q.area > (12000 if profile == "city" else 3400)
        or b < 1
        or (wet[tuple(pix([x, z])[::-1])] and not island[tuple(pix([x, z])[::-1])])
    ):
        continue
    style = (
        1
        if t["building"] in ["temple", "gate", "church", "pagoda"]
        else int(R() < 0.17 or b > 19) * 2
    )
    if profile == "city" and b > 10:
        style = 2
    shape = pts(q.exterior.coords[:-1])
    register(x, z, l, b, a, height(t, b > 7), style, shape)
    measured.append([i, shape])
for id, l, b, a in opts.get("extraGates", []):
    _, x, z = places[id]
    gates.append([id, x, z, l, b, a])
    fill(blocked, pix(rect(x, z, l + 5, b + 2, a)), 1)
# Fill in unmapped plots only. Use tangent of nearest street for shopfronts,
# local Bai courtyard axes for the secondary wings. Reserve courtyards in
# densely mapped clusters rather than placing buildings on top of them.
# Retain dedicated market lots and heritage compounds. Model canopies only
# in public market polygons where neither a recorded building nor street exists.
stands = []
aisles = []
for oid in opts.get("courts", []):
    t, p = index[oid]
    v = pix(p)
    fill(blocked, v, 1)
    fill(ground, v, (178, 164, 142))
    if t.get("amenity") != "marketplace":
        fill(grown, v, 1)
        continue
    lot = poly(p).buffer(-2)
    x, z = lot.centroid.coords[0]

    def rot(u, v):
        return (x + u * cosine - v * sine, z + u * sine + v * cosine)

    for j in range(-15, 16):
        u = 8.6 * j
        row = []
        for k in range(-35, 36):
            y = k * 4.35
            a, b = rot(u, y)
            patch = pix(rect(a, b, 4.4, 4, degrees))
            if not valid(patch, 25) or not lot.contains(shp.Point(a, b)):
                continue
            xx, zz, w, h = cv2.boundingRect(patch)
            if (
                occupy[zz : zz + h, xx : xx + w].any()
                or street[zz : zz + h, xx : xx + w].any()
            ):
                continue
            if k % 7 == 0 or R() < 0.11:
                continue
            fill(occupy, patch, 1)
            stands.append([round(a, 1), round(b, 1), degrees, rng.randrange(9)])
            row.append(y)
        if len(row) > 3:
            a, b = rot(u - 4.3, min(row)), rot(u - 4.3, max(row))
            if lot.contains(shp.LineString([a, b])):
                aisles.append(pts([a, b]))
density = cv2.blur(occupy.astype("float32"), (64, 64))
noBuild = np.maximum(blocked, cv2.dilate(occupy, np.ones((3, 3), "uint8")))


def try_place(x, z, l, b, a, store=False):
    p = pix(rect(x, z, l, b, a))
    if not valid(p, 28):
        return False
    cx, cz = pix([x, z])
    if not urban[cz, cx] or density[cz, cx] > (0.41 if store else 0.22):
        return False
    ax, az, w, h = cv2.boundingRect(p)
    patch = noBuild[az : az + h, ax : ax + w]
    if patch.any():
        v = np.zeros_like(patch)
        fill(v, p - [ax, az], 1)
        if np.any(patch & v):
            return False
    fill(noBuild, p, 1)
    core = abs(x - X) < 770 and abs(z - Z) < 830 and profile != "city"
    style = (
        1
        if store and core and R() < 0.68
        else 2
        if R() < (0.083 if core else 0.29)
        else 0
    )
    if profile == "city":
        style = 2
    register(x, z, l, b, a, height({}, store or b > 7.8), style)
    return True


for i, n, p, w, foot, area in reversed(roads):
    if area or w < 3.5:
        continue
    path = shp.LineString(p)
    for side in [1, -1]:
        off = U(0, 6)
        while off < path.length - 5:
            l = U(14, 28) if profile == "city" else U(7.4, 16.5)
            b = U(10, 16) if profile == "city" else U(5.6, 9.4)
            c = off + l / 2
            s = path.interpolate(max(c - 3, 0))
            e = path.interpolate(c + 3)
            a = math.atan2(e.y - s.y, e.x - s.x)
            pt = path.interpolate(c)
            curb = (b + w) * 0.5 + U(2, 3.3)
            ok = try_place(
                pt.x - side * math.sin(a) * curb,
                pt.y + side * math.cos(a) * curb,
                l,
                b,
                math.degrees(a),
                True,
            )
            off += l + U(0.9, 2) if ok else 3.7
# Each parcel has a main hall and one or two independent side wings.
for j in range(-62, 63):
    for k in range(-68, 69):
        u, v = k * 25 + U(-2, 2), j * 27 + U(-3, 3)
        a = degrees + 3 * math.sin(j * 0.26 + k * 0.18) + U(-1, 1)
        x = X + u * cosine - v * sine
        z = Z + u * sine + v * cosine
        if not valid(pix([x, z]), 32):
            continue
        if profile in ("alpine", "wetland") or R() < (
            0.27 if profile != "historic" else 0.085
        ):
            continue
        if profile == "city":
            try_place(x, z, U(15, 22), U(11, 15), a)
            continue
        for dx, dz, ang, l, b in [
            (0, -7, a, U(14, 22), U(6, 9)),
            (-7, 4, a + 90, U(8, 12), U(5, 7)),
            (7, 4, a + 90, U(8, 12), U(5, 7)),
        ]:
            try_place(
                x + dx * cosine - dz * sine, z + dx * sine + dz * cosine, l, b, ang
            )
# Small tenements within the gaps in alternating groups, aligned with the same lanes.
for _ in range(
    26500 if profile == "historic" else (13500 if profile == "shore" else 4700)
):
    x, z = O + gen.uniform(0, size, 2)
    try_place(x, z, U(7, 15), U(5.5, 9), rng.choice([degrees, degrees + 90]) + U(-5, 4))
# Gardens, trees by the roadside, courtyards, mottled tree cover in parks
free = (
    cv2.distanceTransform(
        1 - np.maximum(np.maximum(street, occupy), wet), cv2.DIST_L2, 3
    )
    / S
)
planted = mask()


def plant(x, z, road=False):
    if profile == "alpine":
        return
    a, b = pix([x, z])
    if (
        not valid(np.array([a, b]), 20)
        or planted[b, a]
        or free[b, a] < (0.25 if road else 1.3)
        or grown[b, a] == 2
        or (blocked[b, a] and not grown[b, a])
    ):
        return
    r = min(U(3.1, 6.5), free[b, a] + (3.1 if road else 1.85))
    size = r * U(1.45, 2.65)
    trees.append([x, z, r, size, rng.randrange(1000)])
    cv2.circle(planted, (int(a), int(b)), round(r * S * 1.18), 1, -1)


for i, n, p, w, foot, area in roads:
    if w < 5 or area:
        continue
    path = shp.LineString(p)
    for s in [-1, 1]:
        for d in np.arange(2, path.length, 12 if w > 7 else 20):
            if R() < 0.08:
                continue
            c = path.interpolate(d)
            e = path.interpolate(d + 1)
            plant(
                c.x - s * (e.y - c.y) * (w / 2 + 1.72),
                c.y + s * (e.x - c.x) * (w / 2 + 1.72),
                True,
            )
for x, z in gen.uniform(0, size, (73000 if profile == "historic" else 35000, 2)) + O:
    a, b = pix([x, z])
    if valid(np.array([a, b]), 32) and R() < (
        1
        if grown[b, a]
        else 0.64
        if urban[b, a]
        else 0.028
        if profile == "farmland"
        else 0.25
    ):
        plant(x, z)
# Fixed occlusion, penumbra, distant baked canopy / roof details on the same grid.
shade = mask()
contact = mask()


def cast(p, h):
    shadow = p + np.int32([h * S * 0.94, h * S * 1.03])
    fill(shade, cv2.convexHull(np.concatenate([p, shadow])), 218)
    fill(contact, p, 253)


for (x, z, l, b, a, h, style, r), shape in house:
    v = pix(shape) if shape else pix(rect(x, z, l, b, a))
    cast(v, h)
    fill(ground, v, (89, 86, 81) if style != 2 else (150, 143, 127))
for x, z, a, s in stands:
    cast(pix(rect(x, z, 4.1, 3.9, a)), 2.65)
for i, x, z, l, b, a in gates:
    cast(pix(rect(x, z, l, b, a)), 15)
for p, ar in walls:
    for k in range(8):
        paint(shade, pix(np.array(p) + [k, k]), 210, ar, 7)
for x, z, r, h, s in trees:
    cv2.circle(shade, tuple(pix([x + h * 0.87, z + h * 0.95])), round(r * S), 166, -1)
    cv2.circle(contact, tuple(pix([x, z])), round(r * S * 0.84), 146, -1)
    cv2.circle(ground, tuple(pix([x, z])), round(r * S * 0.83), (72, 89, 54), -1)
ambient = cv2.GaussianBlur(contact, (0, 0), 4.0)
castShadow = cv2.GaussianBlur(shade, (0, 0), 1.5)
light = (
    1.0 - ambient.astype("float32") * 0.0019 - castShadow.astype("float32") * 0.00186
)
for frequency, amt in [(100, 0.07), (595, 0.061), (2048, 0.055), (4096, 0.038)]:
    light += (
        cv2.resize(
            gen.standard_normal((frequency, frequency), dtype="float32"),
            (N, N),
            interpolation=cv2.INTER_LINEAR,
        )
        * amt
    )
for ch, fillColor in enumerate([13, 19, 26]):
    ground[:, :, ch] = np.clip(
        ground[:, :, ch] * light + (1 - light) * fillColor, 0, 255
    )
cv2.imwrite(str(out / "lanes.jpg"), ground[:, :, ::-1], [cv2.IMWRITE_JPEG_QUALITY, 89])
cv2.imwrite(
    ".cache/city/" + config["id"] + ".jpg",
    cv2.resize(ground[:, :, ::-1], (950, 950), interpolation=cv2.INTER_AREA),
)
# Explicitly retain the measured exterior for irregular plans (not just a box).
town = dict(
    docks=docks,
    terraces=patches,
    rails=[index[i][1] for i in opts.get("rails", [])],
    cables=[index[i][1] for i in opts.get("cables", [])],
    bridges=[index[i][1] for i in opts.get("bridges", [])],
    pavilions=opts.get("pavilions", []),
    stands=stands,
    aisles=aisles,
    houses=pts([h for h, p in house]),
    plans=measured,
    trees=pts(trees),
    gates=gates,
    walls=walls,
)
with gzip.GzipFile(str(out / "town.bin"), "wb", mtime=0) as f:
    f.write(json.dumps(town, separators=(",", ":")).encode())
# Additional map-only food results. Measure the nearest named street from
# the projected centre, never turn it into an unconfirmed street address.
food = {}
paths = [(n, shp.LineString(p)) for i, n, p, w, f, a in roads if n and not a]
types = {
    "restaurant": "餐馆",
    "cafe": "咖啡",
    "fast_food": "简餐",
    "food_court": "美食广场",
    "ice_cream": "冰品",
    "bakery": "面包",
    "tea": "茶",
    "coffee": "咖啡",
    "confectionery": "甜点",
}
for i, t, p in src:
    if i in places or t.get("access") in ["private", "no", "customers_only"]:
        continue
    n = t.get("name:zh", t.get("name", ""))
    kind = types.get(t.get("amenity", t.get("shop")))
    if not kind or not re.search("[一-龥]", n) or n in opts.get("omitFood", []):
        continue
    q = (
        shp.Point(p[0])
        if len(p) == 1
        else poly(p).centroid
        if len(p) > 3 and p[0] == p[-1]
        else None
    )
    if (
        q is None
        or not valid(pix(q.coords[0]), min(235, round(0.1 * N)))
        or abs(q.y - Z) > size * 0.42
        or not paths
    ):
        continue
    dist, streetname = min((q.distance(a), name) for name, a in paths)
    if dist > 170:
        continue
    food[i] = [n, *pts(q.coords[0]), kind, streetname, round(dist)]
if profile != "historic":
    shore = cv2.resize(
        np.uint8((waterline >= 64) & (island == 0)),
        (512, 512),
        interpolation=cv2.INTER_NEAREST,
    )
    contours, _ = cv2.findContours(shore, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    for q in contours:
        if cv2.contourArea(q) < 80:
            continue
        points = pts(cv2.approxPolyDP(q, 1.2, True)[:, 0] * size / 511 + O)
        water.append([points, 1])
print("food, awnings", len(food), len(stands))
json.dump(
    dict(
        places=places,
        food=food,
        roads=roads,
        parks=parks,
        water=water,
        walls=walls,
        docks=docks,
        terraces=patches,
    ),
    open(out / "streets.json", "w"),
    ensure_ascii=False,
    separators=(",", ":"),
)
print(
    "road segments, mapped footprints, modeled roofs, gates, trees",
    len(roads),
    len(measured),
    len(house),
    len(gates),
    len(trees),
)
print("settled", len(places), "reference positions")
