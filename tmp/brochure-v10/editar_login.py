"""Sobre la captura nueva del login: cambia el texto de los dos campos y achica el logo de Cervesoft.
Todo lo demás queda pixel a pixel igual a la captura original."""
import subprocess, sys
from pathlib import Path
import numpy as np
from PIL import Image
SRC=Path(sys.argv[1]); OUT=Path(sys.argv[2]); W=Path(sys.argv[3])
ESCALA_LOGO=0.72
CHROME=r"C:\Program Files\Google\Chrome\Application\chrome.exe"
TEXTOS=['nombre@empresa.com','Tu contraseña','@sigma.pe','******']
FILA=70; ALTO=60; ANCHO=380
def mascara(px):
    html="<!doctype html><meta charset=utf-8><style>html,body{margin:0;background:#000}div{position:absolute;left:10px;color:#fff;font:%spx 'Segoe UI';white-space:pre;line-height:60px}</style>"%px
    for i,t in enumerate(TEXTOS): html+=f"<div style='top:{i*FILA}px'>{t}</div>"
    (W/'m.html').write_text(html,encoding='utf-8')
    png=W/'m.png'
    subprocess.run([CHROME,'--headless=new','--disable-gpu','--disable-lcd-text','--hide-scrollbars','--window-size=420,300',f'--screenshot={png}',(W/'m.html').as_uri()],capture_output=True,timeout=60)
    return np.array(Image.open(png).convert('L')).astype(float)/255
a=np.array(Image.open(SRC).convert('RGB')).astype(float); res=a.copy()
def fondo(y0,y1,x0,x1,x2,x3):
    for y in range(y0,y1):
        xs=np.r_[x0:x1,x2:x3]
        for c in range(3):
            res[y,x1:x2,c]=np.polyval(np.polyfit(xs,a[y,xs,c],2),np.arange(x1,x2))
fondo(530,590,1131,1142,1400,1570); fondo(680,740,1131,1142,1300,1570)
# ancho real del texto
d=(a-res)[530:590,1142:1400].sum(axis=2); ys,xs=np.where(d>45); ob=xs.max()-xs.min()+1; print('ancho original',ob)
best=None
for px in (19,19.5,20,20.5,21,21.5,22,22.5,23):
    m=mascara(px); yy,xx=np.where(m[:ALTO,:ANCHO]>.25); w=xx.max()-xx.min()+1
    if best is None or abs(w-ob)<best[1]: best=(px,abs(w-ob),m)
px,_,m=best; print('fuente',px)
def ajuste(fila,y0,y1,x1,x2):
    """Busca dónde cae el texto original dentro de la caja."""
    o=(a-res)[y0:y1,x1:x2].sum(axis=2); t=m[fila*FILA:fila*FILA+ALTO,:ANCHO]
    t=t[:, :x2-x1+40]; mejor=None
    for dy in range(-20,20):
        for dx in range(-30,30):
            y=max(0,dy); yt=max(0,-dy); h=min(o.shape[0]-y,t.shape[0]-yt)
            x=max(0,dx); xt=max(0,-dx); w=min(o.shape[1]-x,t.shape[1]-xt)
            v=(o[y:y+h,x:x+w]*t[yt:yt+h,xt:xt+w]).sum()
            if mejor is None or v>mejor[0]: mejor=(v,dx,dy)
    return x1+mejor[1],y0+mejor[2]
x1,y1=ajuste(0,530,590,1142,1400); x2,y2=ajuste(1,680,740,1142,1300); print('origen',x1,y1,x2,y2)
t=m[0:ALTO,:ANCHO]; yy,xx=np.where(t>.92); col=np.percentile(a[yy+y1,xx+x1],90,axis=0); print('color',col)
def poner(fila,x0,y0):
    mm=m[fila*FILA:fila*FILA+ALTO,:ANCHO]
    for j in range(ALTO):
        for i in range(ANCHO):
            k=mm[j,i]
            if k>0.01: res[y0+j,x0+i]=res[y0+j,x0+i]*(1-k)+col*k
poner(2,x1,y1); poner(3,x2,y2)
# Logo Cervesoft: fondo por ajuste 2D sobre un marco limpio; se reduce solo la diferencia logo-fondo
X0,Y0,X1,Y1=1705,45,1920,120
yy,xx=np.mgrid[Y0:Y1,X0:X1]
marco=np.ones(xx.shape,bool); marco[10:-10,10:-10]=False
def base(x,y):
    x=(x-X0)/215; y=(y-Y0)/75
    return np.stack([np.ones_like(x),x,y,x*x,y*y,x*y],-1)
A=base(xx[marco].astype(float),yy[marco].astype(float))
bg=np.zeros(xx.shape+(3,))
for c in range(3):
    co=np.linalg.lstsq(A,a[Y0:Y1,X0:X1,c][marco],rcond=None)[0]
    bg[...,c]=base(xx.astype(float),yy.astype(float))@co
nuevo=a[Y0:Y1,X0:X1].copy(); nuevo[~marco]=bg[~marco]
delta=a[61-4:104+5,1725-4:1900+5]-bg[61-4-Y0:104+5-Y0,1725-4-X0:1900+5-X0]
h,w=delta.shape[:2]; nw,nh=round(w*ESCALA_LOGO),round(h*ESCALA_LOGO)
ch=[np.array(Image.fromarray(delta[...,c].astype('float32'),mode='F').resize((nw,nh),Image.LANCZOS)) for c in range(3)]
dd=np.stack(ch,-1)
# alineado al borde derecho del logo y centrado en su misma altura
xp=1900+5-nw-X0; yp=round((61+104)/2-nh/2)-Y0
nuevo[yp:yp+nh,xp:xp+nw]+=dd
res[Y0:Y1,X0:X1]=nuevo
Image.fromarray(np.clip(res+.5,0,255).astype('uint8')).save(OUT)
dif=np.abs(np.clip(res+.5,0,255).astype('uint8').astype(int)-a.astype(int)).sum(axis=2)>0
ys,xs=np.where(dif); print('zona alterada',xs.min(),ys.min(),xs.max(),ys.max())
print('fuera de zonas',int(dif.sum()-dif[530:590,1131:1570].sum()-dif[680:740,1131:1570].sum()-dif[Y0:Y1,X0:X1].sum()))
