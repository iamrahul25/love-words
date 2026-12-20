"""Crop, relight and cut out the portraits. Output: photos/prepared/<id>.jpg (colour, 4:5) + <id>_depth.png (relief)."""
import cv2, numpy as np, os
R=os.path.join(os.path.dirname(__file__),'..','photos'); W,H=880,1100
# crop in the 376px-wide preview space: x, y, width ; background level kept ; gamma
C={'w1':(0,15,376,.10,.80),'w2':(-44,35,420,1,.72),'w3':(45,20,300,.10,.80),'w4':(40,145,336,1,.62),'w5':(0,0,376,.10,.85),
   'm1':(45,18,300,.16,.74),'m2':(25,72,340,1,.66),'m3':(0,0,376,.12,.78),'m4':(0,12,376,.22,.74)}
# face centre x, y and width in the crop (0..1)
F={'w1':(.52,.47,.42),'w2':(.64,.37,.30),'w3':(.49,.38,.33),'w4':(.55,.21,.28),'w5':(.58,.38,.42),
   'm1':(.50,.31,.34),'m2':(.51,.38,.45),'m3':(.60,.45,.50),'m4':(.49,.43,.45)}
for k,(x,y,w,bg,gam) in C.items():
    im=cv2.imread(f'{R}/originals/{k}.jpg'); s=im.shape[1]/376
    P=600; im=cv2.copyMakeBorder(im,P,P,P,P,cv2.BORDER_CONSTANT,value=tuple(int(v) for v in im[5:60,5:60].reshape(-1,3).mean(0)))
    x0,y0,ww=int(x*s)+P,int(y*s)+P,int(w*s); hh=int(ww*1.25)
    c=cv2.resize(im[y0:y0+hh,x0:x0+ww],(W,H),interpolation=cv2.INTER_AREA)
    # subject mask
    q=cv2.resize(c,(352,440),interpolation=cv2.INTER_AREA); m=np.full(q.shape[:2],cv2.GC_PR_BGD,np.uint8)
    u,v,z=F[k]; cx,cy,fs=u*352,v*440,z*352
    cv2.ellipse(m,(int(cx),int(cy)),(int(fs*.85),int(fs*1.0)),0,0,360,cv2.GC_PR_FGD,-1)
    cv2.fillPoly(m,[np.array([[cx-fs*.5,cy+fs*.6],[cx+fs*.5,cy+fs*.6],[cx+fs*1.5,440],[cx-fs*1.5,440]],np.int32)],cv2.GC_PR_FGD)
    cv2.ellipse(m,(int(cx),int(cy)),(int(fs*.42),int(fs*.55)),0,0,360,cv2.GC_FGD,-1)
    m[:6]=cv2.GC_BGD; m[:int(H*.12),:6]=cv2.GC_BGD; m[:int(H*.12),-6:]=cv2.GC_BGD
    cv2.grabCut(q,m,None,np.zeros((1,65)),np.zeros((1,65)),8,cv2.GC_INIT_WITH_MASK)
    f=((m==1)|(m==3)).astype(np.uint8)
    f=cv2.morphologyEx(f,cv2.MORPH_CLOSE,np.ones((13,13),np.uint8)); f=cv2.morphologyEx(f,cv2.MORPH_OPEN,np.ones((7,7),np.uint8))
    n,l,st,_=cv2.connectedComponentsWithStats(f); f=(l==1+np.argmax(st[1:,4])).astype(np.uint8)
    h_,_=cv2.findContours(f,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE); cv2.drawContours(f,h_,-1,1,-1)
    a=cv2.GaussianBlur(cv2.resize(f.astype(np.float32),(W,H),interpolation=cv2.INTER_LINEAR),(0,0),7)
    # light: local contrast, stretch, gamma, darkened surroundings, soft vignette
    L=cv2.cvtColor(c,cv2.COLOR_BGR2LAB); L[...,0]=cv2.createCLAHE(1.8,(6,6)).apply(L[...,0]); o=cv2.cvtColor(L,cv2.COLOR_LAB2BGR).astype(np.float32)/255
    Y=o@np.array([.114,.587,.299],np.float32); lo,hi=np.percentile(Y,2),np.percentile(Y[a>.5],99.2)
    if bg==1: lo=max(lo,1.15*np.median(np.r_[Y[20:330,20:150].ravel(),Y[20:200,-150:-20].ravel()]))  # lift the backdrop to true black
    Y2=np.clip((Y-lo)/(hi-lo),0,1)**gam; o=o*(Y2/np.maximum(Y,.02))[...,None]
    o*=(bg+(1-bg)*a)[...,None]
    yy,xx=np.mgrid[0:H,0:W]; ex=np.minimum(xx/W,1-xx/W)/.13; ey=np.minimum(yy/H/.07,(1-yy/H)/.22)
    sm=lambda t:(lambda t:t*t*(3-2*t))(np.clip(t,0,1)); o*=(sm(ex)*sm(ey))[...,None]
    cv2.imwrite(f'{R}/prepared/{k}.jpg',np.clip(o*255,0,255).astype(np.uint8),[cv2.IMWRITE_JPEG_QUALITY,82])
    d=cv2.distanceTransform(f,cv2.DIST_L2,5); d=np.sqrt(d/d.max()); face=np.exp(-(((np.mgrid[0:440,0:352][1]-cx)/(fs*.6))**2+((np.mgrid[0:440,0:352][0]-cy)/(fs*.75))**2))
    d=cv2.GaussianBlur((.62*d+.38*face).astype(np.float32),(0,0),9)
    cv2.imwrite(f'{R}/prepared/{k}_depth.png',(cv2.resize(d,(64,80),interpolation=cv2.INTER_AREA)*255).astype(np.uint8))
    print(k,'face',round(cx/352,2),round(cy/440,2),round(fs/352,2),os.path.getsize(f'{R}/prepared/{k}.jpg')//1024,'KB')
