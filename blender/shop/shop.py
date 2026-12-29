"""The kite shop: room, porch, furniture, stock and scanned props, one mesh with baked light.   python shop.py preview <out.png> <cam> [w h spp] | bake <size> <spp> | export"""
import bpy, bmesh, sys, os, json, math, random, numpy as np
from mathutils import Vector, Matrix, Quaternion
R=os.environ['SHOP_WORK'].rstrip('/')+'/'; G=os.path.abspath(os.path.join(os.path.dirname(__file__),'../..'))+'/'; rnd=random.Random(7); ART=json.load(open(R+'art.json')); pi=math.pi
bpy.ops.wm.read_factory_settings(use_empty=True)
import warnings; warnings.filterwarnings('ignore'); import addon_utils; addon_utils.enable('cycles'); scene=bpy.context.scene; scene.render.engine='CYCLES'
D,W,DOOR=2.9,3.9,2.0; TOP,RIDGE=2.75,4.35; SL=(RIDGE-TOP)/(W+.05)
P=lambda u,y,w: Vector((u,-w,y))                                                     # the game's axes: inland, up, along the beach
# ---------- surfaces: metres per tile and which way the boards run in the picture
TILE={'floor':('wood_floor_worn',1.9,'h'),'siding':('green_rough_planks',1.15,'h'),'white':('white_planks_clean',1.5,'v'),'pallet':('raw_plank_wall',2.1,'h'),'oak':('oak_veneer_01',.9,'v'),'table':('wood_table_worn',1.3,'h'),'dark':('weathered_planks',1.3,'v'),'iron':('corrugated_iron_03',1.5,'v'),'cloth':('cotton_jersey',.35,'v'),'hessian':('hessian_230',.5,'v'),'peel':('wood_peeling_paint_weathered',1.1,'h'),'plain':(None,.6,'h')}
LAY=list(TILE)+['art']; CELLS=[]                                                    # scanned props: four to a layer
BM={}; GLOW={}
def bm_of(l):
    if l not in BM: b=bmesh.new(); BM[l]=(b,b.loops.layers.uv.new('UVMap'),b.loops.layers.float_color.new('Tint'))
    return BM[l]
def outward(l,n0,c):                                                                    # turn the faces made since n0 away from the middle of their shape
    b,U,T=bm_of(l); b.faces.ensure_lookup_table(); F=b.faces[n0:]; [f.normal_update() for f in F]; m=sum((f.calc_center_median() for f in F),Vector())/len(F) if c is None else c
    Z=[v.co.z for f in F for v in f.verts]; mz=(min(Z)+max(Z))/2
    def away(f): q=f.calc_center_median(); return Vector((0,0,q.z-mz)) if c is None and abs(f.normal.z)>.75 else q-(Vector((m.x,m.y,q.z)) if c is None else m)
    [f.normal_flip() for f in F if f.normal.dot(away(f))<0]
def face(l,pts,uv,tint=(1,1,1),smooth=False):
    b,U,T=bm_of(l); f=b.faces.new([b.verts.new(p) for p in pts]); f.smooth=smooth
    for lp,q in zip(f.loops,uv): lp[U].uv=q; lp[T]=(*tint,1)
    return f
AX={'u':0,'y':2,'w':1}
def tone(c,k=.08): q=1+rnd.uniform(-k,k); return tuple(max(0,x*q) for x in c)
def solid(l,bm,tint,grain='u',smooth=False,scale=None,off=None,m=None):                   # any mesh, boards or cloth laid on by direction
    b,U,T=bm_of(l); s=scale or TILE[l][1]; hv=TILE[l][2]; off=off or (rnd.random(),rnd.random()); g=AX[grain]; vm={}; m=m or Matrix()
    for v in bm.verts: vm[v]=b.verts.new(m@v.co)
    for f in bm.faces:
        n=f.normal; a=max(range(3),key=lambda i:abs(n[i])); o=[i for i in range(3) if i!=a]; al=g if g in o else o[0]; ac=[i for i in o if i!=al][0]
        try: k=b.faces.new([vm[v] for v in f.verts])
        except ValueError: continue
        k.smooth=smooth or f.smooth
        for lp,v in zip(k.loops,f.verts): x,y=v.co[al]/s+off[0],v.co[ac]/s+off[1]; lp[U].uv=(x,y) if hv=='h' else (y,x); lp[T]=(*tint,1)
    bm.free()
def box(l,u0,u1,y0,y1,w0,w1,tint=(1,1,1),grain=None,bev=.006,rot=None,k=.07,scale=None,off=None):
    c=P((u0+u1)/2,(y0+y1)/2,(w0+w1)/2); sz=(abs(u1-u0),abs(w1-w0),abs(y1-y0)); grain=grain or 'uwy'[max(range(3),key=lambda i:sz[i])]; bm=bmesh.new(); bmesh.ops.create_cube(bm,size=1); bmesh.ops.scale(bm,vec=sz,verts=bm.verts)
    if bev and min(sz)>bev*2.2: bmesh.ops.bevel(bm,geom=bm.edges[:],offset=bev,segments=1,affect='EDGES')
    M=Matrix.Translation(c)@((rot or Quaternion()).to_matrix().to_4x4()); bmesh.ops.transform(bm,matrix=M,verts=bm.verts); bm.normal_update(); solid(l,bm,tone(tint,k),grain,scale=scale,off=off)
def beam(l,a,b,t,h,tint,k=.08):                                                       # square timber between two points
    a,b=P(*a),P(*b); d=b-a; L=d.length; bm=bmesh.new(); bmesh.ops.create_cube(bm,size=1); bmesh.ops.scale(bm,vec=(t,h,L),verts=bm.verts); bmesh.ops.bevel(bm,geom=bm.edges[:],offset=.008,segments=1,affect='EDGES'); s=TILE[l][1]; bm.normal_update(); q=d.to_track_quat('Z','Y'); up=Vector((0,0,1)); m=Matrix.Translation((a+b)/2)@q.to_matrix().to_4x4(); b_,U,T=bm_of(l); vm={v:b_.verts.new(m@v.co) for v in bm.verts}; o=(rnd.random(),rnd.random()); tt=tone(tint,k)
    for f in bm.faces:
        g=b_.faces.new([vm[v] for v in f.verts]); ac=0 if abs(f.normal.y)>abs(f.normal.x) else 1
        for lp,v in zip(g.loops,f.verts): x,y=v.co.z/s+o[0],v.co[ac]/s+o[1]; lp[U].uv=(x,y) if TILE[l][2]=='h' else (y,x); lp[T]=(*tt,1)
    bm.free()
def tube(l,pts,r,n=8,tint=(1,1,1),cap=True,close=False):
    V=[Vector(p) for p in pts]; b,U,T=bm_of(l); rings=[]; prev=None; N=len(V)
    for i,p in enumerate(V):
        t=((V[(i+1)%N]-V[i-1]) if close else (V[min(i+1,N-1)]-V[max(i-1,0)])).normalized(); a=(prev-t*prev.dot(t)) if prev else t.cross(Vector((0,0,1)) if abs(t.z)<.9 else Vector((1,0,0))); a.normalize(); prev=a; c=t.cross(a); rr=r[i] if hasattr(r,'__len__') else r; rings.append([b.verts.new(p+(a*math.cos(k/n*2*pi)+c*math.sin(k/n*2*pi))*rr) for k in range(n)])
    for i in range(N if close else N-1):
        A,B=rings[i],rings[(i+1)%N]
        for k in range(n):
            f=b.faces.new((A[k],A[(k+1)%n],B[(k+1)%n],B[k])); f.smooth=True
            for lp,q in zip(f.loops,((i,k),(i,k+1),(i+1,k+1),(i+1,k))): lp[U].uv=(q[0]*.13,q[1]*.05); lp[T]=(*tint,1)
    if cap and not close:
        for g in (rings[0][::-1],rings[-1]):
            f=b.faces.new(g)
            for lp in f.loops: lp[U].uv=(.5,.5); lp[T]=(*tint,1)
def lathe(l,c,prof,n,tint,sx=1,sz=1,m=None):
    b,U,T=bm_of(l); n0=len(b.faces); lathe_(l,c,prof,n,tint,sx,sz,m); outward(l,n0,None) if not m else None
def lathe_(l,c,prof,n,tint,sx=1,sz=1,m=None):                                                # turned shapes: [(radius, height)...] around a point
    b,U,T=bm_of(l); m=m or Matrix(); rs=[]
    for r,y in prof: rs.append([b.verts.new(P(*c)+m@Vector((math.cos(k/n*2*pi)*r*sx,math.sin(k/n*2*pi)*r*sz,y))) for k in range(n)])
    for i in range(len(rs)-1):
        for k in range(n):
            f=b.faces.new((rs[i][k],rs[i][(k+1)%n],rs[i+1][(k+1)%n],rs[i+1][k])); f.smooth=True
            for lp,q in zip(f.loops,((k,i),(k+1,i),(k+1,i+1),(k,i+1))): lp[U].uv=(q[0]/n*2,prof[q[1]][1]/.6); lp[T]=(*tint,1)
def art(name,c,right,up,w,h,tint=(1,1,1),part=None,cut=False,n=1,bend=None):                # a picture on a wall. c: centre; right, up: unit vectors in game axes; part: (i,j,nx,ny) one piece of the sheet
    x0,y0,x1,y1=ART[name]
    if part: i,j,nx,ny=part; x0,x1=x0+(x1-x0)*i/nx,x0+(x1-x0)*(i+1)/nx; y1,y0=y1-(y1-y0)*j/ny,y1-(y1-y0)*(j+1)/ny
    e=.0004; x0+=e; y0+=e; x1-=e; y1-=e; r,q,o=P(*right),P(*up),P(*c)
    for k in range(n):
        a,b=k/n,(k+1)/n; z=lambda t: (r.cross(q))*(bend(t) if bend else 0); face('cut' if cut else 'art',[o+r*((a-.5)*w)-q*(h/2)+z(a),o+r*((b-.5)*w)-q*(h/2)+z(b),o+r*((b-.5)*w)+q*(h/2)+z(b),o+r*((a-.5)*w)+q*(h/2)+z(a)],[(x0+(x1-x0)*a,y0),(x0+(x1-x0)*b,y0),(x0+(x1-x0)*b,y1),(x0+(x1-x0)*a,y1)],tint)
