"""Builds the vehicles and guns for the scenery kit → tools/scenery/vehicles.json

  python tools/vehicles/build.py [name ...]      (a Python with Blender's `bpy`; without names: all of them)

OFFROAD names the FBX file of the off-road vehicle by artie31 (CC0): https://opengameart.org/content/soviet-military-off-road-vehicle
"""
import json, os, subprocess, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../scenery/vehicles.json')

if len(sys.argv) == 3 and sys.argv[1] == '--one':
    import bpy
    from shop import Shop, pack
    import models
    name = sys.argv[2]; lods = []; t = time.time(); tris = []
    for lod in range(3):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        s = Shop(lod)
        if os.environ.get('COUNT') == str(lod): s.count = {}
        getattr(models, name)(s); d = s.data(); lods.append(d); tris.append(sum(len(q) for _, q in d.values()))
        if s.count:
            src = open(models.__file__).read().split('\n')
            for (l, r), n in sorted(s.count.items(), key=lambda e: -e[1])[:26]: print(f'{n:6} {r:9} {l:4} {src[l - 1].strip()[:110]}')
    json.dump(pack(lods), open(f'{OUT}.{name}', 'w')); print(name, tris, f'{time.time() - t:.1f} s', flush=True)
else:
    names = sys.argv[1:] or ['truck', 'crates', 'mrap', 'apc', 'howitzer', 'jeep', 'tanker', 'boxcar', 'flatcar', 'shunter', 'sam', 'uav', 'mg', 'mortar', 'target', 'tankwreck', 'carwreck']
    todo = list(names); run = []; bad = 0
    while todo or run:
        while todo and len(run) < 3: run.append(subprocess.Popen([sys.executable, '-I', os.path.abspath(__file__), '--one', todo.pop(0)], stdout=None))
        for p in run[:]:
            if p.poll() is not None: run.remove(p); bad += p.returncode != 0
        time.sleep(.1)
    all_ = json.load(open(OUT)) if os.path.exists(OUT) else {}
    for n in names:
        f = f'{OUT}.{n}'
        if os.path.exists(f): all_[n] = json.load(open(f)); os.remove(f)
    json.dump(dict(sorted(all_.items())), open(OUT, 'w'), separators=(',', ':')); print(os.path.getsize(OUT) // 1024, 'KB'); sys.exit(bad)
