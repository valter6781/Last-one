import sys; sys.path.insert(0,'/tmp/sil/bl')
from lib import *
load('/tmp/sil/orig-raw/wolf.glb')
k=remove('Head_', lambda c: any(near(c, (s*x, .093, .03), .02) for s in (-1, 1) for x in (.306, .370)))
print('removed',k)
export('/tmp/sil/out/t1_bl.glb')
