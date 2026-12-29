"""The artwork of the kite shop: signs, posters, stickers, labels, rug, shirts. The fonts are open (SIL OFL or Apache) and only their drawn letters end up in the picture."""
import os
import numpy as np, math, random, sys; from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageChops
R=os.environ['SHOP_WORK'].rstrip('/')+'/'; F=lambda n,s: ImageFont.truetype(R+'fonts/'+n+'.ttf',s); rnd=random.Random(4); np.random.seed(3)
S=2048; A=Image.new('RGB',(S,S),'#888'); CELL={}; cur=[0,0,0]
ORD=[]
def cell(name,w,h): ORD.append([name,w,h,None]); return Image.new('RGB',(w,h)),len(ORD)-1
def put(im,at): ORD[at][3]=im
def pack():                                   # biggest first, each into the free corner that fits it tightest
    free=[(0,0,S,S)]
    for name,w,h,im in sorted(ORD,key=lambda o:-max(o[1],o[2])*1e4-o[1]*o[2]):
        c=[(min(fw-w,fh-h),max(fw-w,fh-h),x,y) for x,y,fw,fh in free if fw>=w and fh>=h]; assert c,name; _,_,x,y=min(c); A.paste(im,(x,y)); CELL[name]=(x/S,1-(y+h)/S,(x+w)/S,1-y/S); n=[]
        for fx,fy,fw,fh in free:
            if x>=fx+fw or x+w<=fx or y>=fy+fh or y+h<=fy: n.append((fx,fy,fw,fh)); continue
            if x>fx: n.append((fx,fy,x-fx,fh))
            if x+w<fx+fw: n.append((x+w,fy,fx+fw-x-w,fh))
            if y>fy: n.append((fx,fy,fw,y-fy))
            if y+h<fy+fh: n.append((fx,y+h,fw,fy+fh-y-h))
        free=[a for k,a in enumerate(n) if not any(q!=k and b[0]<=a[0] and b[1]<=a[1] and b[0]+b[2]>=a[0]+a[2] and b[1]+b[3]>=a[1]+a[3] and (b!=a or q<k) for q,b in enumerate(n))]
def noise(w,h,s,o=4):
    r=np.zeros((h,w)); a=.5
    for k in range(o):
        n=max(2,int(w/s*2**k)),max(2,int(h/s*2**k)); g=Image.fromarray((np.random.rand(n[1],n[0])*255).astype(np.uint8)).resize((w,h),Image.BICUBIC); r+=a*np.asarray(g,float)/255; a*=.5
    return (r-r.min())/(r.max()-r.min())
def worn(im,base,k=.35,s=60):                     # paint that has flaked: base shows through
    w,h=im.size; n=noise(w,h,s)*.6+noise(w,h,9)*.4; m=np.clip((n-(1-k))*9,0,1)[...,None]; a=np.asarray(im,float); a=a*(1-m)+np.array(base,float)*m; a*=(.90+.14*noise(w,h,220))[...,None]; return Image.fromarray(np.clip(a,0,255).astype(np.uint8))
def text(im,t,f,xy,col,anchor='mm',**k): ImageDraw.Draw(im).text(xy,t,font=f,fill=col,anchor=anchor,**k)
def fit(n,t,w,s):
    while F(n,s).getlength(t)>w: s-=2
    return F(n,s)
def sunburst(d,cx,cy,r,n,c1,c2,box=None):
    for i in range(n*2): a,b=i*math.pi/n,(i+1)*math.pi/n; d.polygon([(cx,cy),(cx+math.cos(a)*r,cy+math.sin(a)*r),(cx+math.cos(b)*r,cy+math.sin(b)*r)],fill=c1 if i%2 else c2)
def kite(d,x,y,s,c,c2,rot=0):                     # a little kite, seen from the front
    P=[]; Q=[]
    for i in range(25): a=math.pi*(1.08+.84*i/24)+0; P.append((math.cos(a)*s,math.sin(a)*s*.62)); Q.append((math.cos(a)*s*.93,math.sin(a)*s*.62*.55+s*.02))
    cr,sr=math.cos(rot),math.sin(rot); T=lambda p:(x+p[0]*cr-p[1]*sr,y+p[0]*sr+p[1]*cr); d.polygon([T(p) for p in P+Q[::-1]],fill=c)
    for i in (5,10,14,19): d.line([T(P[i]),T(Q[i])],fill=c2,width=max(2,int(s*.05)))
    d.line([T(p) for p in P],fill=c2,width=max(2,int(s*.09)))
