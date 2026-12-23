# Film look: soft bloom, anamorphic streaks, light fringing at the edges, colour per scene, vignette, grain (it also hides banding), black bars; then encode with the mix.
# usage: FILM=<workdir> python post_film.py <lang> <frames dir> <out.mp4> [crf] | FILM=... python post_film.py still <frame.jpg> <T seconds> <out.jpg>
import os,sys,json,subprocess,numba,numpy as np,cv2
from concurrent.futures import ProcessPoolExecutor
cv2.setNumThreads(1);W,H=1920,804;BAR=(1080-H)//2;FPS=24
# time, then: exposure, contrast, saturation, shadows (b,g,r), highlights (b,g,r), bloom, vignette
K=[(0,1.06,1.10,.80,(.014,.006,0),(1.03,1.01,.96),.62,.62),(11.9,1.04,1.12,.74,(.014,.007,0),(1.04,1.02,.95),.62,.66),(12,1.05,1.16,.80,(.010,.004,0),(1.02,1.0,.98),.60,.50),(17.9,1.02,1.12,.76,(.014,.006,0),(1.04,1.02,.95),.60,.66),(20,1.0,1.08,.90,(.010,.004,0),(1.03,1.01,.98),.75,.45),
   (24,1.05,1.08,.94,(.010,.004,.001),(1.0,1.0,1.0),.70,.34),(36.4,1.05,1.08,.94,(.010,.004,.001),(1.0,1.0,1.0),.60,.34),(36.5,1.03,1.12,.90,(0,.001,.006),(.97,.99,1.03),.60,.46),(39.9,1.03,1.12,.90,(0,.001,.006),(.97,.99,1.03),.60,.46),(40,1.10,1.08,.94,(.010,.005,.002),(.99,1.0,1.02),.66,.36),(51.9,1.10,1.08,.94,(.010,.005,.002),(.99,1.0,1.02),.66,.36),
   (52,1.06,1.10,.95,(.012,.006,.001),(.98,1.0,1.03),.60,.40),(55.9,1.06,1.10,.95,(.012,.006,.001),(.98,1.0,1.03),.60,.40),(56,1.24,1.12,1.02,(.007,.004,.002),(.965,1.0,1.035),.55,.36),(69.9,1.20,1.12,1.02,(.007,.004,.002),(.965,1.0,1.035),.60,.30),(70,1.08,1.10,.98,(.009,.005,.002),(1.0,1.0,1.01),.62,.34),(96,1.08,1.10,.98,(.009,.005,.002),(1.0,1.0,1.01),.66,.32),(97,1.06,1.07,.96,(.009,.004,.002),(1.0,1.0,1.01),.72,.30),(104,1.06,1.07,.96,(.009,.004,.002),(1.0,1.0,1.01),.72,.30)]
def look(T):
    T=max(0,min(103.99,T))
    for a,b in zip(K,K[1:]):
        if a[0]<=T<b[0]:u=(T-a[0])/(b[0]-a[0]);return [np.array(x,np.float32)*(1-u)+np.array(y,np.float32)*u for x,y in zip(a[1:],b[1:])]
yy,xx=np.mgrid[0:H,0:W].astype(np.float32);nx,ny=(xx-W/2)/(W/2),(yy-H/2)/(H/2);R2=nx*nx*.80+ny*ny*.42;VIG=(np.clip(R2-.18,0,None)**1.15).astype(np.float32)
CA=[np.array([[k,0,W/2*(1-k)],[0,k,H/2*(1-k)]],np.float32) if k else None for k in (1-.0011,0,1+.0011)]
GR=np.random.default_rng(5);GRN=[]
for i in range(9):
    g=GR.standard_normal((H+64,W+64)).astype(np.float32);g=cv2.GaussianBlur(g,(0,0),.62);g/=g.std();c=cv2.GaussianBlur(GR.standard_normal((H+64,W+64)).astype(np.float32),(0,0),1.3);GRN.append(g*.85+c/c.std()*.35)
