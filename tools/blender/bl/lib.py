# Helpers to add soft plush parts to the LAST ONE royale fighters inside Blender.
# All coordinates passed in are glTF node-local (x right, y up, z front), as in build-royale.py.
import bpy, bmesh, math
from mathutils import Vector, Matrix, Euler
from mathutils.bvhtree import BVHTree

def G(p): return Vector((p[0], -p[2], p[1]))          # glTF -> Blender
def B2G(v): return Vector((v[0], v[2], -v[1]))        # Blender -> glTF

def lin(h):
    if isinstance(h, (tuple, list)): return tuple(h)
    c = [int(h[i:i+2], 16)/255 for i in (0, 2, 4)]
    return tuple(x/12.92 if x <= .04045 else ((x+.055)/1.055)**2.4 for x in c)

def mix(a, b, f):
    a = lin(a); b = lin(b); f = max(0., min(1., f))
    return tuple(a[i]*(1-f)+b[i]*f for i in range(3))

def smoothstep(a, b, x):
    t = max(0., min(1., (x-a)/(b-a))); return t*t*(3-2*t)

S = {}  # state

def load(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=path)
    bpy.context.scene.frame_set(0)
    for o in bpy.data.objects:
        if o.animation_data:
            o.animation_data.action = None
            for t in o.animation_data.nla_tracks: t.mute = True
        o.rotation_quaternion = (1, 0, 0, 0)
    bpy.context.view_layer.update()

def ob(name): return bpy.data.objects[name]

def local_matrix(mesh_obj):
    # mesh-object vertex coords -> node-local Blender coords
    return mesh_obj.matrix_parent_inverse @ mesh_obj.matrix_basis

def components(mesh_obj):
    me = mesh_obj.data
    n = len(me.vertices)
    parent = list(range(n))
    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]; a = parent[a]
        return a
    for e in me.edges:
        a, b = find(e.vertices[0]), find(e.vertices[1])
        if a != b: parent[a] = b
    groups = {}
    for i in range(n): groups.setdefault(find(i), []).append(i)
    M = local_matrix(mesh_obj)
    out = []
    for g in groups.values():
        ps = [B2G(M @ me.vertices[i].co) for i in g]
        mn = Vector((min(p.x for p in ps), min(p.y for p in ps), min(p.z for p in ps)))
        mx = Vector((max(p.x for p in ps), max(p.y for p in ps), max(p.z for p in ps)))
        out.append(dict(verts=g, center=(mn+mx)/2, size=mx-mn, n=len(g), min=mn, max=mx))
    return out

def remove(mesh_name, pred):
    """Delete loose parts of a mesh whose component dict matches pred. Returns count."""
    o = ob(mesh_name)
    kill = set()
    k = 0
    for c in components(o):
        if pred(c):
            kill.update(c['verts']); k += 1
    if kill:
        M = local_matrix(o)
        S.setdefault('removed', {}).setdefault(mesh_name, []).extend(B2G(M @ o.data.vertices[i].co) for i in kill)
        bm = bmesh.new(); bm.from_mesh(o.data); bm.verts.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[bm.verts[i] for i in kill], context='VERTS')
        bm.to_mesh(o.data); bm.free(); o.data.update()
    return k

def near(c, center, tol=.012, n=None):
    if n is not None and c['n'] != n: return False
    return (c['center']-Vector(center)).length < tol

def recolor(mesh_name, fn, pred=None):
    """fn(rgb_linear, pos_gltf, comp) -> rgb_linear for every loop of matching components."""
    o = ob(mesh_name); me = o.data; M = local_matrix(o)
    col = me.color_attributes['Color']
    comps = components(o)
    owner = {}
    for c in comps:
        if pred is None or pred(c):
            for v in c['verts']: owner[v] = c
    for l in me.loops:
        c = owner.get(l.vertex_index)
        if c is None: continue
        p = B2G(M @ me.vertices[l.vertex_index].co)
        r = col.data[l.index].color
        nr = fn((r[0], r[1], r[2]), p, c)
        col.data[l.index].color = (nr[0], nr[1], nr[2], 1)

