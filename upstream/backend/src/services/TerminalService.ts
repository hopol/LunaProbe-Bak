declare const WebSocketPair: typeof import("@cloudflare/workers-types").WebSocketPair;

// Cloudflare supplies the public peer address. Also reject non-public targets
// from imported data, including IPv4-mapped IPv6 and link-local addresses.
function publicTarget(ip: string): boolean {
  if (ip.includes(":")) {
    const host = new URL("http://[" + ip + "]/").hostname;
    return /^\[[23][\da-f]{3}:/.test(host) && !host.startsWith("[2001:db8:");
  }
  const [first, second] = ip.split(".").map(Number);
  return first > 0 && first < 224 && first !== 10 && first !== 127 &&
    !(first === 169 && second === 254) && !(first === 192 && second === 168) &&
    !(first === 172 && second >= 16 && second < 32) &&
    !(first === 100 && second >= 64 && second < 128);
}

export async function openTerminal(ip: string, port: number) {
  if (!publicTarget(ip)) return new Response(null, { status: 403 });
  const { connect } = await import("cloudflare:sockets");
  const tcp = connect({ hostname: ip, port });
  const writer = tcp.writable.getWriter();
  const reader = tcp.readable.getReader();
  const { 0: browser, 1: relay } = new WebSocketPair();
  relay.accept();
  let closed = false;
  let identified = false;
  let sentVersion = false;
  let queued = 0;
  const deadline = setTimeout(close, 15000);
  const lifetime = setTimeout(close, 4 * 60 * 60 * 1000);

  function close() {
    if (closed) return;
    closed = true;
    clearTimeout(deadline);
    clearTimeout(lifetime);
    tcp.close().catch(() => {});
    relay.close(1000, "Disconnected");
  }

  relay.addEventListener("close", close);
  relay.addEventListener("error", close);
  relay.addEventListener("message", ({ data }) => {
    if (!(data instanceof ArrayBuffer) || data.byteLength > 256 * 1024 || queued > 1024 * 1024) {
      close();
      return;
    }
    // Only the fixed SSH identification line can be sent before the peer's SSH banner.
    if (!sentVersion) {
      if (new TextDecoder().decode(data) !== "SSH-2.0-LunaProbe\r\n") return close();
      sentVersion = true;
    } else if (!identified) {
      return close();
    }
    queued += data.byteLength;
    writer.write(new Uint8Array(data)).catch(close).finally(() => { queued -= data.byteLength; });
  });

  async function receive() {
    await tcp.opened;
    let banner = "";
    while (!closed) {
      const { value, done } = await reader.read();
      if (done) break;
      if (!identified) {
        banner += new TextDecoder().decode(value.subarray(0, 8192));
        if (/(^|\n)SSH-(2\.0|1\.99)-[^\r\n]+\r?\n/.test(banner)) {
          identified = true;
          clearTimeout(deadline);
        } else if (banner.length >= 8192) break;
      }
      relay.send(value);
    }
  }
  writer.closed.catch(close);
  tcp.closed.catch(close);
  receive().then(close, close);
  return new Response(null, {
    status: 101, webSocket: browser, headers: { "Sec-WebSocket-Protocol": "luna-ssh" },
  } as ResponseInit);
}
