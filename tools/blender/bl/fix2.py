# Second Blender pass (menu close-up fixes). Works on the CURRENT fighters:
#   python3 fix2.py -- <id> <in_raw.glb> <out_geometry.glb>
# in_raw is public/assets/models/royale-raw/<id>.glb as it was before this pass (tools/run2.sh keeps a copy).
# Same conventions as animals.py: glTF node-local coords (x right, y up, z front), parts joined into the
# existing mesh objects, AO re-baked, geometry exported and merged back by tools/merge.mjs.
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib
from lib import *
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

args = sys.argv[sys.argv.index('--')+1:]
ID, SRC, OUT = args[0], args[1], args[2]
load(SRC)
before = bbox()
S['OLD'] = world_tris()

# ------------------------------------------------------------------ helpers
def comp_bvh(mesh_name, pred):
    o = ob(mesh_name); me = o.data; M = local_matrix(o)
    keep = set()
    for c in components(o):
        if pred(c): keep.update(c['verts'])
    verts = [B2G(M @ v.co) for v in me.vertices]
    polys = [list(p.vertices) for p in me.polygons if p.vertices[0] in keep]
    return BVHTree.FromPolygons(verts, polys) if polys else None

def ray_z(bvh, x, y, z0=2.):
    """Front-most surface z at (x, y), looking along -z."""
    hit = bvh.ray_cast(Vector((x, y, z0)), Vector((0, 0, -1)))
    return hit[0].z if hit[0] else None

def frame(normal, up=(0, 1, 0)):
    """Rotation whose local +z is `normal` and local +y leans to `up`."""
    z = Vector(normal).normalized(); u = Vector(up)
    x = u.cross(z)
    if x.length < 1e-6: x = Vector((1, 0, 0))
    x.normalize(); y = z.cross(x).normalized()
    return Matrix((x, y, z)).transposed()

def place(part, center, R):
    """Move a Part built around the origin by rotation R and translation center."""
    C = Vector(center)
    part.v = [C + R @ Vector(p) for p in part.v]
    return part

def oblob(center, radii, normal, up=(0, 1, 0), seg=24, rings=14, lump=None, tag=0):
    """Ellipsoid whose local z axis (radius radii[2]) points along `normal`."""
    p = blob((0, 0, 0), radii, (0, 0, 0), seg=seg, rings=rings, lump=lump, tag=tag)
    return place(p, center, frame(normal, up))

class Ellipsoid:
    def __init__(self, center, radii, normal, up=(0, 1, 0)):
        self.c = Vector(center); self.r = Vector(radii); self.R = frame(normal, up); self.Ri = self.R.transposed()
    def surface(self, direction):
        """Point and outward normal where a ray from the centre along `direction` leaves the ellipsoid."""
        u = self.Ri @ Vector(direction).normalized()
        t = 1/math.sqrt((u.x/self.r.x)**2+(u.y/self.r.y)**2+(u.z/self.r.z)**2)
        q = u*t
        n = Vector((q.x/self.r.x**2, q.y/self.r.y**2, q.z/self.r.z**2)).normalized()
        return self.c + self.R @ q, (self.R @ n).normalized()

def mark_new(mesh_name, pred):
    """Flag existing vertices so rebake() gives them full fresh occlusion (like newly added parts)."""
    o = ob(mesh_name); me = o.data
    if 'x_new' not in me.attributes:
        at = me.attributes.new('x_new', 'FLOAT', 'POINT'); at.data.foreach_set('value', [0.]*len(me.vertices))
    at = me.attributes['x_new']; vals = [0.]*len(me.vertices); at.data.foreach_get('value', vals)
    for c in components(o):
        if pred(c):
            for v in c['verts']: vals[v] = 1.
    at.data.foreach_set('value', vals)

def cone_tooth(root, tip, r0, tag=0):
    """Soft rounded cone (plush tooth) from root to tip."""
    root = Vector(root); tip = Vector(tip)
    mid = root.lerp(tip, .5)
    # fat round base, soft blunt tip (the end cap of the loft gets rounded by the subdivision)
    return loft([tuple(root), tuple(mid), tuple(tip)], lambda t: (max(.0042, r0*(1-t**1.3)**.9), max(.0042, r0*.8*(1-t**1.3)**.9)),
                n=10, radial=14, guide=(1, 0, 0), tag=tag)

