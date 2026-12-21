// Compare node tree + animations of a rebuilt fighter against its pre-edit copy:
//   node animcheck.mjs <before.glb> <after.glb>
// Prints node names (with parents), animation names, channel targets and whether the keyframe data is identical,
// and which mesh nodes hang under each animated joint.
import {NodeIO} from '/tmp/gt/node_modules/@gltf-transform/core/dist/index.js';
import {ALL_EXTENSIONS} from '/tmp/gt/node_modules/@gltf-transform/extensions/dist/index.js';
import {MeshoptDecoder} from '/tmp/gt/node_modules/meshoptimizer/index.js';
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder': MeshoptDecoder});
const [a, b] = await Promise.all(process.argv.slice(2).map(f => io.read(f)));
const tree = d => d.getRoot().listNodes().map(n => n.getName() + '<' + (n.getParentNode()?.getName() ?? '-')).sort().join(' ');
const anims = d => d.getRoot().listAnimations().map(an => an.getName() + ':' + an.listChannels().map(c => {
  const s = c.getSampler(); const i = s.getInput().getArray(), o = s.getOutput().getArray();
  return c.getTargetNode().getName() + '.' + c.getTargetPath() + '#' + i.length + '/' + Array.from(o).slice(0, 6).map(v => v.toFixed(3)).join(',') + '/' + Array.from(o).reduce((x, y) => x + y, 0).toFixed(3);
}).join(';')).join('\n');
const joints = d => d.getRoot().listNodes().filter(n => ['Spine', 'Head', 'ArmL', 'ArmR', 'LegL', 'LegR'].includes(n.getName()))
  .map(n => n.getName() + '[' + n.listChildren().filter(c => c.getMesh()).map(c => c.getName()).join(',') + ']').join(' ');
const ta = tree(a), tb = tree(b);
console.log('nodes same:', ta === tb, ta === tb ? '' : '\n  before: ' + ta + '\n  after:  ' + tb);
console.log('animations same:', anims(a) === anims(b), b.getRoot().listAnimations().map(x => x.getName()).join(','));
console.log('animated joints carry meshes:', joints(b));
