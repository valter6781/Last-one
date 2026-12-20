import sys, math, importlib
sys.path.insert(0, '/tmp/sil/bl')
import lib
from lib import *
from mathutils import Vector

ID = sys.argv[sys.argv.index('--')+1]
OUT = sys.argv[sys.argv.index('--')+2]
load(f'/tmp/sil/orig-raw/{ID}.glb')
before = bbox()

def drop_headphones():
    k = remove('Head_', lambda c: any(near(c, (s*x, .093, .03), .02) for s in (-1, 1) for x in (.306, .370)))
    k += remove('Head_l', lambda c: any(near(c, (s*.357, .093, .03), .02) for s in (-1, 1)))
    return k

def pointed_ear(bvh, side, base_x, tip, w, d, outer, inner, inner_tip=None, lean=0., target='Head_', curl=0.):
    """Tall soft ear rooted into the hood: outer shell colour with a lighter inner face toward +z."""
    by = hood_y(bvh, side*base_x, -.01) - .035
    tx, ty, tz = tip
    mid = (side*(base_x*.55+tx*.45), by*.45+ty*.55, -.005+curl)
    pts = [(side*base_x, by, -.01), (side*(base_x+.008), by+.06, -.005), mid, (side*tx, ty, tz)]
    def prof(t):
        f = (1-t)**.85
        return (max(.004, w*f*(1+.25*math.sin(math.pi*min(1, t*1.6)))), max(.004, d*f))
    p = loft(pts, prof, n=18, radial=16, guide=(0, 0, 1), sq=.9)
    def col(a, pos, nrm):
        front = a['cv']   # +V points to the front for a vertical ear with guide z
        inside = smoothstep(.7, .9, front)*(1-smoothstep(.72, .9, a['t']))*smoothstep(.04, .16, a['t'])
        return mix(outer, inner, inside)
    commit(p, target, col, subdiv=1, ao_kind='head', name='ear')

# --------------------------------------------------------------------------------------------
if ID == 'wolf':
    coat, edge, belly = '6f7380', '8a8e9a', 'd8d2c6'
    drop_headphones()
    bvh = surface_bvh()
    # old short muzzle, nose, teeth row, ears and small tufts make way for the new pieces
    remove('Head_', lambda c: near(c, (0, .29, .2), .015, 544) or near(c, (0, .31, .27), .015, 220) or near(c, (0, .33, .335), .01, 84))
    remove('Head_', lambda c: abs(c['center'].y-.237) < .006 and abs(c['center'].z-.255) < .006 and c['n'] == 72)
    remove('Head_', lambda c: c['n'] == 144 and abs(abs(c['center'].x)-.168) < .01)
    remove('Head_', lambda c: c['n'] == 220 and abs(c['center'].y-.45) < .01)
    # Long pointed snout on the hood brow: grey top, cream underside, black nose at the tip.
    sn = loft([(0, .335, .10), (0, .335, .2), (0, .322, .31), (0, .305, .40)],
              lambda t: (.135*(1-.5*t**1.3)+.012, .09*(1-.45*t**1.2)+.01), n=20, radial=18, guide=(0, 1, 0), sq=.85)
    def scol(a, p, n):
        under = smoothstep(-.05, -.45, n.y)+smoothstep(.55, .95, a['t'])*0
        return mix(coat, belly, under*.95)
    commit(sn, 'Head_', scol, subdiv=1, ao_kind='head', name='snout')
    commit(blob((0, .322, .418), (.046, .035, .036)), 'Head_', lambda a, p, n: mix('16161c', '5a5a66', smoothstep(.55, .95, n.y)*.6), subdiv=0, ao_kind='head')
    for s in (-1, 1):
        commit(loft([(s*.045, .262, .36), (s*.047, .238, .365), (s*.045, .222, .363)], lambda t: (.011*(1-t*.8), .011*(1-t*.8)), n=8, radial=10),
               'Head_', lambda a, p, n: 'f4f1ea', subdiv=1, ao_kind='head', name='fang')
        # brow fur over the eyes
        commit(blob((s*.1, .405, .19), (.06, .022, .04), (0, 0, s*12)), 'Head_', lambda a, p, n: edge, subdiv=1, ao_kind='head')
    # Tall pointed ears with light inner fur.
    for s in (-1, 1):
        pointed_ear(bvh, s, .175, (.25, .605, -.03), .088, .046, coat, 'e2ddd4')
    # Spiky crest of fur between the ears.
    for x, ang, h in [(-.05, 22, .46), (0, 0, .48), (.05, -22, .46)]:
        commit(loft([(x, .38, .02), (x*1.6, h, .0), (x*2.3, h+.06, -.05)], lambda t: (.035*(1-t)+.003, .03*(1-t)+.003), n=10, radial=12),
               'Head_', lambda a, p, n: edge, subdiv=1, ao_kind='head', name='tuft')
    # Big bushy tail with a light tip (replaces the small tail).
    remove('Spine_', lambda c: c['center'].z < -.25)
    def tlump(t, a): return 1+.07*math.sin(6*a+t*9)*math.sin(math.pi*t)
    tail = loft([(0, .11, -.13), (.03, .10, -.27), (.10, .18, -.42), (.16, .34, -.50), (.18, .52, -.47)],
                lambda t: (.04+.095*math.sin(math.pi*min(1, t*1.12))**.75, .04+.09*math.sin(math.pi*min(1, t*1.12))**.75),
                n=26, radial=18, guide=(1, 0, 0), lump=tlump)
    commit(tail, 'Spine_', lambda a, p, n: mix(mix(coat, '5c606c', smoothstep(.0, .25, a['t'])*(1-smoothstep(.4, .6, a['t']))), 'ece8e0', smoothstep(.72, .8, a['t'])), subdiv=1, name='tail')