def jaw_teeth(jaw_center, color, count=6, span=56, length=.036, r0=.019):
    """Replace the old floating teeth with a row of rounded teeth rooted in the underside lip of the upper jaw."""
    jc = Vector(jaw_center)
    remove('Head_', lambda c: c['n'] == 72 and abs(c['center'].y-.224) < .01 and c['center'].z > .23)
    jaw = comp_bvh('Head_', lambda c: c['n'] >= 500 and near(c, jc, .012))
    face = comp_bvh('Head_', lambda c: c['n'] >= 400 and c['center'].z > .12 and c['center'].z < .23 and abs(c['center'].y-.08) < .04)
    rows = []
    for k in range(count):
        a = math.radians(-span+2*span*k/(count-1))
        x = .185*.84*math.sin(a)
        # front-most z where an upward ray still meets the jaw's underside
        best = None
        for i in range(60):
            z = jc.z+.09-i*.0025
            h = jaw.ray_cast(Vector((x, .1, z)), Vector((0, 1, 0)))
            if h[0] is not None and h[0].y < jc.y:
                best = (z, h[0].y); break
        if best is None: continue
        z, y = best
        z -= .005                             # just behind the lip edge
        root = Vector((x, y+.008, z))
        tip = Vector((x*1.02, y-length, z+.01))
        if face:                              # never sink into the face / hood rim below
            fz = ray_z(face, tip.x, tip.y)
            if fz is not None and tip.z < fz+.007: tip.z = fz+.007
        rows.append((root, tip)); print('fix2 tooth', tuple(round(v, 3) for v in root), tuple(round(v, 3) for v in tip))
    for root, tip in rows:
        commit(cone_tooth(root, tip, r0), 'Head_', lambda a, p, n: mix(color, 'fffaf0', smoothstep(.2, .9, n.z)*.5), subdiv=1, ao_kind='head', name='tooth')
    return rows

def sample_color(mesh_name, pos, radius=.04, pred=None):
    """Average linear vertex colour of a mesh around pos (glTF node coords)."""
    o = ob(mesh_name); me = o.data; M = local_matrix(o); col = me.color_attributes['Color']
    keep = None
    if pred:
        keep = set()
        for c in components(o):
            if pred(c): keep.update(c['verts'])
    acc = Vector((0, 0, 0)); k = 0; P = Vector(pos)
    for l in me.loops:
        vi = l.vertex_index
        if keep is not None and vi not in keep: continue
        if (B2G(M @ me.vertices[vi].co)-P).length < radius:
            c = col.data[l.index].color; acc += Vector((c[0], c[1], c[2])); k += 1
    return tuple(acc/max(1, k))

def recolor_keep_ao(mesh_name, pred, fn):
    """Repaint components with fn(pos_gltf, normal_gltf)->hex while keeping their baked shading (ratio to the brightest vertex)."""
    o = ob(mesh_name); me = o.data; M = local_matrix(o); N = M.to_3x3(); col = me.color_attributes['Color']
    keep = set()
    for c in components(o):
        if pred(c): keep.update(c['verts'])
    lum = lambda c: .2126*c[0]+.7152*c[1]+.0722*c[2]
    base = max((lum(col.data[l.index].color) for l in me.loops if l.vertex_index in keep), default=1)
    for l in me.loops:
        vi = l.vertex_index
        if vi not in keep: continue
        f = min(1.15, lum(col.data[l.index].color)/max(1e-4, base))
        v = me.vertices[vi]
        rgb = lin(fn(B2G(M @ v.co), B2G((N @ v.normal).normalized())))
        col.data[l.index].color = (rgb[0]*f, rgb[1]*f, rgb[2]*f, 1)

def diamond(center, normal, w, h, up=(0, 1, 0), thick=.009):
    """Soft rounded rhombus plate lying on a surface (local z = normal)."""
    p = slab([(0, -h), (w*.5, -h*.47), (w, 0), (w*.5, h*.47), (0, h), (-w*.5, h*.47), (-w, 0), (-w*.5, -h*.47)], -thick*.5, thick*.5)
    p.v = [Vector((v.x, v.z, v.y)) for v in p.v]           # plate thickness along local z
    p.f = [f[::-1] for f in p.f]
    return place(p, center, frame(normal, up))