def transform_verts(mesh_name, fn, pred=None):
    o = ob(mesh_name); me = o.data; M = local_matrix(o); Mi = M.inverted()
    owner = None
    if pred:
        owner = set()
        for c in components(o):
            if pred(c): owner.update(c['verts'])
    for v in me.vertices:
        if owner is not None and v.index not in owner: continue
        p = B2G(M @ v.co)
        v.co = Mi @ G(fn(p))
    me.update()

def surface_bvh(mesh_name='Head_'):
    o = ob(mesh_name); me = o.data; M = local_matrix(o)
    big = max(components(o), key=lambda c: c['n'])
    keep = set(big['verts'])
    verts = [B2G(M @ v.co) for v in me.vertices]
    polys = [list(p.vertices) for p in me.polygons if p.vertices[0] in keep]
    return BVHTree.FromPolygons(verts, polys)

def hood_y(bvh, x, z):
    hit = bvh.ray_cast(Vector((x, 2., z)), Vector((0, -1, 0)))
    return hit[0].y if hit[0] else None

def hood_hit(bvh, origin, direction):
    d = Vector(direction).normalized(); o = Vector(origin) + d*2
    hit = bvh.ray_cast(o, -d)
    return (hit[0], hit[1]) if hit[0] else (None, None)

# ---------------------------------------------------------------- shapes

def catmull(pts, n):
    P = [Vector(p) for p in pts]
    if len(P) == 2: return [P[0].lerp(P[1], i/(n-1)) for i in range(n)]
    ext = [P[0]*2-P[1]] + P + [P[-1]*2-P[-2]]
    # arc-length-ish sampling: sample densely then resample
    dense = []
    for s in range(1, len(ext)-2):
        p0, p1, p2, p3 = ext[s-1], ext[s], ext[s+1], ext[s+2]
        for k in range(40):
            t = k/40
            dense.append(.5*((2*p1)+(-p0+p2)*t+(2*p0-5*p1+4*p2-p3)*t*t+(-p0+3*p1-3*p2+p3)*t*t*t))
    dense.append(P[-1])
    L = [0.]
    for i in range(1, len(dense)): L.append(L[-1]+(dense[i]-dense[i-1]).length)
    out = []; j = 0
    for i in range(n):
        target = L[-1]*i/(n-1)
        while j < len(L)-2 and L[j+1] < target: j += 1
        f = (target-L[j])/max(1e-9, L[j+1]-L[j])
        out.append(dense[j].lerp(dense[j+1], min(1, f)))
    return out

class Part:
    def __init__(self):
        self.v = []; self.f = []; self.attr = []   # attr: dict per vertex

    def add(self, other):
        off = len(self.v)
        self.v += other.v; self.attr += other.attr
        self.f += [[i+off for i in f] for f in other.f]
        return self

def loft(pts, prof, n=24, radial=16, guide=(0, 0, 1), sq=1., cap0=True, cap1=True, twist=0., lump=None, tag=0):
    """Tube along a smooth path. prof(t)->(w,d) half-sizes along U (side) and V. lump(t,a)->radius multiplier."""
    P = catmull(pts, n)
    T = []
    for i in range(n):
        d = P[min(i+1, n-1)]-P[max(i-1, 0)]; T.append(d.normalized())
    g = Vector(guide)
    U = g.cross(T[0])
    if U.length < 1e-6: U = Vector((1, 0, 0)).cross(T[0])
    U.normalize()
    Us = [U]
    for i in range(1, n):
        q = T[i-1].rotation_difference(T[i]); U = (q @ Us[-1]); U = (U - T[i]*U.dot(T[i])).normalized(); Us.append(U)
    part = Part()
    for i in range(n):
        t = i/(n-1); w, d = prof(t)
        V = T[i].cross(Us[i]).normalized()
        for k in range(radial):
            a = 2*math.pi*k/radial + twist*t
            c, s = math.cos(a), math.sin(a)
            cc = math.copysign(abs(c)**sq, c); ss = math.copysign(abs(s)**sq, s)
            m = lump(t, a) if lump else 1.
            part.v.append(P[i] + Us[i]*cc*w*m + V*ss*d*m)
            part.attr.append(dict(t=t, cu=c, cv=s, tag=tag))
    for i in range(n-1):
        for k in range(radial):
            a = i*radial+k; b = i*radial+(k+1) % radial
            part.f.append([a, b, b+radial, a+radial])
    if cap0:
        c0 = len(part.v); part.v.append(P[0]-T[0]*min(prof(0))*.3); part.attr.append(dict(t=0, cu=0, cv=0, tag=tag))
        for k in range(radial): part.f.append([c0, (k+1) % radial, k])
    if cap1:
        c1 = len(part.v); part.v.append(P[-1]+T[-1]*min(prof(1))*.3); part.attr.append(dict(t=1, cu=0, cv=0, tag=tag))
        base = (n-1)*radial
        for k in range(radial): part.f.append([c1, base+k, base+(k+1) % radial])
    return part

