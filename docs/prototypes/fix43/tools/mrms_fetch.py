import urllib.request, re, os, sys
S=sys.argv[1]; O=f"{S}/d43/mrms"
levels=[f"{x:05.2f}" for x in [0.5,0.75,1,1.25,1.5,1.75,2,2.25,2.5,2.75,3,3.5,4,4.5,5,5.5,6,6.5,7,7.5,8,8.5,9,10,11,12,13,14,15,16,17,18,19]]
for lv in levels:
    u=f"https://noaa-mrms-pds.s3.amazonaws.com/?list-type=2&prefix=CONUS/MergedReflectivityQC_{lv}/20250315/MRMS_MergedReflectivityQC_{lv}_20250315-210&max-keys=5"
    keys=re.findall(r"<Key>([^<]*)</Key>",urllib.request.urlopen(u,timeout=30).read().decode())
    if not keys: print("none",lv); continue
    k=keys[0]; p=f"{O}/{lv}.grib2.gz"
    if not os.path.exists(p): urllib.request.urlretrieve("https://noaa-mrms-pds.s3.amazonaws.com/"+k,p)
    print(lv,k.split("_")[-1],os.path.getsize(p)//1024,"KB",flush=True)
