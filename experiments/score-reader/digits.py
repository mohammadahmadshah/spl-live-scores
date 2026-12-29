"""Digit reader for the game's own font. Learns shapes from readings that the run rate confirms."""
import cv2,json,subprocess,numpy as np,os,sys,collections
def frames(n,q,every=4):
    c=f'/tmp/f_{n}_{q}_{every}.npy'
    if os.path.exists(c): return np.load(c,mmap_mode='r')
    f=f'/mnt/user-data/uploads/Captures/spl-clips/bar_{n}.mkv'
    if q!='full':
        o=f'/tmp/v_{n}_{q}.mp4'
        subprocess.run(['ffmpeg','-v','error','-y','-i',f,'-vf',f'fps=30,scale={ {"720":1280,"480":854}[q]}:-2','-c:v','libx264','-preset','ultrafast','-crf','30','-an',o],check=True); f=o
    p=subprocess.run(['ffmpeg','-v','error','-i',f,'-vf',f'fps=1/{every},scale=1920:200:flags=lanczos','-f','rawvideo','-pix_fmt','gray','-'],capture_output=True).stdout
    a=np.frombuffer(p,np.uint8).reshape(-1,200,1920)[:,:135,830:1090].copy(); np.save(c,a); return a
def boxes(crop,minh):
    im=cv2.resize(crop,None,fx=3,fy=3,interpolation=cv2.INTER_CUBIC); t,b=cv2.threshold(im,0,255,cv2.THRESH_BINARY+cv2.THRESH_OTSU)
    if t<70: return []
    n,_,st,_=cv2.connectedComponentsWithStats(b); H=max([s[3] for s in st[1:]],default=0)
    out=[]
    for x,y,w,h,a in st[1:]:
        if h<minh or a<30: continue
        g=cv2.resize(b[y:y+h,x:x+w],(16,24),interpolation=cv2.INTER_AREA).astype(np.float32)/255
        out.append((x,h,np.append(g.ravel(),[4*w/h])))
    return sorted(out,key=lambda o:o[0])
score=lambda f: boxes(f[12:54,20:240],60)                 # digits and the slash
def overs(f):                                             # the digits after "OVERS"
    b=boxes(f[68:98,55:205],28); 
    if len(b)<7: return []
    b=b[5:]; return b if len(b) in (2,3) else []
def train(n,q='full'):
    S=collections.defaultdict(list);O=collections.defaultdict(list);F=frames(n,q)
    for f,r in zip(F,json.load(open(f'r_{n}_full.json'))):
        if not r or r[3] is None or not r[2] or abs(r[0]*6/r[2]-r[3])>.011: continue
        for bx,txt,D in ((score(f),f'{r[0]}/{r[1]}',S),(overs(f),f'{r[2]//6}{r[2]%6}',O)):
            if len(bx)==len(txt):
                for b,c in zip(bx,txt):
                    if c=='/': D[c].append(b[2]); break
                    D[c].append(b[2])
    return S,O
def pack(D): 
    X=[];Y=[]
    for c,v in D.items():
        v=v[::max(1,len(v)//25)]; X+=v; Y+=[c]*len(v)
    return np.array(X),np.array(Y)
def classify(bx,M,lim=9):
    s=''
    for b in bx:
        d=((M[0]-b[2])**2).sum(1)**.5; o=d.argsort()[0]
        rival=d[M[1]!=M[1][o]].min()
        if d[o]>lim or d[o]>.85*rival: return None
        s+=M[1][o]
    return s
def read(f,S,O):
    a=classify(score(f),S); 
    if not a or a.count('/')!=1: return None
    r,w=a.split('/'); 
    if not r or not w or len(r)>3 or int(w)>10: return None
    o=classify(overs(f),O) if overs(f) else None
    return [int(r),int(w),int(o[:-1])*6+int(o[-1]) if o and int(o[-1])<6 else None]