def blob(center, radii, rot=(0, 0, 0), seg=20, rings=12, lump=None, tag=0):
    """Ellipsoid; rot is XYZ euler in degrees in glTF axes. Attributes cu,cv,cw = unit-sphere coords."""
    part = Part()
    R = Euler([math.radians(a) for a in rot], 'XYZ').to_matrix()
    C = Vector(center)
    top = len(part.v)
    for j in range(rings+1):
        th = math.pi*j/rings
        for k in range(seg if 0 < j < rings else 1):
            ph = 2*math.pi*k/seg
            u = Vector((math.sin(th)*math.cos(ph), math.cos(th), math.sin(th)*math.sin(ph)))
            m = lump(u) if lump else 1.
            p = Vector((u.x*radii[0], u.y*radii[1], u.z*radii[2]))*m
            part.v.append(C + R @ p)
            part.attr.append(dict(t=j/rings, cu=u.x, cv=u.y, cw=u.z, tag=tag))
    # faces
    def idx(j, k):
        if j == 0: return 0
        if j == rings: return 1+(rings-1)*seg
        return 1+(j-1)*seg+(k % seg)
    for k in range(seg):
        part.f.append([idx(0, 0), idx(1, k+1), idx(1, k)])
        part.f.append([idx(rings, 0), idx(rings-1, k), idx(rings-1, k+1)])
    for j in range(1, rings-1):
        for k in range(seg):
            part.f.append([idx(j, k), idx(j, k+1), idx(j+1, k+1), idx(j+1, k)])
    return part

def torus(center, R, r, axis_rot=(0, 0, 0), seg=28, rs=10, tag=0):
    part = Part(); M = Euler([math.radians(a) for a in axis_rot], 'XYZ').to_matrix(); C = Vector(center)
    for i in range(seg):
        a = 2*math.pi*i/seg
        for k in range(rs):
            b = 2*math.pi*k/rs
            p = Vector(((R+r*math.cos(b))*math.cos(a), (R+r*math.cos(b))*math.sin(a), r*math.sin(b)))
            part.v.append(C + M @ p); part.attr.append(dict(t=i/seg, cu=math.cos(b), cv=math.sin(b), tag=tag))
    for i in range(seg):
        for k in range(rs):
            a = i*rs+k; b = i*rs+(k+1) % rs; c = ((i+1) % seg)*rs+k; d = ((i+1) % seg)*rs+(k+1) % rs
            part.f.append([a, c, d, b])
    return part

# ---------------------------------------------------------------- commit

AO_RULES = {}