DTH=[GR.random((H+64,W+64),dtype=np.float32) for _ in range(5)];YG=np.exp(-((np.arange(1025,dtype=np.float32)/1024-.32)/.30)**2)*.0072+.0052
@numba.njit(fastmath=True,cache=False)
def down(x,hi,lo):
    # quarter size: what glows (hi) and what is bright enough to make a streak (lo)
    for i in range(hi.shape[0]):
        for j in range(hi.shape[1]):
            h0=h1=h2=l0=l1=l2=lm=np.float32(0)
            for a in range(4*i,4*i+4):
                for b in range(4*j,4*j+4):
                    p,q,r=x[a,b,0],x[a,b,1],x[a,b,2];m=max(p,q,r);w=min(max((m-.62)/.38,0.),1.);w=w*w*(3-2*w);h0+=p*w;h1+=q*w;h2+=r*w;l0+=p;l1+=q;l2+=r;lm+=m
            k=min(max((lm/16-.90)/.10,0.),1.)/16;hi[i,j,0]=h0/16;hi[i,j,1]=h1/16;hi[i,j,2]=h2/16;lo[i,j,0]=l0*k;lo[i,j,1]=l1*k;lo[i,j,2]=l2*k
@numba.njit(fastmath=True,cache=False)
def pixels(x,g,vig,grn,dth,yg,ex,sa,sh,hl,lut,vg,u,v,fy,fx,out):
    H,W=x.shape[0],x.shape[1];n=lut.shape[0]-1;s=n/3.
    for i in range(H):
        gi=u+(H-1-i if fy else i)
        for j in range(W):
            a0=(1-(1-min(max(x[i,j,0],0.),1.))*(1-min(max(g[i,j,0],0.),1.)*.62))*ex;a1=(1-(1-min(max(x[i,j,1],0.),1.))*(1-min(max(g[i,j,1],0.),1.)*.62))*ex;a2=(1-(1-min(max(x[i,j,2],0.),1.))*(1-min(max(g[i,j,2],0.),1.)*.62))*ex
            y=.0722*a0+.7152*a1+.2126*a2;t=1-min(max(y,0.),1.);t=t*t*t
            a0=lut[int(min(max((y+(a0-y)*sa)*hl[0]+sh[0]*t,0.),2.999)*s)];a1=lut[int(min(max((y+(a1-y)*sa)*hl[1]+sh[1]*t,0.),2.999)*s)];a2=lut[int(min(max((y+(a2-y)*sa)*hl[2]+sh[2]*t,0.),2.999)*s)]
            k=1-min(vig[i,j]*vg,.85);a0*=k;a1*=k;a2*=k;m=min(max((a0+a1+a2)/3,0.),1.);q=grn[gi,v+(W-1-j if fx else j)]*yg[int(m*1024)];d=dth[u+i,v+j]
            out[i,j,0]=min(max((a0+q)*255+d,0.),255.);out[i,j,1]=min(max((a1+q)*255+d,0.),255.);out[i,j,2]=min(max((a2+q)*255+d,0.),255.)