def report(tag):
    mn, mx = bbox()
    print('BBOX', tag, tuple(round(x, 4) for x in mn), tuple(round(x, 4) for x in mx))

# ------------------------------------------------------------------ fighters
if ID == 'pirate':
    # One clean face: the face was two overlapping skin ellipsoids whose lower outlines made a double chin.
    big = lambda c: c['n'] == 544 and near(c, (0, .054, .105), .03)
    small = lambda c: c['n'] == 544 and near(c, (0, .059, .128), .01)
    feat = lambda c: c['n'] <= 260 and c['center'].z > .2 and abs(c['center'].x) < .2 and -.03 < c['center'].y < .17
    old = comp_bvh('Head_', lambda c: big(c) or small(c))
    o = ob('Head_')
    skin = None
    col = o.data.color_attributes['Color']
    sm = next(c for c in components(o) if small(c)); svs = set(sm['verts'])
    best = -1
    for l in o.data.loops:
        if l.vertex_index in svs:
            c = col.data[l.index].color
            if c[0] > best: best = c[0]; skin = (c[0], c[1], c[2])
    remove('Head_', small)
    C = Vector((0, .054, .098)); ry = .194
    def reshape(p):
        d = p-C
        # pull the front forward to the old face plane, tuck the chin in and narrow the jaw a little
        z = d.z*(1.10 if d.z > 0 else 1.)
        low = smoothstep(0., 1., -d.y/ry)
        x = d.x*(1-.10*low)
        y = d.y*(1-.10*low)
        z = z*(1-.06*low) if z > 0 else z
        return C+Vector((x, y, z))
    transform_verts('Head_', reshape, pred=big)
    new = comp_bvh('Head_', big)
    # features ride along with the new face surface
    for c in components(ob('Head_')):
        if not feat(c): continue
        cx, cy = c['center'].x, c['center'].y
        z0, z1 = ray_z(old, cx, cy), ray_z(new, cx, cy)
        if z0 is None or z1 is None: continue
        dz = z1-z0
        transform_verts('Head_', lambda p, dz=dz: Vector((p.x, p.y, p.z+dz)), pred=lambda k, c=c: k['verts'][0] == c['verts'][0])
    # fresh skin colour on the face so no old buried occlusion shows through
    fv = set(next(c for c in components(o) if big(c))['verts'])
    M = local_matrix(o); col = o.data.color_attributes['Color']   # re-fetch: remove() rebuilt the mesh
    for l in o.data.loops:
        if l.vertex_index in fv:
            n = B2G((M.to_3x3() @ o.data.vertices[l.vertex_index].normal).normalized())
            f = .86+.14*max(0, n.y)
            col.data[l.index].color = (skin[0]*f, skin[1]*f, skin[2]*f, 1)
    mark_new('Head_', big)
    S['removed'] = {}   # the old inner face sat under the features: nothing to patch up

elif ID == 'dino':
    jaw_teeth((0, .291, .173), 'fbf1d6')

