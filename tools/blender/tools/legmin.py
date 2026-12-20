import bpy,sys
sys.path.insert(0,'/tmp/sil/bl')
from lib import *
for f in ['/tmp/sil/orig-raw/duck.glb','/tmp/sil/out/duck.glb']:
    load(f)
    for n in ['LegL_','LegR_']:
        o=ob(n); M=local_matrix(o)
        ys=[(B2G(M@v.co).y, B2G(o.matrix_world@v.co).y) for v in o.data.vertices]
        print(f, n, min(ys), o.parent.name, tuple(round(x,3) for x in o.parent.matrix_world.translation))
