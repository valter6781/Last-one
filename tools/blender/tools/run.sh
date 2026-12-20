#!/bin/bash
# build one animal: blender edit -> merge into original -> plain glb in /tmp/sil/out/<id>.glb + packed copy in /tmp/sil/stage
set -e
id=$1
cd /tmp
python3 /tmp/sil/bl/animals.py -- $id /tmp/sil/out/${id}_bl.glb 2>&1 | grep -E "BBOX|Error|error|Traceback|line [0-9]" | grep -v "Draco\|MeshOptimizer" || true
node /tmp/sil/tools/merge.mjs /tmp/sil/orig-raw/$id.glb /tmp/sil/out/${id}_bl.glb /tmp/sil/out/$id.glb
mkdir -p /tmp/sil/stage/royale && cd /tmp/sil/stage/royale && rm -f $id.glb $id.glb.bin && cp /tmp/sil/out/$id.glb $id.glb
/tmp/gt/node_modules/.bin/gltf-transform meshopt $id.glb $id.glb.tmp >/dev/null && mv $id.glb.tmp $id.glb
ls -la /tmp/sil/stage/royale/$id.glb*
