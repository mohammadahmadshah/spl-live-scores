import sys,json,time; from digits import *; from track import track
q=sys.argv[1]
def learned(N):
    S=collections.defaultdict(list);O=collections.defaultdict(list)
    for n in N:
        a,b=train(n,q)
        for D,d in ((S,a),(O,b)):
            for k,v in d.items(): D[k]+=v
    return S,O
A=('2412a','2412b','2512')
# S,O=learned(N); print('learned score',{k:len(v) for k,v in sorted(S.items())},'overs',{k:len(v) for k,v in sorted(O.items())}); S,O=pack(S),pack(O)
for n in A:
    S,O=learned([x for x in A if x!=n]); S,O=pack(S),pack(O)
    F=frames(n,q); t=time.time(); R=[read(f,S,O) for f in F]; T=json.load(open(f'r_{n}_full.json'))
    ver=[(a,b,i*4) for i,(a,b) in enumerate(zip(R,T)) if b and b[3] is not None and b[2] and abs(b[0]*6/b[2]-b[3])<.011]
    wrong=[(a,b[:3],i) for a,b,i in ver if a and a[2] is not None and (a[0],a[2])!=(b[0],b[2])]
    miss=sum(1 for a,b,i in ver if not a or a[2] is None)
    inn,rej=track(R); json.dump([R,inn],open(f'd_{n}_{q}.json','w'))
    print(f'\n{n} {q}: read {sum(1 for r in R if r and r[2] is not None)} of {sum(1 for r in T if r)} bars; run-rate-confirmed {len(ver)}, wrong {len(wrong)} {wrong[:3]} missed {miss}; blocked {rej}; {time.time()-t:.0f}s')
    for k in inn:
        if k: print('  ',f'{k[0][1]}/{k[0][2]} {k[0][3]//6}.{k[0][3]%6} -> {k[-1][1]}/{k[-1][2]} {k[-1][3]//6}.{k[-1][3]%6}, saw {len({s[3] for s in k})} of {k[-1][3]-k[0][3]+1} balls')
