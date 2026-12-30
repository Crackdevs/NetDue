"""Start this local, RAM-only NetDue runtime. Python standard library only."""
import hashlib
import http.client
from pathlib import Path
import os
import socket
import subprocess
import sys
import tempfile
import time

ROOT=Path(__file__).resolve().parent
HOST='127.0.0.1'
PORT=4197
URL=f'http://{HOST}:{PORT}/#fresh'
BUILD=hashlib.sha256(str(ROOT).casefold().encode()).hexdigest()[:18]
STOP=Path(tempfile.gettempdir())/('netdue-stop-'+BUILD)
INDEX_DIGEST='@@INDEX@@'
VM=ROOT/'qemu-system-x86_64.exe'

def ready():
    con=http.client.HTTPConnection(HOST,PORT,timeout=2)
    try:
        con.request('GET','/',headers={'Connection':'close'})
        reply=con.getresponse()
        return reply.status==200 and hashlib.sha256(reply.read(1500000)).hexdigest()==INDEX_DIGEST
    except (OSError,http.client.HTTPException):
        return False
    finally:
        con.close()

def port_in_use():
    with socket.socket() as sock:
        sock.settimeout(1)
        return sock.connect_ex((HOST,PORT))==0

def verify():
    for line in (ROOT/'SHA256SUMS').read_text(encoding='ascii').splitlines():
        expected,name=line.split('  ',1)
        item=(ROOT/name).resolve()
        if not item.is_relative_to(ROOT) or not item.is_file():
            raise RuntimeError('Incomplete runtime. Extract the whole NetDue-Windows folder again.')
        with item.open('rb') as f:
            if hashlib.file_digest(f,'sha256').hexdigest()!=expected:
                raise RuntimeError('The runtime file '+name+' has changed. Restore the complete package.')

def show():
    print('Fresh preview is ready at '+URL,flush=True)
    if '--no-browser' not in sys.argv:
        try: os.startfile(URL)
        except OSError: print('Open the address above in your browser.')

def main():
    if '--stop' in sys.argv:
        if not port_in_use():
            print('NetDue is already stopped.')
            return 0
        STOP.touch()
        for _ in range(45):
            time.sleep(0.25)
            if not port_in_use():
                print('NetDue stopped.')
                return 0
        raise RuntimeError('The port is busy. Close the original NetDue launcher after the quote finishes.')
    if port_in_use():
        if ready():
            show()
            return 0
        raise RuntimeError('Port 4197 is in use. Wait for the first copy to finish starting.')
    STOP.unlink(missing_ok=True)
    print('Starting NetDue on this computer. No payment will be sent.',flush=True)
    verify()
    args=[str(VM),'-L',str(ROOT/'share'),'-machine','pc,accel=whpx','-m','1024',
          '-smp','2','-rtc','base=utc,clock=host','-display','none','-serial','stdio',
          '-monitor','none','-no-reboot','-kernel',str(ROOT/'vmlinuz'),
          '-initrd',str(ROOT/'server.cpio'),'-append','console=ttyS0 quiet panic=1',
          '-nic','user,model=e1000,ipv6=off,hostfwd=tcp:127.0.0.1:4197-10.0.2.15:44197']
    # No guest disk, shared folder, remote desktop or public port.
    vm=subprocess.Popen(args,cwd=ROOT,stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,
                        stderr=subprocess.DEVNULL,creationflags=subprocess.CREATE_NO_WINDOW)
    try:
        start=time.monotonic()
        while not STOP.exists():
            if vm.poll() is not None:
                raise RuntimeError('The Linux runtime did not start. Check Windows Hypervisor Platform and port 4197.')
            if ready():break
            if time.monotonic()-start>95: raise RuntimeError('The local service did not become ready within 95 seconds.')
            time.sleep(0.45)
        if STOP.exists():return 0
        show()
        print('Keep this window open. When your quote finishes, press Ctrl+C or run Stop-NetDue.cmd.',flush=True)
        while not STOP.exists():
            if vm.poll() is not None: raise RuntimeError('NetDue has stopped. Run Start-NetDue.cmd again.')
            time.sleep(0.5)
    except KeyboardInterrupt:
        print('Stopping NetDue.')
    finally:
        if vm.poll() is None:
            vm.terminate()
            vm.wait(timeout=10)
        STOP.unlink(missing_ok=True)
    return 0

if __name__=='__main__':
    try: sys.exit(main())
    except (RuntimeError,OSError,ValueError) as err:
        print('NetDue could not continue.',str(err),flush=True)
        sys.exit(1)
