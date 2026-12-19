import sys
from pathlib import Path
import json, struct, math
import numpy as np


project = Path(__file__).resolve().parent
hero = sys.argv[1]
# "spider" (Тарантул) is an original eight-eyed hero built on the ninja body.
name = hero
spider = hero=='spider'
if spider: hero='ninja'
# "dragon" (Dragon Kun) builds on the dino body, "kid" on the pirate body without the hat.
dragon = hero=='dragon'
duck = hero=='duck'
# Animal-suit heroes built on the dino hood. mask=True covers the face with the animal's own face.
ANIMALS={
 'wolf':    dict(coat='6f7380',edge='8a8e9a',belly='d8d2c6',mask=False,ears='point',top='wolf',hp='3a2222',hpl='ff5a3al',tail='bushy',claws=True,plush=True),
 'snake':   dict(coat='e0a92c',edge='c08a24',pat='5e3212',belly='f6e6a8',mask=True,ears=None,top='cobra',eyes='snake',snout='snake',hp='3a2448',hpl='ff4fd8l',tail='rattle',pattern=True),
 'bear':    dict(coat='4b3128',edge='62423a',belly='a87c55',mask=True,ears='round',eyes='x',snout='bear',hp='3a2622',hpl='e0342cl',tail=None),
 'redpanda':dict(coat='c24a2a',edge='d8643e',belly='4a2a22',mask=True,ears='point_white',eyes='cute',snout='redpanda',hp='1d6f6c',hpl='3fe0d0l',tail='ringed'),
 'orca':    dict(coat='1e2438',edge='2c3450',belly='f1f4f8',mask=True,ears=None,eyes='orca',snout='orca',hp='233a78',hpl='5a9bffl',tail='fluke',fin=True),
 'badger':  dict(coat='3a3a40',edge='52525a',belly='75757e',mask=False,ears='round_white',top='badger',hp='2a2a30',hpl='ff8a1el',tail='thin',claws=True),
 'panther': dict(coat='1c1b24',edge='2a2934',belly='24232e',mask=True,ears='point',eyes='d6ff4al',snout='cat',muzzle='8e8b9e',hp='2a2440',hpl='a05cffl',tail='long'),
 'cyberpanther': dict(coat='16151d',edge='24232e',belly='1e1d27',mask=True,ears='point',eyes='visor:b85cffl',snout='cat',hp='241f38',hpl='b070ffl',tail='long',glow='b070ffl'),
 'cyberwolf': dict(coat='26282f',edge='34363f',belly='3a3c46',mask=False,ears='point',top='wolf',hp='3a1a14',hpl='ff6a1el',tail='bushy',claws=True,glow='ff8a1el',visor='ff9a3ag'),
 'travelpanda': dict(coat='c24a2a',edge='d8643e',belly='4a2a22',mask=True,ears='point_white',eyes='cute',snout='redpanda',hp='1d6f6c',hpl='3fe0d0l',tail='ringed',travel=True),
 'bull':    dict(coat='6c2430',edge='853240',belly='4a1820',mask=False,ears='side',top='bull',hp='2a2028',hpl='ffc23al',tail='tuft',horns=True),
 'croc':    dict(coat='2f6f6a',edge='1f4d4a',belly='efd99a',mask=True,ears=None,eyes='croc',snout='croc',hp='5a3a1e',hpl='ffb23al',tail='thick',scales=True,spikes=True),
}
animal=ANIMALS.get(hero)
costume=duck or animal is not None
if costume: hero='dino'
kid = hero in ('kid','cyberkid')
cyberkid = hero=='cyberkid'
if dragon: hero='dino'
if kid: hero='pirate'
binary = bytearray()
g = dict(asset=dict(version="2.0", generator="LAST ONE Arena Royale"), scene=0,
         scenes=[dict(nodes=[0])], nodes=[dict(name=name, children=[])],
         meshes=[], materials=[], bufferViews=[], accessors=[], animations=[])

def accessor(values, kind, dtype, component, target=None, bounds=False):
    values = np.ascontiguousarray(values, dtype=dtype)
    blob = values.tobytes()
    view = dict(buffer=0, byteOffset=len(binary), byteLength=len(blob))
    if target: view["target"] = target
    binary.extend(blob)
    binary.extend(bytes(-len(binary) % 4))
    g["bufferViews"].append(view)
    a = dict(bufferView=len(g["bufferViews"])-1, componentType=component, count=len(values), type=kind)
    if bounds: a.update(min=values.min(axis=0).tolist(),max=values.max(axis=0).tolist())
    g["accessors"].append(a)
    return len(g["accessors"])-1

def material(name, color, roughness, metal=0, glow=0):
    def linear(x):
        x /= 255
        return x/12.92 if x <= .04045 else ((x+.055)/1.055)**2.4
    rgb=[linear(x) for x in color]
    m=dict(name=name,pbrMetallicRoughness=dict(baseColorFactor=rgb+[1],roughnessFactor=roughness,metallicFactor=metal))
    if glow:
        m.update(emissiveFactor=rgb, extensions=dict(KHR_materials_emissive_strength=dict(emissiveStrength=glow)))
        g["extensionsUsed"]=["KHR_materials_emissive_strength"]
    g["materials"].append(m)
    return len(g["materials"])-1

def node(name,parent=0,translation=None):
    index=len(g["nodes"])
    item=dict(name=name)
    if translation is not None: item["translation"]=list(translation)
    g["nodes"].append(item)
    g["nodes"][parent].setdefault("children",[]).append(index)
    return index

def surface(name,parent,rings,mat,reverse=False,closed=False):
    count=len(rings[0]); faces=[]
    for j in range(len(rings) if closed else len(rings)-1):
        for i in range(count):
            a=j*count+i; b=j*count+(i+1)%count
            c=((j+1)%len(rings))*count+i; d=((j+1)%len(rings))*count+(i+1)%count
            faces.extend([(a,c,b),(b,c,d)] if reverse else [(a,b,c),(b,d,c)])
    mesh(name,parent,np.reshape(rings,(-1,3)),faces,mat)

def ball(name,parent,center,radii,mat,power=1,rotate=0,segments=28,rows=16,folds=0):
    t=np.arange(segments)*2*np.pi/segments
    def s(x): return np.sign(x)*np.abs(x)**power
    rings=[]
    for a in np.linspace(.002,np.pi-.002,rows+1):
        x=radii[0]*s(np.sin(a)*np.cos(t)); y=np.full_like(x,radii[1]*s(np.cos(a)))
        z=radii[2]*s(np.sin(a)*np.sin(t))
        if folds:
            fold=1+folds*np.sin(13*a+1.35*np.cos(t))*np.sin(a)**2
            x*=fold
            z*=fold
        rings.append(np.stack([x*np.cos(rotate)-y*np.sin(rotate),x*np.sin(rotate)+y*np.cos(rotate),z],axis=-1)+center)
    surface(name,parent,rings,mat)

def tube(name,parent,points,width,depth,mat,loop=False,radials=14):
    p=np.asarray(points); rings=[]
    theta=np.arange(radials)*2*np.pi/radials
    for i,pos in enumerate(p):
        tangent=p[(i+1)%len(p)]-p[(i-1)%len(p)] if loop else p[min(i+1,len(p)-1)]-p[max(0,i-1)]
        tangent=tangent/np.linalg.norm(tangent)
        guide=np.array([0.,0.,1.]) if abs(tangent[2])<.92 else np.array([0.,1.,0.])
        u=np.cross(guide,tangent); u/=np.linalg.norm(u)
        v=np.cross(tangent,u)
        rings.append(pos+np.cos(theta)[:,None]*u*width+np.sin(theta)[:,None]*v*depth)
    surface(name,parent,rings,mat,closed=loop)

# All dimensions are in model space, front is +Z. Batch materials per moving joint.
parts = {}
def mesh(name,parent,points,faces,mat,uv=None):
    p = np.asarray(points,dtype=float)
    f = np.asarray(faces,dtype=int)
    normals = np.zeros_like(p)
    cross = np.cross(p[f[:,1]]-p[f[:,0]], p[f[:,2]]-p[f[:,0]])
    for i in range(3):
        np.add.at(normals,f[:,i],cross)
    normals /= np.maximum(np.linalg.norm(normals,axis=1,keepdims=True),1e-10)
    base = np.array([int(mat[i:i+2],16) for i in (0,2,4)])/255
    rgb = np.where(base<=.04045,base/12.92,((base+.055)/1.055)**2.4)
    # Soften the underside of each volume and darken the fabric under the hood.
    ao = .78+.22*normals[:,1]
    if parent==head:
        ao*=.80+.2*np.clip((p[:,1]+.1)/.3,0,1)
    if mat.endswith('l'): ao=np.ones_like(ao)
    if parent in legs:
        ao*=1-.37*np.clip((p[:,1]+.14)/.14,0,1)
    if parent in arms:
        ao*=1-.38*np.clip((p[:,1]+.14)/.17,0,1)
    if parent == spine:
        ao *= 1-.42*np.clip((p[:,1]-.16)/.11,0,1)
    parts.setdefault((parent,mat[6:]),[]).append((p,normals,ao[:,None]*rgb,f))

def finish():
    for (parent,style),pieces in parts.items():
        points,normals,colors,faces=zip(*pieces)
        offsets=np.cumsum([0]+[len(arr) for arr in points[:-1]])
        triangles=np.concatenate([f+off for f,off in zip(faces,offsets)])
        pos=np.concatenate(points)
        assert len(pos)<65536
        attrs=dict(POSITION=accessor(pos,'VEC3','<f4',5126,34962,True),
                   NORMAL=accessor(np.concatenate(normals),'VEC3','<f4',5126,34962),
                   COLOR_0=accessor(np.concatenate(colors),'VEC3','<f4',5126,34962))
        idx=accessor(triangles.ravel(),'SCALAR','<u2',5123,34963)
        target=node(g['nodes'][parent]['name']+'_'+style,parent)
        g['nodes'][target]['mesh']=len(g['meshes'])
        g['meshes'].append(dict(primitives=[dict(attributes=attrs,indices=idx,material=styles[style])]))

