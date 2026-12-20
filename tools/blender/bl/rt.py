import bpy,sys
src,dst=sys.argv[-2:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', export_animations=True, export_animation_mode='ACTIONS',
  export_force_sampling=False, export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_active_vertex_color_when_no_material=True,
  export_normals=True, export_texcoords=False, export_extras=False, export_yup=True, export_apply=True, export_optimize_animation_size=False, export_reset_pose_bones=True, export_def_bones=False, export_frame_range=False, export_anim_slide_to_zero=False)
