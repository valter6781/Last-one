import bpy,sys
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath='/home/claude/last-one/public/assets/models/royale-raw/wolf.glb')
for o in bpy.data.objects:
    print(o.name, o.type, o.parent.name if o.parent else None, tuple(round(v,3) for v in o.location), o.rotation_mode, o.animation_data.action.name if o.animation_data and o.animation_data.action else None, o.data.name if o.data else None)
    if o.type=='MESH': print('  ', len(o.data.vertices), [a.name for a in o.data.color_attributes], [m.name for m in o.data.materials], [(a.name,a.domain,a.data_type) for a in o.data.attributes])
print([a.name for a in bpy.data.actions])
for a in bpy.data.actions[:2]:
    print(a.name, a.frame_range, getattr(a,'slots',None) and [s.name_display for s in a.slots])
print([(t.name, [s.name for s in t.strips]) for o in bpy.data.objects if o.animation_data for t in o.animation_data.nla_tracks][:20])
print(bpy.context.scene.render.fps)
