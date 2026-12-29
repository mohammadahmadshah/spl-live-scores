import json,cv2,numpy as np; from barb import *; import digits as D; from collections import defaultdict
tiles=[]
def tile(img,s,tag):
    im=cv2.resize(img,(230,56)); c=np.zeros((78,230),np.uint8); c[:56]=im; cv2.putText(c,f'{s[1]}-{s[2]} ({s[3]//6}.{s[3]%6}) {tag}',(4,72),0,.5,255,1); tiles.append(c)
def wk(inn):
    for k in inn:
        w=None
        for s in k:
            if s[2]!=w and s[2]: yield s
            w=s[2]
A=['12-22_00-55','12-22_01-46','12-22_03-44']
for n in A:
    S,O=learn([x for x in A if x!=n],'720'); S,O=pack(S),pack(O); F=stream(n,'720'); inn,_=track([read(f,S,O) for f in F])
    for s in wk(inn): tile(F[s[0]//4][58:94,830:1010],s,'B')
for n in ('2412a','2412b','2512'):
    R,inn=json.load(open(f'd_{n}_480.json')) if 0 else (None,None)
    N=('2412a','2412b','2512'); S,O=defaultdict(list),defaultdict(list)
    for x in N:
        if x!=n:
            a,b=D.train(x,'720')
            for P,d in ((S,a),(O,b)):
                for k,v in d.items(): P[k]+=v
    S,O=D.pack(S),D.pack(O); F=D.frames(n,'720'); inn,_=track([D.read(f,S,O) for f in F])
    for s in wk(inn): tile(F[s[0]//4][10:100],s,'A')
print(len(tiles))
while len(tiles)%8: tiles.append(np.zeros((78,230),np.uint8))
cv2.imwrite('wk.png',np.vstack([np.hstack(tiles[i:i+8]) for i in range(0,len(tiles),8)]))
