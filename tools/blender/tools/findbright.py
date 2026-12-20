import bpy,sys
sys.path.insert(0,'/tmp/sil/bl')
from lib import *
load('/tmp/sil/out/badger.glb')
for o in bpy.data.objects:
    if o.type!='MESH': continue
    me=o.data; col=me.color_attributes['Color']; hits=[]
    for l in me.loops:
        p=B2G(o.matrix_world@me.vertices[l.vertex_index].co)
        c=col.data[l.index].color
        if p.z<-.235 and .55<p.y<.8 and abs(p.x)<.1 and sum(c[:3])>.15: hits.append((round(p.x,3),round(p.y,3),round(p.z,3),round(sum(c[:3]),2)))
    if hits: print(o.name,len(hits),sorted(set(hits))[:10])
