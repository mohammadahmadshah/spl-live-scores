import json,sys
def track(R,every=4):
    """returns innings: list of [(second, runs, wkts, balls)], rejected count"""
    inn=[[]]; last=None; pend=None; rej=0
    for i,r in enumerate(R):
        if not r or r[2] is None: continue
        s=tuple(r[:3])
        if s[1]>10 or s[2]>120: rej+=1; continue
        cur=inn[-1][-1][1:] if inn[-1] else None
        if s==cur: pend=None; continue
        if pend and pend[0]==s: pend[1]+=1
        else: pend=[s,1]; 
        if cur is None: need=2
        else:
            d=[s[k]-cur[k] for k in range(3)]
            fwd=min(d)>=0 and d[0]<=7*(d[2]+3) and d[1]<=d[2]+2
            new=s[2]<cur[2] and s[2]<=12 and s[0]<=40
            if fwd: need=2
            elif new: need=4
            else: rej+=1; pend=None; continue
        if pend[1]>=need:
            if cur and s[2]<cur[2]: inn.append([])
            inn[-1].append((i*every,)+s); pend=None
    return inn,rej
if __name__=='__main__':
    for n in sys.argv[2:]:
        q=sys.argv[1]; R=json.load(open(f'r_{n}_{q}.json')); inn,rej=track(R)
        read=[r for r in R if r]; both=[r for r in read if r[2] is not None]
        truth=[r for r in both if r[3] is not None and r[2] and abs(r[0]*6/r[2]-r[3])<.02]
        print(f'{n} {q}: frames {len(R)}, bar read {len(read)}, with overs {len(both)}, blocked {rej}')
        for k in inn:
            if not k: continue
            seen={s[3] for s in k}; lo,hi=k[0][3],k[-1][3]
            print('  innings',f'{k[0][1]}/{k[0][2]} ({k[0][3]//6}.{k[0][3]%6}) -> {k[-1][1]}/{k[-1][2]} ({hi//6}.{hi%6})',f'published {len(k)} scores, saw {len(seen)} of {hi-lo+1} balls')
        json.dump(inn,open(f't_{n}_{q}.json','w'))
