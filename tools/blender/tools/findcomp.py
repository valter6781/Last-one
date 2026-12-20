import bpy,sys
sys.path.insert(0,'/tmp/sil/bl')
from lib import *
from mathutils import Vector
load('/tmp/sil/out/badger.glb')
o=ob('Head_')
for c in components(o):
    if c['min'].z<-.24 and c['min'].y<.06 and c['max'].y>.02: print(c['n'], tuple(round(x,3) for x in c['center']), tuple(round(x,3) for x in c['size']))
