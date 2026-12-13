"""python tools/prepare_world_roads.py ROAD.zip (pyshp 3, Node 22+).
內政部國土測繪中心，國省道(含快速公路)道路中線，1151110。
https://data.gov.tw/dataset/73232 政府資料開放授權條款第1版。
"""
from collections import defaultdict
import heapq
import io
import json
from math import hypot
from pathlib import Path
from statistics import median
import subprocess
import sys
import zipfile

import shapefile

ROOT = Path(__file__).resolve().parents[1]
# TWD97 TM2 公尺。依主要行進軸把路段對準遊戲內既有城鎮與四個出口。
# 各段保留中線相對於兩端連線的偏移，不把外環道、雙向分隔線和交流道畫成多條道路。
ANCHORS = {
    '台1': [(2667200, 48, -62), (2664100, 23, 0)],
    '台1南段': [(2662500, 23, 35), (2650600, 54, 110), (2640500, 24, 178), (2634400, 14, 220)],
    '台19': [(2663700, 0, 17), (2650400, -40, 110), (2636100, -62, 220)],
    '台17': [(2675800, -56, -64), (2664600, -78, 17), (2646500, -128, 110), (2636000, -182, 216)],
    '台14': [(2664800, 47, 17), (2656100, 132, 84)],
    '台76': [(181400, -128, 110), (195000, -40, 110), (206000, 54, 110), (212500, 136, 114)],
}
LINKS = {
    '鹿港聯絡道': [(0, 17), (-40, 17), (-78, 17)],
    '和美聯絡道': [(-40, 17), (-40, -58)],
    '田中聯絡道': [(24, 178), (54, 178), (96, 212)],
    '二林聯絡道': [(-96, 178), (24, 178)],
}