def wave(d,x,y,w,h,c,n=3):
    for k in range(n): d.line([(x+i,y+k*h*.9+math.sin(i/w*math.pi*4+k)*h*.3) for i in range(0,int(w),4)],fill=c,width=int(h*.35))
# --- the board over the door: hand painted, 4.2 x .95 m
im,at=cell('sign',1536,348); im.paste('#efe6d2',(0,0,1536,348)); d=ImageDraw.Draw(im); sunburst(d,1340,370,420,15,'#f2b34a','#efe6d2'); d.pieslice((1190,220,1490,520),180,360,fill='#e2562b'); d.rectangle((0,300,1536,348),fill='#1f6f78'); wave(d,0,296,1536,16,'#1f6f78',1); d.rectangle((14,14,1521,333),outline='#1f6f78',width=9)
f=fit('Shrikhand-Regular','Levante',760,250); text(im,'Levante',f,(436,160),'#c9431c'); text(im,'Levante',f,(428,152),'#e8602f'); text(im,'KITES · BOARDS · REPAIRS',F('BebasNeue-Regular',58),(910,268),'#1f4e56',anchor='mm'); kite(d,1010,110,118,'#1f8f96','#14323a',-.12); put(worn(im,(120,104,84),.30,90),at)
im,at=cell('chalk',512,768); im.paste('#22282a',(0,0,512,768)); a=np.asarray(im,float)+ (noise(512,768,120)[...,None]-.4)*26; im=Image.fromarray(np.clip(a,0,255).astype(np.uint8)); d=ImageDraw.Draw(im); m=F('PermanentMarker-Regular',62); text(im,'HOY',F('PermanentMarker-Regular',92),(256,84),'#f3efe2'); text(im,'Levante',m,(256,180),'#f4c64c'); text(im,'30 nudos',m,(256,262),'#f3efe2'); text(im,'9 m² ... 7 m²',F('RockSalt-Regular',34),(256,352),'#8fd4cf'); kite(d,256,470,110,'#e8764f','#f3efe2'); d.line([(200,452),(250,610)],fill='#f3efe2',width=3); d.line([(312,452),(262,610)],fill='#f3efe2',width=3); d.ellipse((244,604,268,628),outline='#f3efe2',width=4); text(im,'tablas · clases',F('RockSalt-Regular',30),(256,676),'#f3efe2'); text(im,'& café',F('RockSalt-Regular',30),(256,722),'#f4c64c'); im=im.filter(ImageFilter.GaussianBlur(.6)); put(im,at)
# --- rug: 2.6 x 1.7 m kilim
im,at=cell('rug',768,512); im.paste('#b8442c',(0,0,768,512)); d=ImageDraw.Draw(im); cs=['#e9d9b8','#1f5f66','#d99a35','#7a2a1f','#e9d9b8']
for x0,w,c in ((0,30,'#e9d9b8'),(30,16,'#1f5f66'),(738,30,'#e9d9b8'),(722,16,'#1f5f66')): d.rectangle((x0,0,x0+w,512),fill=c)
for x0 in (70,640):
    for j in range(8): y=j*64; d.polygon([(x0,y+32),(x0+30,y),(x0+60,y+32),(x0+30,y+64)],fill=cs[j%2+1]); d.polygon([(x0+14,y+32),(x0+30,y+15),(x0+46,y+32),(x0+30,y+49)],fill='#e9d9b8')
for i in range(3):
    cx=232+i*152
    for r,c in ((236,'#1f5f66'),(200,'#e9d9b8'),(170,'#7a2a1f'),(130,'#d99a35'),(92,'#1f5f66'),(52,'#e9d9b8'),(26,'#b8442c')): d.polygon([(cx-r*.38,256),(cx,256-r),(cx+r*.38,256),(cx,256+r)],fill=c)
