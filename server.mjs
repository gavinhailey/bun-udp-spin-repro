// Minimal UDP "dogstatsd" stand-in. Bind 8125, count datagrams.
import dgram from "node:dgram";

const server = dgram.createSocket("udp4");
let count = 0;

server.on("message", () => {
  count++;
});

server.bind(8125, "127.0.0.1", () => {
  console.log(`[server] listening on 127.0.0.1:8125 pid=${process.pid}`);
});

setInterval(() => console.log(`[server] received=${count}`), 1000);