elif ID == 'bear':
    coat, edge, belly = '4b3128', '62423a', 'a87c55'
    drop_headphones()
    bvh = surface_bvh()
    remove('Head_', lambda c: c['n'] == 220 and abs(abs(c['center'].x)-.2) < .01 and abs(c['center'].y-.377) < .01)
    remove('Head_', lambda c: near(c, (0, .02, .27), .01, 220) or near(c, (0, .05, .32), .01, 84) or near(c, (0, .01, .32), .01, 16))
    # Round fuzzy ears, set into the hood, with a light inner pad.
    def fuzz(u): return 1+.035*math.sin(11*math.atan2(u.y, u.x))*(1-abs(u.z))
    for s in (-1, 1):
        y = hood_y(bvh, s*.215, -.02)+.035
        commit(blob((s*.215, y, -.02), (.1, .095, .058), (0, 0, -s*14), seg=28, rings=16, lump=fuzz), 'Head_', lambda a, p, n: coat, subdiv=1, ao_kind='head', name='ear')
        commit(blob((s*.218, y+.004, .028), (.062, .058, .022), (0, 0, -s*14), seg=24, rings=12), 'Head_', lambda a, p, n: belly, subdiv=1, ao_kind='head', name='earin')
    # Chunky round muzzle with a big nose and a little mouth.
    commit(blob((0, .03, .285), (.12, .085, .078), seg=28, rings=16), 'Head_', lambda a, p, n: mix(belly, 'c49a70', smoothstep(.2, .9, n.y)*.5), subdiv=1, ao_kind='head', name='muzzle')
    commit(blob((0, .074, .352), (.052, .036, .03), seg=24, rings=12), 'Head_', lambda a, p, n: mix('1c1210', '6a5048', smoothstep(.5, .95, n.y)*smoothstep(-.2, .5, n.z)*.7), subdiv=1, ao_kind='head', name='nose')
    commit(loft([(0, .045, .362), (0, .02, .364)], lambda t: (.0045, .0045), n=6, radial=8), 'Head_', lambda a, p, n: '24160f', subdiv=1, ao_kind='head')
    commit(loft([(-.035, .012, .345), (-.016, .004, .358), (0, .016, .363), (.016, .004, .358), (.035, .012, .345)], lambda t: (.0045, .0045), n=14, radial=8), 'Head_', lambda a, p, n: '24160f', subdiv=1, ao_kind='head')
    # Heavier, rounder body: widen the torso and hips.
    transform_verts('Spine_', lambda p: (p.x*1.2, p.y, p.z*1.18+.01*max(0, p.z)))
    transform_verts('bear_', lambda p: (p.x*1.14, p.y, p.z*1.14))
    # Small round tail.
    commit(blob((0, .125, -.215), (.08, .075, .07), seg=24, rings=14, lump=lambda u: 1+.04*math.sin(9*math.atan2(u.y, u.x))), 'Spine_', lambda a, p, n: '5e3e32', subdiv=1, name='tail')

