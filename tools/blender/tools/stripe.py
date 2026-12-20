import bpy,sys,math
sys.path.insert(0,'/tmp/sil/bl')
from lib import *
from mathutils import Vector
load('/tmp/sil/orig-raw/badger.glb')
bvh=surface_bvh()
c0 = Vector((0, .127, -.016))
for k in range(13):
    th = math.radians(22+k*(118/12))
    d = Vector((0, math.sin(th), math.cos(th)))
    hp, hn = hood_hit(bvh, c0, d); print(k, round(math.degrees(th)), hp and tuple(round(x,3) for x in hp))
