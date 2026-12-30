"""Effects for the game from free recordings: cut, cleaned, made to loop, packed into one file with a list of where each one starts.
   python tools/sfx.py <assets dir> <work dir>. The work dir holds clips.json ({kind: [[file, title, page, author, licence]]}) and raw/<file>:
   the clips named below, from github.com/karolpiczak/ESC-50, only those whose own licence is CC0 or CC-BY (see CREDITS.md). numpy, scipy, soundfile, ffmpeg"""
import json,sys,os,subprocess,numpy as np,soundfile as sf
from scipy.signal import butter,sosfiltfilt,resample_poly
R=sys.argv[2].rstrip('/')+'/'; C=json.load(open(R+'clips.json')); META={x[0]:x for v in C.values() for x in v}; SR=32000; used=[]; M={}; out=[]; at=.15; rng=np.random.default_rng(2)
def raw(f):
    f+='.wav'; assert f in META,f; x,sr=sf.read(R+'raw/'+f); x=x if x.ndim==1 else x.mean(1); used.append(f); return resample_poly(x,320,441)
def filt(x,lo=None,hi=None):
    if lo: x=sosfiltfilt(butter(2,lo,'hp',fs=SR,output='sos'),x)
    if hi: x=sosfiltfilt(butter(3,hi,'lp',fs=SR,output='sos'),x)
    return x
def norm(x,rms=None,peak=.8): x=x*(rms/np.sqrt((x**2).mean())) if rms else x*(peak/np.abs(x).max()); return np.tanh(x/.92)*.92
def cut(x,a,b,i=.004,o=.03): y=x[int(a*SR):int(b*SR)].copy(); n,m=max(1,int(i*SR)),max(1,int(o*SR)); y[:n]*=np.linspace(0,1,n); y[-m:]*=np.linspace(1,0,m); return y
def chain(xs,f=.7):                                                                       # one after another, melted together
    n=int(f*SR); w=np.sin(np.linspace(0,np.pi/2,n)); o=xs[0]
    for x in xs[1:]: o=np.concatenate([o[:-n],o[-n:]*w[::-1]+x[:n]*w,x[n:]])
    return o
def add(name,x,loop=False):
    global at
    if loop: n=int(.6*SR); w=np.sin(np.linspace(0,np.pi/2,n)); y=x[n:].copy(); y[-n:]=y[-n:]*w[::-1]+x[:n]*w; pad=int(.12*SR); M[name]=[round(at+.12,4),round(len(y)/SR,4),1]; z=np.concatenate([y[-pad:],y,y[:pad]])      # what comes before and after goes on as if it had looped
    else: M[name]=[round(at,4),round(len(x)/SR,4)]; z=x
    out.append(z); out.append(np.zeros(int(.1*SR))); at+=len(z)/SR+.1
def onsets(x,n,gap=.25,thr=.35):                                                           # the n loudest separate events
    k=160; e=np.array([np.abs(x[i:i+k]).max() for i in range(0,len(x)-k,k)]); r=[]
    for i in np.argsort(-e):
        if len(r)>=n or e[i]<thr*e.max()*.4: break
        if all(abs(i-j)*k/SR>gap for j in r): r.append(i)
    return [i*k/SR for i in sorted(r)]
