// Replace mesh geometry of the original fighter with the Blender-edited one, keeping
// nodes, animations and materials of the original untouched.
import {NodeIO} from '/tmp/gt/node_modules/@gltf-transform/core/dist/index.js';
import {ALL_EXTENSIONS} from '/tmp/gt/node_modules/@gltf-transform/extensions/dist/index.js';
const [orig, edited, out] = process.argv.slice(2);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const A = await io.read(orig), B = await io.read(edited);
const root = A.getRoot(), buf = root.listBuffers()[0];
const bNodes = new Map(B.getRoot().listNodes().map(n => [n.getName(), n]));
function copyAcc(acc, asVec3Float) {
  const n = acc.getCount(), size = acc.getElementSize();
  if (asVec3Float) {
    const arr = new Float32Array(n * 3), el = [];
    for (let i = 0; i < n; i++) { acc.getElement(i, el); arr.set([el[0], el[1], el[2]], i * 3); }
    return A.createAccessor().setType('VEC3').setArray(arr).setBuffer(buf);
  }
  const arr = acc.getArray().slice();
  return A.createAccessor().setType(acc.getType()).setArray(arr).setBuffer(buf);
}
for (const node of root.listNodes()) {
  const mesh = node.getMesh(); if (!mesh) continue;
  const b = bNodes.get(node.getName());
  if (!b || !b.getMesh()) { console.log('drop', node.getName()); mesh.dispose(); node.dispose(); continue; }
  const prims = b.getMesh().listPrimitives();
  if (prims.length !== 1) throw new Error('expected one primitive in ' + node.getName());
  const pb = prims[0], pa = mesh.listPrimitives()[0];
  const old = pa.listAttributes().concat([pa.getIndices()]);
  // Keep the original normals on untouched vertices (matched by position in the parent node's space).
  const toParent = (n, p) => { const t = n.getTranslation(), s = n.getScale(); return [p[0]*s[0]+t[0], p[1]*s[1]+t[1], p[2]*s[2]+t[2]]; };
  const key = p => p.map(v => Math.round(v*20000)).join(',');
  const origN = new Map(); const pos = pa.getAttribute('POSITION'), nor = pa.getAttribute('NORMAL'); const el = [], en = [];
  for (let i = 0; i < pos.getCount(); i++) { pos.getElement(i, el); nor.getElement(i, en); origN.set(key(toParent(node, el)), en.slice()); }
  const nb = copyAcc(pb.getAttribute('NORMAL')), pbPos = pb.getAttribute('POSITION'); let kept = 0;
  for (let i = 0; i < pbPos.getCount(); i++) { pbPos.getElement(i, el); const n0 = origN.get(key(toParent(b, el))); if (n0) { nb.setElement(i, n0); kept++; } }
  console.log(node.getName(), 'normals kept', kept, '/', pbPos.getCount());
  pa.setAttribute('POSITION', copyAcc(pb.getAttribute('POSITION')));
  pa.setAttribute('NORMAL', nb);
  pa.setAttribute('COLOR_0', copyAcc(pb.getAttribute('COLOR_0'), true));
  const idx = pb.getIndices().getArray();
  const maxI = idx.reduce((m, v) => Math.max(m, v), 0);
  const arr = maxI < 65536 ? Uint16Array.from(idx) : Uint32Array.from(idx);
  pa.setIndices(A.createAccessor().setType('SCALAR').setArray(arr).setBuffer(buf));
  for (const acc of old) if (acc && acc.listParents().length <= 1) acc.dispose();
  node.setTranslation(b.getTranslation()).setRotation(b.getRotation()).setScale(b.getScale());
}
await io.write(out, A);
console.log('ok', out);
