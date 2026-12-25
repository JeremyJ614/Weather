# A year of fires: weekly heat maps from NASA GIBS daily pictures, one gray sheet (4 across, 13 down).
import sys,json,datetime as D,numpy as np
from PIL import Image
from concurrent.futures import ProcessPoolExecutor
d0=D.date(2025,12,22); W,H=720,360
def day(i):
    try: a=np.array(Image.open(f"d/{d0+D.timedelta(i)}.png").convert("RGBA"))[...,3].astype(np.float32)/255
    except Exception: return None
    im=Image.fromarray(a).resize((W,H),Image.BOX); return np.array(im)*(2048/W)*(1024/H)
REG={"Southern Africa":(8,42,-35,-3),"West and Central Africa":(-18,42,-3,16),"South America":(-82,-34,-56,12),"Southeast Asia":(92,155,-11,28),"South Asia":(68,92,6,33),"Siberia and the Far East":(60,180,46,75),"Canada and Alaska":(-168,-52,49,72),"The United States":(-125,-67,25,49),"Mexico and Central America":(-117,-77,7,25),"Australia":(112,154,-44,-11),"Europe and the Mediterranean":(-10,45,34,60),"China":(100,135,28,46)}
if __name__=="__main__":
    with ProcessPoolExecutor(4) as ex: days=list(ex.map(day,range(364),chunksize=8))
    ok=sum(x is not None for x in days); print("days",ok)
    wk=[]
    for w in range(52):
        g=[x for x in days[w*7:w*7+7] if x is not None]; wk.append(np.mean(g,0)*7 if g else wk[-1])
    wk=np.array(wk); print("max",wk.max(),"p99.9",np.percentile(wk[wk>0],99))
    lat=90-(np.arange(H)+.5)*180/H; lon=-180+(np.arange(W)+.5)*360/W; LON,LAT=np.meshgrid(lon,lat)
    reg={k:[int(wk[w][(LON>=a)&(LON<=b)&(LAT>=c)&(LAT<=d)].sum()) for w in range(52)] for k,(a,b,c,d) in REG.items()}
    tot=[int(x.sum()) for x in wk]
    # Fires span a hundredfold, so brightness follows their logarithm; tile 53 is the whole year.
    lg=lambda x,top: np.round(np.clip(np.log1p(x*3)/np.log1p(top*3),0,1)*10)/10
    q=[lg(w,22) for w in wk]+[lg(wk.mean(0),9)]
    sheet=np.zeros((H*14,W*4),np.uint8)
    for w,x in enumerate(q): r,c=divmod(w,4); sheet[r*H:(r+1)*H,c*W:(c+1)*W]=(x*255).astype(np.uint8)
    import os; O="/home/user/Weather/public/data/films/"
    Image.fromarray(sheet).save(O+"fires.webp",lossless=True,quality=100,method=5); print("sheet",os.path.getsize(O+"fires.webp"))
    Image.open("night.jpg").resize((3072,1536),Image.LANCZOS).save(O+"night.webp",quality=62,method=6)
    json.dump({"from":str(d0),"weeks":52,"cols":4,"rows":14,"regions":reg,"total":tot},open(O+"fires.json","w"),separators=(",",":"))
    for w in range(0,52,4): print(d0+D.timedelta(w*7),sorted(((v[w],k) for k,v in reg.items()),reverse=True)[:3],tot[w])
