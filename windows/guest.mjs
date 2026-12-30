// This private interface exists only inside the disposable guest's QEMU user network.
// Windows forwards one 127.0.0.1 port. Keep NetDue's origin and Host checks unmodified.
import { createConnection,createServer } from 'node:net';
import { createDemoServer } from './server.mjs';
const app = createDemoServer();
app.listen(4197,'127.0.0.1',() => {
  const bridge = createServer(socket => {
    const local = createConnection({host:'127.0.0.1',port:4197});
    socket.on('error',()=>local.destroy());
    local.on('error',()=>socket.destroy());
    local.on('close',()=>socket.destroy());
    socket.on('close',()=>local.destroy());
    socket.pipe(local).pipe(socket);
  });
  bridge.listen(44197,'10.0.2.15',()=>console.log('NETDUE_READY'));
});
