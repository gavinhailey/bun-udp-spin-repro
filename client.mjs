// Connected dgram socket sending in a loop, self-reporting CPU usage.
// Healthy: cpu% ~0-2. Bug: cpu% pins ~100 after server dies.
import dgram from "node:dgram";

const socket = dgram.createSocket("udp4");
let sent = 0;
let errors = 0;

socket.on("error", (err) => {
  errors++;
  // Don't close/recreate — we want to observe what the runtime does
  // with the errored socket, mirroring hot-shots' default behavior.
});

socket.connect(8125, "127.0.0.1", () => {
  console.log(`[client] connected pid=${process.pid}`);
  // ~statsd cadence; payload shaped like a dogstatsd metric
  setInterval(() => {
    try {
      socket.send("ibotta.test.metric:1|d|#env:repro");
      sent++;
    } catch {
      errors++;
    }
  }, 100);
});

let lastCpu = process.cpuUsage();
let lastTime = process.hrtime.bigint();
setInterval(() => {
  const cpu = process.cpuUsage();
  const now = process.hrtime.bigint();
  const elapsedUs = Number(now - lastTime) / 1000;
  const usedUs = cpu.user - lastCpu.user + (cpu.system - lastCpu.system);
  const pct = ((usedUs / elapsedUs) * 100).toFixed(1);
  console.log(`[client] cpu=${pct}% sent=${sent} errors=${errors}`);
  lastCpu = cpu;
  lastTime = now;
}, 1000);
