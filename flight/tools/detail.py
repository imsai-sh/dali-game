"""Build three independent surface detail fields, mountain horizons and cloud lighting."""
import numpy as np
import cv2 as cv
from world import out,cache, save, sat, cloudnoise,blur
import gzip
dem=np.fromfile(cache/'relief.bin','<i2').reshape(2049,2049)
# Row prediction keeps the client terrain smaller without lowering elevation resolution.
with gzip.open(out/'terrain.bin','wb',compresslevel=7) as f:
    f.write(np.diff(dem,axis=1,prepend=np.zeros((2049,1),dtype='int16')).astype('<i2').tobytes())
h=dem*.25
def shadow(angle,alt):
    a=np.radians(angle)
    exposure=np.zeros_like(h)
    for d in np.arange(1,140,1.5):
        q=np.roll(h,(round(-np.cos(a)*d),round(np.sin(a)*d)),axis=(0,1))
        exposure=np.maximum(exposure,(q-h)/(48*d))
    return blur(sat(.5+(exposure-alt)*6).astype('f'),.85)
sh1=shadow(-36,.38)
sh2=shadow(-54,.153)
sh3=shadow(-78,.08)
save('shade.jpg',np.stack((sh1,sh2,sh3),-1)*255,91)
# Textures represent blocks, tree crowns and strips of farmland.
rng2=np.random.default_rng(128)
def R(m,n):return int(rng2.integers(m,n))
w=1536
city=np.full((w,w),83,'uint8')
for y in range(0,w,128):
    for x in range(0,w,192):
        city[y+5:y+123,x+6:x+186]=R(83,165)
        for v in range(9,108,27):
            u=R(9,13)
            while u<167:
                width=R(12,27)
                a=x+u;b=y+v
                if R(0,100)>15:
                    c=R(63,168)
                    city[b+3:b+24,a+4:a+width+7]=R(18,48)
                    city[b:b+17,a:a+width]=c
                    city[b:b+8,a:a+width]=min(250,c+R(40,100))
                    city[b+16:b+19,a:a+width]=R(135,222)
                    city[b+7:b+8,a:a+width]=c+26
                u+=width+R(3,9)
        city[y:y+2,x:x+192]=160
forest=np.full((w,w),.0,'f')
for i in range(19300):
    r=R(4,13);x=R(-r,w);y=R(-r,w)
    cv.circle(forest,(x+3,y+4),r,.055,-1)
    cv.circle(forest,(x,y),r,float(rng2.uniform(.14,.69)),-1)
    cv.circle(forest,(x-2,y-3),max(2,r-4),float(rng2.uniform(.5,1)),-1)
forest=blur(forest,1.14)*.84+.12+cloudnoise(w,w,2)*.061
field=np.full((w,w),90,'uint8')
for x in range(0,w,96):
    v=0
    while v<w:
        dy=R(29,93);a=x+R(2,5)
        field[v:v+dy-2,a:x+94]=R(60,207)
        field[v:v+dy-2:5,a:x+94]=R(78,152)
        field[v:v+2,x:x+96]=R(113,206)
        v+=dy
    field[:,x:x+2]=175
save('detail.jpg',np.stack((city,forest*255,field),-1),95)
# Density slice for the layers of drifting clouds
s=768
z,x=np.mgrid[-1:1:s*1j,-1:1:s*1j].astype('f')
n=sum(cloudnoise(s,s,k)*weight for k,weight in [(96,.21),(42,.12),(21,.08),(9,.054),(4,.029),(2,.018)])
f=sat((.83-x*x*.86-z*z*.98+n)*1.65)*sat((1-x*x-z*z)*5)
f=sat(f*(1-z*.14)+n*.12)
lit=sat(.75-.5*z+.15*x+.2*n+2.8*(f-blur(f,11)))
save('vapor.png',np.stack((f,lit,sat(.74+2.0*(f-blur(f,5)))),axis=-1)*255)
