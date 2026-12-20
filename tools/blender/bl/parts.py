import bpy,bmesh,sys
from mathutils import Vector
ids=sys.argv[sys.argv.index('--')+1:]
for id in ids:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=f'/home/claude/last-one/public/assets/models/royale-raw/{id}.glb')
    print('#####',id)
    for o in bpy.data.objects:
        if o.type!='MESH': continue
        bm=bmesh.new(); bm.from_mesh(o.data); bm.verts.ensure_lookup_table()
        # components
        seen=set(); comps=[]
        for v in bm.verts:
            if v.index in seen: continue
            stack=[v]; comp=[]; seen.add(v.index)
            while stack:
                a=stack.pop(); comp.append(a)
                for e in a.link_edges:
                    b=e.other_vert(a)
                    if b.index not in seen: seen.add(b.index); stack.append(b)
            comps.append(comp)
        # parent-space coords in glTF convention
        M=o.matrix_parent_inverse@o.matrix_basis if False else o.matrix_local
        col=o.data.color_attributes[0]
        out=[]
        for c in comps:
            ps=[M@a.co for a in c]
            mn=Vector((min(p.x for p in ps),min(p.y for p in ps),min(p.z for p in ps)));mx=Vector((max(p.x for p in ps),max(p.y for p in ps),max(p.z for p in ps)))
            ctr=(mn+mx)/2; sz=mx-mn
            # colour of first loop of a vertex
            lp=c[0].link_loops[0].index if c[0].link_loops else None
            cc=tuple(round(x,2) for x in col.data[lp].color_srgb[:3]) if lp is not None else None
            out.append((len(c),(round(ctr.x,3),round(-ctr.y,3)*-1,round(ctr.z,3)),(round(sz.x,3),round(sz.y,3),round(sz.z,3)),cc))
        print(o.name,len(comps))
        for r in out:
            # print as glTF coords: x, z(up)->y, -y -> z
            n,(x,y,z),(sx,sy,sz),cc=r
            print('   n=%d c=(%.3f,%.3f,%.3f) s=(%.3f,%.3f,%.3f) col=%s'%(n,x,z,-y,sx,sz,sy,cc))
