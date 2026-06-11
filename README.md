# Bun UDP ECONNREFUSED busy-spin reproduction

Minimal reproduction of a Bun regression where a connected `node:dgram` UDP
socket pins the event loop at ~100% CPU after its peer goes away.

**Introduced in Bun 1.3.12, still present in 1.3.13, fixed in 1.3.14.**

## Background

Bun 1.3.12 [changed UDP error handling on Linux](https://bun.com/blog/bun-v1.3.12):
ICMP errors (port unreachable, etc.) are surfaced through the socket's `error`
handler and the socket stays open, where previously they silently closed the
socket. The error surfacing works — but on 1.3.12/1.3.13 the runtime then
busy-polls the errored socket between sends, spinning a full core even though
the error handler fires only once per send.

Real-world impact: any statsd-style client (e.g. `hot-shots` → DogStatsD on
`localhost:8125`) burns ~1–2 cores per process for as long as the local
Datadog agent is down — including the window during a routine agent DaemonSet
rolling restart. This caused a production-wide CPU surge across
a Bun service on 2026-06-10 when a fleet-wide agent restart rolled through

## Layout

| File | Purpose |
|---|---|
| `server.mjs` | UDP listener on `127.0.0.1:8125` (stands in for DogStatsD) |
| `client.mjs` | Connected dgram socket, sends a metric every 100ms, self-reports CPU% via `process.cpuUsage()` |
| `run.sh` | Orchestrates: 5s healthy → kill server → 15s observation → strace syscall summary |

The client deliberately does **not** close or recreate the socket on error —
it mirrors the default behavior of statsd clients like hot-shots, and the
point is to observe what the runtime does with the errored socket.

## Running

Linux-only (the ICMP/EPOLLERR path) — use Docker on macOS:

```bash
# the bug (errors surface AND CPU pins ~100%)
docker run --rm -v $PWD:/app -w /app oven/bun:1.3.12 sh -c "./run.sh bun"

# still broken
docker run --rm -v $PWD:/app -w /app oven/bun:1.3.13 sh -c "./run.sh bun"

# fixed (errors surface, CPU stays flat — Node-parity)
docker run --rm -v $PWD:/app -w /app oven/bun:1.3.14 sh -c "./run.sh bun"

# control (correct behavior)
docker run --rm -v $PWD:/app -w /app node:22-slim sh -c "./run.sh node"
```

## Expected output

Healthy phase, all runtimes:

```
[client] cpu=4.1% sent=39 errors=0
```

After the server is killed:

| Runtime | Errors surfaced | CPU |
|---|---|---|
| Node 22 | yes (1 per send) | ~1% |
| Bun 1.3.11 | none (silent drop — pre-change behavior) | ~2% |
| Bun 1.3.12 | yes | **~99% pinned** |
| Bun 1.3.13 | yes | **~99% pinned** |
| Bun 1.3.14 | yes (1 per send) | ~2% |

Sample from `oven/bun:1.3.12`:

```
--- killing server (pid 12); watch client cpu% ---
[client] cpu=4.0% sent=48 errors=0
[client] cpu=99.8% sent=58 errors=10
[client] cpu=99.7% sent=68 errors=20
```

Error count stays at exactly 1 per send (10/s) while CPU pins — the spin is
inside the runtime's socket polling, not an error-handler flood.