def oval(parent,xyz,size,color,power=.92,tilt=0):
    n=32 if max(size)>.14 else 20 if max(size)>.043 else 12
    wrinkle=.029 if parent in arms+legs and .107<size[1]<.16 else 0
    ball('detail',parent,xyz,size,color,power,tilt,segments=n,rows=24 if wrinkle else n//2,folds=wrinkle)

def line(parent,points,r,color,loop=False):
    tube('trim',parent,points,r,r,color,loop,radials=8)

def patch(parent,xy,z,color,thick=.004):
    # Convex or star-shaped outline with a soft raised centre.
    center=np.mean(xy,axis=0)
    points=[(x,y,z) for x,y in xy]+[(*center,z+thick)]
    n=len(xy)
    faces=[(n,i,(i+1)%n) for i in range(n)]
    if sum(x*xy[(i+1)%n][1]-y*xy[(i+1)%n][0] for i,(x,y) in enumerate(xy))<0:
        faces=[(a,c,b) for a,b,c in faces]
    mesh('patch',parent,points,faces,color)

def ring(parent,cx,cy,z,w,h,r,col):
    a=np.linspace(0,2*np.pi,40,endpoint=False)
    line(parent,[(cx+w*np.cos(t),cy+h*np.sin(t),z) for t in a],r,col,True)

def star(parent,cx,cy,z,r,col):
    patch(parent,[(cx+np.sin(i*np.pi/5)*r*(.5 if i%2 else 1),
                   cy+np.cos(i*np.pi/5)*r*(.5 if i%2 else 1)) for i in range(10)],z,col)

def loft(parent,profiles,color):
    angles=np.linspace(0,np.pi*2,36,endpoint=False)
    rings=[[(x+rx*np.cos(t),y,z+rz*np.sin(t)) for t in angles] for y,rx,rz,x,z in profiles]
    surface('sculpt',parent,rings,color)

white='f5f3ff'
black='191529'
navy='211b48'
dark='100d22'
gold='ffb51am'
blue='4377ff'
pink='ff529e'
cyan='27eaffl'
sun='ffb424l'
skin='ffa675'
steel='9fb4e4m'
glass='0c1032g'
palette={
 'banana':('ffce00','fc9100','472044','321530','fed904'),
 'bunny':('ff4b92','ffb1de','e13080','fce7ff','ffe6ff'),
 'hoodie':('ff9f00','ffc623','27192d','25152d','ff7712'),
 'panda':('fafaff',black,'171428','14122a',white),
 'astronaut':('f0f5ff','9b97ed',white,'eef3ff','cadcff'),
 'ninja':('181938','403480','21193c','12132d',cyan),
 'dino':('43cc45','b6ec46','26a64e','248c45','ff7421'),
 'pirate':('332043','ffb52a','372138','3b2031','db2134'),
 'knight':('292553',gold,'231b3d','261c38','514682m'),
 'cat':('ff71b5','fff6fb','f0479d',white,'9c6fef')
}
if animal:
    palette['dino']=(animal['coat'],animal['edge'],animal['coat'],animal['edge'],animal['edge'])
if duck:
    palette['dino']=('2b3040','3c4356','272b38','23262f','ff9a1e')
if dragon:
    palette['dino']=('e8442c','f5a25a','1d1b22','1b1a20','ff8a1e')
if kid:
    palette['pirate']=('262c58','2fc6e6','1b1a22','1b1a24','e2b63a')
if spider:
    palette['ninja']=('1c1e24','3b3f4b','23252c','15161b','a8ff3a')
    cyan='a8ff3al'
coat,edge,trouser,mitt,accent=palette[hero]
styles={'':material('Soft fabric',(255,255,255),.69),
        'm':material('Polished trim',(255,255,255),.30,.38),
        'g':material('Glass',(255,255,255),.18,.23),
        'l':material('Light',(255,255,255),.42)}
g['materials'][styles['l']]['extensions']={'KHR_materials_unlit':{}}
g['extensionsUsed']=['KHR_materials_unlit']
spine=node('Spine',translation=(0,.285 if hero=='banana' else .256,0))
head=node('Head',spine,(0,.38,0))
# Measurements from the front row of the reference sheet, before posing.
proportions={'hoodie':(1.125,1.005,1.08),'ninja':(1.132,1.025,1.10),
             'pirate':(1.055,1.01,1.08),'cat':(1.08,1.015,1.09),
             'dino':(1.085,1.005,1.08),'panda':(1.09,1.05,1.075),
             'knight':(1.065,1.06,1.075),'astronaut':(1.047,1.047,1.06)}
g['nodes'][head]['scale']=list(proportions.get(hero,(1,1,1)))
sides=(-1,1)
arms=[]
legs=[]
if hero!='banana':
    loft(spine,[(.335,.015,.01,0,0),(.31,.151,.108,0,0),(.26,.181,.127,0,0),
                (.17,.171,.134,0,0),(.115,.179,.139,0,.004),(.092,.188,.146,0,0),(.068,.195,.143,0,0),(.046,.189,.134,0,0),
                (.019,.166,.119,0,0),(.012,.01,.01,0,0)],coat)
    oval(spine,(0,.033,0),(.185,.03,.137),edge,.55)
    oval(0,(0,.25,0),(.174,.076,.12),trouser,.78)
for side in sides:
    arm=node('ArmL' if side<0 else 'ArmR',spine,(side*.162,.25,0))
    leg=node('LegL' if side<0 else 'LegR',0,(side*.093,.257,0))
    g['nodes'][leg]['scale']=[1.02,.735,1.02]
    g['nodes'][leg]['translation']=[side*.099,.231,0]
    arms.append(arm)
    legs.append(leg)
    if hero=='banana': continue
    oval(arm,(side*.05,-.087,0),(.085,.131,.09),black if hero=='panda' else coat,.84,side*.46)
    oval(arm,(side*.093,-.159,.01),(.076,.037,.077),edge if hero!='hoodie' else black,.57,side*.43)
    oval(arm,(side*.112,-.224,.031),(.087,.088,.086),mitt,.78,side*.25)
    # Individually sculpted knuckles and a band of rib-knit cuffing.
    for k in range(3):
        oval(arm,(side*(.109+(k-1)*.035),-.244,.088-(k-1)**2*.008),(.029,.044,.034),mitt,.82,side*.24)
    for a in np.linspace(0,2*np.pi,16,endpoint=False):
        x,z=.073*np.cos(a),.074*np.sin(a)
        oval(arm,(side*.093+x*.91,-.159+x*side*.417,.01+z),(.006,.028,.006),edge if hero!='hoodie' else black,.72,side*.43)
    oval(arm,(side*.067,-.222,.079),(.039,.053,.044),mitt)
    oval(leg,(side*.021,-.083,0),(.098,.123,.098),trouser,.76,side*.14)
    oval(leg,(side*.033,-.181,0),(.09,.046,.093),edge if hero!='hoodie' else black,.63)
    oval(leg,(side*.034,-.225,.028),(.099,.076,.129),mitt,.63)
    oval(leg,(side*.034,-.284,.03),(.104,.035,.136),trouser if hero!='panda' else navy,.47)
    oval(leg,(side*.034,-.224,.143),(.069,.015,.012),edge if hero in ["dino","bunny","cat","astronaut","knight"] else "533757",.62)
    line(arm,[(side*.169,-.218,.081),(side*.13,-.212,.109),(side*.092,-.214,.101)],.005,trouser)
    # A layered sneaker with a welt, toe cap and crossed laces.
    light='c8dcff' if hero in ['panda','astronaut','bunny','cat'] else '805378' if hero=='hoodie' else edge
    oval(leg,(side*.034,-.267,.033),(.105,.013,.137),light,.48)
    oval(leg,(side*.034,-.234,.122),(.089,.047,.047),mitt,.71)
    for k in [-1,1]:
        line(leg,[(side*.034+k*.053,-.213,.139),(side*.034-k*.048,-.167,.105)],.006,light)
    if hero in ['knight','astronaut','ninja','cat']:
        oval(arm,(side*.02,-.031,0),(.096,.072,.096),accent if hero!='ninja' else '393869',.72,side*.31)
        oval(leg,(side*.035,-.223,.128),(.067,.017,.015),edge if hero!='ninja' else cyan,.52)
    if hero=='dino' and duck:
        # Big orange webbed duck feet.
        oval(leg,(side*.034,-.29,.1),(.1,.03,.13),'ff9a1e',.7)
        for j in range(3):
            oval(leg,(side*.034+(j-1)*.055,-.29,.2),(.03,.026,.04),'ffab2e',.7)
    elif hero=='dino' and animal:
        for j in range(3):
            oval(leg,(side*.034+(j-1)*.05,-.25,.15),(.017,.019,.03),'ece4d2' if animal.get('claws') else animal['edge'])
    elif hero=='dino':
        for j in range(3):
            oval(leg,(side*.034+(j-1)*.05,-.245,.15),(.017,.019,.03),'fff194')
# Head shell and inset opening
if hero in ['hoodie','ninja','panda','cat','dino','bunny']:
    angles=np.linspace(0,2*np.pi,52,endpoint=False)
    def hood(rx,ry,z,cy,taper):
        return [(rx*np.cos(t)*(1-taper*np.sin(t)),cy+ry*np.sin(t)+(.019*max(0,np.sin(t))**6*max(0,1-abs(z)*5)-.031*max(0,-np.sin(t))**26*max(0,z*4.6) if hero=="hoodie" else 0),z) for t in angles]
    taper=.205 if hero=='hoodie' else -.045 if hero=='ninja' else .018
    shell=[(.217,.174,.202,.078),(.237,.19,.226,.08),(.25,.203,.224,.082),
           (.284,.236,.18,.101),(.311,.273,.097,.118),(.321,.286,.015,.129),
           (.309,.272,-.09,.13),(.259,.238,-.17,.127),(.162,.154,-.231,.125),
           (.086,.079,-.249,.124),(.001,.001,-.257,.124)]
    # Subdivide the cowl while retaining a soft rolled rim.
    def smooth(rows):
        out=[rows[0]]
        for a,b in zip(rows,rows[1:]):
            for u in (.25,.75):
                out.append(tuple(x*(1-u)+y*u for x,y in zip(a,b)))
        return out+[rows[-1]]
    rings=[hood(*row,taper) for row in smooth(smooth(shell))]
    _hood_pts=np.array([q for r_ in [hood(*row,taper) for row in smooth(smooth(smooth(shell)))] for q in r_])
    def crown_y(x,z):
        # Height of the outer hood surface above (x,z): used to seat ears, horns and eyes on the cowl.
        d=(_hood_pts[:,0]-x)**2+((_hood_pts[:,2]-z)*.5)**2
        near=_hood_pts[d<np.sort(d)[6]+1e-9]
        return float(near[:,1].max())
    surface('hood',head,rings,white if hero=='cat' else coat,reverse=True)
    piping=tuple((a+b)/2 for a,b in zip(shell[3],shell[4]))
    line(head,hood(*piping,taper),.0022,'efd8f3' if hero=='cat' else coat,True)
    rim=hood(.249,.205,.222,.082,taper)
    if hero in ['hoodie','ninja','panda','bunny','cat']:
        for j in range(0,len(rim),2):
            line(head,[rim[j],rim[j+1]],.0019,edge if hero!='panda' else 'c6c4ed')
    line(head,hood(.23,.186,.22,.079,taper),.021,edge if hero!='panda' else 'dfdffa',True)
    lining='fff6f0' if hero=='cat' else '080415' if hero=='hoodie' else '090519g' if hero=='ninja' else 'b5634f'
    oval(head,(0,.087,.17),(.24,.19,.073),lining,.84)
    if hero=='hoodie':
        # Dark inset follows the pointed lower edge of the rolled hood.
        patch(head,[(x,y) for x,y,z in hood(.226,.182,.217,.08,taper)],.215,'080415',.008)
    if hero not in ['hoodie','ninja']:
        # The cheeks sit inside a recessed opening with a coloured inner welt.
        oval(head,(0,.077,.188),(.216,.168,.066),'ede9ff' if hero=='panda' else 'f59a5e' if dragon else 'ffae79',.81)
        line(head,hood(.216,.175,.218,.08,taper),.009,'292039' if hero=='panda' else 'a24b56' if hero=='cat' else '984d42',True)
if hero=='hoodie':
    for side in sides:
        # Only the two glowing eyes (the old orange rims showed up as a second pair above them).
        oval(head,(side*.087,.078,.252),(.02,.06,.009),'fff8a0l',.68,-.115)
        line(spine,[(side*.074,.286,.13),(side*.083,.245,.147),(side*.091,.205,.155)],.006,black)
        oval(spine,(side*.091,.203,.155),(.009,.014,.009),gold)
        oval(spine,(side*.078,.25,.14),(.014,.014,.01),black)
        line(spine,[(side*.084,.112,.13),(side*.133,.057,.109)],.005,'d86400')
    crown=[(-.069,.119),(-.079,.198),(-.038,.171),(0,.217),(.038,.171),(.079,.198),(.069,.119)]
    oval(spine,(0,.059,0),(.188,.013,.139),'ed7002',.74)
    patch(spine,crown,.15,black)
    patch(spine,[(x*.73,.16+(y-.16)*.67) for x,y in crown],.158,edge)
    patch(spine,[(-.114,.056),(-.072,.103),(.072,.103),(.114,.056),(.092,.047),(-.092,.047)],.143,'f58203')
    line(spine,[(-.101,.052,.149),(-.07,.098,.149),(.07,.098,.149),(.101,.052,.149)],.004,edge)
    for side in sides:
        oval(spine,(side*.083,.211,.15),(.009,.018,.009),gold)
    for x,y in [(-.076,.197),(0,.218),(.076,.197)]:
        oval(spine,(x,y,.153),(.009,.009,.006),black)
    # Ribbed lower edge, folded pocket and metallic eyelets.
    for side,arm,leg in zip(sides,arms,legs):
        oval(arm,(side*.085,-.141,.006),(.081,.016,.082),'e77406',.66,side*.43)
        oval(leg,(side*.035,-.137,0),(.092,.023,.094),'543455',.68)
        line(spine,[(side*.125,.251,.091),(side*.107,.218,.117),(side*.128,.19,.098)],.005,'d97706')
        ring(spine,side*.077,.252,.142,.012,.012,.003,gold)
    # Broader warm core to the mask lights.
    line(head,hood(.223,.181,.224,.079,taper),.007,'d45b00',True)
elif hero in ['panda','cat','dino','pirate','bunny']:
    if hero=='bunny':
        g['nodes'][head]['scale']=[.94,.91,.94]
        for side in sides:
            oval(head,(side*.144,.45,0),(.081,.203,.062),coat,.86,-side*.21)
            oval(head,(side*.144,.46,.044),(.045,.159,.029),'ffbad9',.87,-side*.21)
            oval(head,(side*.108,.309,.179),(.016,.024,.015),black)
            oval(spine,(side*.04,.217,.14),(.052,.032,.024),'77f5e5',.69,side*.26)
        oval(head,(0,.289,.205),(.027,.016,.014),white)
        oval(spine,(0,.118,.12),(.105,.079,.029),edge)
        oval(spine,(0,.078,-.152),(.062,.064,.055),white)
    if kid:
        hair='4a2a1c'
        oval(head,(0,.087,.0),(.272,.25,.228),hair)
        oval(head,(0,.07,.11),(.226,.172,.14),skin,.86)
        # Spiky fringe and crown of hair, with one blue streak.
        for x,y,z,sx,sy,t in [(-.15,.21,.17,.07,.11,.5),(-.06,.24,.2,.07,.1,.2),(.04,.245,.2,.07,.1,-.15),(.13,.22,.18,.07,.1,-.45),
                              (-.2,.15,.12,.05,.1,.7),(.2,.15,.12,.05,.1,-.7),(0,.3,.05,.2,.09,0),(-.12,.31,-.05,.1,.09,.4),(.12,.31,-.05,.1,.09,-.4),(0,.26,-.17,.18,.11,0)]:
            oval(head,(x,y,z),(sx,sy,.08),hair,.8,t)
        oval(head,(-.12,.215,.215),(.035,.075,.03),'2f8dff',.8,.4)
        # Goggles pushed up on the forehead.
        line(head,[(.215*math.sin(a),.30+.02*math.cos(a),.03+.235*math.cos(a)) for a in np.linspace(0,2*np.pi,40,endpoint=False)],.013,'1c2233',True)
        if cyberkid:
            # Visor pulled down over the eyes, glowing cyan.
            oval(head,(0,.105,.255),(.215,.06,.05),'1c2233m',.8)
            oval(head,(0,.105,.285),(.19,.042,.025),'5ff4ffl',.8)
        else:
            for side in sides:
                oval(head,(side*.08,.315,.245),(.075,.052,.034),'2b3346m',.7)
                oval(head,(side*.08,.315,.265),(.062,.04,.022),'7ff2ffg',.7)
        for side in sides:
            oval(head,(side*.212,.083,.15),(.024,.04,.024),skin)
            line(spine,[(side*.13,.262,.07),(side*.07,.235,.13),(side*.02,.16,.15)],.012,edge)
            oval(arms[0 if side<0 else 1],(side*.03,-.049,.011),(.095,.045,.093),edge,.71,side*.41)
            oval(spine,(side*.06,.17,.142),(.028,.06,.012),edge,.8)
        # Black tee under the open jacket, gold zip, belt and a cross-body bag.
        patch(spine,[(-.06,.255),(.06,.255),(.045,.06),(-.045,.06)],.147,'111118')
        line(spine,[(.055,.25,.15),(.058,.06,.152)],.004,'e2b63a')
        oval(spine,(0,.072,0),(.193,.022,.149),'111118',.66)
        oval(spine,(0,.072,.15),(.03,.022,.012),'b8c0d0m',.45)
        line(spine,[(-.14,.25,.06),(-.05,.15,-.16),(.12,.06,-.14)],.008,'111118')
        oval(spine,(.12,.07,-.15),(.07,.05,.04),'15151c',.7)
        oval(spine,(.12,.07,-.19),(.04,.012,.008),'2fc6e6l')
    if hero=='pirate' and not kid:
        oval(head,(0,.077,.01),(.27,.239,.224),'472032')
        oval(head,(0,.054,.098),(.235,.194,.147),skin)
        oval(head,(0,.193,.025),(.282,.065,.237),'e82f33',.64)
        brim=[(-.35,.205),(-.402,.353),(-.26,.323),(-.155,.446),(0,.491),(.155,.446),
              (.26,.323),(.402,.353),(.35,.205),(.19,.173),(0,.20),(-.19,.173)]
        oval(head,(0,.321,0),(.323,.155,.252),black,.78)
        patch(head,brim,.239,black)
        line(head,[(x,y,.245) for x,y in brim],.013,gold,True)
        oval(head,(0,.351,.258),(.062,.05,.014),white)
        oval(head,(0,.311,.259),(.034,.022,.01),white,.5)
        for side in sides:
            oval(head,(side*.025,.348,.271),(.013,.017,.006),dark)
            line(head,[(side*.068,.277,.26),(-side*.068,.313,.26)],.008,white)
            ring(head,side*.246,.011,.10,.035,.045,.009,gold)
        # The prototype pirate has two eyes and a tied red headband.
        oval(head,(0,.059,.128),(.213,.161,.128),skin,.84)
        for side in sides:
            oval(head,(side*.185,.15,.192),(.046,.063,.032),'3e1925',.69,side*.28)
            oval(head,(side*.197,.083,.184),(.029,.045,.032),'492035')
            oval(head,(side*.115,.379,.252),(.008,.008,.008),gold)
            line(spine,[(side*.122,.266,.078),(side*.063,.244,.14),(side*.016,.157,.154)],.017,'d0342c')
            line(spine,[(side*.147,.243,.096),(side*.104,.205,.14),(side*.13,.192,.132),(side*.078,.128,.143)],.007,gold)
            oval(arms[0 if side<0 else 1],(side*.03,-.049,.011),(.095,.045,.093),'ffefdc',.71,side*.41)
            oval(legs[0 if side<0 else 1],(side*.035,-.202,.104),(.031,.018,.008),gold,.46)
        oval(spine,(0,.076,0),(.193,.021,.149),'c81b35',.66)
        oval(spine,(0,.117,.005),(.194,.044,.145),black,.55)
        oval(spine,(0,.119,.15),(.048,.038,.015),gold,.45)
        patch(spine,[(-.068,.26),(.068,.26),(0,.154)],.142,white)
    for side in sides:
        oval(head,(side*.09,.074,.256),(.025,.055 if hero=='panda' else .049,.014),'160e1f',.63,side*.085 if hero=='panda' else 0)
        oval(head,(side*.09-.007,.1,.27),(.007,.011,.004),white)
        oval(head,(side*.145,.025,.24),(.033,.013,.006),'ec9dad' if hero=='panda' else 'ff786e')
        if hero=='panda':
            oval(head,(side*.232,.336,0),(.104,.102,.081),black)
            oval(head,(side*.231,.347,.059),(.067,.067,.033),'423454')
            oval(head,(side*.24,.341,.068),(.044,.044,.024),'292339')
        if hero=='cat':
            loft(head,[(.493,.008,.009,side*.252,.024),(.463,.038,.032,side*.249,.02),
                       (.276,.122,.09,side*.19,.015)],white)
            patch(head,[(side*.247,.441),(side*.155,.322),(side*.289,.304)],.091,'ff74a2')
            oval(head,(side*.103,.306,.185),(.017,.025,.017),black)
            for height in (.262,.291):
                line(head,[(side*.159,height,.163),(side*.211,height+.012,.145)],.006,'71435e')
            oval(spine,(side*.038,.204,.148),(.047,.037,.02),pink,.68,side*.34)
        if hero=='dino' and animal:
            continue
        if hero=='dino':
            oval(head,(side*.154,.348,.087),(.064,.077,.055),white)
            oval(head,(side*.149,.354,.131),(.03,.042,.022),dark)
            if duck:
                oval(head,(side*.154,.348,.087),(.075,.09,.062),white)
                oval(head,(side*.147,.356,.14),(.034,.046,.022),dark)
                oval(head,(side*.137,.372,.158),(.011,.013,.006),white)
                continue
            oval(head,(side*.056,.284,.246),(.015,.011,.006),'106433')
            for j in range(2):
                loft(head,[(.26,.027,.016,side*(.056+j*.097),.249),(.188,.002,.002,side*(.056+j*.097),.26)],white)
    if hero in ['pirate','panda']:
        line(head,[(-.032,-.009,.252),(0,-.001,.254),(.032,-.008,.252)],.006,dark)
    else:
        line(head,[(-.024,.004,.253),(0,-.006,.254),(.024,.004,.253)],.005,'752438')
    for side in sides:
        oval(head,(side*.09,.056,.269),(.018,.024,.003),'332242')
        oval(head,(side*.09+.008,.051,.273),(.004,.005,.003),white)
        if hero in ['pirate','panda']:
            oval(head,(side*.083,.14,.262),(.057,.013,.008),black,.7,side*.39)
        else:
            oval(head,(side*.09,.145,.25),(.026,.006,.006),'793c3c',.93,-side*.11)
        if hero=='pirate' and not kid:
            oval(spine,(side*.087,.166,.125),(.012,.012,.009),gold)
            line(spine,[(side*.132,.25,.09),(side*.085,.181,.134),(side*.071,.071,.14)],.007,gold)
        if hero=='bunny' or hero=='cat':
            ring(arms[0 if side<0 else 1],side*.074,-.155,.073,.017,.016,.005,pink)
    if hero=='panda':
        oval(spine,(0,.168,.15),(.014,.026,.007),steel,.59)
    if hero=='dino' and not dragon and not duck and (not animal or animal.get('scales')):
        for y in [.094,.145,.193]:
            line(spine,[(-.083,y,.148),(0,y-.012,.155),(.083,y,.148)],.004,animal['edge'] if animal else 'ef9c28')
    if hero=='cat':
        for side in sides:
            oval(head,(side*.271,.091,.036),(.072,.106,.097),'c0a5ee',.78)
            oval(head,(side*.323,.091,.042),(.034,.074,.068),'ff95dc',.77)
    if hero=='panda':
        oval(head,(0,.287,.205),(.032,.018,.014),black)
        for side in sides:
            oval(head,(side*.118,.317,.16),(.076,.077,.038),black,.92,-side*.4)
            oval(head,(side*.115,.33,.195),(.013,.017,.007),white)
            line(spine,[(side*.155,.242,.075),(side*.102,.216,.128),(side*.03,.17,.154)],.012,black)
            line(spine,[(side*.093,.104,.129),(side*.128,.072,.11)],.007,black)
            oval(arms[0 if side<0 else 1],(side*.094,-.161,.011),(.079,.019,.079),white,.69,side*.44)
        oval(spine,(0,.129,.152),(.014,.019,.009),steel,.6)
        line(spine,[(0,.034,.14),(0,.25,.145)],.008,black)
    if hero=='cat':
        oval(head,(0,.286,.213),(.024,.014,.013),pink)
        star(spine,0,.123,.143,.053,white)
        for side,arm,leg in zip(sides,arms,legs):
            oval(leg,(side*.033,-.216,.126),(.077,.034,.045),'ff83ca',.7)
            oval(arm,(side*.085,-.139,.01),(.078,.014,.078),'db4097',.64,side*.45)
            oval(head,(side*.152,.277,.17),(.027,.011,.009),'ff9fa8')
            line(spine,[(side*.14,.227,.098),(side*.104,.173,.12),(side*.127,.083,.113)],.007,white)
    if hero=='dino':
        if animal:
            oval(head,(0,.291,.173),(.185,.052,.067),animal['edge'],.71)
        elif duck:
            # Duck bill over the face opening, a feather tuft on top and a tan belly patch.
            oval(head,(0,.285,.215),(.17,.045,.1),'ff9a1e',.66)
            oval(head,(0,.305,.225),(.15,.022,.085),'ffb43c',.66)
            for x,t in [(-.04,.5),(0,0),(.045,-.5)]:
                oval(head,(x,.46,.0),(.03,.075,.03),coat,.8,t)
            # Headband hugging the hood from one ear cup to the other.
            line(head,[(.337*math.cos(t)*(1-taper*math.sin(t)),.129+.302*math.sin(t),-.01) for t in np.linspace(.22,math.pi-.22,25)],.018,'1c1e26')
        else:
          oval(head,(0,.291,.173),(.185,.052,.067),'ff8a1e' if dragon else '6ddb36',.71)
        for side,arm,leg in zip(sides,arms,legs):
            if costume: continue
            oval(head,(side*.168,.212,.182),(.036,.019,.014),'ffad5e')
            oval(head,(side*.14,.365,.151),(.012,.015,.008),white)
            for j in range(2):
                oval(arm,(side*(.029+j*.037),-.075-j*.021,.082),(.013,.012,.006),'b0ef55')
            line(spine,[(side*.124,.238,.108),(side*.092,.205,.143),(side*.08,.188,.153)],.009,'1b773a')
        oval(spine,(0,.15,.111),(.123,.122,.041),'1b1a20' if dragon else 'e8b450' if duck else animal['belly'] if animal else 'ffde55')
        for y,z in [(.406,0),(.348,-.144),(.234,-.23),(.096,-.249)]:
            if not costume or (animal and animal.get('spikes')): oval(head,(0,y,z),(.046,.099,.068),accent,.71)
        oval(spine,(0,.098,-.168),(.077,.061,.124),coat)
elif hero=='astronaut':
    oval(head,(0,.114,0),(.332,.309,.283),white,.83)
    oval(head,(0,.108,.134),(.297,.248,.165),'aba0e8m',.76)
    oval(head,(0,.105,.168),(.286,.234,.159),'22285am',.77)
    oval(head,(0,.108,.181),(.269,.217,.166),'100d38g',.8)
    # Layered glass, violet gasket, an offset reflection and communication pods.
    for side,arm,leg in zip(sides,arms,legs):
        oval(head,(side*.31,.105,.005),(.063,.109,.102),white,.69)
        oval(head,(side*.347,.105,.011),(.035,.089,.084),'746ad3m',.78)
        oval(head,(side*.368,.106,.018),(.022,.073,.066),cyan,.76)
        oval(arm,(side*.051,-.064,.081),(.042,.02,.007),'ec3e93' if side==1 else blue,.57,side*.41)
        oval(arm,(side*.099,-.177,.013),(.077,.017,.078),navy,.63,side*.43)
        oval(leg,(side*.036,-.153,.003),(.096,.019,.096),'ada9e6',.7)
        oval(leg,(side*.035,-.221,.149),(.059,.011,.014),'6a77d1',.66)
        oval(spine,(side*.14,.133,.093),(.023,.045,.023),'a3a2de',.51)
    oval(head,(-.134,.235,.299),(.028,.016,.012),'a5f9ffl',.87,.52)
    oval(head,(-.17,.207,.297),(.009,.009,.005),white)
    oval(spine,(0,.063,0),(.193,.025,.145),'6f72b5',.6)
    oval(spine,(0,.063,.145),(.045,.028,.014),white,.43)
    oval(spine,(0,.158,.136),(.121,.064,.023),'9496cc',.52)
    oval(spine,(0,.158,.15),(.113,.056,.02),white,.51)
    for j,color in enumerate(['ff317b',cyan,'3360df']):
        oval(spine,((j-1)*.057,.162,.171),(.019,.022,.007),color,.54)
    oval(spine,(0,.195,-.15),(.175,.151,.073),steel,.48)
elif hero=='ninja':
    oval(head,(0,.082,.203),(.232,.149,.058),'171536g',.76)
    # One continuous luminous chevron underneath the dark brow.
    visor=[(-.187,.147),(-.137,.158),(-.062,.125),(0,.096),(.062,.125),(.137,.158),(.187,.147),(.171,.085),(.121,.045),(.061,.043),(0,.067),(-.061,.043),(-.121,.045),(-.171,.085)]
    if spider:
        # Eight glowing eyes: a big pair, a side pair and four small ones above.
        for side in sides:
            oval(head,(side*.072,.1,.254),(.045,.052,.014),'1a2a0c',.8)
            oval(head,(side*.072,.1,.262),(.036,.043,.011),cyan,.8)
            oval(head,(side*.088,.118,.27),(.011,.012,.005),'f4ffe0l')
            oval(head,(side*.148,.118,.262),(.026,.03,.012),cyan,.8)
            for x,y in [(.032,.172),(.098,.182)]:
                oval(head,(side*x,y,.276-x*.14),(.016,.017,.008),cyan,.8)
    else:
        patch(head,visor,.263,cyan,.002)
    line(head,[(-.209,.156,.243),(-.144,.176,.258),(0,.113,.267),(.144,.176,.258),(.209,.156,.243)],.011,'39396b')
    line(head,[(-.197,.019,.244),(-.109,-.002,.257),(0,.032,.264),(.109,-.002,.257),(.197,.019,.244)],.009,'464475')
    for side,arm,leg in zip(sides,arms,legs):
        for j in range(2):
            oval(arm,(side*(.055+j*.018),-.092-j*.045,0),(.08,.009,.088),cyan if j==1 else '494a7f',.7,side*.4)
        oval(leg,(side*.033,-.165,0),(.091,.01,.094),cyan,.6)
        line(leg,[(side*.088,-.078,.069),(side*.07,-.147,.079)],.007,cyan)
        line(spine,[(side*.129,.239,.103),(side*.023,.158,.152),(side*.054,.124,.143),(side*.054,.086,.145)],.006,cyan)
        line(head,[(side*.22,.222,.211),(side*.157,.272,.221),(side*.051,.305,.203)],.008,'565393')
    oval(spine,(0,.174,.145),(.038,.04,.013),navy,.54)
    oval(spine,(0,.174,.157),(.013,.019,.008),cyan,.52,.68)
    oval(spine,(0,.288,0),(.221,.063,.18),'2b2f38' if spider else '503098',.69)
    oval(spine,(0,.064,0),(.194,.036,.146),black,.71)
    oval(spine,(0,.064,.15),(.037,.023,.009),cyan,.46)
    for side in sides:
        line(spine,[(side*.153,.092,.089),(side*.113,.122,.116),(side*.089,.223,.12)],.006,'5d5088')
        oval(arm,(side*.115,-.159,.089),(.019,.01,.006),cyan)
    for j in range(2):
        if not spider: oval(spine,(-.228,.283-j*.067,-.13),(.156,.033,.045),'693bc2',.58,.19+j*.26)
elif hero=='banana':
    # One continuous bent fruit, without a separate head, belt or humanoid torso.
    # The fruit and glasses follow the spine. Only the small extremities swing.
    fruit='ffdb18'
    stem='50202b'
    profiles=[(.845,.034,.03,-.073,-.052),(.768,.055,.055,-.066,-.044),
              (.711,.103,.091,-.053,-.034),(.614,.155,.15,-.029,-.015),
              (.51,.207,.192,-.011,0),(.405,.261,.218,.003,.009),
              (.29,.293,.235,.01,.015),(.16,.301,.239,.014,.016),
              (.064,.293,.234,.016,.018),(-.026,.256,.21,.021,.017),
              (-.083,.194,.17,.025,.011),(-.114,.118,.104,.03,.004),(-.122,.003,.003,.03,0)]
    def refine(rows):
        refined=[rows[0]]
        for a,b in zip(rows,rows[1:]):
            for f in [.25,.75]:
                refined.append(tuple(x+(y-x)*f for x,y in zip(a,b)))
        return refined+[rows[-1]]
    shell=refine(refine(profiles))
    def peel(row,t):
        y,rx,rz,x,z=row
        ridge=1+.019*math.sin(t*5+.4)
        return (x+rx*math.cos(t)*ridge,y,z+rz*math.sin(t)*ridge)
    surface('fruit',spine,[[peel(row,t) for t in np.linspace(0,2*np.pi,48,endpoint=False)] for row in shell],fruit)
    oval(spine,(-.073,.843,-.052),(.047,.038,.045),stem,.45,.19)
    oval(spine,(-.075,.869,-.052),(.036,.014,.036),'311531',.52,.19)
    for side,arm,leg in zip(sides,arms,legs):
        g['nodes'][arm]['translation']=[.014+side*.252,.27,0]
        g['nodes'][leg]['translation']=[.025+side*.108,.21,0]
        g['nodes'][leg]['scale']=[1.,.85,1.]
        oval(arm,(side*.059,-.043,.01),(.045,.115,.047),'ffc514',.8,side*.73)
        # A proper arm from inside the peel out to the glove, with a dark cuff like the other fighters.
        tube('arm',arm,[(-side*.03,.03,0),(side*.02,-.015,.008),(side*.06,-.05,.016),(side*.095,-.082,.024)],.034,.034,'e8a400')
        oval(arm,(side*.093,-.08,.024),(.044,.022,.044),'28102a',.7,side*.75)
        oval(arm,(side*.116,-.103,.027),(.068,.078,.071),'28102a',.81,side*.45)
        oval(arm,(side*.081,-.091,.076),(.028,.046,.029),'391530',.94)
        oval(leg,(0,-.062,0),(.043,.109,.05),'ffb713')
        oval(leg,(side*.013,-.183,.036),(.083,.069,.117),'271328',.72)
        # Wrap-around sunglasses on a tapered brow.
        cx=side*.112
        oval(spine,(cx,.443,.209),(.124,.078,.04),'0d0a1c',.45,side*.105)
        oval(spine,(cx,.443,.232),(.109,.065,.023),'111024g',.46,side*.105)
        for k in range(2):
            a=cx-.046+k*.029
            line(spine,[(a,.487,.254),(a+.039,.423,.257)],.006 if k==0 else .002,'879af1l')
        line(spine,[(side*.218,.466,.195),(side*.248,.46,.113),(side*.24,.45,.012)],.013,'170e23')
        for k in range(3):
            x,y,z=peel(shell[22+k],1.57+side*(.92+.11*k))
            oval(spine,(x,y,z),(.008,.009,.007),'b66823')
    line(spine,[(-.052,.47,.23),(0,.463,.242),(.052,.47,.23)],.014,'130c22')
    line(spine,[(-.051,.32,.251),(-.026,.307,.253),(.008,.302,.254),(.039,.308,.254),(.067,.329,.252)],.008,'632337')
elif hero=='knight':
    # Domed steel helm with a deep T slot, enclosed cheeks and a raised brass ridge.
    oval(head,(0,.127,0),(.314,.289,.264),'474475m',.79)
    oval(head,(0,.088,.104),(.304,.211,.179),'201b46m',.68)
    oval(head,(0,.105,.18),(.268,.147,.115),'0c0a21g',.76)
    oval(head,(0,.159,.215),(.254,.052,.084),'09091b',.53)
    oval(head,(0,.106,.26),(.043,.145,.055),'0c0a19',.53)
    for side,arm,leg in zip(sides,arms,legs):
        # Curved cheek plate and gold edging share their boundary. The central
        # opening and brow form the silhouette even in a three-quarter view.
        def cheek(u,v):
            x=.036+.257*u
            bottom=-.065+.092*u+.061*u**4
            top=.103+.035*u+.022*u**4
            return (side*x,bottom+v*(top-bottom),.31+.024*v+.009*math.sin(v*math.pi)-.152*u**3.1)
        rows,cols=7,19
        pts=[cheek(i/(cols-1),j/(rows-1)) for j in range(rows) for i in range(cols)]
        faces=[]
        for j in range(rows-1):
            for i in range(cols-1):
                a=j*cols+i
                faces.extend([(a,a+1,a+cols),(a+cols,a+1,a+cols+1)])
        mesh('cheek',head,pts,faces if side==1 else [(a,c,b) for a,b,c in faces],'3e3a6cm')
        line(head,pts[:cols]+pts[2*cols-1::cols]+list(reversed(pts[-cols:-1])),.016,gold,True)
        line(head,[cheek(1,1),(side*.298,.182,.129),(side*.307,.185,.082)],.016,gold)
        for j in range(4):
            u=.16+.119*j
            line(head,[cheek(u,v) for v in [.26,.44,.57,.73]],.007,'100f27')
        for v in [.13,.87]:
            oval(head,cheek(.06,v),(.008,.008,.009),'ffe28fm')
        line(head,[(side*.307,.185,.082),(side*.281,.2,.192),(side*.233,.208,.266),(side*.13,.211,.32),(0,.209,.335)],.022,gold)
        oval(head,(side*.286,.098,.046),(.06,.098,.084),gold,.59)
        oval(head,(side*.328,.098,.046),(.026,.068,.059),'43336am',.59)
        oval(head,(side*.348,.098,.046),(.013,.029,.032),gold,.62)
        oval(arm,(side*.035,-.018,0),(.108,.053,.106),'534980m',.66,side*.33)
        oval(arm,(side*.032,-.059,.003),(.108,.025,.103),gold,.68,side*.36)
        oval(arm,(side*.05,-.052,.092),(.022,.021,.017),gold)
        oval(leg,(side*.03,-.113,.078),(.077,.046,.026),'474475m',.69)
        oval(leg,(side*.03,-.105,.101),(.072,.01,.007),gold,.77)
        line(spine,[(side*.138,.247,.097),(side*.116,.124,.13),(0,.085,.157)],.012,gold)
    line(head,[(0,.209,.335),(0,.272,.288),(0,.322,.229),(0,.381,.165),(0,.422,.046),(0,.415,-.063)],.034,gold)
    oval(head,(0,.209,.334),(.034,.025,.027),gold,.61)
    oval(head,(0,.414,-.036),(.056,.043,.065),gold,.58)
    for i in range(3):
        oval(head,((i-1)*.018,.464-i*.012,-.104-i*.044),(.041,.069,.116),'ff4d23' if i==0 else 'da2138',.83)
    oval(spine,(0,.168,.105),(.153,.115,.047),'464c7am',.63)
    star(spine,0,.163,.163,.06,gold)
    oval(spine,(0,.058,0),(.193,.023,.145),black,.67)
    oval(spine,(0,.06,.144),(.05,.028,.012),gold,.43)
    oval(spine,(0,.06,.154),(.027,.015,.006),black,.43)
# Back and profile details are modelled in the joint's local coordinates.
# Use the existing material groups so a stitched seam doesn't cost a draw call.
def badge(parent,outline,z,fill,trim,width=.006):
    center=np.mean(outline,axis=0)
    points=[(x,y,z) for x,y in outline]
    n=len(points)
    faces=[(n,(i+1)%n,i) for i in range(n)]
    if sum(x*outline[(i+1)%n][1]-y*outline[(i+1)%n][0] for i,(x,y) in enumerate(outline))<0:
        faces=[(a,c,b) for a,b,c in faces]
    mesh('applique',parent,points+[(center[0],center[1],z-.008)],faces,fill)
    line(parent,points,width,trim,True)

for side,leg,arm in zip(sides,legs,arms):
    if hero=='banana':continue
    # Heel counter, pull loop, inset sole and two raised tread blocks.
    x=side*.034
    trim=light if hero!='hoodie' else 'b47c52'
    oval(leg,(x,-.226,-.092),(.068,.031,.015),trouser,.52)
    line(leg,[(x-.058,-.217,-.098),(x,-.237,-.11),(x+.058,-.217,-.098)],.005,trim)
    oval(leg,(x,-.181,-.096),(.019,.035,.009),edge if hero!='hoodie' else '704051',.54)
    for j in (-1,1):
        oval(leg,(x+j*.043,-.298,-.1),(.021,.014,.007),dark,.43)
    line(arm,[(side*.006,-.011,-.078),(side*.054,-.05,-.078),(side*.084,-.111,-.073)],.004,edge)
    line(arm,[(side*.053,-.214,-.016),(side*.102,-.228,-.049),(side*.16,-.204,-.032)],.004,trouser)

if hero in ['hoodie','cat','panda','ninja','bunny']:
    # Trace the real cowl surface over the crown and down the nape.
    path=[hood(*row,taper)[13] for row in smooth(shell)[4:]]
    path.extend(hood(*row,taper)[39] for row in smooth(shell)[-2:7:-1])
    line(head,path,.0045,'e37604' if hero=='hoodie' else 'c9c5e5' if hero=='panda' else edge)
    for a,b in zip(path[::2],path[1::2]):
        line(head,[(x+.007,y,z-.001) for x,y,z in [a,b]],.0023,'ffe0a3' if hero=='hoodie' else white)

if hero=='hoodie':
    leather='31212b'
    copper='ad652bm'
    headphones=node('Headset',head)
    # Matte padded band, inset gold wire and telescoping hinges.
    arc=[]
    for t in np.linspace(.25,math.pi-.25,56):
        s,c=math.sin(t),math.cos(t)
        arc.append((.329*c*(1-.205*s),.129+.299*s+.017*s**6,.015))
    tube('padded arch',headphones,arc,.032,.061,leather,False,16)
    for direction in sides:
        line(headphones,[(x,y,z+direction*.058) for x,y,z in arc],.004,'674148')
    for side in sides:
        # The pads, outer casing and recessed speaker are independent volumes.
        oval(headphones,(side*.306,.091,.014),(.055,.138,.127),leather,.76)
        oval(headphones,(side*.348,.091,.014),(.045,.128,.117),'241922m',.64)
        oval(headphones,(side*.384,.091,.014),(.023,.108,.1),copper,.67)
        oval(headphones,(side*.397,.091,.014),(.017,.093,.085),'3f2831',.81)
        for depth,rad,col,r in [(.401,.097,sun,.0055),(.368,.119,'80504bm',.004),(.414,.066,'61383a',.0028)]:
            line(headphones,[(side*depth,.091+rad*math.cos(a),.014+rad*.91*math.sin(a))
                      for a in np.linspace(0,2*math.pi,36,endpoint=False)],r,col,True)
        line(headphones,[(side*.35,.185,.015),(side*.326,.236,.015),(side*.3,.281,.015)],.021,'433038m')
        oval(headphones,(side*.309,.249,.015),(.03,.032,.061),leather,.51,side*.47)
        oval(headphones,(side*.349,.205,.014),(.013,.017,.018),gold,.67)
        for j in range(-1,2):
            oval(headphones,(side*.415,.091,.014+j*.023),(.003,.034-abs(j)*.014,.005),gold)
    # Large double-layer embroidered crest, with a tiny tab sewn into the hem.
    rear=[(x*1.16,.137+(y-.16)*1.08) for x,y in crown]
    badge(spine,rear,-.144,black,'d15b05')
    badge(spine,[(x*.76,.137+(y-.137)*.72) for x,y in rear],-.154,'ffb200','ffda4a',.003)
    oval(spine,(.122,.038,-.101),(.018,.025,.008),black,.5)
    for i in range(3):
        oval(spine,(.114+i*.008,.038,-.11),(.002,.012,.002),gold)
elif hero=='panda':
    # Bamboo roll tied to a quilted daypack with a cream paw.
    oval(spine,(0,.133,-.145),(.131,.117,.061),'267967',.59)
    oval(spine,(0,.113,-.198),(.103,.071,.024),'43b695',.56)
    oval(spine,(0,.098,-.225),(.036,.024,.006),white)
    for i in range(3):
        oval(spine,((i-1)*.038,.142-abs(i-1)*.012,-.223),(.012,.015,.006),white)
    for side in sides:
        line(spine,[(side*.092,.046,-.113),(side*.098,.162,-.149),(side*.126,.266,-.054)],.014,'804335')
    oval(spine,(0,.215,-.19),(.166,.029,.032),'99d642',.47)
    for x in [-.121,-.052,.052,.121]:
        oval(spine,(x,.215,-.19),(.009,.032,.035),'f6d583' if abs(x)<.1 else '417525',.59)
elif spider:
    # Eight jointed legs (four per side) growing from the sides of the body, bent at the knee, feet on the ground.
    for side in sides:
        for k,deg in enumerate([34,10,-14,-40]):
            a=math.radians(deg); dx,dz=math.cos(a),math.sin(a)
            yb=.12-.012*abs(k-1.5)
            base=(side*.15*dx,yb,.115*dz-.01)
            knee=(side*(.15+.22)*dx,yb+.11,(.115+.22)*dz-.01)
            mid=(side*(.15+.31)*dx,yb+.0,(.115+.31)*dz-.01)
            foot=(side*(.15+.37)*dx,-.24,(.115+.37)*dz-.01)
            pts=[base,((base[0]+knee[0])/2,(base[1]+knee[1])/2+.025,(base[2]+knee[2])/2),knee]
            tube('leg',spine,pts,.03,.03,'2a2d36')
            tube('leg',spine,[knee,mid,foot],.024,.024,'2a2d36')
            oval(spine,base,(.036,.036,.036),'2a2d36',.8)
            oval(spine,knee,(.032,.032,.032),'3b3f4b',.7)
            oval(spine,mid,(.025,.025,.025),'3b3f4b',.7)
            oval(spine,((knee[0]+mid[0])/2,(knee[1]+mid[1])/2+.022,(knee[2]+mid[2])/2),(.026,.008,.026),cyan,.7)
            oval(spine,(foot[0],foot[1]+.004,foot[2]),(.017,.022,.017),cyan,.7)
    oval(spine,(0,.185,-.152),(.034,.03,.01),cyan,.7)
    oval(spine,(0,.118,-.152),(.028,.026,.01),cyan,.7)
    # A web-thread line across the chest and a lime belt buckle.
    line(spine,[(-.12,.235,.122),(0,.205,.15),(.12,.235,.122)],.005,cyan)
elif hero=='ninja':
    # Pair of crossed sheathed blades with wrapped grips.
    for side in sides:
        z=-.165+side*.021
        line(spine,[(-side*.15,.016,z),(side*.116,.215,z)],.019,'493278')
        line(spine,[(-side*.15,.016,z-.017),(side*.116,.215,z-.017)],.004,cyan)
        oval(spine,(-side*.15,.016,z),(.018,.021,.021),steel)
        oval(spine,(side*.116,.215,z),(.014,.052,.031),steel,.54,side*.64)
        line(spine,[(side*.116,.215,z),(side*.222,.295,z)],.017,black)
        for k in range(4):
            oval(spine,(side*(.14+.026*k),.233+.0195*k,z),(.006,.019,.019),cyan if k==3 else '9278f6',.72,side*.64)
    for side in sides:
        line(head,[(side*.18,.121,-.221),(side*.061,.082,-.253),(0,.04,-.25)],.006,'5944ac')
elif hero=='astronaut':
    oval(spine,(0,.141,-.22),(.096,.087,.018),navy,.52)
    for side in sides:
        oval(spine,(side*.12,.143,-.202),(.038,.117,.041),blue,.63)
        for y in [.073,.207]:
            oval(spine,(side*.12,y,-.202),(.04,.013,.043),steel,.62)
        oval(spine,(side*.12,.043,-.202),(.027,.018,.03),cyan,.53)
        line(head,[(side*.285,.19,-.133),(side*.18,.252,-.202),(0,.264,-.25)],.009,steel)
    for k in range(4):
        oval(spine,(0,.1+k*.025,-.242),(.057,.007,.006),cyan if k<3 else blue,.52)
    oval(head,(0,.106,-.276),(.109,.038,.011),blue,.46)
    for k in (-1,0,1):
        oval(head,(k*.049,.106,-.286),(.017,.008,.006),cyan,.5)
elif hero=='knight':
    shield=[(-.132,.223),(0,.253),(.132,.223),(.119,.092),(.078,.042),(0,.001),(-.078,.042),(-.119,.092)]
    oval(spine,(0,.142,-.149),(.129,.092,.032),navy,.65)
    badge(spine,shield,-.18,'33317cm',gold,.012)
    badge(spine,[(x*.78,.13+(y-.13)*.79) for x,y in shield],-.191,'3345a2m',steel,.004)
    badge(spine,[(0,.211),(.02,.159),(.065,.137),(.023,.115),(0,.058),(-.023,.115),(-.065,.137),(-.02,.159)],-.202,'ffe780',gold,.004)
    for side in sides:
        line(head,[(side*.299,.135,-.074),(side*.26,.14,-.165),(side*.161,.152,-.234),(0,.15,-.263)],.017,gold)
        for x,z in [(.22,-.213),(.106,-.259)]:
            oval(head,(x*side,.148,z),(.012,.012,.012),gold)
    line(head,[(0,.41,0),(0,.37,-.15),(0,.284,-.229),(0,.151,-.264),(0,-.029,-.232)],.014,gold)
elif hero=='pirate' and kid:
    pass
elif hero=='pirate':
    # Close the back of the raised hat brim, including the swept side panels.
    badge(head,brim,.231,'241b31','965028m',.006)
    for side in sides:
        top=[(side*x,y,z) for x,y,z in [(.381,.325,.235),(.326,.249,.025),(.26,.231,-.184),(.158,.262,-.227),(0,.298,-.25)]]
        base=[(side*x,y,z) for x,y,z in [(.335,.189,.235),(.274,.187,.025),(.198,.184,-.168),(.113,.194,-.21),(0,.203,-.215)]]
        faces=[(k,k+5,k+1) for k in range(4)]+[(k+5,k+6,k+1) for k in range(4)]
        mesh('brim',head,top+base,faces if side<0 else [(a,c,b) for a,b,c in faces],black)
        mesh('lining',head,top+base,faces if side>0 else [(a,c,b) for a,b,c in faces],'492a47')
    # A turned-up hat brim, knotted sash and brass-capped spyglass.
    for side in sides:
        line(head,[(side*.381,.325,.235),(side*.326,.249,.025),(side*.26,.231,-.184),(side*.158,.262,-.227),(0,.298,-.25)],.011,gold)
        oval(head,(side*.275,.181,-.036),(.03,.027,.013),'d42d34')
        oval(head,(side*.279,.176,-.064),(.045,.013,.017),gold)
    oval(head,(-.195,.134,-.159),(.059,.052,.046),'d82435')
    for i in range(2):
        oval(head,(-.214-i*.035,.068,-.168+i*.026),(.033,.092,.026),'ed3642',.61,-.21-i*.46)
    oval(spine,(0,.133,-.147),(.174,.04,.045),'753026',.63,.6)
    for k in [-1,0,1]:
        oval(spine,(k*.123,.133+k*.085,-.149),(.018,.046,.05),gold,.57,.6)
    oval(spine,(.136,.227,-.149),(.014,.033,.036),glass,.67,.6)
elif hero=='dino' and animal:
    kind=animal['tail']
    if kind in ('thin','long','tuft','ringed','thick','bushy'):
        w={'thin':.02,'long':.022,'tuft':.016,'ringed':.04,'thick':.045,'bushy':.065}[kind]
        pts=[(0,.093,-.125),(0,.091,-.165),(.02,.07,-.26),(.06,.06,-.31),(.11,.08,-.36),(.15,.12,-.39)]
        if kind=='long': pts+= [(.18,.18,-.41),(.19,.24,-.40)]
        tube('tail',spine,pts,w,w,animal['coat'])
        tip=pts[-1]
        if kind=='ringed':
            for q in pts[2:5]: oval(spine,q,(w*1.15,w*1.15,w*1.15),'f2d6c0',.8)
        if kind=='tuft': oval(spine,tip,(.035,.045,.035),'2a1418',.8)
        if kind=='bushy':
            oval(spine,tip,(.08,.09,.08),animal['edge'],.8)
            oval(spine,(tip[0]+.02,tip[1]+.05,tip[2]-.02),(.05,.06,.05),animal['belly'],.8)
        if animal.get('spikes'):
            for q in pts[1:5]: oval(spine,(q[0],q[1]+w,q[2]),(.012,.026,.02),animal['edge'],.7)
    elif kind=='rattle':
        # A long tail curling up behind, ending in a beige rattle.
        pts=[(0,.093,-.125),(0,.091,-.165),(.03,.06,-.26),(.09,.05,-.32),(.16,.07,-.33),(.2,.12,-.29),(.2,.18,-.24)]
        tube('tail',spine,pts,.026,.026,animal['coat'])
        for k,q in enumerate([(.2,.2,-.23),(.198,.225,-.222),(.195,.248,-.215)]):
            oval(spine,q,(.03-k*.004,.016,.03-k*.004),'e8d3a0',.8)
        for q in pts[2:6]: oval(spine,(q[0],q[1]+.022,q[2]),(.016,.008,.02),animal['edge'],.8)
    elif kind=='fluke':
        tube('tail',spine,[(0,.091,-.165),(0,.08,-.24),(0,.1,-.3)],.035,.03,animal['coat'])
        for s_ in sides: oval(spine,(s_*.05,.11,-.32),(.06,.015,.035),animal['coat'],.8,s_*.3)
elif hero=='dino' and duck:
    # A short perky duck tail.
    oval(spine,(0,.09,-.18),(.07,.05,.08),coat,.8,0)
    oval(spine,(0,.12,-.24),(.035,.06,.05),coat,.8,.5)
elif hero=='dino':
    # Curved tail, amber dorsal plates and matching scales.
    tube('tail',spine,[(0,.091,-.165),(.018,.069,-.263),(.046,.063,-.299),(.089,.081,-.352),(.117,.103,-.372)],.034,.037,coat)
    oval(spine,(.116,.102,-.37),(.032,.032,.029),edge)
    for x,y,z,r in [(0,.188,-.14,.05),(0,.148,-.226,.042),(.035,.105,-.291,.027),(.087,.115,-.35,.019)]:
        oval(spine,(x,y,z),(.024,r,r*.84),accent)
    for side in sides:
        for x,y,z,r in [(.109,.199,-.234,.029),(.164,.162,-.219,.017),(.132,.13,-.239,.014)]:
            oval(head,(side*x,y,z),(r,r,.012),edge)
elif hero=='cat':
    tail=[(0,.052,-.113),(.008,.016,-.193),(.07,.012,-.228),(.131,.041,-.241),(.158,.096,-.239),(.147,.153,-.223)]
    tube('tail',spine,tail,.027,.027,coat)
    oval(spine,tail[-1],(.033,.047,.033),white)
    for side in sides:
        oval(spine,(side*.052,.185,-.15),(.057,.042,.021),pink,.61,side*.29)
        line(spine,[(side*.014,.176,-.157),(side*.05,.087,-.162)],.015,pink)
    oval(spine,(0,.185,-.166),(.023,.025,.025),gold)
    for side in sides:
        oval(head,(side*.3,.091,.043),(.05,.106,.094),'bd74cb',.74)
        line(head,[(side*.286,.125,-.047),(side*.219,.162,-.2),(0,.194,-.25)],.009,'a5e8ff')
elif hero=='bunny':
    for i in range(7):
        a=i*math.pi*2/7
        oval(spine,(.046*math.cos(a),.078+.046*math.sin(a),-.172),(.029,.029,.031),white)
    oval(spine,(0,.077,-.2),(.046,.048,.03),white)
    for side in sides:
        oval(head,(side*.15,.464,-.041),(.047,.14,.024),'ff7ab6',.87,-side*.21)
        oval(head,(-.109+side*.054,.34,-.119),(.064,.048,.034),'50e7d1',.66,side*.35)
    oval(head,(-.109,.34,-.143),(.026,.027,.024),white)
# Silhouette and costume details that stay visible while moving.
if hero=='bunny':
    oval(head,(0,.088,.19),(.23,.186,.086),'ff77af',.94)
    for s,leg in zip(sides,legs):
        oval(head,(s*.087,.106,.275),(.022,.043,.012),dark,.72)
        oval(head,(s*.087-.006,.124,.286),(.008,.009,.003),white)
        oval(head,(s*.049,.037,.274),(.053,.041,.021),'fff1f8')
        oval(head,(s*.127,.039,.264),(.026,.013,.009),'ef418d')
        oval(leg,(s*.035,-.234,.054),(.108,.089,.139),'ff76bb')
    oval(head,(0,.058,.3),(.018,.012,.01),'b91e65')
    oval(head,(0,-.003,.283),(.017,.018,.009),white,.5)
elif hero=='knight':
    for s in sides:
        line(spine,[(s*.159,.195,.105),(s*.09,.135,.141),(0,.076,.169)],.01,gold)
    badge(spine,[(0,.211),(.044,.164),(0,.11),(-.044,.164)],.174,blue,gold,.008)
elif hero=='panda':
    for s in sides:
        oval(head,(s*.122,.194,.229),(.062,.013,.014),black,.75,s*.34)
        oval(spine,(s*.105,.075,.125),(.041,.03,.017),black,.58,s*.47)
    line(spine,[(0,.04,.151),(0,.233,.14)],.006,steel)
    oval(spine,(0,.182,.159),(.014,.023,.009),gold,.51)
elif hero=='ninja':
    for s in sides:
        line(head,[(s*.272,.134,.197),(s*.311,.137,.117),(s*.322,.153,.034),(s*.302,.167,-.09),(s*.221,.147,-.188)],.006,cyan)
        if not spider: line(head,[(s*.167,.112,.267),(s*.129,.098,.267),(s*.08,.081,.267)],.005,'adffffl')
elif hero=='astronaut':
    for s in sides:
        for n in range(3):
            oval(head,(s*(.27+n*.013),.009,.145-.028*n),(.006,.017,.012),navy,.6,-s*.3)
        oval(legs[(s+1)//2],(s*.035,-.189,.083),(.051,.011,.01),cyan,.51)
    for k in range(4):
        oval(spine,(-.039+k*.026,.063,.161),(.008,.009,.004),blue if k<3 else cyan,.6)
elif hero=='pirate' and not kid:
    for s in sides:
        for j in range(3):
            oval(spine,(s*.082,.107+j*.043,.14),(.011,.011,.009),gold)
    ring(head,-.28,.033,.034,.042,.051,.009,gold)
elif hero=='cat':
    for s in sides:
        star(head,s*.319,.107,.131,.032,'8ffaffl')
        star(spine,s*.094,.112,.135,.023,white)
elif hero=='dino':
    for s in sides:
        # Headphones (Dragon Kun) or the dino's ear frills.
        oval(head,(s*.306,.093,.03),(.061,.102,.089),animal['hp'] if animal else '202026' if dragon or duck else 'fc5631',.84)
        oval(head,(s*.357,.093,.03),(.02,.077,.064),animal['hpl'] if animal else 'ff8a1el' if dragon or duck else gold)
        oval(head,(s*.37,.093,.03),(.018,.053,.047),animal['hp'] if animal else '2a2a30' if dragon or duck else 'e83e14')

def crown(cy):
    # A floating crown above the head (both new heroes have one on their sheets).
    glow='ffc83al'
    pts=[(np.cos(a)*.11,cy,np.sin(a)*.11) for a in np.linspace(0,2*np.pi,24,endpoint=False)]
    line(head,pts,.016,'ffb51am',True)
    for k in range(5):
        a=k*2*np.pi/5+np.pi/2
        x,z=np.cos(a)*.11,np.sin(a)*.11
        oval(head,(x,cy+.055,z),(.026,.06,.026),'ffb51am',.6)
        oval(head,(x,cy+.12,z),(.018,.018,.018),glow)
    oval(head,(0,cy,.112),(.022,.026,.012),'ff5a2al' if dragon else '2fe6ffl')
if dragon:
    # Gold horns, goggles on the brow, wings, a flaming tail tip and a black vest with orange trim.
    for side in sides:
        # Horns rooted in the hood surface: the base sinks into the cowl under a wide collar.
        base=crown_y(side*.15,.06)
        loft(head,[(base-.06,.056,.056,side*.14,.06),(base+.025,.052,.052,side*.15,.06),(base+.1,.034,.034,side*.195,.045),(base+.18,.006,.006,side*.245,.02)],'d8a24a')
        oval(head,(side*.15,base-.004,.06),(.068,.034,.068),'d8a24a',.7)
        oval(head,(side*.15,.40,.14),(.055,.042,.03),'2b2b33m',.7)
        oval(head,(side*.15,.40,.16),(.045,.032,.02),'ff9a3ag',.7)
        oval(head,(side*.13,crown_y(side*.13,0)+.012,.0),(.012,.03,.012),'ff8a1e',.7)
        # Wing: bony arm and a two-sided orange membrane rooted on the back, swept out and back.
        def wz(x): return -.15-.22*max(0.,abs(x)-.04)
        wing=[(side*.04,.25),(side*.24,.43),(side*.52,.47),(side*.47,.3),(side*.38,.18),(side*.22,.12),(side*.04,.13)]
        rim3=[(x,y,wz(x)) for x,y in wing]
        cx=sum(x for x,y in wing)/len(wing); cy=sum(y for x,y in wing)/len(wing)
        n=len(rim3)
        for off,flip,col in [(.004,False,'ff7a3c'),(-.004,True,'e85a2c')]:
            pts=[(x,y,z+off) for x,y,z in rim3]+[(cx,cy,wz(cx)+off)]
            faces=[(n,i,(i+1)%n) for i in range(n)]
            if (side>0)!=flip: faces=[(a,c,b) for a,b,c in faces]
            mesh('wing',spine,pts,faces,col)
        oval(spine,(side*.05,.2,-.15),(.045,.07,.03),'c8361f',.8)
        line(spine,[(side*.04,.25,wz(.04)),(side*.24,.43,wz(.24)),(side*.52,.47,wz(.52))],.014,'c8361f')
        for q in [(.47,.3),(.38,.18),(.22,.12)]:
            line(spine,[(side*.24,.43,wz(.24)),(side*q[0],q[1],wz(q[0]))],.007,'c8361f')
        line(spine,[(side*.07,.25,.135),(side*.09,.06,.14)],.007,'ff8a1e')
        oval(spine,(side*.11,.16,.12),(.05,.1,.04),'1b1a20',.8)
        oval(spine,(side*.12,.11,.135),(.025,.008,.006),'ff8a1el')
    # Flame emblem on the chest.
    patch(spine,[(0,.215),(.03,.16),(.05,.13),(.03,.09),(-.03,.09),(-.05,.13),(-.03,.16)],.155,'ff7a1al')
    patch(spine,[(0,.17),(.018,.13),(.012,.1),(-.012,.1),(-.018,.13)],.158,'ffd040l')
    oval(spine,(0,.072,0),(.19,.022,.148),'1b1a20',.66)
    oval(spine,(0,.072,.15),(.03,.02,.012),'ff8a1e',.45)
    for k,(dy,r) in enumerate([(0,.05),(.04,.035),(.075,.02)]):
        oval(spine,(.125,.105+dy,-.385),(r,r*1.3,r),['ff5a1al','ff9a2al','ffe060l'][k])
    pass  # no crown in game
if kid:
    # Headphones resting around the neck.
    for side in sides:
        oval(spine,(side*.13,.265,.06),(.04,.05,.045),'1c2240',.8)
        oval(spine,(side*.16,.265,.06),(.012,.035,.03),'2fe6ffl')
    line(spine,[(-.13,.29,.06),(-.08,.32,-.06),(0,.33,-.1),(.08,.32,-.06),(.13,.29,.06)],.012,'1c2240')
    pass  # no crown in game

if animal:
    A=animal; C=A['coat']; E=A['edge']
    ears=A.get('ears')
    for side in sides:
        if ears=='point' and A.get('snout')=='wolf':
            # Big tall wolf ears with light inner fur.
            sink=crown_y(side*.27,0)-.03
            loft(head,[(sink,.1,.062,side*.165,.0),(.35,.1,.06,side*.17,.0),(.47,.065,.04,side*.21,-.01),(.63,.006,.006,side*.25,-.03)],C)
            loft(head,[(sink+.03,.06,.01,side*.17,.052),(.38,.06,.01,side*.175,.05),(.47,.04,.008,side*.205,.04),(.57,.004,.004,side*.235,.02)],'8a8f9c')
        elif ears in ('point','point_white'):
            inner='f4f0ea' if ears=='point_white' else 'e8a0a8' if A.get('plush') else A.get('glow','2a2028')
            sink=crown_y(side*.235,0)-.03
            loft(head,[(sink,.068,.047,side*.168,.0),(.38,.065,.045,side*.17,.0),(.45,.042,.03,side*.18,.0),(.52,.006,.006,side*.19,.0)],C)
            loft(head,[(sink+.02,.042,.008,side*.168,.034),(.39,.04,.008,side*.17,.036),(.45,.024,.006,side*.178,.03),(.50,.004,.004,side*.186,.022)],inner)
        elif ears in ('round','round_white'):
            ey=crown_y(side*.2,0)+.035
            oval(head,(side*.2,ey,.0),(.07,.07,.04),C,.85)
            oval(head,(side*.2,ey+.004,.03),(.045,.045,.02),'f2f2f2' if ears=='round_white' else E,.85)
        elif ears=='side':
            oval(head,(side*.27,.32,.04),(.07,.03,.04),C,.85,side*.3)
    if A.get('snout')=='wolf':
        for x,y,ang in [(-.09,.24,.5),(-.03,.22,.15),(.03,.22,-.15),(.09,.24,-.5),(-.06,.17,.3),(.06,.17,-.3),(0,.15,0)]:
            oval(spine,(x,y,.14),(.05,.07,.04),A['belly'],.8,ang)
        for x,ang in [(-.05,.4),(0,0),(.05,-.4)]:
            oval(head,(x,.45,.05),(.035,.07,.035),C,.8,ang)
    if A.get('glow'):
        gl=A['glow']
        line(spine,[(-.1,.25,.14),(-.06,.12,.152),(0,.08,.155)],.006,gl)
        line(spine,[(.1,.25,.14),(.06,.12,.152),(0,.08,.155)],.006,gl)
        oval(spine,(0,.072,.15),(.04,.02,.012),gl,.6)
        line(spine,[(-.19,.072,.0),(0,.072,.152),(.19,.072,.0)],.005,gl)
        for arm,side in zip(arms,sides): line(arm,[(side*.06,-.02,.06),(side*.09,-.12,.07)],.005,gl)
        for leg,side in zip(legs,sides): line(leg,[(side*.034,-.12,.1),(side*.034,-.2,.13)],.005,gl)
        pts=[(np.cos(a)*.205,.075+np.sin(a)*.165,.24) for a in np.linspace(0,2*np.pi,28,endpoint=False)]
        line(head,pts,.007,gl,True)
    if A.get('visor'):
        oval(head,(0,.065,.262),(.2,.05,.04),'1c1c22m',.8)
        oval(head,(0,.065,.287),(.18,.034,.02),A['visor'],.8)
    if A.get('travel'):
        # Goggles on the head, a green scarf and a satchel.
        line(head,[(-.25,.33,-.04),(-.2,.38,.08),(0,.41,.14),(.2,.38,.08),(.25,.33,-.04)],.012,'5a3a24')
        for side in sides:
            oval(head,(side*.075,.4,.15),(.06,.045,.03),'8a5a34m',.7)
            oval(head,(side*.075,.4,.17),(.048,.034,.02),'5ff0e0g',.7)
        oval(spine,(0,.26,.04),(.17,.04,.15),'5f8a3a',.8)
        oval(spine,(.08,.22,.14),(.04,.06,.02),'5f8a3a',.8,.4)
        line(spine,[(-.15,.27,.08),(0,.15,.155),(.13,.04,.12)],.01,'6a4228')
        oval(spine,(.14,.04,.1),(.06,.05,.04),'8a5a34',.7)
        oval(spine,(.14,.06,.14),(.05,.02,.01),'6a4228',.7)
    if A.get('horns'):
        for side in sides:
            loft(head,[(crown_y(side*.24,.02)-.03,.042,.042,side*.195,.02),(.37,.04,.04,side*.2,.02),(.44,.03,.03,side*.27,.02),(.52,.006,.006,side*.29,.0)],'e2d6b0')
    if A.get('fin'):
        oval(head,(0,.47,-.04),(.025,.1,.08),C,.8,0)
        for side in sides: oval(spine,(side*.2,.08,.0),(.12,.03,.06),C,.8,side*.6)
    top=A.get('top')
    if top=='wolf':
        # Wolf head on the hood: muzzle with a black nose over the face, teeth hanging down, eyes on top.
        oval(head,(0,.29,.2),(.2,.07,.1),A['belly'] if A.get('plush') else E,.75)
        oval(head,(0,.31,.27),(.09,.05,.07),A['belly'] if A.get('plush') else E,.8)
        oval(head,(0,.33,.335),(.035,.026,.022),'121216',.8)
        for k in range(-3,4):
            loft(head,[(.26,.014,.01,k*.042,.255),(.215,.002,.002,k*.042,.26)],white)
        for side in sides:
            if A.get('plush'):
                oval(head,(side*.1,.37,.205),(.035,.04,.022),white)
                oval(head,(side*.1,.372,.222),(.02,.025,.01),'121216')
                oval(head,(side*.094,.382,.229),(.006,.007,.004),white)
            else:
                oval(head,(side*.1,.37,.205),(.05,.03,.022),'1a0e08',.8,side*.35)
                oval(head,(side*.1,.37,.22),(.042,.022,.01),A['glow'],.8,side*.35)
        for x,ang in [(-.05,.4),(0,0),(.05,-.4)]:
            oval(head,(x,.45,.05),(.035,.065,.035),C,.8,ang)
        if A.get('plush'):
            for x,y,ang in [(-.07,.22,.4),(0,.2,0),(.07,.22,-.4),(0,.15,0)]:
                oval(spine,(x,y,.142),(.05,.07,.035),A['belly'],.8,ang)
    if top=='cobra':
        # Cobra hood flaring out behind the head, with the cream "spectacle" mark on its back.
        for side in sides:
            for k,yy in enumerate((.22,.1,-.02)): oval(head,(side*(.355-k*.015),yy,-.075),(.028,.04,.012),A['pat'],.8)
        oval(head,(0,.08,-.12),(.41,.33,.045),E,.7)
        oval(head,(0,.08,-.1),(.37,.29,.03),A['belly'],.7)
        oval(head,(0,.2,-.26),(.09,.06,.02),A['belly'],.8)
        for side in sides: oval(head,(side*.045,.2,-.275),(.025,.025,.01),A['pat'],.8)
    if A.get('pattern'):
        # Brown diamonds down the back and bands on the arms.
        for y in [.06,.13,.2]:
            oval(spine,(0,y,-.165),(.045,.03,.012),A['pat'],.8,.78)
        for arm in arms:
            for yy in (-.06,-.12): ring(arm,0,yy,0,.072,.072,.008,A['pat'])
    if top=='snake':
        # Snake head over the hood: eyes on top and two fangs over the face.
        oval(head,(0,.33,.2),(.2,.07,.1),E,.7)
        for side in sides:
            oval(head,(side*.12,.4,.13),(.06,.05,.05),'ffe24a',.8)
            oval(head,(side*.12,.405,.17),(.012,.04,.012),'1a1a10')
            loft(head,[(.28,.02,.014,side*.08,.27),(.2,.002,.002,side*.08,.275)],white)
    elif top=='redpanda':
        oval(head,(0,.34,.17),(.2,.08,.09),'f4ece4',.75)
        for side in sides:
            oval(head,(side*.09,.37,.24),(.022,.026,.012),dark)
            oval(head,(side*.12,.31,.24),(.04,.025,.01),'f4ece4')
        oval(head,(0,.33,.26),(.02,.014,.01),dark)
    elif top=='badger':
        for z in [-.16,-.08,.0,.08,.14,.19]: oval(head,(0,crown_y(0,z)+.004,z),(.05,.03,.06),'f2f2f2',.8)
        oval(head,(0,crown_y(0,.205)+.012,.228),(.03,.02,.016),dark)
        for side in sides: oval(head,(side*.1,crown_y(side*.1,.17)-.008,.185),(.02,.024,.014),dark)
    elif top=='bull':
        oval(head,(0,.33,.22),(.12,.06,.06),'8a3a46',.8)
        ring(head,0,.29,.27,.03,.025,.006,gold)
        for side in sides:
            oval(head,(side*.04,.34,.27),(.012,.012,.008),dark)
            oval(head,(side*.115,crown_y(side*.115,.165)-.008,.18),(.018,.02,.014),dark)
        for x in (-.03,0,.03): oval(head,(x,crown_y(x,.06)+.025,.06),(.03,.05,.03),'3a1a1e',.8)
    if A.get('mask'):
        # Cover the face opening with the animal's face.
        lower=A['belly'] if A['snout']=='orca' else E
        oval(head,(0,.08,.21),(.222,.176,.075),C,.86)
        if A['snout']=='orca':
            oval(head,(0,.02,.235),(.2,.1,.06),'f1f4f8',.8)
            line(head,[(-.15,.05,.27),(-.08,.02,.285),(0,.012,.29),(.08,.02,.285),(.15,.05,.27)],.008,'2a1a26')
            for k in range(-5,6):
                loft(head,[(.045+abs(k)*.003,.008,.006,k*.026,.285-abs(k)*.003),(.025+abs(k)*.003,.001,.001,k*.026,.287-abs(k)*.003)],white)
        elif A['snout']=='croc':
            # A long flat crocodile jaw sticking far out, a toothy grin and nostril bumps on the tip.
            oval(head,(0,.03,.36),(.16,.055,.2),C,.8)
            oval(head,(0,-.035,.34),(.15,.04,.18),A['belly'],.8)
            line(head,[(-.15,-.005,.3),(-.12,-.005,.44),(0,-.005,.54),(.12,-.005,.44),(.15,-.005,.3)],.007,'2a1a16')
            for k in range(-5,6):
                x=k*.026; z=.53-abs(k)*.022
                loft(head,[(-.0,.008,.006,x,z),(-.03,.001,.001,x,z)],white)
            for side in sides:
                oval(head,(side*.04,.085,.52),(.022,.018,.02),E,.8)
                oval(head,(side*.04,.1,.525),(.008,.006,.006),dark)
            for z in (.25,.33,.41): oval(head,(0,.085,z),(.05,.012,.03),E,.8)
        elif A['snout']=='snake':
            # Wide flat snake snout, nostrils and a forked red tongue.
            oval(head,(0,.02,.3),(.15,.06,.1),A['belly'],.8)
            oval(head,(0,.06,.3),(.15,.04,.1),C,.8)
            for side in sides: oval(head,(side*.045,.07,.395),(.01,.007,.006),dark)
            line(head,[(0,-.005,.39),(0,-.01,.45)],.007,'e8203a')
            for side in sides: line(head,[(0,-.01,.45),(side*.022,-.02,.48)],.005,'e8203a')
        elif A['snout']=='wolf':
            # A real wolf muzzle: long snout, big black nose, snarl with fangs, fur cheeks.
            oval(head,(0,.03,.3),(.115,.085,.13),E,.8)
            oval(head,(0,.07,.32),(.08,.05,.11),C,.8)
            oval(head,(0,.075,.425),(.045,.032,.03),'121216',.8)
            oval(head,(0,.085,.445),(.016,.01,.006),'5a5a66')
            line(head,[(0,.045,.43),(0,-.005,.405)],.005,'121216')
            line(head,[(-.08,-.02,.36),(-.03,-.005,.4),(0,-.01,.405),(.03,-.005,.4),(.08,-.02,.36)],.008,'2a1016')
            oval(head,(0,-.05,.33),(.075,.035,.07),A['belly'],.8)
            for side in sides:
                loft(head,[(.0,.014,.01,side*.045,.395),(-.05,.002,.002,side*.045,.39)],white)
                loft(head,[(-.035,.01,.008,side*.035,.375),(.0,.002,.002,side*.035,.38)],white)
                # Fur tufts on the cheeks.
                for k,(y,ang) in enumerate([(.0,.5),(-.06,.8),(.06,.3)]):
                    oval(head,(side*(.2+k*.01),y,.18),(.075,.03,.05),A['belly'],.8,side*ang)
        elif A['snout']=='bear':
            oval(head,(0,.02,.27),(.09,.065,.06),A['belly'],.8)
            oval(head,(0,.05,.32),(.03,.022,.015),'1a1210')
            line(head,[(0,.03,.32),(0,-.01,.32)],.004,'1a1210')
            line(head,[(0,.17,.29),(0,-.1,.28)],.004,E)
        elif A['snout']=='redpanda':
            # White cheeks and muzzle, black nose, a little smile.
            for side in sides: oval(head,(side*.1,.03,.27),(.08,.06,.04),'f4ece4',.8)
            oval(head,(0,.04,.29),(.07,.05,.04),'f4ece4',.8)
            oval(head,(0,.06,.33),(.028,.02,.014),'161212')
            line(head,[(-.035,.02,.322),(-.015,.004,.326),(0,.01,.327),(.015,.004,.326),(.035,.02,.322)],.005,'3a1a14')
        elif A['snout']=='cat':
            if A.get('muzzle'):
                # Light muzzle (two whisker pads and a chin) and a pink nose so the face reads on the black coat.
                M=A['muzzle']
                for side in sides: oval(head,(side*.045,.03,.272),(.062,.048,.045),M,.8)
                oval(head,(0,-.015,.262),(.05,.035,.035),M,.8)
                oval(head,(0,.065,.312),(.03,.02,.014),'ff8fbc')
                line(head,[(0,.048,.315),(0,.02,.318)],.004,'2a2934')
                for side in sides:
                    for k in (-1,1):
                        line(head,[(side*.07,.03+k*.012,.31),(side*.15,.035+k*.028,.29)],.003,'e8e6f2')
            else:
                oval(head,(0,.02,.27),(.07,.05,.05),E,.8)
                oval(head,(0,.04,.315),(.02,.014,.01),'8a4ac0')
        eyes=A.get('eyes')
        for side in sides:
            if eyes=='x':
                oval(head,(side*.09,.12,.285),(.04,.04,.01),'ff9a3a',.8)
                line(head,[(side*.09-.022,.1,.295),(side*.09+.022,.14,.295)],.006,'5a3018')
                line(head,[(side*.09-.022,.14,.295),(side*.09+.022,.1,.295)],.006,'5a3018')
            elif eyes=='orca':
                oval(head,(side*.12,.12,.27),(.05,.03,.015),'f1f4f8',.8)
                oval(head,(side*.1,.11,.28),(.022,.026,.01),'3a7cff')
                oval(head,(side*.1,.11,.287),(.01,.012,.005),'101018')
            elif eyes=='croc':
                # Eyes on raised bumps on top of the head.
                oval(head,(side*.1,.22,.22),(.065,.055,.06),C,.8)
                oval(head,(side*.1,.235,.268),(.038,.032,.014),'ffd23a')
                oval(head,(side*.1,.235,.28),(.007,.026,.004),'101010')
                oval(head,(side*.1,.27,.25),(.06,.015,.03),E,.8,side*.25)
            elif eyes=='snake':
                # Big glossy eyes with slit pupils, set wide and slanted.
                oval(head,(side*.115,.15,.265),(.06,.045,.02),'1a1208',.8,-side*.3)
                oval(head,(side*.115,.15,.278),(.05,.036,.012),'b8f03a',.8,-side*.3)
                oval(head,(side*.115,.15,.288),(.008,.03,.004),'101010')
                oval(head,(side*.1,.165,.292),(.009,.008,.003),white)
            elif eyes and A['snout']=='wolf':
                # Big glowing angry eyes under heavy brows.
                oval(head,(side*.095,.15,.27),(.055,.036,.02),'1a0e08',.8,side*.3)
                oval(head,(side*.095,.15,.282),(.045,.026,.012),eyes,.8,side*.3)
                oval(head,(side*.095,.148,.29),(.014,.02,.006),'1a0e08')
                oval(head,(side*.095,.192,.282),(.075,.022,.03),'24262e',.8,side*.5)
            elif eyes=='cute':
                oval(head,(side*.085,.12,.283),(.03,.034,.012),'161212')
                oval(head,(side*.078,.132,.293),(.009,.01,.004),white)
                oval(head,(side*.09,.178,.282),(.026,.014,.008),'f4ece4',.8)
            elif eyes and eyes.startswith('visor:'):
                if side>0:
                    oval(head,(0,.12,.27),(.19,.045,.03),'101016m',.8)
                    oval(head,(0,.12,.292),(.16,.026,.012),eyes[6:],.8)
            elif eyes and A.get('muzzle'):
                # Big bright cat eyes with a slit pupil and a white highlight.
                oval(head,(side*.095,.135,.278),(.066,.05,.014),'0c0b10',.8,side*.22)
                oval(head,(side*.095,.135,.288),(.058,.043,.012),eyes,.8,side*.22)
                oval(head,(side*.095,.133,.298),(.011,.034,.005),'14121a')
                oval(head,(side*.095-.02,.152,.302),(.014,.014,.005),'ffffffl')
                oval(head,(side*.095+.018,.118,.301),(.006,.006,.003),'ffffffl')
                oval(head,(side*.1,.198,.284),(.062,.013,.02),C,.8,side*.4)
            elif eyes:
                # Glowing, determined eyes (outer corners up, brows pulled down to the nose).
                oval(head,(side*.09,.12,.283),(.045,.028,.012),eyes,.8,side*.3)
                oval(head,(side*.09,.12,.29),(.016,.016,.006),'fff2c0l')
                oval(head,(side*.09,.16,.287),(.06,.016,.02),C,.8,side*.45)

def bake():
    # Vertex ambient occlusion in rest pose. Sample a depth atlas from a
    # Fibonacci sphere. Keep trim on articulated seams free to move in play.
    groups=[]
    def frame(j):
        if j==0: return np.zeros(3),np.ones(3)
        parent=next(i for i,n in enumerate(g['nodes']) if j in n.get('children',[]))
        origin,scale=frame(parent)
        n=g['nodes'][j]
        return origin+scale*np.array(n.get('translation',[0,0,0])),scale*np.array(n.get('scale',[1,1,1]))
    for (j,style),pieces in parts.items():
        if style=='l' or g['nodes'][j]['name']=='Headset':continue
        origin,scale=frame(j)
        for p,n,c,f in pieces:groups.append((p*scale+origin,n,c,f))
    world=np.vstack([p for p,n,c,f in groups])
    normal=np.vstack([n for p,n,c,f in groups])
    triangles=np.vstack([p[f] for p,n,c,f in groups])
    extent=np.max(np.linalg.norm(triangles-np.roll(triangles,1,axis=1),axis=2),axis=1)
    samples=[world]
    for d in (2,4,8,16,32):
        tri=triangles[(extent>.006*d) & (extent<=.012*d if d<32 else True)]
        if not len(tri):continue
        i,j=np.tril_indices(d+1)
        w=np.column_stack((d-i,i-j,j))/d
        samples.append((w@tri).reshape(-1,3))
    cloud=np.vstack(samples).astype('f')
    test=(world+.012*normal).astype('f')
    occ=np.zeros(len(world))
    weights=np.zeros(len(world))
    for k in range(40):
        y=(k+.5)/20-1
        si,co=math.sin(2.39996*k),math.cos(2.39996*k)
        r=math.sqrt(1-y*y)
        front=np.array([r*co,y,r*si],dtype='f')
        right=np.array([-si,0,co],dtype='f')
        up=np.cross(front,right)
        basis=np.stack([right*103,up*103,front],axis=1)
        def project(points):
            x,y,z=(points@basis).T
            return (x+161).astype(int)*324+(y+161).astype(int),z
        depth=np.full(324*324,-10,dtype='f')
        at,z=project(cloud)
        np.maximum.at(depth,at,z)
        at,z=project(test)
        alignment=np.clip(normal@front,0,1)
        diff=depth[at]-z
        occ+=alignment*(diff>.004)*np.clip(1.22-1.9*diff,.15,1)
        weights+=alignment
    shade=1-.85*np.clip(occ/np.maximum(1,weights),0,1)
    start=0
    for p,n,c,f in groups:
        c*=shade[start:start+len(p),None]
        start+=len(p)

bake()
finish()


def quaternion(x,y=0,z=0):
    a,b,c=np.sin(np.array([x,y,z])*.5)
    d,e,f=np.cos(np.array([x,y,z])*.5)
    return [a*e*f+d*b*c,d*b*f-a*e*c,d*e*c+a*b*f,d*e*f-a*b*c]

def clip(name,duration,poses):
    keys=np.linspace(0,duration,len(poses))
    time=accessor(keys,"SCALAR","<f4",5126,bounds=True)
    anim=dict(name=name,samplers=[],channels=[])
    for i,target in enumerate([spine,head,*arms,*legs]):
        rotations=[quaternion(*pose[i]) if isinstance(pose[i],tuple) else quaternion(pose[i]) for pose in poses]
        out=accessor(rotations,"VEC4","<f4",5126)
        anim["samplers"].append(dict(input=time,output=out,interpolation="LINEAR"))
        anim["channels"].append(dict(sampler=i,target=dict(node=target,path="rotation")))
    g["animations"].append(anim)

rest=[0]*6
# Relaxed, outward planted stance. Arms and head move out of phase.
stance={'panda':.14,'pirate':.16,'ninja':.21,'hoodie':.12,'knight':.15,'astronaut':.10,'cat':.11,'dino':.105,'banana':.04,'bunny':.1}[hero]
def breathe(t):
    a=math.sin(t*2*math.pi)
    b=math.cos(t*2*math.pi)
    return [(.032+.021*b,.026*a,.018*a),(-.073-.036*b,.078*a,-.035*a),
            (-.17+.055*a,-.1,-stance-.034*b),(-.086-.042*a,.08,stance+.023*b),
            (0,-.18,-.041),(0,.19,.041)]
clip("idle",3.25,[breathe(i/12) for i in range(13)])
# Short sprinter's stride. Counter-rotate chest, head, hips and pumping fists.
run=[]
for phase in np.linspace(0,2*np.pi,13):
    stride=math.sin(phase)
    rise=math.cos(2*phase)
    run.append([(.27+.04*rise,.18*stride,.075*stride),(-.19,-.115*stride,-.046*stride),
        (-.30-1.03*stride,0,-.18),(-.30+1.03*stride,0,.18),
        (.94*stride+.07,0,-.055),(-.94*stride+.07,0,.055)])
clip("run",.43,run)
clip("jump",.78,[rest,[.12,-.1,-.54,-.55,.24,-.36],[-.10,.16,-1.03,-.94,-.52,.32],rest])
clip("push",.37,[rest,[.12,-.08,-1.3,-1.25,.18,-.19],[.05,0,-.66,-.58,.08,0],rest])
clip("dash",.35,[rest,[.36,-.26,.47,.40,-.42,.38],rest])
clip("hit",.35,[rest,[-.28,.32,-.27,.19,-.22,.20],rest])
clip("fall",.82,[rest,[(-.51,0,.24),.15,(-1.1,0,-.47),(-1.1,0,.47),.34,-.32],[(-.87,0,.48),-.15,-.45,-.68,.12,-.09]])
clip("victory",1.10,[rest,[.05,-.15,(-2.42,0,-.22),(-2.45,0,.22),.03,-.04],[-.03,.12,-1.78,-2.45,-.04,.04],[.05,-.15,-2.45,-2.43,0,0],rest])

g["buffers"]=[dict(byteLength=len(binary))]
data=json.dumps(g,separators=(",",":")).encode()
data+=b" "*(-len(data)%4)
glb=struct.pack("<4sIIII",b"glTF",2,28+len(data)+len(binary),len(data),0x4e4f534a)+data+struct.pack("<II",len(binary),0x004e4942)+binary

folder=project/'public/assets/models/royale'
folder.mkdir(exist_ok=True)
(folder/(name+'.glb')).write_bytes(glb)
print(name,len(glb),len(g['meshes']))