def commit(part, target, color, subdiv=1, ao_kind=None, name='part'):
    """Turn a Part into geometry joined into mesh object `target` (same node). color(attr, pos_gltf, normal_gltf)->hex|rgb."""
    tgt = ob(target)
    if 'OLD' not in S: S['OLD'] = world_tris()
    me = bpy.data.meshes.new(name)
    me.from_pydata([G(p) for p in part.v], [], part.f)
    me.validate(); me.update()
    me.materials.append(tgt.data.materials[0])
    import bmesh as _bm
    _b = _bm.new(); _b.from_mesh(me); _bm.ops.recalc_face_normals(_b, faces=_b.faces); _b.to_mesh(me); _b.free()
    keys = set(); [keys.update(a.keys()) for a in part.attr]
    for key in keys:
        at = me.attributes.new('x_'+key, 'FLOAT', 'POINT')
        at.data.foreach_set('value', [float(a.get(key, 0)) for a in part.attr])
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    o.parent = tgt.parent; o.matrix_parent_inverse = Matrix.Identity(4); o.matrix_basis = Matrix.Identity(4)
    if subdiv:
        mod = o.modifiers.new('sub', 'SUBSURF'); mod.levels = subdiv; mod.render_levels = subdiv
        dg = bpy.context.evaluated_depsgraph_get()
        me2 = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
        o.modifiers.clear(); o.data = me2; me = me2
    for p in me.polygons: p.use_smooth = True
    me.update()
    col = me.color_attributes.new('Color', 'BYTE_COLOR', 'CORNER')
    attrs = {k: [0.]*len(me.vertices) for k in keys}
    for k in keys:
        me.attributes['x_'+k].data.foreach_get('value', attrs[k])
    for l in me.loops:
        vi = l.vertex_index; v = me.vertices[vi]
        a = {k: attrs[k][vi] for k in keys}
        p = B2G(v.co); nrm = B2G(v.normal)
        rgb = lin(color(a, p, nrm))
        ao = .78+.22*nrm.y
        if ao_kind == 'head': ao *= .80+.2*max(0, min(1, (p.y+.1)/.3))
        if ao_kind == 'none': ao = 1
        col.data[l.index].color = (rgb[0]*ao, rgb[1]*ao, rgb[2]*ao, 1)
    for k in keys: me.attributes.remove(me.attributes['x_'+k])
    nw = me.attributes.new('x_new', 'FLOAT', 'POINT'); nw.data.foreach_set('value', [1.]*len(me.vertices))
    # join into target
    for x in bpy.context.view_layer.objects: x.select_set(False)
    o.select_set(True); tgt.select_set(True)
    bpy.context.view_layer.objects.active = tgt
    with bpy.context.temp_override(active_object=tgt, object=tgt, selected_objects=[o, tgt], selected_editable_objects=[o, tgt]):
        bpy.ops.object.join()
    tgt.data.color_attributes.active_color = tgt.data.color_attributes['Color']

def export(path):
    for o in bpy.data.objects:
        if o.type == 'MESH':
            for c in components(o):
                if c['n'] <= 4: print('TINY', o.name, c['n'], tuple(round(x, 3) for x in c['center']))
    for o in bpy.data.objects:
        if o.type == 'MESH' and len(o.data.vertices) == 0:
            bpy.data.objects.remove(o)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_animations=False,
        export_vertex_color='ACTIVE', export_active_vertex_color_when_no_material=True,
        export_normals=True, export_texcoords=False, export_extras=False, export_yup=True, export_apply=True)

def bbox():
    mn = Vector((9, 9, 9)); mx = Vector((-9, -9, -9))
    bpy.context.view_layer.update()
    for o in bpy.data.objects:
        if o.type != 'MESH': continue
        for v in o.data.vertices:
            p = B2G(o.matrix_world @ v.co)
            mn = Vector(map(min, mn, p)); mx = Vector(map(max, mx, p))
    return mn, mx

# ---------------------------------------------------------------- ambient occlusion (same idea as bake() in build-royale.py)
def world_tris(skip_light=True):
    bpy.context.view_layer.update()
    verts = []; polys = []
    for o in bpy.data.objects:
        if o.type != 'MESH' or (skip_light and o.name.endswith('_l')): continue
        M = o.matrix_world; off = len(verts)
        verts += [M @ v.co for v in o.data.vertices]
        polys += [[i+off for i in p.vertices] for p in o.data.polygons]
    return BVHTree.FromPolygons(verts, polys)

_DIRS = []
for k in range(40):
    y = (k+.5)/20-1; r = math.sqrt(max(0, 1-y*y))
    _DIRS.append(Vector((r*math.cos(2.39996*k), -r*math.sin(2.39996*k), y)))  # blender axes (z up)

def _shade(bvh, p, n):
    occ = 0.; wsum = 0.
    o = p + n*.012
    for d in _DIRS:
        al = n.dot(d)
        if al <= 0: continue
        wsum += al
        hit = bvh.ray_cast(o, d, 2.)
        if hit[0] is not None:
            occ += al*max(.15, min(1., 1.22-1.9*hit[3]))
    return 1-.85*max(0., min(1., occ/max(1., wsum)))

