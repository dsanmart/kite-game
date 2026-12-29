"""The baked shop, packed for the game: one mesh, one sheet of materials, one of artwork, one of light."""
import numpy as np, zlib, base64, json, sys, os; from PIL import Image; from scipy.ndimage import median_filter, gaussian_filter
R=os.environ['SHOP_WORK'].rstrip('/')+'/'; O=sys.argv[1]+'/'; m=np.load(R+'out/mesh.npz'); TILES=['floor','siding','white','pallet','oak','table','dark','iron','cloth','hessian','peel']; NPL=int(m['npl'])
names=[str(x).split('.')[0] for x in m['names']]; lm=m['lm']; uv=m['uv0'].copy(); lay=np.zeros(len(lm),np.uint8); col=m['col'][:,:3]
for i,n in enumerate(names):
    k=lm==i
    if n in TILES: lay[k]=TILES.index(n)
    elif n=='plain': lay[k]=105; uv[k]=0
    elif n=='art': lay[k]=100
    elif n=='cut': lay[k]=101
    elif n=='props': l=np.floor(uv[k,0]); lay[k]=len(TILES)+l; uv[k,0]-=l
tr=m['tr'].reshape(-1,3); T=lay<len(TILES); t0=uv[tr].mean(1); sh=np.zeros_like(uv)                       # tiles: bring every face near zero
fc=np.floor(t0); 
for j in range(3): sh[tr[:,j]]=fc
uv[T]-=sh[T]; assert np.abs(uv).max()<7.99,np.abs(uv).max()
co=m['co'][:, [0,2,1]]*np.array((1,1,-1)); nr=m['nr'][:, [0,2,1]]*np.array((1,1,-1)); V=np.zeros(len(co),dtype=[('p','<i2',4),('n','i1',3),('l','u1'),('u','<i2',2),('v','<u2',2),('t','u1',4)])
V['p'][:,:3]=np.round(co*2000); V['n']=np.round(nr*127); V['l']=lay; V['u']=np.round(uv*4096); V['v']=np.round(np.clip(m['uv1'],0,1)*65535); V['t'][:,:3]=np.round(np.sqrt(np.clip(col/3.2,0,1))*255); V['t'][:,3]=np.round(np.clip((1-m['col'][:,3])*2,0,1)*255)
COL={'warm':(1,.70,.38),'soft':(1,.78,.52),'spot':(1,.80,.56),'neon':(1,.22,.12),'neon2':(.10,.85,.80)}; EM={'warm':9,'soft':5,'spot':14,'neon':5.5,'neon2':4.2}; gv=[]; gt=[]; base=len(V); 
for i,k in enumerate(m['gk']):
    a=m[f'gv{i}'][:, [0,2,1]]*np.array((1,1,-1)); g=np.zeros(len(a),V.dtype); g['p'][:,:3]=np.round(a*2000); g['n']=(0,127,0); g['l']=110; g['t'][:,:3]=np.round(np.sqrt(np.array(COL[str(k)]))*255); g['t'][:,3]=int(EM[str(k)]*10); gt.append(m[f'gt{i}']+base); base+=len(a); gv.append(g)
A=np.concatenate([V]+gv); F=np.concatenate([tr]+gt); raw=A.view(np.uint8).reshape(len(A),-1); _,first,inv=np.unique(raw,axis=0,return_index=True,return_inverse=True); inv=inv.ravel(); F=inv[F]; U=A[first]; F=F[(F[:,0]!=F[:,1])&(F[:,1]!=F[:,2])&(F[:,0]!=F[:,2])]
# order by first use, then store differences: it packs far better
flat=F.ravel(); u,idx=np.unique(flat,return_index=True); order=u[np.argsort(idx)]; new=np.empty(len(U),np.int64); new[order]=np.arange(len(order)); F=new[F]; U=U[order]; print('vertices',len(U),'triangles',len(F)); W=U.view(np.uint8).reshape(len(U),-1); d=np.diff(np.concatenate([np.zeros((1,W.shape[1]),np.uint8),W]).astype(np.int16),axis=0).astype(np.uint8)
# 16-bit fields as differences of whole numbers
P=[np.diff(np.concatenate([[0],U[f][:,j].astype(np.int64)])).astype(np.int64) for f in ('p','u','v') for j in range(U[f].shape[1]) if not (f=='p' and j==3)]; zz=lambda x:((x<<1)^(x>>63)).astype(np.uint32); body=b''.join([(zz(x)&0xffff if x is not None else 0).astype('<u2').view(np.uint8).reshape(-1,2).T.tobytes() for x in [((p+32768)%65536)-32768 for p in P]]); small=b''.join(d[:,c].tobytes() for c in (8,9,10,11,20,21,22,23)); fi=F.ravel().astype(np.int64); hi=np.maximum.accumulate(np.concatenate([[-1],fi[:-1]])); I=(hi+1-fi).astype(np.uint32); ib=I.view(np.uint8).reshape(-1,4)[:, :3].T.tobytes()
data=np.array([len(U),len(F)],'<u4').tobytes()+body+small+ib; z=zlib.compressobj(9,zlib.DEFLATED,-15); z=z.compress(data)+z.flush(); s=base64.b64encode(z).decode(); open(O+'shop.js','w').write('// The kite shop, made by blender/shop.py. Base64 of raw deflate; src/render/shop.js unpacks it\nexport default `'+'\n'.join(s[i:i+4000] for i in range(0,len(s),4000))+'`;\n'); print('mesh KB',len(data)//1024,'->',len(s)//1024)
N=len(TILES)+NPL; cols=4; rows=(N+cols-1)//cols; im=Image.new('RGB',(512*cols,512*rows)); props=Image.open(R+'out/props.png').convert('RGB')
for i in range(N): c=Image.open(f'{R}out/tile_{TILES[i]}.png').convert('RGB') if i<len(TILES) else props.crop(((i-len(TILES))*512,0,(i-len(TILES)+1)*512,512)); im.paste(c,(i%cols*512,i//cols*512))
im.save(O+'shop_tex.webp',quality=80,method=6); Image.open(R+'art.png').save(O+'shop_art.webp',quality=84,method=6)
def light(n):
    a=np.load(f'{R}out/lm_{n}.npy').astype(np.float32); c,al=a[...,:3],a[...,3]
    hole=al<.5; med=np.stack([median_filter(c[...,k],3) for k in range(3)],2); lum=c.mean(2); ml=med.mean(2); fire=lum>ml*1.6+.02; c=np.where((fire&~hole)[...,None],med,c); w=(~hole).astype(np.float32); q=gaussian_filter(w,1.0)+1e-4; sm=np.stack([gaussian_filter(c[...,k]*w,1.0) for k in range(3)],2)/q[...,None]; near=np.exp(-((sm-c)**2).sum(2)/(2*(.05+.10*lum)**2)); c=np.where(hole[...,None],sm,c*(1-near[...,None])+sm*near[...,None]); return np.clip(np.sqrt(np.clip(c,0,4)/4),0,1)
L=np.concatenate([light('day'),light('lamps')],1)[::-1]; Image.fromarray((L*255+.5).astype(np.uint8)).save(O+'shop_light.webp',quality=int(sys.argv[2]) if len(sys.argv)>2 else 82,method=6); json.dump({'tiles':len(TILES),'layers':N,'cols':cols,'rows':rows},open(R+'out/info.json','w')); print(N,'layers',rows,'rows')
