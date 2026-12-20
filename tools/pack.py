import os,sys,struct,zlib,hashlib
src,dst=sys.argv[1:3]; t={}; data=b''
for r,_,fs in os.walk(src):
    for f in sorted(fs):
        n,e=f.rsplit('.',1); t.setdefault(e,{}).setdefault(os.path.relpath(r,src).replace('\\','/'),[]).append((n,open(os.path.join(r,f),'rb').read()))
tree=b''
for e in sorted(t):
    tree+=e.encode()+b'\0'
    for d in sorted(t[e]):
        tree+=d.encode()+b'\0'
        for n,b in t[e][d]:
            tree+=n.encode()+b'\0'+struct.pack('<IHHIIH',zlib.crc32(b),0,0x7fff,len(data),len(b),0xffff); data+=b
        tree+=b'\0'
    tree+=b'\0'
tree+=b'\0'
body=struct.pack('<7I',0x55aa1234,2,len(tree),len(data),0,48,0)+tree+data
m=hashlib.md5(tree).digest()+hashlib.md5(b'').digest()
open(dst,'wb').write(body+m+hashlib.md5(body+m).digest()); print('packed',len(body)+48,'bytes')
