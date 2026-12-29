"""Downloads the free props and materials of the kite shop from Poly Haven (CC0) into $SHOP_WORK/ph and $SHOP_WORK/tx.
   Then: art.py, shop.py bake day 2048 110, shop.py bake lamps 2048 110, pack.py <assets>. art.py also wants the fonts in $SHOP_WORK/fonts"""
import json,os,sys,urllib.request,concurrent.futures as cf
R=os.environ['SHOP_WORK'].rstrip('/')+'/'; H={'User-Agent':'Mozilla/5.0'}
def get(u): return urllib.request.urlopen(urllib.request.Request(u,headers=H),timeout=60).read()
def model(n):
    try:
        f=json.loads(get('https://api.polyhaven.com/files/'+n)); g=f['gltf']['1k']['gltf']; d=R+'ph/'+n; os.makedirs(d,exist_ok=True); todo={n+'.gltf':g['url'],**{k:v['url'] for k,v in g['include'].items()}}
        for k,u in todo.items():
            p=os.path.normpath(os.path.join(d,k)); assert p.startswith(d+'/'); os.makedirs(os.path.dirname(p),exist_ok=True)
            if not os.path.exists(p): open(p,'wb').write(get(u))
        j=json.load(open(d+'/'+n+'.gltf')); t=sum(j['accessors'][p['indices']]['count']//3 for m in j['meshes'] for p in m['primitives']); return f'{n}: {t} tris, {len(j["meshes"])} parts'
    except Exception as e: return f'{n} FAILED {e!r}'
def tex(n):
    try:
        f=json.loads(get('https://api.polyhaven.com/files/'+n)); o=[]
        for k,s in (('Diffuse','diff'),('nor_gl','nor'),('Rough','rough')):
            if k in f and 'jpg' in f[k]['1k']: open(f'{R}tx/{n}_{s}.jpg','wb').write(get(f[k]['1k']['jpg']['url'])); o.append(s)
        return n+' '+','.join(o)
    except Exception as e: return f'{n} FAILED {e!r}'
M='CashRegister_01 boombox bar_chair_round_01 potted_plant_04 pachira_aquatica_01 calathea_orbifolia_01 planter_pot_clay fishermans_hat life_jacket lifebuoy bronze_shark_statue Ukulele_01 wicker_basket_01 wicker_basket_02 wall_clock metal_toolbox tire_pump plastic_crate_02 lambis_shell round_spectacles vintage_suitcase modified_thermos wine_barrel_01'.split()
T='green_rough_planks white_planks_clean raw_plank_wall oak_veneer_01 wood_table_worn wood_floor_worn weathered_planks corrugated_iron_03 cotton_jersey hessian_230 wood_peeling_paint_weathered'.split()
with cf.ThreadPoolExecutor(8) as x:
    for r in x.map(model,M): print(r)
    for r in x.map(tex,T): print(r)
