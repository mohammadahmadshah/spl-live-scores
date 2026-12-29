import re,json,collections,sys,time,subprocess,os,numpy as np,cv2,pytesseract
from digits import pack,classify; from track import track
from multiprocessing.pool import ThreadPool
def comps(f):
    im=cv2.resize(f[58:94,820:1080],None,fx=3,fy=3,interpolation=cv2.INTER_CUBIC); t,b=cv2.threshold(im,0,255,cv2.THRESH_BINARY+cv2.THRESH_OTSU)
    if t<70 or (b>0).mean()>.4: return None
    n,_,st,_=cv2.connectedComponentsWithStats(b); out=[]
    for x,y,w,h,a in sorted(st[1:].tolist()):
        if a<30: continue
        g=cv2.resize(b[y:y+h,x:x+w],(16,24),interpolation=cv2.INTER_AREA).astype(np.float32)/255
        out.append((x,h,np.append(g.ravel(),[4*w/h]),w))
    return out
def split(f):
    c=comps(f)
    if not c: return None
    H=max(o[1] for o in c)
    if not 55<H<90: return None
    big=[o for o in c if o[1]>.88*H]; dash=[o for o in c if o[1]<.3*H and o[3]>.25*H and big and big[0][0]<o[0]<big[-1][0]]
    if len(big)<2 or len(dash)!=1: return None
    end=big[-1][0]; ov=[]
    for o in c:
        if o[0]<=end or o[1]<.3*H: continue
        if o[1]<.64*H: break
        ov.append(o)
    return [o for o in big if o[0]<dash[0][0]],[o for o in big if o[0]>dash[0][0]],ov
def tess(im,wl):
    im=cv2.resize(im,None,fx=3,fy=3,interpolation=cv2.INTER_CUBIC); _,im=cv2.threshold(im,0,255,cv2.THRESH_BINARY_INV|cv2.THRESH_OTSU)
    return pytesseract.image_to_string(cv2.copyMakeBorder(im,20,20,20,20,cv2.BORDER_CONSTANT,value=255),config=f'--psm 7 -c tessedit_char_whitelist="{wl}"').strip()
def label(f):
    if not split(f): return None
    m=re.match(r'(\d+)-(\d+) *(\d+)\.([0-5])',tess(f[58:94,820:1080],'0123456789-.OVERSP ')); r=re.search(r'(\d+\.\d\d)$',tess(f[98:122,840:1080],'RUNATE0123456789. '))
    if not m or not r: return None
    a=[int(m[1]),int(m[2]),int(m[3])*6+int(m[4])]
    return a if a[2] and abs(a[0]*6/a[2]-float(r[1]))<.011 else None
def labels(n):
    p=f'l_{n}.json'
    if not os.path.exists(p):
        with ThreadPool(2) as t: json.dump(t.map(label,np.load(f'/tmp/g_{n}.npy',mmap_mode='r')),open(p,'w'))
    return json.load(open(p))
def stream(n,q):
    if q=='full': return np.load(f'/tmp/g_{n}.npy',mmap_mode='r')
    o=f'/tmp/gs_{n}_{q}.npy'
    if not os.path.exists(o):
        w={'720':1280,'480':854}[q]; v=f'/tmp/gs_{n}_{q}.mp4'
        subprocess.run(['ffmpeg','-v','error','-y','-i',f'/mnt/user-data/uploads/Captures/spl-clips/bars/{n}.mkv','-vf',f'fps=1,scale={w}:-2','-c:v','libx264','-preset','veryfast','-crf','30','-an',v],check=True)
        d=subprocess.run(['ffmpeg','-v','error','-i',v,'-vf','fps=1/4,scale=1920:200:flags=lanczos','-f','rawvideo','-pix_fmt','gray','-'],capture_output=True).stdout
        np.save(o,np.frombuffer(d,np.uint8).reshape(-1,200,1920))
    return np.load(o,mmap_mode='r')
def learn(names,q):
    S=collections.defaultdict(list);O=collections.defaultdict(list)
    for n in names:
        for f,l in zip(stream(n,q),labels(n)):
            s=l and split(f)
            if not s: continue
            for bx,t,D in ((s[0],str(l[0]),S),(s[2],f'{l[2]//6}{l[2]%6}',O)):
                if len(bx)==len(t):
                    for b,c in zip(bx,t): D[c].append(b[2])
    return S,O
def read(f,S,O):
    s=split(f)
    if not s: return None
    r,w=classify(s[0],S),classify(s[1],S)
    if not r or not w or int(w)>10: return None
    o=classify(s[2],O) if len(s[2]) in (2,3) else None
    return [int(r),int(w),int(o[:-1])*6+int(o[-1]) if o and int(o[-1])<6 else None]
if __name__=='__main__':
    A=['12-22_00-55','12-22_01-46','12-22_03-44']
    for q in sys.argv[1:]:
        for n in A:
            rest=[x for x in A if x!=n]; S,O=learn(rest,q); 
            if q==sys.argv[1]: print('learned from others:',{k:len(v) for k,v in sorted(S.items())},{k:len(v) for k,v in sorted(O.items())})
            S,O=pack(S),pack(O); F=stream(n,q); L=labels(n); bars=sum(1 for f in F if split(f)); R=[read(f,S,O) for f in F]
            v=[(a,b,i*4) for i,(a,b) in enumerate(zip(R,L)) if b]; wrong=[x for x in v if x[0] and x[0][2] is not None and (x[0][0],x[0][2])!=(x[1][0],x[1][2])]; wk=[x for x in v if x[0] and x[0][1]!=x[1][1]]
            inn,rej=track(R); print(f'{n} {q}: bars {bars}, read {sum(1 for r in R if r and r[2] is not None)}; confirmed {len(v)}, wrong {len(wrong)} {wrong[:3]}, wickets differ {[(x[0],x[1],x[2]) for x in wk][:3]} ({len(wk)}), missed {sum(1 for a,b,i in v if not a or a[2] is None)}; blocked {rej}')
            for k in inn:
                if k: print('  ',f'{k[0][1]}-{k[0][2]} {k[0][3]//6}.{k[0][3]%6} -> {k[-1][1]}-{k[-1][2]} {k[-1][3]//6}.{k[-1][3]%6}, saw {len({s[3] for s in k})} of {k[-1][3]-k[0][3]+1} balls')