a=np.asarray(im.resize((192,128),Image.NEAREST).resize((768,512),Image.NEAREST),float); yy,xx=np.mgrid[0:512,0:768]; a*=(.80+.12*((yy//2)%2)+.10*((xx//3)%2)+.14*noise(768,512,70))[...,None]; put(Image.fromarray(np.clip(a,0,255).astype(np.uint8)),at)
# --- posters
B={'levante':('#e8602f','#f3ece0','#14202c'),'skarv':('#111519','#e6f23c','#ffffff'),'buleria':('#f0468a','#ffe04a','#1c1244'),'marejada':('#e6f1ec','#2a9d8f','#14463f'),'bruma':('#f6f2e6','#c5d3e6','#f0a07c')}
def poster(name,fn):
    im,at=cell(name,320,448); fn(im,ImageDraw.Draw(im)); a=np.asarray(im,float); a*=(.93+.10*noise(320,448,90))[...,None]; put(Image.fromarray(np.clip(a,0,255).astype(np.uint8)),at)
def p1(im,d): im.paste('#f0b45a',(0,0,320,448)); sunburst(d,160,250,420,18,'#f3c776','#efa94a'); d.ellipse((70,150,250,330),fill='#e2562b'); d.rectangle((0,300,320,448),fill='#1f6f78'); wave(d,0,300,320,18,'#1f6f78',1); wave(d,0,345,320,16,'#2f949b',3); kite(d,205,92,78,'#fff4e0','#14323a',.25); d.line([(150,86),(108,292)],fill='#14323a',width=2); d.line([(262,110),(112,292)],fill='#14323a',width=2); text(im,'TARIFA',F('BebasNeue-Regular',112),(160,398),'#fff4e0')
def p2(im,d):
    im.paste('#111519',(0,0,320,448)); [d.polygon([(160,520),(i*40-24,-10),(i*40-2,-10)],fill='#e6f23c') for i in range(10)]; d.rectangle((0,318,320,448),fill='#111519'); text(im,'SKARV',fit('BebasNeue-Regular','SKARV',280,150),(160,366),'#e6f23c'); text(im,'HIGHER. THEN HIGHER.',F('BebasNeue-Regular',30),(160,424),'#ffffff')
def p3(im,d):
    im.paste('#1c1244',(0,0,320,448)); [d.ellipse((160-r,190-r,160+r,190+r),fill=c) for r,c in ((150,'#f0468a'),(112,'#ffe04a'),(76,'#f0468a'),(40,'#1c1244'))]; text(im,'Bulería',fit('Pacifico-Regular','Bulería',290,120),(160,196),'#ffffff'); text(im,'land it ugly, call it style',F('RockSalt-Regular',15),(160,388),'#ffe04a')
def p4(im,d): im.paste('#e6f1ec',(0,0,320,448)); [d.arc((160-r,260-r,160+r,260+r),200,520,fill='#2a9d8f',width=9) for r in range(30,190,22)]; d.rectangle((0,340,320,448),fill='#14463f'); text(im,'MAREJADA',fit('BebasNeue-Regular','MAREJADA',290,110),(160,382),'#e6f1ec'); text(im,'WAIT FOR THE SET',F('BebasNeue-Regular',28),(160,428),'#9fd8cf')
def p5(im,d): im.paste('#cfe0ea',(0,0,320,448)); [kite(d,60+i*70,70+j*78+(i%2)*28,28,c,'#24323c',.2*(i-j%3)) for j,row in enumerate((('#e8602f','#e6c23c','#1f8f96','#f0468a'),('#1f8f96','#f0468a','#24323c','#e8602f'),('#e6c23c','#1f8f96','#e8602f','#f3ece0'))) for i,c in enumerate(row)]; d.rectangle((0,320,320,448),fill='#24323c'); text(im,'ONE SKY',F('BebasNeue-Regular',96),(160,376),'#f3ece0'); text(im,'levante cup 2026',F('Pacifico-Regular',26),(160,424),'#e6c23c')
for n,f in zip(('po1','po2','po3','po4','po5'),(p1,p2,p3,p4,p5)): poster(n,f)
# --- flat colours for the painted wall letters: words on the boards, cut out in the shader by colour? no: painted straight on white planks
def word(name,t,col,bg,w=512,h=160,f='BebasNeue-Regular'): im,at=cell(name,w,h); im.paste(bg,(0,0,w,h)); text(im,t,fit(f,t,w-30,h),(w/2,h/2+4),col); put(im,at)
# --- stickers: round and square ones for the counter and the window, 24 in a sheet
im,at=cell('stick',448,448); im.paste('#ffffff',(0,0,448,448)); d=ImageDraw.Draw(im); W=['LEVANTE','SKARV','Bulería','MAREJADA','bruma','KEEP TARIFA WINDY','NO WIND NO LIFE','send it','7 m²','PACO’S','MEGALOOP','sal y viento','wax on','40 KNOTS','low tide','POP']; C=[('#e8602f','#fff'),('#111519','#e6f23c'),('#f0468a','#ffe04a'),('#2a9d8f','#fff'),('#c5d3e6','#24323c'),('#f2b34a','#14202c'),('#14202c','#fff'),('#ffe04a','#c9431c'),('#1f6f78','#efe6d2'),('#efe6d2','#c9431c'),('#6a3fd6','#fff'),('#7fd0c8','#14463f'),('#fff4e0','#1f6f78'),('#c9431c','#efe6d2'),('#24323c','#9fd8cf'),('#e6f23c','#111519')]
for i in range(16):
    x,y=i%4*112,i//4*112; c,t=C[i]; d.rectangle((x,y,x+112,y+112),fill=c); L=W[i].split(' ') if len(W[i])>9 else [W[i]]; n=['BebasNeue-Regular','Pacifico-Regular','Shrikhand-Regular','PermanentMarker-Regular'][(i*3)%4]; [text(im,l,fit(n,l,98,44),(x+56,y+56+(k-(len(L)-1)/2)*30),t) for k,l in enumerate(L)]
put(im,at)
# --- packets on the shelves: wax, sun cream, repair kits, fins, leashes. 16 labels
im,at=cell('packs',512,512); d=ImageDraw.Draw(im); P=[('SALT','sun cream 50','#f6efe0','#e8602f'),('WAX','warm water','#7fd0c8','#14463f'),('FIX','canopy repair','#ffe04a','#111519'),('SKARV','fin set x4','#111519','#e6f23c'),('BLADDER','one pump','#e8602f','#fff4e0'),('LINES','4 x 24 m','#1f6f78','#efe6d2'),('LEASH','short','#f0468a','#ffe04a'),('ZINC','face stick','#efe6d2','#1f6f78'),('GLUE','sikka','#c9431c','#fff'),('AFTER','sun gel','#c5d3e6','#24323c'),('VALVE','caps x10','#2a9d8f','#fff'),('PADS','eva','#24323c','#9fd8cf'),('STRAPS','pair','#111519','#f0468a'),('TEA','menta','#4c7a3f','#f3ece0'),('BAR','honey','#d99a35','#4a2a12'),('BUFF','uv','#6a3fd6','#fff')]
for i,(t,u,c,k) in enumerate(P): x,y=i%4*128,i//4*128; d.rectangle((x,y,x+128,y+128),fill=c); d.rectangle((x,y+92,x+128,y+128),fill=k); text(im,t,fit('BebasNeue-Regular',t,112,64),(x+64,y+48),k); text(im,u,fit('BebasNeue-Regular',u,108,26),(x+64,y+110),c)
put(im,at)
# --- fronts of T-shirts, folded: 6 prints
im,at=cell('tees',576,384); d=ImageDraw.Draw(im); T=[('#f3ece0','#e8602f'),('#22303f','#f2b34a'),('#1f6f78','#efe6d2'),('#e8a08a','#7a2a1f'),('#e7e3da','#1f6f78'),('#3a3f45','#e6f23c')]
for i,(c,k) in enumerate(T):
    x,y=i%3*192,i//3*192; d.rectangle((x,y,x+192,y+192),fill=c)
    if i%3==0: d.ellipse((x+56,y+44,x+136,y+124),fill=k); wave(d,x+44,y+104,104,12,c,2); text(im,'levante',F('Pacifico-Regular',26),(x+96,y+150),k)
    elif i%3==1: kite(d,x+96,y+92,54,k,c); text(im,'NO WIND NO LIFE',F('BebasNeue-Regular',24),(x+96,y+140),k)
    else: text(im,'PACO’S',F('Shrikhand-Regular',44),(x+96,y+84),k); text(im,'KITE SHOP TARIFA',F('BebasNeue-Regular',20),(x+96,y+124),k)
put(im,at)
# --- photos for the frames, tiny scenes: sea, kiter, sunset, and brass plates for the brands
im,at=cell('photos',512,256); d=ImageDraw.Draw(im)
for i,(s1,s2,sea) in enumerate((('#f3a65a','#fbe0b0','#2a5f6a'),('#7fb4d6','#dfeef5','#1f7f8a'),('#d98a5c','#f7d9a8','#5a4a52'),('#5f8fb0','#cfe0ea','#24596a'))):
    x,y=i%4*128,0; [d.line([(x,y+j),(x+127,y+j)],fill=tuple(int(a+(b-a)*j/150) for a,b in zip(Image.new('RGB',(1,1),s1).getpixel((0,0)),Image.new('RGB',(1,1),s2).getpixel((0,0))))) for j in range(150)]; d.rectangle((x,150,x+127,255),fill=sea); [d.line([(x+rnd.randint(0,90),150+j*7),(x+rnd.randint(95,127),150+j*7)],fill=s2,width=1) for j in range(14)]; kite(d,x+82,46,28,['#e8602f','#e6f23c','#14202c','#f0468a'][i],'#fff',.4); d.line([(x+76,50),(x+44,146)],fill='#222',width=1); d.ellipse((x+38,132,x+45,139),fill='#1a1a1a'); d.line([(x+41,138),(x+37,156)],fill='#1a1a1a',width=5); d.line([(x+28,160),(x+46,156)],fill='#eee',width=3)
put(im,at)
im,at=cell('plates',512,64); d=ImageDraw.Draw(im)
for i,n in enumerate(('RUMBO','APEX','QUIEBRO','RESACA','CALMA')): d.rectangle((i*102,0,i*102+102,64),fill='#1b1d1f'); text(im,n,fit('BebasNeue-Regular',n,86,48),(i*102+51,35),'#e8dcc0')
put(im,at)
im,at=cell('kites_w',512,150); im.paste('#000000',(0,0,512,150)); text(im,'KITES',F('BebasNeue-Regular',170),(256,84),'#ffffff'); put(im,at)
im,at=cell('boards_w',512,150); im.paste('#000000',(0,0,512,150)); text(im,'BOARDS',F('BebasNeue-Regular',170),(256,84),'#ffffff'); put(im,at)
im,at=cell('mural',1024,380); d=ImageDraw.Draw(im); im.paste('#f0b45a',(0,0,1024,380)); sunburst(d,740,250,1100,22,'#f3c776','#efa94a'); d.ellipse((650,130,850,330),fill='#e2562b')
for k,(c,o) in enumerate((('#2f949b',215),('#1f6f78',262),('#14505a',308))): d.polygon([(0,380)]+[(x,o+26*math.sin(x/90+k*1.7)+14*math.sin(x/37+k)) for x in range(0,1025,8)]+[(1024,380)],fill=c); d.line([(x,o+26*math.sin(x/90+k*1.7)+14*math.sin(x/37+k)) for x in range(0,1025,8)],fill='#f3ece0',width=5)
kite(d,300,96,120,'#f3ece0','#14323a',.18); d.line([(215,92),(392,236)],fill='#14323a',width=3); d.line([(385,118),(398,236)],fill='#14323a',width=3); d.ellipse((386,214,404,232),fill='#14323a'); d.line([(396,230),(410,268)],fill='#14323a',width=12); d.line([(384,284),(438,262)],fill='#c9431c',width=9); put(worn(im,(98,120,112),.30,110),at)
im,at=cell('open',300,150); im.paste('#0c0d10',(0,0,300,150)); put(im,at)
pack(); A.save(R+'art.png'); import json; json.dump(CELL,open(R+'art.json','w')); print({k:[round(x,3) for x in v] for k,v in CELL.items()})
