"""Edita SOLO los textos de los dos campos del login: quita el placeholder y escribe el nuevo
con el mismo render de Chrome, para que el resto de la captura quede pixel a pixel igual."""
import subprocess, sys
from pathlib import Path
import numpy as np
from PIL import Image
SRC=Path(sys.argv[1]); OUT=Path(sys.argv[2]); W=Path(sys.argv[3])
CHROME=r"C:\Program Files\Google\Chrome\Application\chrome.exe"
TEXTOS=['nombre@empresa.com','Tu contraseña','@sigma.pe','******']
def mascara(px):
    html="<!doctype html><meta charset=utf-8><style>html,body{margin:0;background:#000}div{position:absolute;left:10px;color:#fff;font:%spx 'Segoe UI';white-space:pre;line-height:40px;-webkit-font-smoothing:antialiased}</style>"%px
    for i,t in enumerate(TEXTOS): html+=f"<div style='top:{i*50}px'>{t}</div>"
    (W/'m.html').write_text(html,encoding='utf-8')
    png=W/'m.png'
    subprocess.run([CHROME,'--headless=new','--disable-gpu','--disable-lcd-text','--hide-scrollbars','--window-size=400,220',f'--screenshot={png}',(W/'m.html').as_uri()],capture_output=True,timeout=60)
    return np.array(Image.open(png).convert('L')).astype(float)/255
a=np.array(Image.open(SRC).convert('RGB')).astype(float); res=a.copy()
def fondo(y0,y1,x0,x2,x3):
    """Reconstruye el fondo fila a fila con una recta entre las franjas limpias a cada lado."""
    for y in range(y0,y1):
        xs=np.r_[x0:x0+8,x2:x3]
        for c in range(3):
            p=np.polyfit(xs,a[y,xs,c],2)
            res[y,x0+8:x2,c]=np.polyval(p,np.arange(x0+8,x2))
# franjas: dentro de la caja, sin borde; en contraseña sin llegar al ojo
fondo(386,425,766,950,1090); fondo(497,537,766,915,1085)
color=None
best=None
for px in (14,14.5,15,15.5,16):
    m=mascara(px)
    t=m[0:40,0:220]; ys,xs=np.where(t>.2); ancho=xs.max()-xs.min()+1
    print(px,'ancho nombre@empresa.com',ancho)
    if abs(ancho-160)<(best[1] if best else 99): best=(px,abs(ancho-160),m)
px,_,m=best; print('fuente',px)
orig=(a-res)[386:425,772:950].sum(axis=2)
t=m[0:40,0:220]
mejor=None
for dy in range(-8,16):
    for dx in range(-24,8):
        ys0,xs0=max(0,-dy),max(0,-dx)
        c=orig[ys0:ys0+25,xs0:xs0+170]
        s=t[ys0+dy+0:ys0+dy+25,xs0+dx+0:xs0+dx+170] if ys0+dy>=0 and xs0+dx>=0 else None
        if s is None or s.shape!=c.shape: continue
        v=(c*s).sum()
        if mejor is None or v>mejor[0]: mejor=(v,dx,dy)
_,dx,dy=mejor; print('desfase',dx,dy)
# color de marcador: mediana de los píxeles de trazo pleno del original
sel=(m[0:40,0:220]>.9)
yy,xx=np.where(sel); yy=yy-dy+386; xx=xx-dx+772
ok=(yy>=386)&(yy<425)&(xx>=772)&(xx<950)
col=np.array([150.,173.,185.]); print('color',col)
def poner(fila,y_ref):
    mm=m[fila*50:fila*50+40,0:220]
    y=y_ref-dy; x=772-dx
    for j in range(40):
        for i in range(220):
            k=mm[j,i]
            if k>0.01 and 0<=y+j-0<a.shape[0]:
                res[y+j,x+i]=res[y+j,x+i]*(1-k)+col*k
poner(2,386)
# la caja de contraseña va 111 px más abajo que la de correo (379 -> 490)
poner(3,386+111)
Image.fromarray(np.clip(res+.5,0,255).astype('uint8')).save(OUT)
d=np.abs(res.round()-a).sum(axis=2)>0
ys,xs=np.where(d); print('zona alterada',xs.min(),ys.min(),xs.max(),ys.max())