elif ID == 'dragon':
    jaw_teeth((0, .291, .173), 'fbf1d6')
    # Goggles (dark frame + orange glass) and the old dino eye balls behind them go.
    remove('Head_m', lambda c: True)
    remove('Head_g', lambda c: True)
    remove('Head_', lambda c: any(near(c, (s*x, y, z), .012) for s in (-1, 1) for x, y, z in ((.154, .348, .087), (.149, .354, .131), (.140, .365, .151))))
    # Horns step out and back a little so the new eyes have room in front of them.
    for s_ in (-1, 1):
        hp = lambda c, s_=s_: c['center'].x*s_ > 0 and (near(c, (s_*.167, .432, .06), .02, 144) or near(c, (s_*.15, .368, .06), .02, 220) or near(c, (s_*.13, .391, 0), .02, 84))
        transform_verts('Head_', lambda p, s_=s_: Vector((p.x+s_*.045, p.y-.026, p.z-.05)), pred=hp)
    bvh = surface_bvh()
    hood = sample_color('Head_', (.1, .36, .1), .05, pred=lambda c: c['n'] > 2000)
    hood = tuple(min(1, x*1.25) for x in hood)
    brow = tuple(x*.55 for x in hood)
    for s in (-1, 1):
        nrm = Vector((s*.3, .3, 1)).normalized()
        cen = Vector((s*.097, .402, .112))
        rad = (.058, .064, .056)
        # soft hood-coloured socket that roots the eye in the hood
        commit(blob((s*.1, .385, .055), (.078, .074, .07), (0, 0, 0), seg=28, rings=16), 'Head_', lambda a, p, n: hood, subdiv=1, ao_kind='head', name='socket')
        E = Ellipsoid(cen, rad, nrm)
        commit(oblob(cen, rad, nrm, seg=28, rings=16), 'Head_',
               lambda a, p, n: mix('d6d8e4', 'fdfdff', smoothstep(-.3, .6, a['cw'])), subdiv=1, ao_kind='head', name='sclera')
        look = Vector((-s*.1, -.05, 1)).normalized()
        ip, inr = E.surface(look)
        commit(oblob(ip-inr*.006, (.034, .04, .011), inr, seg=24, rings=12), 'Head_',
               lambda a, p, n: mix('d86a08', 'ffc23a', smoothstep(-.6, .6, a['cv'])), subdiv=1, ao_kind='head', name='iris')
        commit(oblob(ip+inr*.0015, (.023, .03, .009), inr, seg=20, rings=10), 'Head_', lambda a, p, n: '140e18', subdiv=1, ao_kind='head', name='pupil')
        g1, g1n = E.surface((look+Vector((s*.22, .42, 0))).normalized())
        commit(oblob(g1+g1n*.005, (.011, .0125, .006), g1n, seg=12, rings=8), 'Head_', lambda a, p, n: 'ffffff', subdiv=1, ao_kind='none', name='glint')
        g2, g2n = E.surface((look+Vector((-s*.18, -.36, 0))).normalized())
        commit(oblob(g2+g2n*.004, (.0055, .0065, .004), g2n, seg=10, rings=6), 'Head_', lambda a, p, n: 'ffffff', subdiv=1, ao_kind='none', name='glint2')
        # brow ridge: a soft arc over the eye, lower toward the middle for a brave look
        pts = []
        for k in range(7):
            t = k/6
            ang = math.radians(-75+150*t)
            d = Vector((s*math.sin(ang), math.cos(ang)+.15, .25))
            q, qn = E.surface(d)
            lift = .012 if s*math.sin(ang) > 0 else -.004*(-s*math.sin(ang))
            pts.append(tuple(q+qn*.007+Vector((0, lift, 0))))
        commit(loft(pts, lambda t: (.014*(.5+.5*math.sin(math.pi*t)), .012*(.5+.5*math.sin(math.pi*t))), n=16, radial=12, guide=(0, 0, 1)),
               'Head_', lambda a, p, n: mix(brow, hood, smoothstep(-.2, .8, n.y)*.6), subdiv=1, ao_kind='head', name='brow')

elif ID == 'wolf':
    # The pale banana-shaped tail becomes a fluffy grey wolf tail: tapered, gently curved up, light tip only at the end.
    remove('Spine_', lambda c: c['n'] > 1000 and c['center'].z < -.25)
    coat, dark, under, tip = '595d69', '43464f', '7c808a', 'dcdcdf'
    def prof(t):
        r = .04+.088*math.sin(math.pi*min(1, t*1.0))**.7*(1-.35*smoothstep(.6, 1., t))
        return (r*1.05, r)
    def fur(t, a):
        k = max(0., math.cos(7*a+13*t))**8*(.3+.7*math.sin(math.pi*min(1, t*1.1)))
        return 1+.24*k+.03*math.sin(5*a-9*t)
    path = [(0, .118, -.13), (.015, .108, -.24), (.05, .13, -.35), (.095, .2, -.44), (.13, .3, -.49), (.15, .39, -.49)]
    tail = loft(path, prof, n=30, radial=20, guide=(1, 0, 0), lump=fur)
    def tcol(a, p, n):
        c = mix(coat, dark, smoothstep(.1, .8, n.y)*.8*smoothstep(.0, .2, a['t']))
        c = mix(c, under, smoothstep(.1, -.7, n.y)*.6)
        return mix(c, tip, smoothstep(.83, .9, a['t']))
    commit(tail, 'Spine_', tcol, subdiv=1, name='tail')
    # a few longer fur tufts around the tip so it ends in a soft point, not a ball
    P = catmull(path, 30)
    for k in range(4):
        a = 2*math.pi*k/4+.4
        base = P[26]; end = P[-1]+(P[-1]-P[-4]).normalized()*.022
        d = Vector((math.cos(a), 0, math.sin(a)))*.014
        commit(loft([tuple(base+d*1.6), tuple(base.lerp(end, .6)+d*1.1), tuple(end+d*.3)], lambda t: (.03*(1-t)+.006, .026*(1-t)+.006), n=10, radial=12, guide=(0, 1, 0)),
               'Spine_', lambda a, p, n: tip, subdiv=1, name='tuft')

