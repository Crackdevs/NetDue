from pathlib import Path
import shutil,hashlib,sys
here=Path(__file__).resolve().parent
app=here.parent.parent/'NetDue-Windows'
runtime=app/'runtime'
(runtime/'share').mkdir(parents=True,exist_ok=True)
def copy(src,dst):
    shutil.copyfile(here/src,runtime/dst)
if not (runtime/'qemu-system-x86_64.exe').exists() or 'all' in sys.argv:
    for n in (here/'loaded.txt').read_text(encoding='ascii').splitlines()+['COPYING','COPYING.LIB']:
        if not n or n!=Path(n).name: raise ValueError(n)
        copy('qemu/'+n,n)
    for p in (here/'qemu/share').iterdir():
        if p.is_file() and p.name.startswith(('bios','vgabios','linuxboot','multiboot','pvh','efi-e1000','kvmvapic','acpi','pxe-e1000')):
            copy(p,'share/'+p.name)
copy('boot/vmlinuz-virt','vmlinuz')
copy('server.cpio','server.cpio')
for n in ['launcher.py','guest.mjs','init.sh','build_guest.py']:
    if (here/n).is_file(): copy(n,n)
launcher=runtime/'launcher.py'
digest=hashlib.sha256((here.parent/'index.html').read_bytes()).hexdigest()
launcher.write_bytes(launcher.read_bytes().replace(b'@@INDEX@@',digest.encode('ascii')))
for n in ['Start-NetDue.cmd','Stop-NetDue.cmd','README.txt']:
    if (here/n).is_file(): (app/n).write_bytes((here/n).read_text(encoding='utf-8').replace('\n','\r\n').encode('utf-8'))
files=sorted([p for p in runtime.rglob('*') if p.is_file() and p.name!='SHA256SUMS'])
hashes=''.join(hashlib.sha256(p.read_bytes()).hexdigest()+'  '+p.relative_to(runtime).as_posix()+'\n' for p in files)
(runtime/'SHA256SUMS').write_text(hashes,encoding='ascii')
print('Windows runtime',len(files),sum(p.stat().st_size for p in files),'bytes')
