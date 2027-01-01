# Extends the parkway centre lines south along 12th Avenue and the West Side Highway viaduct.
# Usage: python3 tools/extend-route.py south.geojson   (run once). Map data (c) OpenStreetMap contributors, ODbL.
import json, math, re, sys
LAT, LON, MX, MY = 40.781628, -73.986731, 84217.9, 111132
features = [f for f in json.load(open(sys.argv[1]))['features']
            if f['properties'].get('highway') in ('motorway', 'trunk', 'primary') and f['properties'].get('oneway') == 'yes' and f['geometry']['type'] == 'LineString']
ways = [([(-(c[0] - LON) * MX, (c[1] - LAT) * MY) for c in f['geometry']['coordinates']], f['properties']['highway']) for f in features]
source = open('src/hhp-data.js').read()
def read(name): return json.loads(re.search(name + r' = (\[\[.*?\]\]);', source, re.S).group(1))
def heading(a, b): return math.atan2(b[0] - a[0], b[1] - a[1])

def walk(point, back):
    out, last, used = [], None, set()
    while LAT + point[1] / MY >= 40.7668:
        options = []
        for i, (w, kind) in enumerate(ways):
            if i in used or math.dist(w[-1 if back else 0], point) > 1.5: continue
            h = heading(w[-2], w[-1]) if back else heading(w[0], w[1])
            turn = 0 if last is None else abs((h - last + math.pi) % (2 * math.pi) - math.pi)
            options.append((turn + ['motorway', 'trunk', 'primary'].index(kind) * .15, i))
        if not options: break
        i = min(options)[1]; used.add(i); w = ways[i][0]
        if back: out, point, last = w[:-1] + out, w[0], heading(w[0], w[1])
        else: out, point, last = out + w[1:], w[-1], heading(w[-2], w[-1])
    return [[round(x, 1), round(z, 1)] for x, z in out]

north, south = read('NORTHBOUND'), read('SOUTHBOUND')
assert north[0][1] > -100, 'already extended'
north = walk(tuple(north[0]), True) + north
south = south + walk(tuple(south[-1]), False)
for name, pts in (('NORTHBOUND', north), ('SOUTHBOUND', south)):
    source = re.sub(name + r' = \[\[.*?\]\];', lambda m: f'{name} = {json.dumps(pts, separators=(",", ":"))};', source, flags=re.S)
    print(name, len(pts), round(sum(math.dist(a, b) for a, b in zip(pts, pts[1:]))))
open('src/hhp-data.js', 'w').write(source)