elif ID == 'duck':
    # Bill reads clearly orange (the rim light adds lilac on top): deeper, more saturated vertex colour.
    recolor('Head_', lambda rgb, p, c: (min(1, rgb[0]*1.05), rgb[1]*.62, rgb[2]*.2),
            pred=lambda c: c['n'] > 3000 and abs(c['center'].x) < .01 and c['center'].z > .24 and .22 < c['center'].y < .32)
    recolor('Head_', lambda rgb, p, c: (rgb[0]*.8, rgb[1]*.42, rgb[2]*.3),
            pred=lambda c: c['n'] > 200 and c['n'] < 400 and abs(abs(c['center'].x)-.035) < .006 and abs(c['center'].y-.336) < .01)
    # Webbed feet with real thickness, puffy rounded edges and toe ridges, rich orange.
    for leg, s in (('LegL_', -1), ('LegR_', 1)):
        footp = lambda c: abs(c['center'].y+.306) < .012 and c['center'].z > .1 and c['size'].x > .15
        low = min(c['min'].y for c in components(ob(leg)) if footp(c))
        remove(leg, footp)
        o = [(.055, .0), (.085, .12), (.12, .27), (.06, .23), (0, .30), (-.06, .23), (-.12, .27), (-.085, .12), (-.055, .0), (0, -.035)]
        o = [(x*1.12, z*1.06+.01) for x, z in o]
        commit(slab(o, -.3217, -.262, cx=s*.034), leg,
               lambda a, p, n: mix(mix('d05200', 'f26c00', smoothstep(-.9, .1, n.y)), 'ff8a14', smoothstep(.3, .95, n.y)), subdiv=2, name='foot')
        newp = lambda c: abs(c['center'].y+.29) < .02 and c['center'].z > .1 and c['size'].x > .15
        dy = low-min(c['min'].y for c in components(ob(leg)) if newp(c))
        transform_verts(leg, lambda p: Vector((p.x, p.y+dy, p.z)), pred=newp)
        fb = comp_bvh(leg, newp)
        for tx, tz in ((.12, .27), (0, .30), (-.12, .27)):
            pts = []
            for k in range(6):
                f = .08+.8*k/5
                x, z = s*.034+tx*1.12*f, .02+(tz*1.06)*f
                h = fb.ray_cast(Vector((x, .2, z)), Vector((0, -1, 0)))
                if h[0] is not None: pts.append((x, h[0].y-.002, z))
            if len(pts) >= 3:
                commit(loft(pts, lambda t: (.0105*(1-.5*t), .0085*(1-.5*t)), n=12, radial=10, guide=(0, 1, 0)), leg, lambda a, p, n: 'e05e00', subdiv=1, name='toe')