elif ID == 'duck':
    coat = '2b3040'
    drop_headphones()
    bvh = surface_bvh()
    remove('Head_', lambda c: near(c, (0, .319, -.01), .015, 200))
    remove('Head_', lambda c: near(c, (0, .285, .215), .01, 544) or near(c, (0, .305, .225), .01, 544))
    remove('Head_', lambda c: c['n'] == 220 and abs(c['center'].y-.46) < .01)
    # Wide flat bill sticking out, widening toward the tip like a spatula.
    up = loft([(0, .312, .14), (0, .302, .25), (0, .283, .35), (0, .258, .43)], lambda t: (.13+.05*t**.8, .056*(1-.4*t)+.008), n=18, radial=20, guide=(0, 1, 0), sq=1.)
    commit(up, 'Head_', lambda a, p, n: mix('ff9a1e', 'f07406', smoothstep(.3, .9, n.y)*.8), subdiv=2, ao_kind='head', name='bill')
    lo = loft([(0, .262, .16), (0, .252, .27), (0, .232, .39)], lambda t: (.115+.04*t, .024), n=14, radial=18, guide=(0, 1, 0), sq=.6)
    commit(lo, 'Head_', lambda a, p, n: 'e07410', subdiv=2, ao_kind='head', name='bill2')
    for s in (-1, 1):
        commit(blob((s*.035, .336, .3), (.013, .007, .02), (-12, 0, 0)), 'Head_', lambda a, p, n: '7a3a08', subdiv=0, ao_kind='head')
    # Small curly tuft on top.
    top = hood_y(bvh, 0, .0)
    for x, h, lean in [(-.035, .10, -.25), (0, .13, 0), (.035, .10, .25)]:
        commit(loft([(x, top-.03, -.01), (x+lean*.03, top+h*.6, -.02), (x+lean*.07, top+h, .02), (x+lean*.08, top+h*.9, .07)],
                    lambda t: (.028*(1-t)+.006, .022*(1-t)+.006), n=14, radial=12), 'Head_', lambda a, p, n: '3c465e', subdiv=1, ao_kind='head', name='tuft')
    # Orange webbed feet (flat, never below the old soles).
    for leg, s in (('LegL_', -1), ('LegR_', 1)):
        remove(leg, lambda c: abs(c['center'].y+.29) < .006 and c['center'].z > .08)
        o = [(.055, .0), (.085, .12), (.12, .27), (.06, .23), (0, .30), (-.06, .23), (-.12, .27), (-.085, .12), (-.055, .0), (0, -.035)]
        o = [(x*1.12, z*1.06+.01) for x, z in o]
        commit(slab(o, -.3217, -.2905, cx=s*.034), leg, lambda a, p, n: mix('e57a0c', 'ffa632', smoothstep(.0, .8, n.y)), subdiv=2, name='foot')
    # Little tail feathers.
    remove('Spine_', lambda c: near(c, (0, .09, -.18), .012, 220) or near(c, (0, .12, -.24), .012, 220))
    commit(blob((0, .115, -.165), (.08, .07, .06), seg=24, rings=12), 'Spine_', lambda a, p, n: coat, subdiv=1, name='rump')
    for x, h in [(-.075, .27), (0, .33), (.075, .27)]:
        commit(loft([(x*.4, .12, -.17), (x, .18, -.27), (x*1.5, h, -.33)], lambda t: (.05*(1-.55*t)+.01, .016), n=12, radial=12, guide=(0, 1, 0)),
               'Spine_', lambda a, p, n: mix(coat, '8090b0', smoothstep(.45, .9, a['t'])), subdiv=1, name='feather')

