"""Bake a local UTM 47N square. All source data stay out of the client."""
from pathlib import Path
import subprocess, os
import cv2 as cv
import numpy as np
import rasterio as rio
from rasterio.warp import reproject, Resampling
from rasterio.transform import from_origin
from PIL import Image
import json
os.chdir(Path(__file__).resolve().parents[1])
cache=Path('.cache')
out=Path('public/world')
for d in (cache,out):d.mkdir(exist_ok=True,parents=True)
cv.setNumThreads(4)
rng=np.random.default_rng(77)
def fetch(name,url):
    p=cache/name
    if not p.exists():
        subprocess.run(['curl','-fLsS','--retry','3',url,'-o',str(p)+'.part'],check=True)
        Path(str(p)+'.part').replace(p)
    return p
def save(name,img,q=91):
    Image.fromarray(np.clip(img,0,255).astype('uint8')).save(out/name,quality=q,optimize=True)
def sat(x):return np.clip(x,0.,1.)
def blur(arr,r):return cv.GaussianBlur(arr,(0,0),r)
def res(a,w,h):return cv.resize(a,(w,h),interpolation=cv.INTER_LINEAR)
def cloudnoise(h,w,scale):
    return cv.resize(rng.standard_normal((h//scale+2,w//scale+2)).astype('f'),(w,h),interpolation=cv.INTER_CUBIC)
def dem():
    # 48 m grid, with a wide apron for mountain silhouettes
    heights=np.zeros((2049,2049),dtype='f')
    for lon in [99,100]:
        for lat in [25,26]:
            n=f'Copernicus_DSM_COG_10_N{lat}_00_E{lon:03d}_00_DEM'
            p=fetch(f'dem-{lat}-{lon}.tif',f'https://copernicus-dem-30m.s3.amazonaws.com/{n}/{n}.tif')
            with rio.open(p) as f:
                reproject(rio.band(f,1),heights,src_transform=f.transform,src_crs=f.crs,dst_transform=from_origin(620000-49152-24,2850000+49152+24,48,48),dst_crs='EPSG:32647',init_dest_nodata=False,resampling=Resampling.bilinear)
    print('Relief',heights.min(),heights.max())
    return heights-1965.5
def region(a,w,h,dx=10):
    x=np.arange(w,dtype='f')-w/2+.5
    y=np.arange(h,dtype='f')-h/2+.5
    return cv.remap(a,*np.meshgrid(x*dx/48+1024,y*dx/48+1024),cv.INTER_LINEAR)
def world():
    terrain=dem()
    url='https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/47/R/PJ/2026/10/S2B_47RPJ_20261025_1_L2A/TCI.tif'
    with rio.open(fetch('TCI.tif',url)) as src:
        assert src.crs.to_epsg()==32647 and src.bounds.left==600000 and src.bounds.top==2900040
        a=src.read(window=rio.windows.Window(0,2604,4000,4800)).transpose(1,2,0)
    elev=region(terrain,4000,4800)
    r,g,b=cv.split(a.astype('f'))
    m=np.uint8((r<47)&(b<64)&(g<78)&(g>r*1.09)&(b>r*.7)&(elev<8)&(elev>-4))
    m=cv.morphologyEx(m,cv.MORPH_CLOSE,np.ones((3,3),np.uint8))
    l=cv.connectedComponents(m)[1]
    m=(l==l[2500,2200]).astype('uint8')
    m=cv.morphologyEx(m,cv.MORPH_OPEN,np.ones((3,3),np.uint8))
    dist=cv.distanceTransform(m,cv.DIST_L2,5)-cv.distanceTransform(1-m,cv.DIST_L2,5)
    print('Lake',m.sum()/10000,'km²')
    save('shore.png',cv.resize(np.clip(64+dist*1.7,0,255),(2000,2400),interpolation=cv.INTER_AREA))
    sm=blur(dist,1.7)
    xx,zz=np.meshgrid((np.arange(2049,dtype='f')-1024)*4.8+1999.5,(np.arange(2049,dtype='f')-1024)*4.8+2399.5)
    sd=cv.remap(sm,xx,zz,cv.INTER_LINEAR,borderValue=-5000)
    # Recess only Erhai. Other valleys may lie below lake level.
    terrain=np.where((sd>-14)&(sd<0),np.maximum(terrain,np.minimum(4,-sd*.92)),terrain)
    terrain=np.where(sd>=0,np.maximum(-13,-sd*2-.65),terrain)
    terrain=np.where((sd<-1)&(sd>-50),np.maximum(terrain,2),terrain)
    np.round(terrain*4).astype('<i2').tofile(cache/'relief.bin')
    # Sparse settlement sampling. Reject roofs in cropland, water, woodland and steep terrain.
    luma=r*.36+g*.49+b*.15
    dev=cv.boxFilter(luma*luma,-1,(7,7))-cv.boxFilter(luma,-1,(7,7))**2
    roof=(luma>96)&(r<b*1.44)&(g<b*1.30)&(dev>200)&(dist<-2)&(elev>-1)&(elev<460)
    flat=cv.boxFilter(roof.astype('f'),-1,(11,11))>.15
    save('habitat.png',cv.resize(flat.astype('f')*255,(1000,1200),interpolation=cv.INTER_AREA))
    # Resolve a roof to a compact seed for the near-field instances.
    zs,xs=np.nonzero(roof&flat)
    valid=(xs>350)&(xs<3500)&(zs>220)&(zs<4480)
    xs,zs=xs[valid],zs[valid]
    k=rng.choice(len(xs),min(len(xs),225000),replace=False)
    seeds=np.stack([xs[k]*10-19995,zs[k]*10-23995],axis=-1).astype('<i2')
    seeds.tofile(out/'places.bin')
    print('Roofs',len(seeds))
    # Retain the aerial photograph's high frequencies, open up mountain shadows,
    # shift the near-black forest reflectance towards evergreen and bronze.
    greenery=sat((g-r+6)*.045)
    base=blur(luma,1.4)
    sh=(luma-base)*.32
    forest=sat((elev-120)/240)*sat((110-luma)/60)
    micro=cloudnoise(4800,4000,3)*2.5+cloudnoise(4800,4000,20)*2
    winter=sat((elev-1650+cloudnoise(4800,4000,9)*42+cloudnoise(4800,4000,40)*60)/300)*sat((luma-12)/40)
    # Salt/pepper speckle in the source is kept small to limit shimmer.
    shade=sh+micro
    col=np.stack([r*1.01+15+greenery*11+forest*6+shade+144*winter,
                  g*1.015+17+greenery*9+forest*5+shade+147*winter,
                  b*.88+14+forest*8+shade*.88+155*winter],axis=-1)
    col[m==1]=[74,93,78]
    save('aerial.jpg',cv.resize(np.clip(col,0,255).astype('uint8'),(3400,4080),interpolation=cv.INTER_AREA),93)
    # North-up shaded relief for the navigation instrument
    h=region(terrain,1200,1500,40)
    dz,dx=np.gradient(h/40.)
    sun=(-dx*.7-dz*.6+.8)/np.sqrt(1+dz**2+dx**2)
    tint=np.array([46,71,69],dtype='f')+(sun-.45)[:,:,None]*np.array([40,48,45])
    tint+=sat((h-160)/2200)[:,:,None]*[58,51,44]
    tint+=np.clip((h%200-177)/23,0,1)[:,:,None]*11
    chart=np.s_[150:1350,100:1100]
    tint[chart]+=cv.resize(flat.astype('f'),(1000,1200),interpolation=3)[:,:,None]*22
    water=cv.resize(dist,(1000,1200))
    tint[chart][water>0]=[33,114,137]+sat((19-water[water>0])/21)[:,None]*[32,40,34]
    tint[chart][np.abs(water)<2]=[139,185,173]
    save('chart.jpg',tint,93)
    # Outer terrain normal and ambient occlusion
    dz,dx=np.gradient(terrain/48)
    ao=sat((blur(terrain,4)-terrain)/130)*.32+sat((blur(terrain,16)-terrain)/520)*.34
    save('relief.jpg',np.stack([dx*72+128,dz*72+128,240-ao*255],-1),96)
    save('grain.jpg',127+cloudnoise(1024,1024,1)*19+cloudnoise(1024,1024,3)*18+cloudnoise(1024,1024,9)*22+cloudnoise(1024,1024,26)*19,94)
def sky():
    for tag,name in [('azure','kloofendal_48d_partly_cloudy_puresky'),('gold','kloofendal_38d_partly_cloudy_puresky')]:
        src=Path('../assets' if tag=='azure' else '../erhai/assets')/(name+'.hdr')
        if not src.exists():
            src=fetch(name+'.hdr',f'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/4k/{name}_4k.hdr')
        a=cv.imread(str(src),-1)[:1024,:,::-1]
        y,x=np.unravel_index(np.argmax(a[:,:,1]),a.shape[:2])
        print(tag,'sun',x/4096,y/1024)
        a=np.roll(a,2048-x,axis=1)
        a=a/(.97 if tag=='azure' else .69)
        p=sat((a*(2.51*a+0.03))/(a*(2.43*a+0.59)+0.14))
        save(tag+'.jpg',p**.495*255,94)
if __name__=='__main__':
    world()
    sky()