def grade(im,T,fi):
    ex,ct,sa,sh,hl,bl,vg=look(T);x=cv2.multiply(im,(1/255,)*3,dtype=cv2.CV_32F);ch=list(cv2.split(x))
    for c in (0,2):ch[c]=cv2.warpAffine(ch[c],CA[c],(W,H),flags=cv2.INTER_LINEAR|cv2.WARP_INVERSE_MAP,borderMode=cv2.BORDER_REFLECT)
    x=cv2.merge(ch);hi=np.empty((H//4,W//4,3),np.float32);lo=np.empty_like(hi);down(x,hi,lo)
    b=cv2.GaussianBlur(hi,(0,0),2.2)*.42+cv2.GaussianBlur(hi,(0,0),7)*.34+cv2.GaussianBlur(hi,(0,0),22)*.36
    if lo.max()>1e-4:b=b*(float(bl)*.55)+cv2.GaussianBlur(lo,(0,0),sigmaX=46,sigmaY=.8)*np.array([.275,.176,.11],np.float32)
    else:b=b*(float(bl)*.55)
    g=cv2.resize(b.astype(np.float32),(W,H),interpolation=cv2.INTER_CUBIC)
    # soft film curve round mid grey, with a shoulder instead of a hard clip
    q=np.linspace(0,3,24577);p,k=.36,.80;q=np.where(q<p,p*(q/p)**float(ct),q);q=np.where(q>k,k+(1-k)*np.tanh((q-k)/(1-k)),q).astype(np.float32)
    r=np.random.default_rng(1000+fi);a,f,u,v,w=(int(z) for z in (r.integers(9),r.integers(4),r.integers(64),r.integers(64),r.integers(5)));out=np.empty((H,W,3),np.uint8)
    pixels(x,g,VIG,GRN[a],DTH[w],YG,float(ex),float(sa),np.asarray(sh,np.float32),np.asarray(hl,np.float32),q,float(vg),u,v,f&1,(f>>1)&1,out);return out
def seg(a):
    lang,src,dst,i0,i1,crf=a;out=dst+".part.mp4";p=subprocess.Popen(["ffmpeg","-y","-loglevel","error","-f","rawvideo","-pix_fmt","bgr24","-s","1920x1080","-r",str(FPS),"-i","-","-c:v","libx264","-preset","medium","-crf",crf,"-tune","film","-g","48","-bf","2","-threads","1","-pix_fmt","yuv420p","-colorspace","bt709","-color_primaries","bt709","-color_trc","bt709","-color_range","tv","-vf","scale=out_color_matrix=bt709:out_range=tv",out],stdin=subprocess.PIPE)
    c=np.zeros((1080,1920,3),np.uint8)
    for i in range(i0,i1):
        im=cv2.imread(f"{src}/{i:05d}.jpg");assert im is not None and im.shape==(H,W,3),i;c[BAR:BAR+H]=grade(im,i/FPS,i);p.stdin.write(c.tobytes())
    p.stdin.close();assert p.wait()==0;os.replace(out,dst);return dst
if __name__=="__main__":
    if sys.argv[1]=="still":
        c=np.zeros((1080,1920,3),np.uint8);T=float(sys.argv[3]);c[BAR:BAR+H]=grade(cv2.imread(sys.argv[2]),T,int(T*FPS));cv2.imwrite(sys.argv[4],c,[1,95]);sys.exit()
    F=os.environ["FILM"];mux_only=sys.argv[1]=="mux"   # mux <lang> <out>: only the sound changed, the graded picture is kept in pic-<lang>.mp4
    if mux_only:lang,out=sys.argv[2:4]
    else:
        lang,src,out=sys.argv[1:4];crf=sys.argv[4] if len(sys.argv)>4 else "18";N=2496;n=16;b=[round(N*i/n/48)*48 for i in range(n+1)];b[-1]=N;ps=[f"{F}/seg-{lang}-{i:02d}.mp4" for i in range(n)]
        new=lambda i:not os.path.exists(ps[i]) or os.path.getmtime(ps[i])<max(os.path.getmtime(f"{src}/{k:05d}.jpg") for k in range(b[i],b[i+1]))   # parts whose frames did not change are kept
        todo=[(lang,src,ps[i],b[i],b[i+1],crf) for i in range(n) if new(i)];print("parts to grade",len(todo),flush=True)
        with ProcessPoolExecutor(int(os.environ.get("JOBS","4"))) as ex:list(ex.map(seg,todo))
        open(f"{F}/seg-{lang}.txt","w").write("".join(f"file '{p}'\n" for p in ps));subprocess.run(["ffmpeg","-y","-loglevel","error","-f","concat","-safe","0","-i",f"{F}/seg-{lang}.txt","-c","copy",f"{F}/pic-{lang}.mp4"],check=True)
    if not os.path.exists(f"{F}/mix-{lang}.wav"):sys.exit(print("picture ready, no sound yet"))
    subprocess.run(["ffmpeg","-y","-loglevel","error","-i",f"{F}/pic-{lang}.mp4","-i",f"{F}/mix-{lang}.wav","-map","0:v","-map","1:a","-c:v","copy","-c:a","aac","-b:a","256k","-shortest","-movflags","+faststart","-metadata","title=Carevigate","-metadata:s:a:0","language="+{"ru":"rus","kk":"kaz","en":"eng"}[lang],out],check=True)
    print(out,round(os.path.getsize(out)/1e6,1),"MB")