def glow(name,bm_fn): pass
# ---------- scanned props
def prop(n,pos,yaw=0,scale=1,tris=1500,tint=(1,1,1),rx=0,rz=0,sit=True,parts=None,name=None,px=256):
    tris=int(tris*TR)
    before=set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=f'{R}ph/{n}/{n}.gltf'); new=[o for o in bpy.data.objects if o not in before]; ms=[o for o in new if o.type=='MESH' and (not parts or any(o.name.endswith(p) for p in parts))]
    dg=bpy.context.evaluated_depsgraph_get(); allv=[]; items=[]; total=sum(len(o.data.polygons) for o in ms)
    if os.environ.get('LIST'): print(n,[o.name for o in ms])
    for o in ms:
        me=o.data; me.transform(o.matrix_world); r=min(1,tris/max(1,total)); t=bpy.data.objects.new('t',me); scene.collection.objects.link(t)
        if r<1: w=t.modifiers.new('w','WELD'); w.merge_threshold=1e-5; d=t.modifiers.new('d','DECIMATE'); d.ratio=r
        dg=bpy.context.evaluated_depsgraph_get(); e=bpy.data.meshes.new_from_object(t.evaluated_get(dg)); items.append((e,[x.name.split('.')[0] if x else '' for x in me.materials],[x for x in me.materials])); allv+=[v.co.copy() for v in e.vertices]; bpy.data.objects.remove(t)
    for o in new:
        if o.name in bpy.data.objects: bpy.data.objects.remove(o)
    lo=Vector([min(v[i] for v in allv) for i in range(3)]); hi=Vector([max(v[i] for v in allv) for i in range(3)]); c=(lo+hi)/2; low=[v for v in allv if v.z<lo.z+.02*(hi.z-lo.z)+.004] if parts else []; c=sum(low,Vector())/len(low) if low else c; base=Vector((c.x,c.y,lo.z if sit else c.z))
    M=Matrix.Translation(P(*pos))@Matrix.Rotation(-yaw,4,'Z')@Matrix.Rotation(rx,4,'X')@Matrix.Rotation(rz,4,'Y')@Matrix.Scale(scale,4)@Matrix.Translation(-base); cnt=0
    for e,names,mats in items:
        uvl=e.uv_layers.active
        for f in e.polygons:
            mt=mats[f.material_index] if f.material_index<len(mats) else None; im=None
            if mt and mt.use_nodes:
                for nd in mt.node_tree.nodes:
                    if nd.type=='BSDF_PRINCIPLED':
                        lk=nd.inputs['Base Color'].links; src=lk[0].from_node if lk else None
                        while src and src.type!='TEX_IMAGE': src=next((i.links[0].from_node for i in src.inputs if i.links),None)
                        im=src.image if src else None; col=tuple(nd.inputs['Base Color'].default_value)[:3]
            if im is None: l,cellv='plain',None
            else:
                p=os.path.basename(bpy.path.abspath(im.filepath)); key=(n,p)
                if key not in CELLS: CELLS.append(key)
                i=CELLS.index(key); l='props'; cellv=(i%4%2*.5,i%4//2*.5,i//4)
            b,U,T=bm_of(l); 
            try: k=b.faces.new([b.verts.new(M@e.vertices[v].co) for v in f.vertices])
            except ValueError: continue
            k.smooth=True; cnt+=len(f.vertices)-2
            for lp,li in zip(k.loops,f.loop_indices):
                q=uvl.data[li].uv; lp[T]=(*(tint if im else tuple(a*b for a,b in zip(col,tint))),1)
                if cellv: x,y=q.x-math.floor(q.x) if not 0<=q.x<=1 else q.x,q.y-math.floor(q.y) if not 0<=q.y<=1 else q.y; lp[U].uv=(cellv[2]+cellv[0]+.004+x*.492,cellv[1]+.004+y*.492)   # the whole part of x is the layer
                else: lp[U].uv=(.5,.5)
    print(f'{n}: {total} -> {cnt} tris, size {[round(x*scale,2) for x in (hi-lo)]}',flush=True)
TR=float(os.environ.get('TR','.72'))
WOODS=[(1.,1.,1.),(.9,.88,.84),(1.05,1.,.94)]; BLACK=(.022,.023,.025); CREAM=(.86,.80,.68); TEAL=(.075,.27,.285); STEEL=(.42,.43,.44)
Y0=.0
def room():
    # floor, a sloping porch, foundations
    face('floor',[P(-D-.35,0,-W),P(-D-.35,0,W),P(D,0,W),P(D,0,-W)],[(-W/1.9,-D/1.9),(W/1.9,-D/1.9),(W/1.9,D/1.9),(-W/1.9,D/1.9)],(1.12,1.24,1.42))
    n=9
    for i in range(n): a,b=i/n,(i+1)/n; u0,u1=-D-1.52+a*1.17,-D-1.52+b*1.17-.012; y0,y1=-.40+a*.40,-.40+b*.40; q=Quaternion((0,1,0),-math.atan2(.40/n,1.17/n)); box('dark',u0,u1,(y0+y1)/2-.045,(y0+y1)/2,-DOOR-.55,DOOR+.55,(1.5,1.35,1.15),'w',.006,q)
    for s in (-1,1): box('dark',-D-1.45,-D-.3,-.75,-.02,s*(DOOR+.50)-.05,s*(DOOR+.50)+.05,(1.2,1.1,1.),'u'); box('dark',-D-1.55,-D-.02,-.95,-.06,s*3.35-.62,s*3.35+.62,(1.3,1.2,1.05),'w',0); [box('dark',-D-1.55+i*.19,-D-1.375+i*.19,-.06,-.01,s*3.35-.66,s*3.35+.66,(1.5,1.35,1.15),'w') for i in range(8)]
    box('dark',-D-.3,D+.1,-1.4,-.06,-W-.02,W+.02,(.7,.62,.55),'w',0)
    # inside skin of the walls
    def wall(l,a,b,y0,y1,nrm,tint,gr): 
        s=TILE[l][1]; A,B=P(*a),P(*b); L=(B-A).length; pts=[A+Vector((0,0,y0)),B+Vector((0,0,y0)),B+Vector((0,0,y1)),A+Vector((0,0,y1))]; uv=[(0,y0/s),(L/s,y0/s),(L/s,y1/s),(0,y1/s)]
        if (gr=='h')!=(TILE[l][2]=='h'): uv=[(q,p) for p,q in uv]
        nn=(pts[1]-pts[0]).cross(pts[2]-pts[0]); 
        if nn.dot(P(*nrm))<0: pts,uv=pts[::-1],uv[::-1]
        face(l,pts,uv,tint)
    wall('pallet',(-D,0,-W),(D,0,-W),0,TOP+.05,(0,0,1),(1.08,1.05,1.0),'h'); wall('white',(-D,0,W),(D,0,W),0,TOP+.05,(0,0,-1),(1.02,1.0,.95),'v'); wall('white',(D,0,-W),(D,0,W),0,TOP,(-1,0,0),(.14,.50,.52),'v')
    for s in (-1,1): wall('white',(-D,0,s*DOOR),(-D,0,s*W),0,TOP,(1,0,0),(1.02,1.0,.95),'v')
    wall('white',(-D,0,-DOOR),(-D,0,DOOR),2.42,TOP,(1,0,0),(1.02,1.,.95),'v')
    # gables, inside and out, and the ceiling between the rafters
    for u,nx,l,t in ((D,-1,'white',(.14,.50,.52)),(-D,1,'white',(1.02,1.,.95)),(D+.1,1,'siding',(.75,1.0,1.02)),(-D-.1,-1,'siding',(.75,1.0,1.02))):
        s=TILE[l][1]; pts=[P(u,TOP,-W-.05),P(u,TOP,W+.05),P(u,RIDGE,0)]; uv=[((-W-.05)/s,TOP/s),((W+.05)/s,TOP/s),(0,RIDGE/s)]; uv=[(b,a) for a,b in uv] if TILE[l][2]=='v' else uv
        if (pts[1]-pts[0]).cross(pts[2]-pts[0]).x*nx<0: pts,uv=pts[::-1],uv[::-1]
        face(l,pts,uv,t)
    for s in (-1,1):
        L=math.hypot(W+.75,(W+.75)*SL); 
        for l,dy,t,nz in (('white',0,(1.02,.86,.68),-1),('iron',.075,(1.35,1.15,1.0),1)):
            k=TILE[l][1]; E=W+(.72 if nz>0 else .70); U0,U1=-D-1.75,D+.45; H0,H1,Q0,Q1=-1.55,1.05,1.25,2.50                    # a roof window on the sunny side
            for ua,ub,ea,eb in (((U0,U1,0,Q0),(U0,U1,Q1,E),(U0,H0,Q0,Q1),(H1,U1,Q0,Q1)) if s>0 else ((U0,U1,0,E),)):
                pts=[P(u,RIDGE-e*SL+dy,s*e) for u,e in ((ua,ea),(ub,ea),(ub,eb),(ua,eb))]; uv=[(u/k,e*L/E/k) for u,e in ((ua,ea),(ub,ea),(ub,eb),(ua,eb))]
                if l=='white': uv=[(b,a) for a,b in uv]
                if (pts[1]-pts[0]).cross(pts[2]-pts[0]).z*nz<0: pts,uv=pts[::-1],uv[::-1]
                face(l,pts,uv,t)
            if s>0 and nz>0:
                for e in (Q0,Q1): beam('white',(H0-.03,RIDGE-e*SL+.045,e),(H1+.03,RIDGE-e*SL+.045,e),.05,.15,(1.05,1.02,.96))
                for u in (H0,-.25,H1): beam('white',(u,RIDGE-Q0*SL+.045,Q0),(u,RIDGE-Q1*SL+.045,Q1),.05,.15,(1.05,1.02,.96))
        box('white',-D-1.79,-D-1.74,0,0,0,0,(1,1,1)) if False else None
        beam('white',(-D-1.77,RIDGE+.03,0),(-D-1.77,RIDGE-(W+.74)*SL+.03,s*(W+.74)),.035,.17,(1.05,1.02,.96)); beam('white',(D+.47,RIDGE+.03,0),(D+.47,RIDGE-(W+.74)*SL+.03,s*(W+.74)),.035,.17,(1.05,1.02,.96)); beam('white',(-D-1.77,RIDGE-(W+.72)*SL,s*(W+.73)),(D+.47,RIDGE-(W+.72)*SL,s*(W+.73)),.03,.15,(1.05,1.02,.96))
        for i in range(11): u=-D-1.6+i*.79; beam('dark',(u,RIDGE-.07,s*.02),(u,RIDGE-(W+.66)*SL-.07,s*(W+.66)),.06,.12,(1.8,1.5,1.25))
        for f in (.33,.68): e=W*f; beam('dark',(-D-1.7,RIDGE-e*SL-.15,s*e),(D+.4,RIDGE-e*SL-.15,s*e),.08,.09,(1.75,1.45,1.2))
    beam('dark',(-D-1.72,RIDGE-.10,0),(D+.42,RIDGE-.10,0),.09,.18,(1.75,1.45,1.2))
    for u in (-2.70,.10,2.62):
        beam('dark',(u,TOP+.02,-W-.02),(u,TOP+.02,W+.02),.13,.17,(1.9,1.6,1.32)); beam('dark',(u,TOP+.1,0),(u,RIDGE-.16,0),.11,.11,(1.85,1.55,1.28)); [beam('dark',(u,TOP+.16,s*.10),(u,RIDGE-W*.5*SL-.15,s*W*.5),.08,.09,(1.85,1.55,1.28)) for s in (-1,1)]
        if abs(u)>1: [box('dark',u-.07,u+.07,0,TOP,s*(W-.075)-.07,s*(W-.075)+.07,(1.9,1.6,1.32),'y') for s in (-1,1)]
    for s in (-1,1): beam('dark',(-D,TOP+.0,s*(W-.06)),(D,TOP+.0,s*(W-.06)),.12,.14,(1.85,1.55,1.28))
    for a,b in (((-D+.012,-W),( D-.012,-W)),((-D+.012,W),(D-.012,W))): box('white',a[0],b[0],0,.12,a[1]-.02 if a[1]>0 else a[1],a[1] if a[1]>0 else a[1]+.02,(1.,.98,.93),'u')
    box('white',D-.02,D,0,.12,-W,-.35,(.10,.34,.36),'w')
    # outside: painted boards, white corners, door frame, folding shutters
    t=(.72,.98,1.0)
    for s in (-1,1): wall('siding',(-D-.1,0,s*(W+.1)),(D+.1,0,s*(W+.1)),-.5,TOP+.05,(0,0,s),t,'h'); wall('siding',(-D-.1,0,s*DOOR),(-D-.1,0,s*(W+.1)),-.5,TOP,(-1,0,0),t,'h'); [box('white',u-.07,u+.07,-.5,TOP,s*(W+.11)-.07,s*(W+.11)+.07,(1.05,1.02,.96),'y') for u in (-D-.11,D+.11)]
    wall('siding',(D+.1,0,-W-.1),(D+.1,0,W+.1),-.5,TOP,(1,0,0),t,'h'); wall('siding',(-D-.1,0,-DOOR),(-D-.1,0,DOOR),2.42,TOP,(-1,0,0),t,'h')
    for s in (-1,1): box('white',-D-.15,-D+.04,0,2.50,s*DOOR-.045,s*DOOR+.045,(1.05,1.02,.96),'y')
    box('white',-D-.16,-D+.05,2.40,2.52,-DOOR-.05,DOOR+.05,(1.05,1.02,.96),'w')
    for s in (-1,1):                                                                   # shutters, folded back against the wall
        for k in range(2):
            w0=s*(DOOR+.10+k*.47); w1=w0+s*.44; box('white',-D-.19-.03*k,-D-.15-.03*k,.05,2.36,min(w0,w1),max(w0,w1),(1.0,.52,.24),'y'); [box('white',-D-.225-.03*k,-D-.19-.03*k,y,y+.10,min(w0,w1)+.02,max(w0,w1)-.02,(.92,.46,.20),'w') for y in (.22,1.16,2.10)]; beam('white',(-D-.21-.03*k,.36,w0+s*.05),(-D-.21-.03*k,1.12,w1-s*.05),.03,.08,(.92,.46,.20))
    # porch posts and the painted board over the door
    for w in (-3.75,-2.55,2.55,3.75): box('dark',-D-1.50,-D-1.38,-.6,RIDGE-abs(w)*SL-.12,w-.06,w+.06,(1.6,1.45,1.25),'y')
    for s in (-1,1): beam('dark',(-D-1.44,2.50,s*3.8),(-D-1.44,2.50,s*2.5),.09,.13,(1.6,1.45,1.25)); [tube('hessian',[P(-D-1.44,y-(.10 if 0<k<8 else 0)*math.sin(k/8*pi),s*(2.6+k/8*1.12)) for k in range(9)],.014,6,(1.1,1,.85)) for y in (.38,.78)]
    art('sign',(-D-.175,3.02,0),(0,0,1),(0,1,0),4.0,.906); box('white',-D-.172,-D-.12,2.565,3.475,-2.0,2.0,(.9,.6,.4),'w')
    art('mural',(-.35,1.35,-W-.115),(-1,0,0),(0,1,0),4.3,1.60); 
    # string of bulbs under the edge of the roof
    pts=[]
    for k in range(41): w=-4.0+k*.2; y=RIDGE-abs(w)*SL-.30-.13*abs(math.sin(k/41*pi*4)); pts.append(P(-D-1.62,y,w))
    tube('plain',pts,.005,4,BLACK,False)
    for k in range(1,40,2): p=pts[k]; bulb(p-Vector((0,0,.055)),.030,'warm'); lathe('plain',(p.x,p.z-.03,-p.y),[(.012,0),(.014,.03)],6,BLACK)
GL=[]
def bulb(c,r,kind): GL.append(('ball',c,r,kind))
def strip(u0,u1,y0,y1,w0,w1,kind): GL.append(('box',(u0,u1,y0,y1,w0,w1),0,kind))
def lamp_at(kind,pos,power,size=.1,to=None,angle=70): GL.append(('light',pos,power,kind,size,to,angle))
def furniture():
    # ---- the kite wall: three oak shelves on black steel, a strip of light under the top one
    for y,d in ((.46,.53),(.84,.55)): box('oak',-2.38,2.38,y-.05,y,-W+.005,-W+d,(.86,.70,.55),'u',.008)
    box('oak',-2.38,2.38,2.00,2.055,-W+.005,-W+.36,(.86,.70,.55),'u',.008); strip(-2.3,2.3,1.988,1.998,-W+.24,-W+.27,'warm')
    for u in (-2.36,-1.35,-.45,.45,1.35,2.36): box('plain',u-.014,u+.014,0,.79,-W+.02,-W+.05,BLACK,bev=0); box('plain',u-.014,u+.014,0,.79,-W+.49,-W+.52,BLACK,bev=0); box('plain',u-.014,u+.014,.395,.41,-W+.02,-W+.52,BLACK,bev=0); box('plain',u-.014,u+.014,.775,.79,-W+.02,-W+.52,BLACK,bev=0); box('plain',u-.012,u+.012,1.80,2.00,-W+.01,-W+.03,BLACK,bev=0); beam('plain',(u,1.82,-W+.02),(u,1.99,-W+.30),.018,.018,BLACK)
    for i in range(5): u=-1.80+i*.90; box('plain',u-.115,u+.115,.785,.845,-W+.548,-W+.560,(.03,.03,.032),bev=.002); art('plates',(u,.815,-W+.5615),(1,0,0),(0,1,0),.21,.050,part=(i,0,5.02,1))
    art('kites_w',(-1.55,2.40,-W+.03),(1,0,0),(0,1,0),1.55,.45,CREAM,cut=True)
    # ---- the board wall: a cradle with felt, a padded rail, painted word
    box('oak',-2.55,1.22,.10,.145,W-.30,W-.005,(.86,.70,.55),'u'); box('oak',-2.55,1.22,.145,.235,W-.30,W-.265,(.86,.70,.55),'u'); box('oak',-2.55,1.22,0,.10,W-.27,W-.03,(.55,.44,.34),'u'); box('oak',-2.55,1.22,1.20,1.27,W-.055,W-.005,(.86,.70,.55),'u'); box('cloth',-2.53,1.20,1.215,1.255,W-.070,W-.052,(.045,.05,.055),'u',.006)
    for i in range(7): u=-2.53+i*.62; tube('plain',[P(u,1.235,W-.05),P(u,1.235,W-.17),P(u,1.262,W-.185)],.009,6,BLACK)
    art('boards_w',(-.70,2.28,W-.012),(-1,0,0),(0,1,0),1.75,.51,(.12,.30,.32),cut=True)
    # ---- counter: peeling paint in an oak frame, a thick worn top, covered in stickers
    u0,u1,w0,w1=1.36,1.94,-.32,2.62; box('siding',u0,u1-.02,.06,.95,w0+.03,w1-.03,(1.35,1.72,1.70),'w',.004,scale=.9); box('dark',u0+.03,u1,.0,.07,w0+.06,w1-.06,(.5,.45,.4),'w')
    for w in (w0,w0+.98,w0+1.96,w1): box('oak',u0-.022,u0+.03,.05,.95,w-.035,w+.035,(.72,.56,.42),'y')
    for y in (.05,.88): box('oak',u0-.020,u0+.03,y,y+.075,w0,w1,(.72,.56,.42),'w')
    box('table',u0-.09,u1+.05,.95,1.02,w0-.07,w1+.06,(1.15,1.05,.95),'w',.016); box('oak',u0,u1,.05,.95,w0-.01,w0+.03,(.72,.56,.42),'y')
    k=0; pl=[]
    for tr in range(400):
        if k>=17: break
        w=rnd.uniform(w0+.1,w1-.12); y=rnd.uniform(.20,.82); s=rnd.uniform(.055,.095)
        if any(abs(w-a)<(s+c)*.78 and abs(y-b)<(s+c)*.78 for a,b,c in pl) or abs((w-w0+.049)%.98)<.12: continue
        a=rnd.uniform(-.3,.3); pl.append((w,y,s)); art('stick',(u0-.0035-.0003*k,y,w),(0,math.sin(a),math.cos(a)),(0,math.cos(a),-math.sin(a)),s*1.5,s*1.5,part=(k%4,k//4%4,4,4)); k+=1
    # ---- behind it: a low cabinet and three shelves full of stock
    box('oak',2.60,D-.01,.0,.90,-.12,2.52,(.62,.48,.36),'w'); box('table',2.56,D-.005,.90,.94,-.16,2.56,(1.1,1,.9),'w',.008); [box('oak',2.585,2.602,.06,.86,-.10+i*.655,.535+i*.655,(.74,.58,.44),'y',.004) for i in range(4)]; [tube('plain',[P(2.575,.62,.46+i*.655),P(2.575,.74,.46+i*.655)],.007,6,BLACK) for i in range(4)]
    SH=(1.24,1.60,1.96)
    for y in SH: box('oak',D-.29,D-.005,y-.035,y,-.12,2.52,(.86,.70,.55),'w',.006); strip(D-.265,D-.25,y-.042,y-.036,-.05,2.45,'soft') if y>1.3 else None
    for w in (0.0,.80,1.60,2.40): [tube('plain',[P(D-.01,y-.20,w),P(D-.01,y-.04,w),P(D-.26,y-.04,w)],.008,6,BLACK) for y in SH]
    def stack(l,u,y,w,n,cols,dw=.30,dd=.25,print_=None):                                 # folded shirts
        h=y
        for i in range(n):
            t=.026+.006*rnd.random(); c=cols[i%len(cols)]; ju,jw=rnd.uniform(-.006,.006),rnd.uniform(-.008,.008); bm=bmesh.new(); bmesh.ops.create_cube(bm,size=1); bmesh.ops.scale(bm,vec=(dd,dw,t),verts=bm.verts); bmesh.ops.bevel(bm,geom=[e for e in bm.edges],offset=t*.42,segments=2,affect='EDGES'); bmesh.ops.transform(bm,matrix=Matrix.Translation(P(u+ju,h+t/2,w+jw)),verts=bm.verts); bm.normal_update(); solid(l,bm,c,'w',True); h+=t*.96
        if print_ is not None: art('tees',(u,h+.0015,w),(0,0,1),(1,0,0),dw*.80,dd*.84,part=(print_%3,print_//3,3,2))
        return h
    TS=[(1.12,1.06,.95),(.30,.42,.55),(.28,.62,.66),(1.0,.66,.54),(.62,.63,.65),(1.0,.52,.30),(.98,.82,.40)]
    for i,w in enumerate((.12,.47,.82)): stack('cloth',D-.150,SH[0],w,5+i%2,[TS[(i*2+k)%7] for k in range(3)])
    for i,w in enumerate((1.78,2.12,)): stack('cloth',D-.150,SH[1],w,4+i,[TS[(i*3+k+1)%7] for k in range(4)])
    def packs(u,y,w0,w1,kinds,h=.13,d=.07,wd=.085):
        w=w0; i=0
        while w+wd<w1: 
            q=kinds[int((w-w0)/(w1-w0)*len(kinds))]; hh=h; [box('plain',u-d/2+j*0,u+d/2,y,y+hh,w,w+wd-.006,(.7,.68,.62),'y',.002) for j in range(1)]; art('packs',(u-d/2-.0012,y+hh/2,w+wd/2-.003),(0,0,1),(0,1,0),wd-.009,hh-.004,part=(q%4,q//4,4,4)); w+=wd; i+=1
    packs(D-.18,SH[0],1.05,1.62,(0,7,9)); packs(D-.18,SH[0],1.70,2.46,(2,8,10,4),.10,.09,.105); packs(D-.18,SH[1],-.06,.42,(1,),.055,.09,.08); packs(D-.18,SH[1]+.057,-.02,.36,(1,),.055,.09,.08); packs(D-.18,SH[1],.55,1.05,(3,12),.15,.04,.115); packs(D-.18,SH[1],1.12,1.58,(6,15),.12,.05,.10); packs(D-.18,SH[2],-.05,.62,(13,14),.12,.09,.09); packs(D-.18,SH[2],1.75,2.45,(5,11),.11,.08,.11)
    for i in range(3): [tube('cloth',[P(D-.16+.10*math.cos(a/14*2*pi)*.9,SH[2]+.02+j*.018,.86+i*.27+.10*math.sin(a/14*2*pi)) for a in range(14)],.010,5,[(1.2,.3,.12),(.9,.9,.85),(.1,.35,.38)][i],close=True) for j in range(4)]
    # ---- the harness corner: a plinth and three wooden torsos
    box('oak',2.36,D-.01,.0,.42,-3.55,-.62,(.62,.48,.36),'w',.008); box('table',2.33,D-.005,.42,.46,-3.58,-.59,(1.1,1,.9),'w',.008)
    for w in (-2.95,-2.05,-1.15):
        b,U,T=bm_of('table'); n0=len(b.faces); rs=[]; prof=[(.0,.80,.002,.002),(.0,.805,.135,.095),(.0,.83,.168,.118),(.0,.90,.176,.128),(0,1.00,.162,.118),(0,1.10,.146,.106),(0,1.20,.150,.107),(0,1.32,.172,.116),(0,1.42,.188,.118),(0,1.50,.196,.108),(0,1.555,.182,.090),(0,1.595,.135,.072),(0,1.625,.078,.062),(0,1.66,.060,.058),(0,1.70,.058,.056),(0,1.705,.002,.002)]
        for _,y,rw,ru in prof: rs.append([b.verts.new(P(D-.29+math.sin(k/22*2*pi)*ru*(1.0 if math.sin(k/22*2*pi)<0 else .86),y,w+math.copysign(abs(math.cos(k/22*2*pi))**.82,math.cos(k/22*2*pi))*rw)) for k in range(22)])
        for i in range(len(rs)-1):
            for k in range(22):
                f=b.faces.new((rs[i][k],rs[i+1][k],rs[i+1][(k+1)%22],rs[i][(k+1)%22])); f.smooth=True
                for lp,q in zip(f.loops,((k,i),(k,i+1),(k+1,i+1),(k+1,i))): lp[U].uv=(prof[q[1]][1]/1.0,q[0]/22*.7); lp[T]=(1.75,1.6,1.4,1)
        outward('table',n0,None); tube('plain',[P(D-.29,.46,w),P(D-.29,.82,w)],.012,8,(.55,.42,.22)); lathe('plain',(D-.29,.46,w),[(.001,.022),(.085,.02),(.10,.008),(.10,0)],20,(.55,.42,.22)); lathe('plain',(D-.29,1.70,w),[(.03,0),(.028,.02),(.012,.035),(.001,.04)],12,(.55,.42,.22))
    # ---- control bars on pegs above them, lines wound on
    for j,(w,c) in enumerate(((-2.75,(1.1,.28,.12)),(-1.35,(.85,.92,.12)))):
        y=2.28; tube('plain',[P(D-.075,y,w-.27),P(D-.075,y,w-.24),P(D-.075,y,w+.24),P(D-.075,y,w+.27)],[.008,.0135,.0135,.008],8,BLACK)
        for s in (-1,1): tube('plain',[P(D-.075,y+.0,w+s*.265),P(D-.075,y+.03,w+s*.31),P(D-.075,y+.085,w+s*.335)],[.013,.015,.008],8,c); tube('plain',[P(D-.01,y-.03,w+s*.12),P(D-.09,y-.025,w+s*.12)],.007,6,BLACK)
        for r in range(9): f=r/8-.5; tube('plain',[P(D-.085+.012*math.sin(q*2+r),y-.01+.022*math.cos(q/12*2*pi)*1.2,w+(.20+.012*r*.4)*math.sin(q/12*2*pi)) for q in range(12)],.0022,3,[(.8,.8,.76),c][r%2],close=True)
    # ---- shirts on a rail left of the door
    for w in (-3.28,-2.16): tube('plain',[P(-D+.36,0,w),P(-D+.36,1.62,w)],.013,8,BLACK); tube('plain',[P(-D+.12,.012,w),P(-D+.60,.012,w)],.013,8,BLACK)
    tube('plain',[P(-D+.36,1.62,-3.30),P(-D+.36,1.62,-2.14)],.013,8,BLACK)
    for i in range(13):
        w=-3.20+i*.080+rnd.uniform(-.008,.008); c=TS[(i*5)%7]; lean=rnd.uniform(-.10,.10); b,U,T=bm_of('cloth'); N,H_=10,9; g=[]
        half=lambda f: .225+.012*math.sin(f*3) if f>.27 else .225+(.36-.225)*max(0,1-abs(f-.13)/.14)**.8 if f>.03 else .13+f*3
        for a in range(H_+1):
            f=a/H_; g.append([b.verts.new(P(-D+.36+(q/N*2-1)*half(f),1.50-.68*f-.055*abs(q/N*2-1)**1.2*(1 if f<.3 else .3),w+lean*(q/N*2-1)*.2+.012*math.sin(q*1.9+i+f*4)*(.3+f))) for q in range(N+1)])
        for a in range(H_):
            for q in range(N):
                f=b.faces.new((g[a][q],g[a][q+1],g[a+1][q+1],g[a+1][q])); f.smooth=True
                for lp,(x,y) in zip(f.loops,((q,a),(q+1,a),(q+1,a+1),(q,a+1))): lp[U].uv=(x*.13,y*.2); lp[T]=(*c,1)
        tube('plain',[P(-D+.36,1.635,w),P(-D+.375,1.60,w),P(-D+.36,1.56,w)],.0035,5,STEEL); tube('oak',[P(-D+.36-.19,1.465,w),P(-D+.36,1.55,w),P(-D+.36+.19,1.465,w)],.010,6,(.8,.65,.5))
    # ---- rug, and posters on the walls that are free
    b,U,T=bm_of('art'); x0,y0,x1,y1=ART['rug']; NU,NW=8,12; g=[[b.verts.new(P(-.55+(i/NU-.5)*1.75,.012+.005*math.sin(i*1.3+j*.9),0+(j/NW-.5)*2.65)) for j in range(NW+1)] for i in range(NU+1)]
    for i in range(NU):
        for j in range(NW):
            f=b.faces.new((g[i][j],g[i+1][j],g[i+1][j+1],g[i][j+1])[::-1]); f.smooth=True
            for lp,(a,c) in zip(f.loops,((i,j),(i+1,j),(i+1,j+1),(i,j+1))[::-1]): lp[U].uv=(x0+.001+(x1-x0-.002)*c/NW,y0+.001+(y1-y0-.002)*a/NU); lp[T]=(1,1,1,1)
    for s in (-1,1): [tube('hessian',[P(-.55+(i/34-.5)*1.72,.010,s*1.325),P(-.55+(i/34-.5)*1.72+rnd.uniform(-.012,.012),.006,s*1.40)],.004,3,(1.2,1.1,.9),False) for i in range(35)]
    def frame(name,c,right,w,h): art(name,c,right,(0,1,0),w,h); nrm=P(*right).cross(P(0,1,0)); 
    for i,(n,w,y) in enumerate((('po1',2.42,1.62),('po3',2.98,1.72),('po5',2.44,.98))): art(n,(-D+.012,y,w),(0,0,-1),(0,1,0),.46,.64,n=3,bend=lambda t:.010*abs(t*2-1)**4)
    art('po2',(1.62,1.86,W-.012),(-1,0,0),(0,1,0),.46,.64); art('po4',(2.10,1.62,W-.012),(-1,0,0),(0,1,0),.46,.64)
    # frames with photographs, over the torsos
    for i,(w,y,s) in enumerate(((-2.05,2.42,.24),(-1.72,2.36,.18),(-2.36,2.36,.18))): box('oak',D-.030,D-.004,y-s*.72,y+s*.72,w-s*.5,w+s*.5,(.45,.34,.25),'y',.004); art('photos',(D-.0315,y,w),(0,0,1),(0,1,0),s*.82,s*1.24,part=(i,0,4,1))
    # cardboard and a mug, a tip jar, business cards on the counter
    lathe('plain',(1.55,1.02,.62),[(.030,0),(.038,.004),(.040,.095),(.036,.095),(.034,.010),(.001,.008)],18,(.78,.25,.12)); tube('plain',[P(1.55+.0,1.095,.62+.040),P(1.55,1.10,.62+.066),P(1.55,1.07,.62+.074),P(1.55,1.042,.62+.062),P(1.55,1.035,.62+.040)],.0055,6,(.78,.25,.12)); box('hessian',1.50,1.62,1.02,1.075,1.86,1.98,(.9,.85,.75)); [art('stick',(1.515+k*.022,1.105,1.92),(0,0,1),(.25,.97,0),.085,.085,part=(k,(k+1)%4,4,4)) for k in range(4)]
def aframe(u,w):                                                                       # the board on the porch: two slates in oak frames leaning on each other
    for s in (-1,1):
        t=.16; lo,hi=u+s*.27,u+s*.03; dy=1.12; d=P(hi-lo,dy,0).normalized(); q=lambda y,ww: P(lo+(hi-lo)*y/dy,y,w+ww)
        for ww in (-.31,.31): a,b=q(0,ww),q(dy,ww); beam('oak',(a.x,a.z,-a.y),(b.x,b.z,-b.y),.05,.035,(.72,.56,.42))
        for y in (.17,1.09): a,b=q(y,-.32),q(y,.32); beam('oak',(a.x,a.z,-a.y),(b.x,b.z,-b.y),.05,.035,(.72,.56,.42))
        c=q(.63,0); n=(P(0,0,1)).cross(d)*(1 if s>0 else -1); n=n if n.x*s>0 else -n; f=.006; o=c+n*f; box('plain',lo+.0,lo+.001,0,0,0,0) if False else None
        art('chalk',(o.x,o.z,-o.y),(0,0,-s) if False else (0,0,1 if s<0 else -1),(d.x,d.z,-d.y),.58,.87)
SWAY={}                                                                              # how much each corner moves in the wind, kept beside the colour
def cloth(P0,cols,fn,nu,nv,l='cloth',amt=None,uvs=2.0,both=True):                       # a sheet: fn(a,b) gives a point, a and b from 0 to 1
    b,U,T=bm_of(l); g=[[b.verts.new(fn(i/nu,j/nv)) for j in range(nv+1)] for i in range(nu+1)]
    for i in range(nu):
        for j in range(nv):
            f=b.faces.new((g[i][j],g[i+1][j],g[i+1][j+1],g[i][j+1])); f.smooth=True; c=cols((i+.5)/nu,(j+.5)/nv)
            for lp,(x,y) in zip(f.loops,((i,j),(i+1,j),(i+1,j+1),(i,j+1))): lp[U].uv=(x/nu*uvs,y/nv*uvs); lp[T]=(*c,1-(amt(x/nu,y/nv) if amt else 0)*.5)
def outside():
    GY=-.62                                                                            # the sand in front, a little lower than the floor
    # two feather flags
    for w,c1,c2 in ((-5.0,(.98,.45,.22),(.98,.93,.82)),(5.0,(.16,.50,.53),(.98,.78,.36))):
        u=-5.6; pole=[P(u,GY+.0,w)]+[P(u+.02*k*k*.10,GY+k*.34,w+0) for k in range(1,11)]+[P(u+.32+.10*k,GY+3.40+.26*k-.05*k*k,w) for k in range(1,5)]; tube('plain',pole,.013,7,(.75,.77,.78))
        def fl(a,q,u=u,w=w): y=GY+.75+q*3.12; edge=.02+.42*max(0,(q-.80)/.20)**1.5; wd=.62*(1-.35*max(0,(q-.78)/.22)**2)*(.72+.28*min(1,q*4)); return P(u+edge+a*wd,y-(.10*a*(1-q)),w+.035*math.sin(a*5+q*7))
        cloth(None,lambda a,q,c1=c1,c2=c2: c2 if .30<q-.18*a<.36 or .66<q-.18*a<.86 else c1,fl,7,26,amt=lambda a,q: a*(.35+.65*q))
    # little pennants from the gable to the poles by the sand
    cs=[(1.0,.52,.30),(1.05,1.0,.88),(.28,.62,.66),(.98,.80,.36)]
    for s in (-1,1):
        A,B=(-D-1.80,RIDGE-.12,0),(-5.6,2.42,s*5.0); L=[P(A[0]+(B[0]-A[0])*t,A[1]+(B[1]-A[1])*t-.42*math.sin(pi*t),A[2]+(B[2]-A[2])*t) for t in np.linspace(0,1,25)]; tube('hessian',L,.004,4,(1.1,1.05,.95),False)
        for k in range(1,24): p=L[k]; d=(L[k+1]-L[k-1]).normalized(); cloth(None,lambda a,q,k=k: cs[k%4],lambda a,q,p=p,d=d: p+d*((a-.5)*.17*(1-q))+Vector((.03*q,0,-.21*q)),2,2,amt=lambda a,q: q*.8)
    # somewhere to sit and watch: pallets, cushions, a cable drum for a table
    def pallet(u,y,w,lu,lw):
        for k in range(3): box('pallet',u-lu/2,u+lu/2,y,y+.09,w-lw/2+k*(lw-.09)/2,w-lw/2+.09+k*(lw-.09)/2,(1.0,.95,.88),'u',.004)
        for k in range(7): box('pallet',u-lu/2+k*(lu-.10)/6,u-lu/2+.10+k*(lu-.10)/6,y+.09,y+.112,w-lw/2,w+lw/2,(1.12,1.06,.98),'w',.004)
    def cushion(u,y,w,lu,lw,h,c,rot=None):
        bm=bmesh.new(); bmesh.ops.create_cube(bm,size=1); bmesh.ops.subdivide_edges(bm,edges=bm.edges[:],cuts=5,use_grid_fill=True)
        for v in bm.verts: x,yy,z=v.co*2; e=(1-abs(x)**5)*(1-abs(yy)**5); v.co=Vector((x*lu/2*(1-.03*abs(yy)**3),yy*lw/2*(1-.03*abs(x)**3),z*h/2*(.42+.58*e)))
        bmesh.ops.transform(bm,matrix=Matrix.Translation(P(u,y+h/2,w))@((rot or Quaternion()).to_matrix().to_4x4()),verts=bm.verts); bm.normal_update(); solid('hessian' if c[0]>1.3 else 'cloth',bm,c,'w',True)
    for lv in (0,1): pallet(-6.1,GY+lv*.115,-3.35,.80,1.30); pallet(-6.1,GY+lv*.115,-4.70,.80,1.30) if False else None
    for w in (-3.68,-3.03): cushion(-6.12,GY+.232,w,.72,.62,.13,(1.5,1.4,1.2))
    for w,c in ((-3.72,(1.0,.52,.30)),(-3.30,(.28,.62,.66)),(-2.96,(.98,.80,.36))): cushion(-5.80,GY+.46,w,.38,.40,.15,c,Quaternion((0,1,0),math.radians(-72)))
    for y,r in ((GY+.02,.36),(GY+.44,.36)): lathe('dark',(-6.95,y,-3.35),[(.001,-.02),(r,-.02),(r,.025),(.001,.025)],26,(1.7,1.5,1.3))
    lathe('dark',(-6.95,GY+.04,-3.35),[(.17,0),(.17,.40)],18,(1.4,1.25,1.1)); lathe('plain',(-6.9,GY+.465,-3.25),[(.001,0),(.032,.001),(.036,.09),(.033,.09),(.030,.006),(.001,.006)],14,(.95,.90,.80)); lathe('plain',(-7.06,GY+.465,-3.46),[(.001,0),(.030,.001),(.030,.13),(.012,.165),(.012,.20),(.001,.20)],12,(.16,.45,.30))
    # wetsuits on the line
    for w in (4.75,7.25): tube('dark',[P(-3.4,GY-.2,w),P(-3.4,GY+2.35,w)],.045,8,(1.7,1.5,1.3)); beam('dark',(-3.4,GY+2.20,w-.0),(-3.4,GY+2.20,w+.01),.05,.05,(1.7,1.5,1.3)) if False else None
    ln=[P(-3.4,GY+2.28-.16*math.sin(pi*t),4.75+2.5*t) for t in np.linspace(0,1,15)]; tube('hessian',ln,.006,5,(1.1,1.05,.95),False)
    for k,(t,c1,c2) in enumerate(((.20,(.12,.13,.15),(.28,.62,.66)),(.42,(.14,.15,.18),(1.0,.52,.30)),(.62,(.10,.20,.30),(.98,.80,.36)),(.82,(.16,.17,.19),(.85,.35,.45)))):
        w0=4.75+2.5*t; y0=GY+2.28-.16*math.sin(pi*t)-.03; H=1.42 if k%2 else 1.30
        tube('oak',[P(-3.4,y0-.06,w0-.20),P(-3.4,y0,w0),P(-3.4,y0-.06,w0+.20)],.010,6,(.8,.65,.5)); tube('plain',[P(-3.4,y0+.045,w0),P(-3.4,y0,w0)],.004,5,STEEL)
        def body(a,q,side,w0=w0,y0=y0,H=H,k=k):                                      # one half, front and back, trunk into leg
            wd=.215-.035*min(1,q/.30)*(1-min(1,max(0,q-.30)/.15)); leg=max(0,(q-.52)/.48); xi=leg*.045; xo=wd*(1-leg*.42)+leg*.02; ang=a*2*pi; c=(xi+xo)/2; r=(xo-xi)/2; return P(-3.4+.045*math.sin(ang)*(1-.4*q),y0-.05-q*H-(.05*(c+r*math.cos(ang))/.2 if q<.05 else 0),w0+side*(c+r*math.cos(ang))+.02*q*math.sin(k*2+q*3))
        for sd in (-1,1):
            cloth(None,lambda a,q,c1=c1,c2=c2: c2 if (q<.17) or .55<q<.60 else c1,lambda a,q,sd=sd: body(a,q,sd),12,16,amt=lambda a,q: q*.45)
            cloth(None,lambda a,q,c1=c1,c2=c2: c1 if q>.12 else c2,lambda a,q,sd=sd,w0=w0,y0=y0: P(-3.4+.036*math.sin(a*2*pi)*(1-.3*q),y0-.08-q*.62,w0+sd*(.205+.055*q+.042*math.cos(a*2*pi)*(1-.35*q))),10,8,amt=lambda a,q: q*.35)
    # old boards against the wall by the line
    for (u,c,c2,h) in ((-1.9,(1.0,.93,.78),(.85,.30,.16),2.3),(-1.25,(.45,.75,.74),(1.05,1.0,.9),2.05),(-.62,(.98,.80,.36),(.16,.40,.45),1.9)):
        b,U,T=bm_of('plain'); n0=len(b.faces); N=22; rows=[]
        for i in range(N+1): s_=i/N*2-1; hw=.265*(1-abs(s_)**2.5)**.6+.002; t=(s_+1)/2*h; rows.append([b.verts.new(P(u+x*hw,GY+.12+t*.985+0*q,W+.56-.37*t/h*1.0+q)) for x,q in ((-1,0),(-.72,.034),(0,.042),(.72,.034),(1,0),(.72,-.024),(0,-.03),(-.72,-.024))])
        for i in range(N):
            for k in range(8):
                f=b.faces.new((rows[i][k],rows[i][(k+1)%8],rows[i+1][(k+1)%8],rows[i+1][k])); f.smooth=True
                for lp in f.loops: lp[U].uv=(.5,.5); lp[T]=(*(c2 if .22<i/N<.30 or .70<i/N<.86 else c),1)
        outward('plain',n0,None)
    # mat at the door
    box('hessian',-D-.32,-D+.20,.003,.018,-.62,.62,(.75,.68,.55),'w',.004); word=None
def neon():                                                                           # 'Levante' in glass tube on the teal wall, a little kite over it
    cu=bpy.data.curves.new('neon','FONT'); cu.font=bpy.data.fonts.load(R+'fonts/Pacifico-Regular.ttf'); cu.body='levante'; cu.size=.60; cu.align_x='CENTER'; cu.resolution_u=5; cu.fill_mode='NONE'; cu.offset=-.004; o=bpy.data.objects.new('neon',cu); scene.collection.objects.link(o); dg=bpy.context.evaluated_depsgraph_get(); me=bpy.data.meshes.new_from_object(o.evaluated_get(dg)); bpy.data.objects.remove(o); adj={}
    for e in me.edges: a,b=e.vertices; adj.setdefault(a,[]).append(b); adj.setdefault(b,[]).append(a)
    seen=set(); q=lambda p: P(D-.055,2.27+p.y,1.18+p.x)
    for s in list(adj):
        if s in seen: continue
        ch=[s]; seen.add(s); n=s
        while True:
            nx=[k for k in adj[n] if k not in seen]
            if not nx: break
            n=nx[0]; seen.add(n); ch.append(n)
        pts=[q(me.vertices[k].co) for k in ch]; keep=[pts[0]]
        for p in pts[1:]:
            if (p-keep[-1]).length>.011: keep.append(p)
        GL.append(('tube',keep,.0085,'neon',True))
    k=[P(D-.05,2.70+.115*math.sin(a),2.20+.24*math.cos(a)) for a in np.linspace(.12*pi,.88*pi,13)]; k2=[P(D-.05,2.665+.055*math.sin(a),2.20+.225*math.cos(a)) for a in np.linspace(.88*pi,.12*pi,11)]; GL.append(('tube',k+k2,.0065,'neon2',True)); GL.append(('tube',[P(D-.05,2.71,1.99),P(D-.05,2.44,2.17)],.004,'neon2',False)); GL.append(('tube',[P(D-.05,2.71,2.41),P(D-.05,2.44,2.23)],.004,'neon2',False))
    [lamp_at('neon',(D-.14,2.42,1.15+q*.45),9,.12) for q in (-1,0,1)]; lamp_at('neon2',(D-.14,2.62,2.2),7,.12)
def props():
    prop('CashRegister_01',(1.66,1.02,2.22),-pi/2+pi,.80,2200); prop('boombox',(1.72,1.02,-.02),-pi/2+pi+.25,1,1700,rx=0); prop('round_spectacles',(1.52,1.022,.36),.6,1,700);  prop('lambis_shell',(1.80,1.02,1.62),1.0,1,900); prop('modified_thermos',(1.82,1.02,.52),0,.95,900)
    prop('bar_chair_round_01',(.98,0,2.30),.4,1,1500); prop('bar_chair_round_01',(1.0,0,-.02),1.2,1,1500)
    prop('fishermans_hat',(-2.08,2.055,-W+.19),.3,1,1000,(1.1,.9,.7)); prop('bronze_shark_statue',(1.95,2.055,-W+.18),pi*.5+1.3,1,1700); prop('wicker_basket_02',(.62,2.055,-W+.19),.2,.75,1500); prop('vintage_suitcase',(1.22,2.055,-W+.20),0,.62,1700); prop('Ukulele_01',(-D+.02+.05,1.25,3.52),pi/2,1.0,1500,sit=False)
    prop('calathea_orbifolia_01',(2.30,2.055,-W+.20),0,.62,2600) if False else None
    prop('potted_plant_04',(.02,2.055,-W+.20),0,1.0,2200); prop('planter_pot_clay',(2.42,0,3.28),0,1.0,500); prop('pachira_aquatica_01',(2.42,.22,3.28),.5,1.0,6000,parts=['_a']); prop('planter_pot_clay',(-2.42,0,2.40),0,.8,500); prop('calathea_orbifolia_01',(-2.42,.16,2.40),.3,1.25,3000,parts=['_a']); prop('potted_plant_04',(2.62,.94,2.38),1.,.8,1500); prop('planter_pot_clay',(-D-.62,-.02,-3.62),0,1.0,500); prop('calathea_orbifolia_01',(-D-.62,.2,-3.62),1.4,1.5,3600,parts=['_a']); prop('potted_plant_04',(-D-.62,-.02,2.42),2.,1.6,2500)
    prop('wooden_crate_01',(-2.32,0,-1.62+.0),.15,.62,1100) if False else None
    prop('metal_toolbox',(2.72,.94,.25),pi/2,.9,1300); prop('tire_pump',(-2.50,0,3.30),.6,1.15,1200); prop('wall_clock',(-D+.03,2.10,-2.92),pi/2,1,900,sit=False)
    prop('lifebuoy',(-D-.20,1.62,-3.42),pi/2,1,1400,sit=False); aframe(-D-.82,3.12); prop('painted_wooden_bench',(-D-.55,-.02,-2.95),pi/2,1,630) if False else None
    prop('wooden_barrels_01',(-D-.5,-.45,4.6),.4,.9,2600) if False else None; prop('wine_barrel_01',(-D-.62,-.02,-2.72),.2,.78,1600); prop('wooden_crate_02',(2.60,.46,-3.35),.1,.42,900) if False else None
    prop('plastic_crate_02',(-2.12,.0,3.56),.1,.8,1100); prop('throw_pillows_01',(-D-.62,.69,-2.72),.3,.7,900) if False else None; prop('life_jacket',(2.05,1.05,W-.10),pi,.9,1200,sit=False)
    # baskets turned over the bulbs
    for w in (-1.55,1.55): prop('wicker_basket_01',(-.75,2.30,w),w,1.05,2300,(1.25,1.05,.8),rx=pi,sit=True); tube('plain',[P(-.75,2.34,w),P(-.75,RIDGE-abs(w)*SL-.12,w)],.005,5,BLACK,False); bulb(P(-.75,2.17,w),.045,'warm'); lamp_at('warm',(-.75,2.10,w),55,.06)
    # a kite and two old longboards up in the roof
    before=set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=G+'assets/gear.glb'); new=[o for o in bpy.data.objects if o not in before]; key=('kite','kite_color')
    if key not in CELLS: CELLS.append(key)
    i=CELLS.index(key); M=Matrix.Translation(P(.95,3.62,0))@Matrix.Rotation(pi/2,4,'Z')@Matrix.Rotation(math.radians(-14),4,'X')@Matrix.Scale(.60,4)
    for o in new:
        if o.type=='MESH' and o.name in ('canopy','frame'):
            t=bpy.data.objects.new('t',o.data); scene.collection.objects.link(t); d=t.modifiers.new('d','DECIMATE'); d.ratio=.45 if o.name=='canopy' else .5; e=bpy.data.meshes.new_from_object(t.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(t); b,U,T=bm_of('props'); uvl=e.uv_layers[0]
            for f in e.polygons:
                ko=[M@e.vertices[v].co for v in f.vertices]; dn=(ko[1]-ko[0]).cross(ko[2]-ko[0]).z>0 and o.name=='canopy'; li_=list(f.loop_indices); ko,li_=(ko[::-1],li_[::-1]) if dn else (ko,li_); k=b.faces.new([b.verts.new(q) for q in ko]); k.smooth=True
                for lp,li in zip(k.loops,li_): q=uvl.data[li].uv; lp[U].uv=(i//4+i%4%2*.5+.004+min(1,max(0,q.x))*.492,i%4//2*.5+.004+min(1,max(0,q.y))*.492); lp[T]=(.95,.92,.88,1)
    for o in new: bpy.data.objects.remove(o)
    for (w,c,c2) in ((-1.15,(1.05,.88,.55),(.75,.18,.08)),(-1.75,(.55,.85,.82),(1.,.95,.85))):
        L,HW,N=2.75,.28,26; b,U,T=bm_of('plain'); rows=[]; n0=len(b.faces)
        for i in range(N+1): s=i/N*2-1; hw=HW*(1-abs(s)**2.6)**.62+.002; y=TOP+.155+.05*abs(s)**3; rows.append([b.verts.new(P(-.15+s*L/2,y+h,w+x*hw)) for x,h in ((-1,.02),(-.75,-.018),(-.06,-.03),(.06,-.03),(.75,-.018),(1,.02),(.7,.045),(0,.052),(-.7,.045))])
        for i in range(N):
            for k in range(9):
                f=b.faces.new((rows[i][k],rows[i][(k+1)%9],rows[i+1][(k+1)%9],rows[i+1][k])); f.smooth=True
                for lp in f.loops: lp[U].uv=(.5,.5); lp[T]=(*((.22,.10,.05) if k==2 else c2 if .30<i/N<.36 or .64<i/N<.70 else c),1)
        b.faces.ensure_lookup_table(); [f.normal_update() for f in b.faces[n0:]]; [f.normal_flip() for f in b.faces[n0:] if f.normal.z*(f.calc_center_median().z-(TOP+.168))<0]
def lights():
    # spots on the trusses for each wall, and one lit torso each
    for u in (-1.8,-.6,.6,1.8): spot((u*.9,TOP-.08,-1.35),(u,1.05,-W+.25),85)
    for u in (-1.9,-.7,.5): spot((u,TOP-.08,1.25),(u,.95,W-.1),85)
    for w in (-2.95,-2.05,-1.15): spot((1.15,TOP-.08,w*.9),(D-.25,1.15,w),42)
    for w in (.3,1.9): spot((1.05,TOP-.08,w),(1.75,1.0,w),40)
def spot(a,b,pw):
    A,B=P(*a),P(*b); d=(B-A).normalized(); tube('plain',[A-d*.10,A-d*.03,A+d*.05],[.030,.038,.042],12,BLACK); tube('plain',[A-d*.05,Vector((A.x,A.y,TOP-.02))],.006,6,BLACK); GL.append(('disc',A+d*.046,d,'spot')); lamp_at('spot',tuple(A+d*.07),pw,.04,B,38)
COL={'warm':(1,.70,.38),'soft':(1,.78,.52),'spot':(1,.80,.56),'neon':(1,.22,.12),'neon2':(.10,.85,.80)}; EM={'warm':16,'soft':9,'spot':22,'neon':10,'neon2':7}
def finish(lamps=True,day=True):
    objs=[]; mats={}
    def mat(l):
        m=bpy.data.materials.new(l); m.use_nodes=True; nt=m.node_tree; N=nt.nodes; B=N['Principled BSDF']; B.inputs['Roughness'].default_value={'plain':.45,'art':.55,'cloth':.9,'hessian':.95,'table':.42,'floor':.5,'iron':.6}.get(l,.7); uv=N.new('ShaderNodeUVMap'); uv.uv_map='UVMap'; vc=N.new('ShaderNodeVertexColor'); vc.layer_name='Tint'; mx=N.new('ShaderNodeMix'); mx.data_type='RGBA'; mx.blend_type='MULTIPLY'; mx.inputs['Factor'].default_value=1; mx.clamp_result=False
        src=None
        if l in TILE and TILE[l][0]:
            im=bpy.data.images.load(f'{R}out/tile_{l}.png'); t=N.new('ShaderNodeTexImage'); t.image=im; nt.links.new(uv.outputs[0],t.inputs[0]); src=t
        elif l in('art','cut'): t=N.new('ShaderNodeTexImage'); t.image=bpy.data.images.load(R+'art.png'); nt.links.new(uv.outputs[0],t.inputs[0]); src=t
        elif l=='props': t=N.new('ShaderNodeTexImage'); t.image=bpy.data.images.load(R+'out/props.png'); sx=N.new('ShaderNodeMapping'); sx.inputs['Scale'].default_value=(1/NPL,1,1); nt.links.new(uv.outputs[0],sx.inputs[0]); nt.links.new(sx.outputs[0],t.inputs[0]); src=t
        if src: nt.links.new(src.outputs[0],mx.inputs[6])
        else: mx.inputs[6].default_value=(1,1,1,1)
        nt.links.new(vc.outputs[0],mx.inputs[7]); nt.links.new(mx.outputs[2],B.inputs['Base Color'])
        if l=='cut': g=N.new('ShaderNodeMath'); g.operation='GREATER_THAN'; g.inputs[1].default_value=.4; nt.links.new(src.outputs[0],g.inputs[0]); nt.links.new(g.outputs[0],B.inputs['Alpha']); mx.inputs[6].default_value=(1,1,1,1)
        if l=='props': nt.links.new(src.outputs[1],B.inputs['Alpha'])
        return m
    tl=lambda c: c**2.2 if c<1 else c                                                    # tints below 1 are colours as you pick them, above 1 they lighten the wood
    for l,(b,U,T) in BM.items():
        for f in b.faces:
            for lp in f.loops: c=lp[T]; lp[T]=(tl(c[0]),tl(c[1]),tl(c[2]),c[3])
        me=bpy.data.meshes.new(l); b.to_mesh(me); o=bpy.data.objects.new(l,me); scene.collection.objects.link(o); me.materials.append(mat(l)); objs.append(o)
    # things that shine
    gm={}
    for k,c in COL.items(): m=bpy.data.materials.new('glow_'+k); m.use_nodes=True; nt=m.node_tree; nt.nodes.clear(); e=nt.nodes.new('ShaderNodeEmission'); e.inputs[0].default_value=(*c,1); e.inputs[1].default_value=EM[k] if lamps else 0; o_=nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(e.outputs[0],o_.inputs[0]); gm[k]=m
    GB={}
    for g in GL:
        kind=g[3]
        if g[0]=='light':
            if not lamps: continue
            _,pos,pw,kind,size,to,ang=g
            if to is not None: ld=bpy.data.lights.new('s','SPOT'); ld.spot_size=math.radians(ang*2); ld.spot_blend=.9; ld.shadow_soft_size=size; ob=bpy.data.objects.new('s',ld); ob.location=Vector(pos); ob.rotation_euler=(to-Vector(pos)).to_track_quat('-Z','Y').to_euler()
            else: ld=bpy.data.lights.new('p','POINT'); ld.shadow_soft_size=size; ob=bpy.data.objects.new('p',ld); ob.location=P(*pos)
            ld.energy=pw; ld.color=COL[kind]; scene.collection.objects.link(ob); continue
        if kind not in GB: GB[kind]=bmesh.new()
        b=GB[kind]
        if g[0]=='ball': bmesh.ops.create_uvsphere(b,u_segments=10,v_segments=7,radius=g[2],matrix=Matrix.Translation(g[1]))
        elif g[0]=='box': u0,u1,y0,y1,w0,w1=g[1]; c=P((u0+u1)/2,(y0+y1)/2,(w0+w1)/2); bmesh.ops.create_cube(b,size=1,matrix=Matrix.Translation(c)@Matrix.Diagonal((abs(u1-u0),abs(w1-w0),abs(y1-y0),1)))
        elif g[0]=='disc': bmesh.ops.create_circle(b,cap_ends=True,radius=.037,segments=14,matrix=Matrix.Translation(g[1])@g[2].to_track_quat('Z','Y').to_matrix().to_4x4())
        elif g[0]=='tube':
            keep=BM.get('_t'); BM['_t']=(b,b.loops.layers.uv.verify(),b.loops.layers.float_color.verify()); tube('_t',g[1],g[2],6,(1,1,1),True,g[4]); BM.pop('_t')
    for k,b in GB.items(): me=bpy.data.meshes.new('glow_'+k); b.to_mesh(me); o=bpy.data.objects.new('glow_'+k,me); scene.collection.objects.link(o); me.materials.append(gm[k]); [setattr(p,'use_smooth',True) for p in me.polygons]
    return objs
def join(objs):                                                                         # one mesh, with a second set of coordinates for the light
    for o in bpy.data.objects: o.select_set(False)
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active=objs[0]; bpy.ops.object.join(); o=bpy.context.view_layer.objects.active; me=o.data; me.uv_layers.new(name='LM'); me.uv_layers.active=me.uv_layers['LM']; bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=1e-5); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(70),island_margin=.0008,area_weight=0,correct_aspect=True); bpy.ops.object.mode_set(mode='OBJECT')
    a=np.empty(len(me.loops)*2,np.float32); me.uv_layers['LM'].data.foreach_get('uv',a); print('light map',a.min(),a.max(),len(me.loops),flush=True); return o
def world(day=True):
    w=bpy.data.worlds.new('w'); scene.world=w; w.use_nodes=True; bg=w.node_tree.nodes['Background']
    if day:
        import PIL.Image as I; im=np.asarray(I.open(G+'assets/sky.webp').convert('RGB').resize((1024,512)),np.float32)/255; H=512; el=(np.arange(H)+.5)/H*pi-pi/2; v=np.sqrt(np.clip(el,0,pi/2)/(pi/2)); rows=np.clip(((1-v)*(H-1)).astype(int),0,H-1); lin=im[rows]**2*4; lin[el<0]=np.array((.30,.26,.20))*.6; e=bpy.data.images.new('sky',1024,H,float_buffer=True); az=np.arange(1024)
        # game azimuth atan2(z,x); blender: x=u, y=-w  -> longitude is mirrored
        lin=lin[:,::-1]; px=np.ones((H,1024,4),np.float32); px[...,:3]=lin; e.pixels.foreach_set(px.ravel()); t=w.node_tree.nodes.new('ShaderNodeTexEnvironment'); t.image=e; mp=w.node_tree.nodes.new('ShaderNodeMapping'); mp.inputs['Rotation'].default_value[2]=0; tc=w.node_tree.nodes.new('ShaderNodeTexCoord'); w.node_tree.links.new(tc.outputs['Generated'],mp.inputs[0]); w.node_tree.links.new(mp.outputs[0],t.inputs[0]); w.node_tree.links.new(t.outputs[0],bg.inputs[0]); bg.inputs[1].default_value=.72
        sd=bpy.data.lights.new('sun','SUN'); sd.energy=6.2; sd.color=(1,.80,.56); sd.angle=.012; so=bpy.data.objects.new('sun',sd); S=Vector((-.60,-.75,.285)).normalized(); so.rotation_euler=S.to_track_quat('Z','Y').to_euler(); scene.collection.objects.link(so)
    else: bg.inputs[1].default_value=0
    me=bpy.data.meshes.new('sand'); me.from_pydata([(-40,-40,-.86),(-6,-40,-.60),(6,-40,-.30),(40,-40,-.30),(40,40,-.30),(6,40,-.30),(-6,40,-.60),(-40,40,-.86)],[],[(0,1,6,7),(1,2,5,6),(2,3,4,5)]); o=bpy.data.objects.new('sand',me); scene.collection.objects.link(o); m=bpy.data.materials.new('sand'); m.use_nodes=True; m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value=(.55,.43,.27,1); me.materials.append(m); o['skip']=1
CAM={'lounge':((-9.2,1.0,-6.0),(-5.6,.4,-3.0),46),'line':((-8.2,1.2,8.6),(-2.6,.7,5.4),46),'wide':((-13.5,1.9,2.2),(-3,1.5,.2),52),'chalk':((-7.2,1.2,4.2),(-3.7,.6,3.3),30),'plants':((-1.2,1.5,1.2),(2.0,.9,3.4),50),'talk':((-.62,1.74,.10),(2.3,1.34,.66),46),'room':((-2.15,1.75,-.1),(2.4,1.1,.25),74),'kite':((-.48,1.80,-.65),(-.35,1.66,-3.9),46),'board':((-1.3,1.18,.8),(-1.4,.96,3.9),42),'harness':((1.15,1.62,-1.85),(2.9,1.5,-1.71),36),'front':((-10.5,1.6,-3.6),(-2,1.7,.3),50),'in':((-4.6,1.7,.6),(2.4,1.35,-.2),62),'back':((2.2,1.7,-1.0),(-2.9,1.4,.4),74),'side':((-7,1.5,-9),(-1,1.5,-2),46)}
def render(out,cam,w,h,spp):
    p,t,f=CAM[cam]; c=bpy.data.cameras.new('c'); o=bpy.data.objects.new('c',c); scene.collection.objects.link(o); o.location=P(*p); o.rotation_euler=(P(*t)-P(*p)).to_track_quat('-Z','Y').to_euler(); c.sensor_fit='VERTICAL'; c.angle=math.radians(f); c.clip_start=.05; scene.camera=o; r=scene.render; r.resolution_x,r.resolution_y=w,h; r.filepath=out; scene.cycles.samples=spp; scene.cycles.use_denoising=True; scene.cycles.max_bounces=6; scene.view_settings.view_transform='AgX'; scene.view_settings.exposure=.25; r.threads_mode='FIXED'; r.threads=4; bpy.ops.render.render(write_still=True)
def pictures():                                                                         # tiles and prop cells as pictures
    from PIL import Image; os.makedirs(R+'out',exist_ok=True); s=512
    for l,(n,_,_) in TILE.items():
        if not n: continue
        im=Image.open(f'{R}tx/{n}_diff.jpg').convert('RGB').resize((s,s),Image.LANCZOS)
        if l in('cloth','white','hessian'): a=np.asarray(im,float); a=a.mean(2,keepdims=True).repeat(3,2) if l!='hessian' else a; a=a/a.mean()*(205 if l!='hessian' else 150); im=Image.fromarray(np.clip(a,0,255).astype(np.uint8))
        im.save(f'{R}out/tile_{l}.png')
    a=Image.new('RGBA',(s*NPL,s))
    for i,(n,p) in enumerate(CELLS):
        im=Image.open(G+'assets/kite_color.jpg').convert('RGB') if n=='kite' else Image.open(f'{R}ph/{n}/textures/{p}').convert('RGB'); a.paste(im.resize((s//2,s//2),Image.LANCZOS).convert('RGBA'),(i//4*s+i%4%2*s//2,s//2-(i%4//2)*s//2))
    a.save(R+'out/props.png')
if __name__=='__main__':
    a=sys.argv[1:]; room(); furniture(); outside(); neon(); lights(); props(); NPL=(len(CELLS)+3)//4; pictures()
    print('cells',len(CELLS),'layers',NPL,'tris',sum(sum(len(f.verts)-2 for f in b.faces) for b,_,_ in BM.values()),{l:sum(len(f.verts)-2 for f in b.faces) for l,(b,_,_) in BM.items()},flush=True)
    if a[0]=='bake':                                                                       # bake <day|lamps> <size> <samples>
        day=a[1]=='day'; objs=finish(lamps=not day); world(day); o=join(objs); bpy.ops.wm.save_as_mainfile(filepath=R+'out/shop.blend') if day else None; n=int(a[2]); im=bpy.data.images.new('bake',n,n,float_buffer=True,alpha=True)
        for m in o.data.materials: t=m.node_tree.nodes.new('ShaderNodeTexImage'); t.image=im; m.node_tree.nodes.active=t
        for m in o.data.materials: m.node_tree.nodes.active.select=True
        o.data.uv_layers.active=o.data.uv_layers['LM']; c=scene.cycles; c.samples=int(a[3]); c.max_bounces=5; c.diffuse_bounces=4; scene.render.bake.margin=3; scene.render.threads_mode='FIXED'; scene.render.threads=int(os.environ.get('THREADS','4')); [x.select_set(False) for x in bpy.data.objects]; o.select_set(True); bpy.context.view_layer.objects.active=o
        bpy.ops.object.bake(type='DIFFUSE',pass_filter={'DIRECT','INDIRECT'},use_clear=True); px=np.empty(n*n*4,np.float32); im.pixels.foreach_get(px); np.save(f'{R}out/lm_{a[1]}.npy',px.reshape(n,n,4).astype(np.float16)); print('baked',a[1],px.reshape(-1,4)[:,:3].mean(),flush=True)
        if day:                                                                             # the mesh for the game, in its own axes
            me=o.data; L=list(me.uv_layers); nl=len(me.loops); g=lambda k,d,w: (lambda z:(k.foreach_get(d,z),z)[1])(np.empty(w,np.float32)); uv0=g(me.uv_layers['UVMap'].data,'uv',nl*2).reshape(-1,2); uv1=g(me.uv_layers['LM'].data,'uv',nl*2).reshape(-1,2); co=g(me.vertices,'co',len(me.vertices)*3).reshape(-1,3); col=np.empty(nl*4,np.float32); me.color_attributes['Tint'].data.foreach_get('color',col); col=col.reshape(-1,4); nr=g(me.corner_normals,'vector',nl*3).reshape(-1,3); vi=np.empty(nl,np.int32); me.loops.foreach_get('vertex_index',vi); me.calc_loop_triangles(); tr=np.empty(len(me.loop_triangles)*3,np.int32); me.loop_triangles.foreach_get('loops',tr); mi=np.empty(len(me.polygons),np.int32); me.polygons.foreach_get('material_index',mi); ls=np.empty(len(me.polygons),np.int32); me.polygons.foreach_get('loop_start',ls); lt=np.empty(len(me.polygons),np.int32); me.polygons.foreach_get('loop_total',lt); lm=np.repeat(mi,lt); names=[m.name for m in me.materials]; gl=[]
            for q in bpy.data.objects:
                if q.name.startswith('glow_'): e=q.data; e.calc_loop_triangles(); gl.append((q.name[5:],np.array([v.co for v in e.vertices],np.float32),np.array([t.vertices for t in e.loop_triangles],np.int32)))
            np.savez(R+'out/mesh.npz',co=co[vi],uv0=uv0,uv1=uv1,col=col,nr=nr,tr=tr,lm=lm,names=np.array(names),npl=NPL,gk=np.array([x[0] for x in gl]),**{f'gv{i}':x[1] for i,x in enumerate(gl)},**{f'gt{i}':x[2] for i,x in enumerate(gl)}); print('mesh saved',nl,len(tr)//3,flush=True)
    if a[0]=='preview': objs=finish(); world(); [render(f'{a[1]}{c}.png',c,int(a[3]),int(a[4]),int(a[5])) for c in a[2].split(',')]
