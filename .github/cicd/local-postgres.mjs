// CI only: lets the Neon driver in lib/db.ts talk to an ordinary Postgres, so the app needs no test-only code.
// The driver tunnels Postgres through a WebSocket. For a localhost DATABASE_URL this swaps that socket for plain TCP.
// Load it with NODE_OPTIONS="--import <absolute path to this file>". It does nothing for any other host.
import net from "node:net";

const target = URL.parse(process.env.DATABASE_URL ?? "");
const LOCAL = new Set(["localhost", "127.0.0.1"]);

if (target && LOCAL.has(target.hostname)) {
  const RealWebSocket = globalThis.WebSocket;

  class PostgresSocket extends EventTarget {
    binaryType = "arraybuffer";
    readyState = 0;

    constructor() {
      super();
      this.socket = net.connect(Number(target.port || 5432), target.hostname);
      this.socket.on("connect", () => {
        this.readyState = 1;
        this.dispatchEvent(new Event("open"));
      });
      this.socket.on("data", (chunk) => {
        this.dispatchEvent(new MessageEvent("message", { data: new Uint8Array(chunk).buffer }));
      });
      this.socket.on("error", (error) => {
        this.dispatchEvent(Object.assign(new Event("error"), { message: error.message, error }));
      });
      this.socket.on("close", () => {
        this.readyState = 3;
        this.dispatchEvent(new Event("close"));
      });
    }

    send(data) {
      this.socket.write(data);
    }

    close() {
      this.readyState = 2;
      this.socket.end();
    }
  }

  globalThis.WebSocket = function (url, protocols) {
    return LOCAL.has(new URL(url).hostname) ? new PostgresSocket() : new RealWebSocket(url, protocols);
  };
}
