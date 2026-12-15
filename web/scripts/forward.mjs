// Forwards a local port to another host:port inside this container's network, so the browser can
// open http://localhost:<port> (the address the app's PUBLIC_URL names) while the app is another
// container. Used only by `web-e2e-prod`. Usage: node scripts/forward.mjs 8030 app:8000
import net from "node:net";

const [listenPort, target] = process.argv.slice(2);
const [targetHost, targetPort] = (target ?? "").split(":");
if (!listenPort || !targetHost || !targetPort) {
  throw new Error("usage: forward.mjs <listen-port> <host:port>");
}

/** Pipes one browser connection to the app and closes both ends together. */
function forward(client) {
  const upstream = net.connect(Number(targetPort), targetHost);
  client.pipe(upstream);
  upstream.pipe(client);
  const close = () => {
    client.destroy();
    upstream.destroy();
  };
  client.on("error", close);
  upstream.on("error", close);
  client.on("close", close);
  upstream.on("close", close);
}

// Chromium resolves "localhost" to 127.0.0.1 or ::1; listen on both.
for (const host of ["127.0.0.1", "::1"]) {
  const server = net.createServer(forward);
  server.on("error", () => {});
  server.listen(Number(listenPort), host);
}
