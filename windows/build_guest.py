"""Build the private NetDue RAM image from Alpine, npm cache, and project sources."""
import base64, hashlib, io, json, os, stat, subprocess, tarfile, time
from pathlib import Path
os.chdir(Path(__file__).resolve().parent)
def check(file,sha):
    if hashlib.sha256(Path(file).read_bytes()).hexdigest()!=sha:
        raise ValueError('Unexpected digest: '+file)
check('alpine.tar.gz','7f483b63722c9da91206a648175fdbbbf1cf0f5dc1868364a66007204618c961')
check('netboot.tar.gz','23f960b086b74af758b10a283b1b60449439764ccce56127d6a5029c26c117b0')
with tarfile.open('netboot.tar.gz','r:gz') as release:
    for name in ['boot/vmlinuz-virt','boot/initramfs-virt']:
        Path(name).parent.mkdir(exist_ok=True)
        Path(name).write_bytes(release.extractfile(name).read())
dst=io.BytesIO()
ino=1
paths=set()
def add(name,body=b'',mode=stat.S_IFREG|0o644):
    global ino
    if name in paths:return
    if not name or name.startswith('/') or '..' in name.split('/'):raise ValueError(name)
    if '/' in name:add(name.rsplit('/',1)[0],mode=stat.S_IFDIR|0o755)
    paths.add(name)
    encoded=name.encode()+b'\0'
    fields=[ino,mode,0,0,1,int(time.time()),len(body),0,0,0,0,len(encoded),0]
    dst.write(b'070701'+b''.join(f'{x:08x}'.encode() for x in fields)+encoded)
    dst.write(b'\0'*(-dst.tell()%4)+body)
    dst.write(b'\0'*(-dst.tell()%4))
    ino+=1
with tarfile.open('alpine.tar.gz') as pre:
    for t in pre:
        name=t.name.removeprefix('./').rstrip('/')
        if not name or name in ('.','etc/resolv.conf'):continue
        if t.isdir():add(name,mode=stat.S_IFDIR|t.mode)
        elif t.issym():add(name,t.linkname.encode(),stat.S_IFLNK|0o777)
        elif t.isfile() or t.islnk():add(name,pre.extractfile(t).read(),stat.S_IFREG|t.mode)
add('etc/resolv.conf',b'nameserver 10.0.2.3\n')
add('e1000.ko',subprocess.check_output(['tar','-xOf','boot/initramfs-virt','usr/lib/modules/6.18.58-0-virt/kernel/drivers/net/ethernet/intel/e1000/e1000.ko']))
add('init',Path('init.sh').read_text().replace('\r','').encode(),stat.S_IFREG|0o755)
add('app/guest.mjs',Path('guest.mjs').read_bytes())
packages=sorted(Path('.').glob('*.apk'))
if len(packages)!=14:raise ValueError('Incomplete Alpine runtime')
for pkg in packages:add('packages/'+pkg.name,pkg.read_bytes())
app=Path('..')
for name in ['index.html','live.mjs','server.mjs','candidate.mjs','policy.mjs','package.json','package-lock.json']:
    add('app/'+name,(app/name).read_bytes())
cache=Path('../npm-cache/_cacache/content-v2/sha512')
lock=json.loads((app/'package-lock.json').read_text(encoding='utf-8'))
for target,info in lock['packages'].items():
    if not target: continue
    alg,b64=info['integrity'].split('-',1)
    if alg!='sha512':raise ValueError(alg)
    digest=base64.b64decode(b64).hex()
    blob=(cache/digest[:2]/digest[2:4]/digest[4:]).read_bytes()
    if hashlib.sha512(blob).hexdigest()!=digest: raise ValueError(target)
    with tarfile.open(fileobj=io.BytesIO(blob),mode='r|gz') as tar:
        for t in tar:
            if t.isfile() and t.name.startswith('package/'):
                add('app/'+target+'/'+t.name[8:],tar.extractfile(t).read(),stat.S_IFREG|(t.mode&0o755))
add('TRAILER!!!')
Path('server.cpio').write_bytes(dst.getvalue())
print('Signed Alpine packages:',len(packages),'verified npm packages:',len(lock['packages'])-1,'CPIO entries:',len(paths),'bytes:',dst.tell())
