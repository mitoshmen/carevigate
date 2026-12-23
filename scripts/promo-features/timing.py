# Places the lines one after another and finds when each phrase starts. usage: FEAT=<workdir> python timing.py <ru|kk|en> -> vo/<lang>/time.json
import sys,os,json,numpy as np,soundfile as sf
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from script import BEATS,PHRASES,say
L=sys.argv[1];V=os.environ["FEAT"]+f"/vo/{L}/";t=0;B={};P={}
# Starts heard in the recording (word times from speech recognition) where silences are not enough. Clear them after a new take.
FIX={("en","d"):{3:3.68},("ru","a"):{3:2.78}}
LEAD={"k":.12,"o":.35};TAIL={"k":.35,"o":2.1};MIN={"o":7.0}
for k in BEATS:
    x,sr=sf.read(V+k+".wav");d=len(x)/sr;v0=t+LEAD.get(k,.18);t1=v0+d+TAIL.get(k,.3);t1=max(t1,t+MIN.get(k,0));B[k]=dict(t0=round(t,3),v0=round(v0,3),v1=round(v0+d,3),t1=round(t1,3))
    n=int(.01*sr);e=np.array([np.sqrt(np.mean(x[i:i+n]**2)) for i in range(0,len(x)-n,n)]);q=e<max(.006,np.percentile(e,95)*.035);gaps=[];i=0   # silences of 60 ms and more, by their end
    while i<len(q):
        j=i
        while j<len(q) and q[j]:j+=1
        if j-i>=6 and i>0 and j<len(q):gaps.append((j*.01,(j-i)*.01))
        i=max(j,i+1)
    ph=PHRASES[L][k];w=[len(p)+(3 if p[-1] in ".?!," else 0) for p in ph];c=np.cumsum([0]+w)/sum(w)*d;st=[0.]
    for m in range(1,len(ph)):
        near=[g for g in gaps if abs(g[0]-c[m])<.75 and g[0]>st[-1]+max(.25,.052*len(ph[m-1]))];st.append(max(near,key=lambda g:g[1]-abs(g[0]-c[m])*.35)[0] if near else float(c[m]))
    for m,v in FIX.get((L,k),{}).items():st[m]=v
    P[k]=[round(v0+s,3) for s in st];t=t1
json.dump(dict(beats=B,phrases=P,total=round(t,3)),open(V+"time.json","w"),indent=1);print(L,round(t,2),"s",{k:[round(x-B[k]["t0"],2) for x in v] for k,v in P.items()})
