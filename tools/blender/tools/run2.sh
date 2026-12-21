#!/bin/bash
# Second pass (menu close-up fixes): build one fighter from the CURRENT game files.
#   tools/run2.sh <id>      (run from anywhere; repo at $REPO, default /home/claude/last-one)
# 1. keeps a pristine copy of royale-raw/<id>.glb in $WORK/src (first run only)
# 2. Blender edit (bl/fix2.py) -> geometry-only glb
# 3. merge.mjs puts the geometry back into the original file (nodes, animations, materials kept)
# 4. meshopt pack like pack-models.sh -> public/assets/models/royale/<id>.glb + .glb.bin
set -e -o pipefail
id=$1
REPO=${REPO:-/home/claude/last-one}
WORK=${WORK:-/tmp/fx}
HERE=$(cd "$(dirname "$0")/.." && pwd)
mkdir -p $WORK/src $WORK/out
[ -f $WORK/src/$id.glb ] || cp $REPO/public/assets/models/royale-raw/$id.glb $WORK/src/$id.glb
cd /tmp
python3 $HERE/bl/fix2.py -- $id $WORK/src/$id.glb $WORK/out/${id}_bl.glb 2>&1 | grep -E "BBOX|TINY|Error|error|Traceback|line [0-9]|fix2" | grep -v "Draco\|MeshOptimizer" || true
node $HERE/tools/merge.mjs $WORK/src/$id.glb $WORK/out/${id}_bl.glb $WORK/out/$id.glb | grep -v "normals kept" || true
mkdir -p $WORK/pack && cd $WORK/pack && rm -f $id.glb $id.glb.bin $id.glb.tmp
cp $WORK/out/$id.glb $id.glb
/tmp/gt/node_modules/.bin/gltf-transform meshopt $id.glb $id.glb.tmp >/dev/null && mv $id.glb.tmp $id.glb
cp $id.glb $id.glb.bin $REPO/public/assets/models/royale/
ls -la $REPO/public/assets/models/royale/$id.glb*