elif ID == 'redpanda':
    coat, edge, white = 'c24a2a', 'd8643e', 'f4efe6'
    drop_headphones()
    bvh = surface_bvh()
    remove('Head_', lambda c: c['n'] == 144 and abs(abs(c['center'].x)-.168) < .01)
    for s in (-1, 1):
        pointed_ear(bvh, s, .185, (.255, .575, -.01), .1, .046, coat, white)
        # White cheek ruffs where the headphones were, and white brows on the hood.
        commit(blob((s*.27, .005, .1), (.075, .095, .075), (0, 0, s*25), seg=24, rings=14,
                    lump=lambda u: 1+.06*math.sin(7*math.atan2(u.y, u.z))*max(0, -u.y+.3)), 'Head_', lambda a, p, n: white, subdiv=1, ao_kind='head', name='ruff')
        hp, hn = hood_hit(bvh, (s*.1, .3, .05), (s*.25, .55, .8))
        if hp:
            commit(blob(tuple(hp+hn*.004), (.055, .028, .02), (0, 0, s*18), seg=20, rings=10), 'Head_', lambda a, p, n: white, subdiv=1, ao_kind='head', name='brow')
    # Big ringed tail.
    remove('Spine_', lambda c: c['center'].z < -.24)
    def ring(a, p, n):
        t = a['t']; f = .5+.5*math.cos(2*math.pi*(t*5.2))
        c = mix('e27a40', '4a1e16', smoothstep(.35, .65, f))
        return mix(c, '3a1712', smoothstep(.9, .97, t))
    tail = loft([(0, .10, -.13), (.04, .09, -.27), (.13, .15, -.42), (.20, .29, -.49), (.22, .45, -.46)],
                lambda t: (.045+.07*math.sin(math.pi*min(1, t*1.1))**.7, .045+.067*math.sin(math.pi*min(1, t*1.1))**.7),
                n=30, radial=18, guide=(1, 0, 0), lump=lambda t, a: 1+.035*math.sin(7*a))
    commit(tail, 'Spine_', ring, subdiv=1, name='tail')

elif ID == 'badger':
    coat, edge, white, dark = '3a3a40', '52525a', 'f2f2f0', '1d1d22'
    drop_headphones()
    bvh = surface_bvh()
    remove('Head_', lambda c: c['n'] == 220 and abs(c['center'].x) < .003 and c['center'].y > .33)
    remove('Head_', lambda c: near(c, (0, .32, .228), .01, 84))
    remove('Head_', lambda c: c['n'] == 220 and abs(abs(c['center'].x)-.2) < .01 and abs(c['center'].y-.377) < .01)
    # Darker sides on the hood and the body.
    big = max(components(ob('Head_')), key=lambda c: c['n'])
    recolor('Head_', lambda rgb, p, c: tuple(x*(1-.55*smoothstep(.1, .25, abs(p.x))) for x in rgb), pred=lambda c: c['n'] == big['n'])
    recolor('Spine_', lambda rgb, p, c: tuple(x*(1-.45*smoothstep(.08, .17, abs(p.x))) for x in rgb), pred=lambda c: c['n'] == 360)
    # Pointed badger snout with the white stripe on top and a black nose.
    sn = loft([(0, .31, .12), (0, .312, .22), (0, .298, .3), (0, .285, .36)], lambda t: (.095*(1-.62*t**.9)+.01, .07*(1-.55*t)+.01), n=16, radial=18, guide=(0, 1, 0), sq=.9)
    commit(sn, 'Head_', lambda a, p, n: mix(dark, white, smoothstep(.5, .3, abs(a['cu']))*smoothstep(.1, .45, a['cv'])), subdiv=1, ao_kind='head', name='snout')
    commit(blob((0, .288, .372), (.032, .026, .024)), 'Head_', lambda a, p, n: '101014', subdiv=1, ao_kind='head')
    # White stripe running from the snout over the hood to the back of the neck.
    c0 = Vector((0, .127, -.016)); pts = []
    for k in range(13):
        th = math.radians(31+k*(109/12))
        d = Vector((0, math.sin(th), math.cos(th)))
        hp, hn = hood_hit(bvh, c0, d)
        if hp: pts.append(tuple(hp+d*.004))
    stripe = loft(pts, lambda t: (.022, .072*(1-.25*t)), n=30, radial=16, guide=(1, 0, 0), sq=.7)
    commit(stripe, 'Head_', lambda a, p, n: white, subdiv=1, ao_kind='head', name='stripe')
    # Small rounded ears: dark with a white rim.
    for s in (-1, 1):
        y = hood_y(bvh, s*.215, -.03)+.015
        commit(blob((s*.215, y, -.035), (.06, .055, .03), (0, 0, -s*12), seg=24, rings=12), 'Head_', lambda a, p, n: white, subdiv=1, ao_kind='head', name='ear')
        commit(blob((s*.215, y-.002, -.012), (.045, .04, .018), (0, 0, -s*12), seg=20, rings=10), 'Head_', lambda a, p, n: dark, subdiv=1, ao_kind='head', name='earin')
    # Stubby grizzled tail.
    remove('Spine_', lambda c: c['n'] == 84 and c['center'].z < -.2)
    tail = loft([(0, .11, -.13), (0, .115, -.23), (0, .135, -.29)], lambda t: (.062*(1-.25*t), .058*(1-.25*t)), n=12, radial=16, guide=(1, 0, 0),
                lump=lambda t, a: 1+.06*math.sin(8*a+t*6))
    commit(tail, 'Spine_', lambda a, p, n: mix('6a6a72', 'b4b4ba', smoothstep(.55, .95, a['t'])), subdiv=1, name='tail')

