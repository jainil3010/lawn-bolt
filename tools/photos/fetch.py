"""Downloads the 14 Poly Haven originals (CC0, about 72 MB) into the folder you name.
Usage: python fetch.py <folder>"""
import json,urllib.request,os,hashlib,sys
from urllib.parse import urlparse
root=sys.argv[1]; UA={'User-Agent':'lawn-asset-fetch/1.0'}
def op(u): return urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=120)
def files(i): return json.load(op('https://api.polyhaven.com/files/'+i))
total=0
def grab(e,rel):
    global total
    u=e['url']; assert urlparse(u).scheme=='https' and urlparse(u).hostname.endswith('polyhaven.org'),u
    p=os.path.realpath(os.path.join(root,rel)); assert p.startswith(os.path.realpath(root)+os.sep),p
    os.makedirs(os.path.dirname(p),exist_ok=True)
    b=op(u).read(); assert len(b)==e['size'] and hashlib.md5(b).hexdigest()==e['md5'],('bad',rel)
    open(p,'wb').write(b); total+=len(b)
for i,r in dict(overgrown_concrete_pavers='2k',dirt_floor='2k',short_bricks_floor='1k',weathered_brown_planks='2k',leafy_grass='1k',bark_brown_02='1k').items():
    f=files(i)
    for k,n in(('Diffuse','diff'),('nor_gl','nor'),('Rough','rough')): grab(f[k][r]['jpg'],f'tex/{i}/{n}.jpg')
    print(i,'ok')
grab(files('suburban_garden')['hdri']['4k']['hdr'],'sky/suburban_garden_4k.hdr'); print('sky ok')
for i in 'rubber_duck_toy planter_pot_clay rock_moss_set_02 garden_gnome watering_can_metal_01 garden_hose_wall_mounted_01 wooden_picnic_table'.split():
    g=files(i)['gltf']['1k']['gltf']; grab(g,f'models/{i}/{i}.gltf')
    for rel,e in g['include'].items(): grab(e,f'models/{i}/{rel}')
    print(i,'ok')
print('MB',round(total/1e6,1))
