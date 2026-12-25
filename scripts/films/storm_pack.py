import numpy as np,json,scipy.ndimage as nd
from PIL import Image
z=np.load('cell.npz'); C=z['c']; T=[str(t) for t in z['t']]; M=z['mid']; nt,nz,n,_=C.shape; dz=.8; half=27
X=(np.arange(n)+.5)/n*2-1; gx,gy=np.meshgrid(X,X); fade=np.clip((1-np.maximum(np.abs(gx),np.abs(gy)))/.22,0,1); fade=fade*fade*(3-2*fade)
out=[];st=[]
for t,c in zip(T,C):
    c=np.maximum(c,0); hi=c[4:].max(0)>14; hi=nd.binary_opening(hi,iterations=1); lab,k=nd.label(nd.binary_dilation(hi,iterations=2))
    keep=np.zeros_like(hi)
    if k:
        s=nd.sum(c.max(0)*(1-.5*np.hypot(gx+.15,gy+.1)),lab,range(1,k+1)); keep=nd.binary_dilation(lab==1+int(np.argmax(s)),iterations=3)
    w=nd.gaussian_filter(keep.astype(float),1.2)*fade; v=nd.gaussian_filter(np.clip((c-6)/62,0,1),(.55,.7,.7))*w
    col=(c*(w>.4)); top=[(i+.5)*dz for i in range(nz) if (col[i]>18).sum()>=3]
    st.append({"t":f"2016-05-24T{t[:2]}:{t[2:4]}:{t[4:]}Z","top":round(max(top or [0])*3280.84/1000)*1000,"max":round(float(col.max())),"lat":round(float(M[len(st)][0]),4),"lon":round(float(M[len(st)][1]),4)})
    out.append(np.round(np.clip(v,0,1)*63)/63*255)
for i in range(1,len(out)):  # the storm nears the radar and its top leaves the beam: keep the last full look up there
    for k in range(10,nz): out[i][k]=np.maximum(out[i][k],np.round(out[i-1][k]*.96))
O=np.array(out,np.uint8); sheet=O.transpose(0,2,1,3).reshape(nt*n,nz*n)
Image.fromarray(sheet).save('/home/user/Weather/public/data/films/dodge-2016.webp',lossless=True,quality=100,method=6)
json.dump({"n":n,"nz":nz,"dz":dz,"half":half,"steps":st},open('/home/user/Weather/public/data/films/dodge-2016.json','w'),separators=(",",":"))
for s in st: print(s)
v=np.array([o.max(0)[::-1] for o in O]); s=np.array([o.max(1)[::-1] for o in O]); Image.fromarray(np.concatenate([np.concatenate(list(v),1),np.concatenate(list(s),1)],0)).resize((nt*n*4,(n+nz)*4),0).save('../nw/cell.png')