elif ID == 'bull':
    coat, edge = '6c2430', '853240'
    drop_headphones()
    bvh = surface_bvh()
    remove('Head_', lambda c: c['n'] == 144 and abs(abs(c['center'].x)-.226) < .01)
    remove('Head_', lambda c: near(c, (0, .33, .22), .01, 220) or any(near(c, (s*.04, .34, .27), .01, 84) for s in (-1, 1)))
    remove('Head_', lambda c: c['n'] == 220 and abs(c['center'].y-.43) < .01)
    # Real curved horns: cream with dark tips, swept out, up and forward.
    for s in (-1, 1):
        b = hood_y(bvh, s*.18, 0.)-.02
        horn = loft([(s*.165, b-.03, 0), (s*.26, b+.03, .01), (s*.35, b+.1, .035), (s*.39, b+.2, .075), (s*.37, b+.27, .115)],
                    lambda t: (.052*(1-t)**.9+.006, .05*(1-t)**.9+.006), n=24, radial=16, guide=(0, 0, 1))
        commit(horn, 'Head_', lambda a, p, n: mix('f0e4c2', '3a2a22', smoothstep(.7, .86, a['t'])), subdiv=1, ao_kind='head', name='horn')
        commit(torus((s*.175, b+.005, 0), .045, .012, (0, 90, s*35), seg=24, rs=8), 'Head_', lambda a, p, n: 'd8c8a0', subdiv=1, ao_kind='head', name='hornring')
    # Wide snout with nostrils and a gold nose ring.
    commit(blob((0, .31, .25), (.165, .088, .09), seg=28, rings=16), 'Head_', lambda a, p, n: mix('b85e64', 'd88a88', smoothstep(.0, .9, n.y)*.6), subdiv=1, ao_kind='head', name='snout')
    for s in (-1, 1):
        commit(blob((s*.062, .318, .334), (.024, .03, .012), (0, 0, s*20)), 'Head_', lambda a, p, n: '2a1418', subdiv=1, ao_kind='head')
    commit(torus((0, .262, .345), .042, .008, (0, 0, 0), seg=32, rs=10), 'Head_', lambda a, p, n: mix('c8901e', 'ffd866', smoothstep(-.2, .8, n.y)), subdiv=1, ao_kind='head', name='ring')
    # Curly tuft between the horns.
    top = hood_y(bvh, 0, .04)
    for x, lean in [(-.045, -1), (-.015, -.3), (.015, .3), (.045, 1)]:
        commit(loft([(x, top-.03, .03), (x+lean*.012, top+.05, .03), (x+lean*.025, top+.085, .07), (x+lean*.02, top+.065, .1)],
                    lambda t: (.026*(1-t)+.006, .024*(1-t)+.006), n=14, radial=12), 'Head_', lambda a, p, n: '3a1218', subdiv=1, ao_kind='head', name='tuft')
    # Tail with a tuft at the end.
    remove('Spine_', lambda c: (c['n'] == 84 and c['center'].z < -.2) or near(c, (.15, .12, -.39), .015, 220))
    tail = loft([(0, .13, -.13), (.03, .125, -.25), (.08, .07, -.33), (.11, -.01, -.36), (.12, -.07, -.36)], lambda t: (.022-.008*t, .022-.008*t), n=18, radial=12, guide=(1, 0, 0))
    commit(tail, 'Spine_', lambda a, p, n: coat, subdiv=1, name='tail')
    commit(blob((.122, -.115, -.36), (.042, .065, .042), seg=24, rings=14, lump=lambda u: 1+.1*math.sin(7*math.atan2(u.x, u.z))*max(0, -u.y)), 'Spine_', lambda a, p, n: '2a1014', subdiv=1, name='tuft')

