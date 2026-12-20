import json,struct,sys
def load(p):
    f=open(p,'rb').read(); l=struct.unpack('<I',f[12:16])[0]; j=json.loads(f[20:20+l]); return j
for p in sys.argv[1:]:
    j=load(p); print('==',p, j.get('extensionsUsed'))
    print(json.dumps(j['materials']))
    for n in j['nodes']: print(' ',n.get('name'),n.get('children'),n.get('mesh'),[round(x,4) for x in n.get('translation',[])], n.get('rotation'))
    for m in j['meshes']: print('  mesh',m.get('name'),[ (p_['attributes'], p_.get('material'), j['accessors'][p_['attributes']['POSITION']]['count']) for p_ in m['primitives']])
    for a in j['animations'][:2]:
        print('  anim',a['name'],[(j['nodes'][c['target']['node']]['name'],c['target']['path']) for c in a['channels']], [(s['interpolation'], j['accessors'][s['input']]['count'],j['accessors'][s['input']]['max']) for s in a['samplers']][:3])
    print('  anims',[a['name'] for a in j['animations']])
