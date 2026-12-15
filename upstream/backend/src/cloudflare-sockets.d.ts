declare module "cloudflare:sockets" {
  import type { Socket, SocketAddress } from "@cloudflare/workers-types";
  export function connect(address: SocketAddress): Socket;
}
