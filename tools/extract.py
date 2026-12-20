import struct,sys,os,zlib
def read(path):
    f=open(path,'rb'); sig,ver,ts=struct.unpack('<III',f.read(12)); assert sig==0x55aa1234
    hl=12
    if ver==2: f.read(16); hl=28
    t=f.read(ts); p=0; out={}
    def s():
        nonlocal p
        e=t.index(b'\0',p); r=t[p:e].decode('utf8','replace'); p=e+1; return r
    while (ext:=s()):
        while (d:=s()):
            while (n:=s()):
                crc,pre,ai,off,ln,term=struct.unpack_from('<IHHIIH',t,p); p+=18
                pd=t[p:p+pre]; p+=pre
                out[(d+'/' if d.strip() else '')+n+'.'+ext]=(crc,pd,ai,off,ln)
    return out,hl+ts
def get(path,e,base):
    crc,pd,ai,off,ln=e
    if ln==0: return pd
    if ai==0x7fff: fn=path; off+=base
    else: fn=path.replace('_dir.vpk','_%03d.vpk'%ai)
    with open(fn,'rb') as f: f.seek(off); d=pd+f.read(ln)
    assert zlib.crc32(d)==crc,'crc'
    return d
if __name__=='__main__':
    cmd,path=sys.argv[1:3]; o,b=read(path)
    if cmd=='l':
        for k,v in o.items(): print(len(v[1])+v[4],k)
    else:
        out=sys.argv[3]; pats=sys.argv[4:]
        for k,v in o.items():
            if not pats or any(x in k for x in pats):
                assert '..' not in k and ':' not in k
                q=os.path.join(out,k); os.makedirs(os.path.dirname(q),exist_ok=True); open(q,'wb').write(get(path,v,b)); print(k)