elif ID == 'cat':
    white, pink, inner = 'f7f4fc', 'ff71b5', 'ff92b6'
    # Headphones and their glow pads, old flat ears and the short whiskers go.
    remove('Head_', lambda c: any(near(c, (s*x, .091, z), .012) for s in (-1, 1) for x, z in ((.271, .036), (.323, .042), (.300, .043))))
    remove('Head_', lambda c: c['n'] == 24 and abs(abs(c['center'].x)-.146) < .01 and c['center'].z < -.1)
    remove('Head_l', lambda c: True)
    remove('Head_', lambda c: (c['n'] == 108 and abs(abs(c['center'].x)-.19) < .01) or (c['n'] == 4 and abs(abs(c['center'].x)-.222) < .01))
    remove('Head_', lambda c: c['n'] == 16 and abs(abs(c['center'].x)-.185) < .01 and c['center'].z > .14)
    bvh = surface_bvh()
    for s in (-1, 1):
        pointed_ear(bvh, s, .19, (.265, .6, -.02), .092, .046, white, inner)
        # Long whiskers sticking out of the cheeks.
        for k, (y0, y1) in enumerate([(.295, .335), (.275, .282), (.255, .228)]):
            commit(loft([(s*.15, y0, .185), (s*.27, (y0+y1)/2+.008, .17), (s*.4, y1, .13)], lambda t: (.0062*(1-.45*t), .0062*(1-.45*t)), n=12, radial=8, guide=(0, 1, 0)),
                   'Head_', lambda a, p, n: '6a5874', subdiv=1, ao_kind='head', name='whisker')
    # Long curvy tail, pink with a white tip.
    remove('Spine_', lambda c: near(c, (.079, .074, -.185), .015, 84) or near(c, (.147, .153, -.223), .015, 220))
    tail = loft([(0, .10, -.13), (.05, .07, -.25), (.14, .09, -.36), (.21, .21, -.42), (.21, .36, -.4), (.14, .44, -.34), (.085, .41, -.29)],
                lambda t: (.032, .032), n=34, radial=14, guide=(1, 0, 0))
    commit(tail, 'Spine_', lambda a, p, n: mix(pink, white, smoothstep(.84, .88, a['t'])), subdiv=1, name='tail')

import time; _t=time.time(); repair(); rebake(S['OLD']); print('BBOX rebake', round(time.time()-_t,1))
after = bbox()
print('BBOX before', tuple(round(x, 4) for x in before[0]), tuple(round(x, 3) for x in before[1]))
print('BBOX after ', tuple(round(x, 4) for x in after[0]), tuple(round(x, 3) for x in after[1]))
export(OUT)
