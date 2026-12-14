"""Sample the existing lake mask normal to a georeferenced waterfront route.
Re-run with .venv/bin/python tools/shore.py longkan after changing shore.png.
"""
import sys
from pathlib import Path
from math import cos, sin
import json
import cv2
import numpy as np

root = Path('public/world')
folder = root / 'regions' / sys.argv[1]
file = folder / 'region.json'
region = json.loads(file.read_text())
p = region['promenade']
roads = json.loads((folder/'streets.json').read_text())['roads']
path = np.array(next(r[2] for r in roads if r[0] == p['way'])[p['first']:p['last']+1])
a = p['rotation']
cs, sn = cos(a), sin(a)
u, v = p['anchor']
x, t = (path - [u, v]).T
s = sn*x+cs*t
assert np.all(np.diff(s)>0), 'Split backtracking streets into monotone sections'
shore = cv2.imread(str(root / 'shore.png'), -1)
samples = np.arange(p['bounds'][0], p['bounds'][1]+10, 10)
X, S = np.meshgrid(np.arange(-250,220,1.),samples)
mask = cv2.remap(shore, ((.5+(u-cs*X+sn*S)/40000)*shore.shape[1]-.5).astype('f'),
                 ((.5+(v+sn*X+cs*S)/48000)*shore.shape[0]-.5).astype('f'),cv2.INTER_LINEAR)
edge = (mask >= 64).sum(axis=1)-250
p['bank'] = [int(q) for q in edge]
file.write_text(json.dumps(region,ensure_ascii=False,indent=2)+'\n')
print('length',np.linalg.norm(np.diff(path,axis=0),axis=1).sum(),'bank near origin',[(i,d) for i,d in zip(samples,edge) if abs(i)<80])
