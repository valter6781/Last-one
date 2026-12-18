#!/bin/bash
# Compress the character models (meshopt + quantization): ~5x smaller, same shapes and animations.
# Run after build-royale.py. Needs: npm i -g @gltf-transform/cli (or set GT to its path).
GT=${GT:-gltf-transform}
for f in public/assets/models/royale/*.glb; do
  if grep -q "EXT_meshopt_compression" "$f"; then continue; fi
  $GT meshopt "$f" "$f.tmp" >/dev/null && mv "$f.tmp" "$f" && echo "packed $f"
done
