import numpy as np, sys
from PIL import Image, ImageDraw, ImageFilter, ImageFont
S=sys.argv[1]; F=f"{S}/d43/fonts"
st=Image.open(f"{S}/d43/ar_storm.png").convert("RGBA"); W,H=st.size  # 1290 x 2400
# dusk sky: deep blue overhead to warm haze at the horizon
y=np.linspace(0,1,H)[:,None,None]; top=np.array([12,16,34]); mid=np.array([46,52,86]); hz=np.array([196,138,92])
sky=np.where(y<0.62, top+(mid-top)*(y/0.62), mid+(hz-mid)*((y-0.62)/0.1).clip(0,1))
img=Image.fromarray(np.repeat(sky,W,axis=1).astype(np.uint8)).convert("RGBA")
hor=int(H*0.72); d=ImageDraw.Draw(img)
rng=np.random.default_rng(3); pts=[(0,hor)]
for x in range(0,W+40,40): pts.append((x,hor-int(rng.integers(0,14)+ (18 if 300<x<420 else 0))))
pts+= [(W,H),(0,H)]; d.polygon(pts,fill=(10,11,16,255))
for i in range(6): d.line([(0,hor+40+i*55),(W,hor+30+i*58)],fill=(26,28,38,255),width=2)
img.alpha_composite(st)
# HUD
B=lambda s: ImageFont.truetype(f"{F}/outfit-700.ttf",s); R=lambda s: ImageFont.truetype(f"{F}/outfit-400.ttf",s); D=lambda s: ImageFont.truetype(f"{F}/AlfaSlabOne-Regular.ttf.ttf",s); M=lambda s: ImageFont.truetype(f"{F}/jbmono-500.ttf",s)
o=Image.new("RGBA",img.size,(0,0,0,0)); g=ImageDraw.Draw(o); gold=(217,183,111,255)
g.rounded_rectangle([40,120,W-40,300],28,fill=(11,12,20,200),outline=(255,90,122,255),width=4)
g.text((80,150),"TORNADO WARNING",font=D(56),fill=(255,110,130,255)); g.text((80,225),"Canadian County, OK · in effect",font=R(38),fill=(236,238,246,255))
for i,c in enumerate(["W","NW","N","NE","E"]): g.text((150+i*240,345),c,font=B(34),fill=(236,238,246,230))
g.line([(60,395),(W-60,395)],fill=(236,238,246,120),width=2); g.polygon([(W/2-14,400),(W/2+14,400),(W/2,422)],fill=gold)
cx,cy=int(W*0.47),int(H*0.47); g.rounded_rectangle([cx-330,cy-420,cx+330,cy+380],22,outline=gold,width=5)
for a,b in (((cx-330,cy-420),(cx-260,cy-420)),):
    pass
g.ellipse([cx-60,cy+170,cx+60,cy+290],outline=(224,64,160,255),width=6); g.text((cx+80,cy+205),"ROTATION",font=B(34),fill=(255,150,210,255))
g.rounded_rectangle([cx-330,cy+410,cx+330,cy+640],22,fill=(11,12,20,215))
g.text((cx-300,cy+430),"SUPERCELL · 11 MI NW",font=B(44),fill=(255,255,255,255)); g.text((cx-300,cy+495),"Moving E at 20 mph · tops 54,000 ft",font=R(36),fill=(214,217,230,255)); g.text((cx-300,cy+550),"Passing north of you",font=R(36),fill=gold)
g.line([(cx+140,cy+330),(cx+300,cy+330)],fill=gold,width=8); g.polygon([(cx+300,cy+312),(cx+340,cy+330),(cx+300,cy+348)],fill=gold)
g.text((60,H-120),"ILLUSTRATION · real El Reno radar volume, drawn sky · SSWX AR",font=M(26),fill=(200,204,220,200))
img.alpha_composite(o); img.convert("RGB").save(f"{S}/site43/img/ar_mock.webp","WEBP",quality=86); print("ar ok",img.size)
