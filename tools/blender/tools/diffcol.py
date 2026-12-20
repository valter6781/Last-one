import bpy,sys
sys.path.insert(0,'/tmp/sil/bl')
from lib import *
id=sys.argv[-1]
def grab(path):
    load(path); o=ob('Head_'); me=o.data; M=local_matrix(o); col=me.color_attributes['Color']
    d={}
    for l in me.loops:
        p=B2G(M@me.vertices[l.vertex_index].co); d[(round(p.x,3),round(p.y,3),round(p.z,3))]=tuple(col.data[l.index].color[:3])
    return d
a=grab(f'/tmp/sil/orig-raw/{id}.glb'); b=grab(f'/tmp/sil/out/{id}.glb')
rows=[]
for k,v in b.items():
    if k in a and k[2]<-.1:
        r=sum(v)/max(1e-4,sum(a[k])); rows.append((r,k,a[k],v))
rows.sort(reverse=True)
for r in rows[:15]: print(r)
