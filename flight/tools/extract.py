"""Extract the Dali flight area from Geofabrik Yunnan OSM. Run from flight/."""

import osmium, json, os
from pyproj import Transformer

tr = Transformer.from_crs(4326, 32647, always_xy=True)


def xy(loc):
    x, y = tr.transform(loc.lon, loc.lat)
    return [round(x - 620000, 1), round(2850000 - y, 1)]


def here(loc):
    return loc.valid() and 99.99 < loc.lon < 100.34 and 25.54 < loc.lat < 25.95


data = []
keys = [
    "building",
    "highway",
    "natural",
    "waterway",
    "amenity",
    "tourism",
    "shop",
    "leisure",
    "historic",
    "landuse",
    "barrier",
    "place",
    "man_made",
    "aerialway",
    "railway",
    "route",
    "boundary",
]


class Extract(osmium.SimpleHandler):
    def node(self, n):
        if n.tags and here(n.location) and (("name" in n.tags) or "natural" in n.tags):
            data.append(["n" + str(n.id), dict(n.tags), [xy(n.location)]])

    def way(self, w):
        if (
            len(w.nodes) > 1
            and any(k in w.tags for k in keys)
            and any(here(n.location) for n in w.nodes)
        ):
            data.append(
                [
                    "w" + str(w.id),
                    dict(w.tags),
                    [xy(n.location) for n in w.nodes if n.location.valid()],
                ]
            )


if __name__ == "__main__":
    os.makedirs(".cache/city", exist_ok=True)
    fn = ".cache/city/yunnan.pbf"
    print(osmium.io.Reader(fn).header().get("osmosis_replication_timestamp"))
    Extract().apply_file(fn, locations=True, idx="flex_mem")
    json.dump(data, open(".cache/city/region.json", "w"), ensure_ascii=False)
    print(len(data), {k: sum(k in t for _, t, _ in data) for k in keys})