def rebake(old_bvh):
    """New parts get occlusion from everything; existing vertices get new/old occlusion ratio."""
    new_bvh = world_tris()
    for o in bpy.data.objects:
        if o.type != 'MESH' or o.name.endswith('_l'): continue
        me = o.data; M = o.matrix_world; N = M.to_3x3()
        isnew = [0.]*len(me.vertices)
        if 'x_new' in me.attributes:
            me.attributes['x_new'].data.foreach_get('value', isnew)
        factor = [1.]*len(me.vertices)
        for v in me.vertices:
            p = M @ v.co; n = (N @ v.normal).normalized()
            s_new = _shade(new_bvh, p, n)
            if isnew[v.index] > .5:
                factor[v.index] = s_new
            else:
                s_old = _shade(old_bvh, p, n)
                if abs(s_new-s_old) < 1e-4: continue
                factor[v.index] = max(.35, min(1.1, s_new/max(.1, s_old)))
        col = me.color_attributes['Color']
        for l in me.loops:
            f = factor[l.vertex_index]
            if f == 1.: continue
            c = col.data[l.index].color
            col.data[l.index].color = (min(1, c[0]*f), min(1, c[1]*f), min(1, c[2]*f), 1)
        if 'x_new' in me.attributes: me.attributes.remove(me.attributes['x_new'])

def slab(outline, y0, y1, cx=0., tag=0):
    """Flat plate from an (x,z) outline (counter-clockwise seen from above), bottom y0, top y1."""
    part = Part(); n = len(outline)
    for y in (y0, y1):
        for x, z in outline:
            part.v.append(Vector((cx+x, y, z))); part.attr.append(dict(t=(y-y0)/(y1-y0), cu=x, cv=z, tag=tag))
    part.f.append(list(range(n))[::-1] if True else None)
    part.f.append([n+i for i in range(n)])
    for i in range(n):
        j = (i+1) % n
        part.f.append([i, j, n+j, n+i])
    return part

def repair(radius=.075, inner=.02, iters=250):
    """Fill the baked shadow left where parts were removed: diffuse colours in from the surrounding fabric."""
    import numpy as np
    from mathutils.kdtree import KDTree
    for name, pts in S.get('removed', {}).items():
        if name not in bpy.data.objects: continue
        o = ob(name); me = o.data; M = local_matrix(o)
        kd = KDTree(len(pts))
        for i, p in enumerate(pts): kd.insert(p, i)
        kd.balance()
        nv = len(me.vertices)
        dist = np.array([kd.find(B2G(M @ v.co))[2] for v in me.vertices])
        zone = dist < radius
        for comp in components(o):
            idx = np.array(comp['verts'])
            if comp['n'] < 200 or zone[idx].all(): zone[idx] = False
        if not zone.any(): continue
        col = me.color_attributes['Color']
        loopv = np.zeros(len(me.loops), dtype=int); me.loops.foreach_get('vertex_index', loopv)
        lc = np.zeros(len(me.loops)*4); col.data.foreach_get('color', lc); lc = lc.reshape(-1, 4)
        vc = np.zeros((nv, 3)); cnt = np.zeros(nv)
        np.add.at(vc, loopv, lc[:, :3]); np.add.at(cnt, loopv, 1); vc /= np.maximum(cnt, 1)[:, None]
        ev = np.zeros(len(me.edges)*2, dtype=int); me.edges.foreach_get('vertices', ev); ev = ev.reshape(-1, 2)
        deg = np.zeros(nv); np.add.at(deg, ev[:, 0], 1); np.add.at(deg, ev[:, 1], 1)
        c = vc.copy()
        for _ in range(iters):
            acc = np.zeros_like(c)
            np.add.at(acc, ev[:, 0], c[ev[:, 1]]); np.add.at(acc, ev[:, 1], c[ev[:, 0]])
            avg = acc/np.maximum(deg, 1)[:, None]
            c[zone] = avg[zone]
        w = np.clip((radius-dist)/(radius-inner), 0, 1); w = w*w*(3-2*w)
        newv = vc*(1-w[:, None])+c*w[:, None]
        f = np.where(vc.sum(1) > 1e-6, 1, 0)
        lc[:, :3] = np.where(zone[loopv][:, None], newv[loopv], lc[:, :3])
        col.data.foreach_set('color', lc.ravel())