flat=lambda x: x/(np.sqrt(np.convolve(x**2,np.ones(SR//2)/(SR//2),'same'))+.02)*.1                # evens out a recording that swells
# the places
add('surf',norm(filt(chain([raw('4-182613-A-11'),raw('5-208810-A-11'),raw('4-182613-B-11'),raw('5-208810-B-11')],1.0),60),.13),True)
add('lap',norm(filt(chain([raw('2-91912-A-33')*2.2,raw('5-191497-A-33')*1.6],.8),70),.10),True)
add('wind',norm(filt(chain([raw('5-179496-A-16'),raw('5-117773-A-16')],1.0),70),.12),True)
add('rig',norm(filt(chain([raw('3-134699-C-16'),raw('3-134699-A-16')*2],.8),120),.12),True)
add('rain',norm(filt(raw('1-17367-A-10'),120),.10),True)
add('water',norm(filt(chain([flat(raw('1-51433-A-17')),flat(raw('1-51436-A-17'))],.6),250),.11),True)
add('crowd',norm(filt(raw('3-149465-A-22')*.0+raw('5-221568-A-22'),150),.12)) 
add('clap',norm(filt(raw('3-138114-A-22'),200),.11)); add('cheer',norm(filt(raw('5-221567-A-22'),150),.13))
for i,f in enumerate(('5-156999-A-19','3-144891-B-19','4-156993-A-19')): add(f'thunder{i}',norm(filt(raw(f),30),None,.85))
for i,f in enumerate(('3-164593-A-15','3-164592-A-15','3-164594-A-15','3-164595-A-15')): x=filt(raw(f),60); t=onsets(x,1)[0]; add(f'splash{i}',norm(cut(x,max(0,t-.02),min(len(x)/SR,t+.85),.004,.35)))
x=filt(raw('5-241846-A-15'),60); t=onsets(x,1)[0]; add('splash4',norm(cut(x,max(0,t-.02),min(len(x)/SR,t+1.0),.004,.4)))
def steps(name,f,n,ln,lo,hi=None,gap=.28):
    x=filt(raw(f),lo,hi); T=[t for t in onsets(x,n+2,gap) if .03<t<len(x)/SR-ln][:n]; [add(f'{name}{i}',norm(cut(x,t-.025,t-.025+ln,.006,.08),None,.7)) for i,t in enumerate(T)]; return len(T)
print('sand',steps('sand','5-263501-A-25',5,.30,120,7000),'wood',steps('wood','4-198962-B-25',5,.26,50),'wet',steps('wet','1-51147-A-25',4,.24,150),'high five',steps('five','2-76408-A-22',3,.22,150))
for i,(f,a,b) in enumerate((('1-72695-A-26',0,2.2),('3-118487-A-26',0,2.4))): x=filt(raw(f),120); e=np.nonzero(np.abs(x)>.04*np.abs(x).max())[0]; s=e[0]/SR; add(f'laughF{i}',norm(cut(x,s,min(s+2.0,e[-1]/SR+.1),.01,.25),.10))
for i,f in enumerate(('5-263775-B-26','5-263775-A-26')): x=filt(raw(f),90); e=np.nonzero(np.abs(x)>.06*np.abs(x).max())[0]; s=e[0]/SR; add(f'laughM{i}',norm(cut(x,s,min(s+2.0,e[-1]/SR+.1),.01,.25),.10))
x=filt(raw('1-30709-A-23'),90); T=onsets(x,2,.6); [add(f'breath{i}',norm(cut(x,max(0,t-.25),min(len(x)/SR,t+.55),.05,.2),.07)) for i,t in enumerate(T)]
for i,t in enumerate(onsets(filt(raw('2-91912-B-33'),80),3,.5)): add(f'creak{i}',norm(cut(filt(raw('2-91912-B-33'),80),max(0,t-.05),min(5,t+.6),.02,.2),None,.6))
a=np.concatenate([np.zeros(int(.15*SR))]+out); sf.write(R+'sfx.wav',a,SR); D=sys.argv[1]; subprocess.check_call(['ffmpeg','-v','error','-y','-i',R+'sfx.wav','-ac','1','-c:a','libmp3lame','-b:a','56k',D+'/sfx.mp3']); json.dump(M,open(D+'/sfx.json','w'),separators=(',',':')); print(round(len(a)/SR,1),'s',os.path.getsize(D+'/sfx.mp3')//1024,'KB',len(M),'sounds')
json.dump([[f,*META[f][1:]] for f in dict.fromkeys(used)],open(R+'used.json','w'))