def sample(archive):
    bins = defaultdict(lambda: defaultdict(list))
    with zipfile.ZipFile(archive) as z:
        files = {s: io.BytesIO(z.read(next(k for k in z.namelist() if k.endswith('.' + s))))
                 for s in ('shp', 'shx', 'dbf')}
    with shapefile.Reader(**files) as reader:
        for rec in reader.iterShapeRecords(bbox=(175000, 2630000, 218000, 2680000)):
            name = rec.record['ROADNUM']
            if rec.record['COUNTY'] != '彰化縣' or name not in ANCHORS:
                continue
            axis = 0 if name == '台76' else 1
            for a, b in zip(rec.shape.points, rec.shape.points[1:]):
                if a[axis] > b[axis]:
                    a, b = b, a
                for u in range(int(a[axis] // 200 + 1) * 200, int(b[axis]) + 1, 200):
                    t = (u - a[axis]) / (b[axis] - a[axis])
                    bins[name][u].append(a[1-axis] + t * (b[1-axis] - a[1-axis]))
    return bins


def controls(data, name, anchors):
    samples = data[name.removesuffix('南段')]
    if len(samples) < 20:
        raise ValueError('缺少路段 ' + name)

    def mid(u):
        return median(samples[min(samples, key=lambda v: abs(v - u))])
    points = []
    for (a, x0, y0), (b, x1, y1) in zip(anchors, anchors[1:]):
        n = max(2, round(hypot(x1-x0, y1-y0) / 9))
        for i in range(n):
            t = i/n
            drift = (mid(a+(b-a)*t) - mid(a)*(1-t) - mid(b)*t) / 140
            dx, dy = (0, -drift) if name == '台76' else (drift, 0)
            points.append((round(x0+t*(x1-x0)+dx), round(y0+t*(y1-y0)+dy)))
    return points + [anchors[-1][1:]]


def terrain():
    # 與伺服器同一份靜態地形，跳過小鎮建物、採集點、怪物出生點、水面與封鎖區。
    js = """
    require('./js/town-map');require('./js/world/items');require('./js/world/rules');
    const R=Q.WR, B=R.WORLD, w=R.store(R.registry(require('./art/world/assets.json')));
    const rows=[];
    for(let y=B.y0;y<B.y1;++y){
      let row='';
      for(let x=B.x0;x<B.x1;++x)
        row+=w.solid(x,y)||R.nodeAt(x,y)||R.mobAt(x,y)||
          (R.inTown(x,y)&&R.baseTile(x,y)!==R.T.dirt)?'#':'.';
      rows.push(row);
    }
    console.log(JSON.stringify([B,rows]));
    """
    bounds, rows = json.loads(subprocess.check_output(['node', '-e', js], cwd=ROOT))
    return {(x, y) for y, row in enumerate(rows, bounds['y0'])
            for x, c in enumerate(row, bounds['x0']) if c == '.'}


DIR = [(1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)]


def route(points, free, stops):
    def snap(p):
        if p in free:
            return p
        x, y = p
        return min(free, key=lambda q: (hypot(q[0]-x, q[1]-y), q))

    # 以目標走廊為權重而非逐一走到取樣點，避開湖面時不會回頭繞圈。
    corridor = {}
    for p, q in zip(points, points[1:]):
        length = max(1, round(hypot(q[0]-p[0], q[1]-p[1])))
        for i in range(length+1):
            x, y = (round(a+(b-a)*i/length) for a, b in zip(p, q))
            for u in range(-8, 9):
                for v in range(-8, 9):
                    k = x+u, y+v
                    corridor[k] = min(corridor.get(k, 9), hypot(u, v))

    def segment(a, b):
        endx, endy = b
        prev, cost, heap = {a: None}, {a: 0}, [(0, a)]
        while heap:
            _, p = heapq.heappop(heap)
            if p == b:
                path = []
                while p != a:
                    path.append(p)
                    p = prev[p]
                return reversed(path)
            x, y = p
            for dx, dy in DIR:
                q = i, j = x+dx, y+dy
                if q not in free or (i, y) not in free or (x, j) not in free:
                    continue
                # 貼近中線，讓出路肩。
                margin = sum((i+u, j+v) not in free for u, v in DIR)
                drift = corridor.get(q, 9)
                new = cost[p] + hypot(dx, dy) + margin * .12 + drift * .16
                if new < cost.get(q, float('inf')):
                    cost[q], prev[q] = new, p
                    heapq.heappush(heap, (new + hypot(endx-i, endy-j), q))
        raise ValueError((a, b))

    path = [snap(stops[0])]
    for point in stops[1:]:
        path.extend(segment(path[-1], snap(point)))
    keep = [path[0]]
    for i, p in enumerate(path[1:-1], 1):
        if any(2*p[k] != path[i-1][k] + path[i+1][k] for k in (0, 1)):
            keep.append(p)
    return keep + [path[-1]]


if __name__ == '__main__':
    bins = sample(sys.argv[1])
    free = terrain()
    paths = {name: controls(bins, name, a) for name, a in ANCHORS.items()}
    paths.update(LINKS)
    result = []
    for name, points in list(paths.items()) + [('王功聯絡道', None)]:
        if points is None:
            # 保留舊王功廣場，以最近的台17轉折作為遊戲支路接點。
            port = (-170, 150)
            points = [min(coastal, key=lambda p: hypot(p[0]-port[0], p[1]-port[1])), port]
        stops = [a[1:] for a in ANCHORS[name]] if name in ANCHORS else points
        # 四個城門前要保留一小段直線供轉向。
        if name == '台1':
            stops.insert(-1, (23, -3))
        elif name == '台1南段':
            stops.insert(1, (23, 38))
        elif name == '台19':
            stops.insert(1, (-3, 17))
        elif name == '台14':
            stops.insert(1, (50, 17))
        line = route(points, free, stops)
        if name == '台17':
            coastal = line
        print(name, len(line), line[0], line[-1])
        result.append(json.dumps([name.removesuffix('南段'), line], ensure_ascii=False, separators=(',', ':')))
    (ROOT / 'js/world/highways.js').write_text(
        '// tools/prepare_world_roads.py · 國土測繪中心 1151110 · https://data.gov.tw/dataset/73232\n'
        'window.Q.highways = [\n  ' + ',\n  '.join(result) + '\n];\n', encoding='utf-8', newline='\n')
