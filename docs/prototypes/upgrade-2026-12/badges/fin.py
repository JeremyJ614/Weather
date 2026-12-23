
import sys;from PIL import Image,ImageFilter
O='../site/img/b/';import os;os.makedirs(O,exist_ok=True)
def sv(im,n,q=86): im.save(O+n+'.webp',quality=q,method=6,alpha_quality=90)
def L(n): return Image.open(f'out/{n}.png').convert('RGBA')
def crop(im,p=6):
    b=im.getchannel('A').point(lambda v:255 if v>8 else 0).getbbox();return im.crop((max(0,b[0]-p),max(0,b[1]-p),min(im.width,b[2]+p),min(im.height,b[3]+p)))
for c in('c1','c2'):
    for t in('common','rare','epic','legend'): sv(crop(L(f'{c}_{t}')),f'{c}_{t}')
for t in('common','rare','epic','legendary'): sv(crop(L(f'c4_{t}')),f'c4_{t}')
for n in('ohio','kansas','texas','florida','s1','s2','s3','s4','d1','d2','d3','d4'): sv(crop(L(f'c3_{n}'),2),f'c3_{n}',84)
b=L('c1_board').resize((1600,1600),Image.LANCZOS)
for i,t in enumerate(('common','rare','epic','legend')):
    p=crop(L(f'c1_{t}'));h=372;p=p.resize((round(p.width*h/p.height),h),Image.LANCZOS);x=int([190,397,603,810][i]*1.6-p.width/2);y=int(408*1.6-h/2)
    s=Image.new('RGBA',b.size);s.paste((0,0,0,190),(x+7,y+12),p.getchannel('A'));s=s.filter(ImageFilter.GaussianBlur(9));b=Image.alpha_composite(b,s);k=Image.new('RGBA',b.size);k.paste(p,(x,y));b=Image.alpha_composite(b,k)
sv(crop(b,2),'c1_board',84)