elif ID == 'snake':
    # The cream oval with two dots on the back of the hood read as a pig snout: brown diamonds continue the back pattern instead.
    remove('Head_', lambda c: near(c, (0, .2, -.26), .012, 220) or any(near(c, (s*.045, .2, -.275), .012, 84) for s in (-1, 1)))
    # The flat cobra-hood plate cups forward a little at its sides and top, like a real hood.
    hoodp = lambda c: (c['n'] == 544 and (near(c, (0, .08, -.12), .015) or near(c, (0, .08, -.10), .015))) or \
                      (c['n'] == 84 and abs(c['center'].z+.075) < .01 and abs(c['center'].x) > .3)
    transform_verts('Head_', lambda p: Vector((p.x, p.y, p.z+.9*max(0, abs(p.x)-.2)**2+.6*max(0, p.y-.24)**2)), pred=hoodp)
    bvh = surface_bvh()
    pat = '5e3212'
    c0 = Vector((0, .127, -.016))
    for k, (ang, w, h) in enumerate([(60, .056, .08), (31, .064, .09), (2, .058, .084)]):
        th = math.radians(ang)
        d = Vector((0, math.sin(th), -math.cos(th)))
        hp, hn = hood_hit(bvh, c0, d)
        if hp is None: continue
        commit(diamond(hp+hn*.002, hn, w, h, up=(0, 1, 0)), 'Head_', lambda a, p, n: pat, subdiv=1, ao_kind='head', name='diamond')

elif ID == 'badger':
    # The thin dark snout looked like a pipe stuck on the hood: a plumper muzzle with the badger face pattern
    # (white centre stripe, black eye bands, light cheeks), shiny eyes and a round nose.
    remove('Head_', lambda c: c['n'] > 1000 and near(c, (0, .31, .235), .015))
    remove('Head_', lambda c: c['n'] < 400 and near(c, (0, .288, .372), .015))
    remove('Head_', lambda c: c['n'] < 120 and any(near(c, (s*.1, .323, .185), .012) for s in (-1, 1)))
    white, dark, cheek = 'f2f2f0', '1d1d22', 'c9c9cc'
    def face(p, n):
        ax = abs(p.x)
        c = mix(white, dark, smoothstep(.03, .045, ax))
        return mix(c, cheek, smoothstep(.1, .13, ax))
    sn = loft([(0, .302, .10), (0, .3, .2), (0, .29, .28), (0, .278, .322)],
              lambda t: (.145*(1-.62*t**1.3)+.014, .064*(1-.45*t)+.012), n=18, radial=20, guide=(0, 1, 0), sq=.85)
    def scol(a, p, n):
        cu, cv = a['cu'], a['cv']
        top = smoothstep(.1, .45, cv)
        c = mix(cheek, white, smoothstep(.5, .34, abs(cu))*top)          # wide white stripe along the top, light grey cheeks
        band = smoothstep(.5, .62, abs(cu))*(1-smoothstep(.82, .95, abs(cu)))*smoothstep(-.1, .25, cv)
        c = mix(c, dark, band*smoothstep(.05, .3, a['t']))                 # black eye bands along the sides
        return c
    commit(sn, 'Head_', scol, subdiv=1, ao_kind='head', name='snout')
    commit(blob((0, .286, .334), (.044, .033, .03), seg=24, rings=12), 'Head_',
           lambda a, p, n: mix('0e0e12', '5a5a66', smoothstep(.5, .95, n.y)*.6), subdiv=1, ao_kind='head', name='nose')
    sb = comp_bvh('Head_', lambda c: c['n'] > 1000 and near(c, (0, .3, .23), .03) and c['size'].x < .3)
    for s in (-1, 1):
        o_ = Vector((s*.25, .33, .2)); d = Vector((-s, -.1, 0)).normalized()
        h = sb.ray_cast(o_, d) if sb else (None,)
        if h[0] is None: continue
        ep, en = h[0], h[1].normalized()
        if en.dot(d) > 0: en = -en
        commit(oblob(ep+en*.004, (.017, .02, .012), en, seg=20, rings=10), 'Head_', lambda a, p, n: '0c0c10', subdiv=1, ao_kind='head', name='eye')
        g = ep+en*.016+Vector((0, .007, .004))
        commit(oblob(g, (.005, .006, .003), en, seg=10, rings=6), 'Head_', lambda a, p, n: 'ffffff', subdiv=1, ao_kind='none', name='glint')

else:
    raise SystemExit('fix2.py: nothing to do for ' + ID)

import time; _t = time.time(); repair(); rebake(S['OLD']); print('BBOX rebake', round(time.time()-_t, 1))
after = bbox()
print('BBOX before', tuple(round(x, 4) for x in before[0]), tuple(round(x, 4) for x in before[1]))
print('BBOX after ', tuple(round(x, 4) for x in after[0]), tuple(round(x, 4) for x in after[1]))
export(OUT)
