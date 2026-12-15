import { useEffect, useRef, useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowLeft, Maximize, Minimize, PlugZap, SquareTerminal, Unplug } from "lucide-react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import api from "@/api/client";
import { getAgent } from "@/api/agents";
import { Button, Card, Input, Textarea } from "@/components/ui";
import { cn } from "@/lib/utils";
import LoadingSpinner from "@/components/LoadingSpinner";
import { useAuth } from "@/providers/AuthProvider";
import type { Agent } from "@/types/agents";
import { SSHSession } from "@/vendor/edgessh/session";

export default function AgentTerminal() {
  const { user } = useAuth();
  const { id } = useParams();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [agent, setAgent] = useState<Agent>();
  const [error, setError] = useState("");
  const [keyLogin, setKeyLogin] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [phase, setPhase] = useState<"login" | "connecting" | "ready" | "closed">("login");
  const panel = useRef<HTMLElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const session = useRef<SSHSession>();
  const attempt = useRef<AbortController>();
  const ip = agent?.geo_auto?.ip;
  const active = phase === "ready" || phase === "connecting";

  useEffect(() => {
    const viewport = window.visualViewport;
    const element = panel.current;
    if (!active || !viewport || !element) return;

    // Mobile keyboards can shrink the visual viewport without changing 100dvh.
    const updateHeight = () => {
      if (viewport.scale === 1) {
        element.style.setProperty("--terminal-height", viewport.height + "px");
      }
    };
    updateHeight();
    viewport.addEventListener("resize", updateHeight);
    return () => {
      viewport.removeEventListener("resize", updateHeight);
      element.style.removeProperty("--terminal-height");
    };
  }, [active]);

  useEffect(() => {
    let mounted = true;
    session.current = undefined;
    setPhase("login");
    setAgent(undefined);
    setError("");
    setExpanded(false);
    getAgent(Number(id)).then(result => {
      if (!mounted) return;
      if (result.agent) setAgent(result.agent);
      else setError("agents.notFound");
    }).catch(() => { if (mounted) setError("agents.notFound"); });
    return () => {
      mounted = false;
      attempt.current?.abort();
      session.current?.close();
    };
  }, [id]);

  useEffect(() => {
    if (!active) return;
    const leave = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    const stop = () => session.current?.close();
    window.addEventListener("beforeunload", leave);
    window.addEventListener("pagehide", stop);
    return () => {
      window.removeEventListener("beforeunload", leave);
      window.removeEventListener("pagehide", stop);
    };
  }, [active]);

  async function connect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!agent || !ip || !host.current || active) return;
    if (!window.isSecureContext) {
      setError("ssh.secure");
      return;
    }
    const data = new FormData(event.currentTarget);
    const username = String(data.get("username")).trim();
    const port = Number(data.get("port"));
    const controller = new AbortController();
    attempt.current?.abort();
    attempt.current = controller;
    const { signal } = controller;
    setError("");
    setPhase("connecting");
    const term = new Terminal({
      theme: { background: "#050c13", foreground: "#d9eaff", cursor: "#4cf4ce", selectionBackground: "#20535a" },
      cursorBlink: true,
      fontFamily: '"JetBrains Mono Variable", monospace',
      fontSize: window.innerWidth < 640 || window.innerHeight < 480 ? 12 : 14,
      lineHeight: 1.18,
      scrollback: 5000,
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(host.current);
    const observer = new ResizeObserver(() => fit.fit());
    observer.observe(host.current);
    signal.addEventListener("abort", () => {
      observer.disconnect();
      term.dispose();
    }, { once: true });
    try {
      const path = "/api/agents/" + agent.id + "/ssh";
      const result = await api.post<{ ticket: string }>(path, { ip, port }, { signal });
      if (signal.aborted) return;
      fit.fit();
      const url = new URL(path, window.location.origin);
      url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
      const socket = new WebSocket(url, ["luna-ssh", result.data.ticket]);
      const client = new SSHSession(socket, {
        host: ip, port, username, authMethod: keyLogin ? "publickey" : "password",
        password: data.get("password")?.toString(),
        privateKey: data.get("privateKey")?.toString(),
        keyPassphrase: data.get("passphrase")?.toString() || undefined,
        cols: term.cols, rows: term.rows, term: "xterm-256color",
      }, {
        verify(fingerprint, algorithm) {
          const key = "ssh.host." + agent.id + ":" + port;
          const saved = localStorage.getItem(key);
          if (saved === fingerprint) return true;
          const prompt = t(saved ? "ssh.changed" : "ssh.verify");
          if (!window.confirm([prompt, ip + ":" + port, algorithm, fingerprint].join("\n"))) return false;
          localStorage.setItem(key, fingerprint);
          return true;
        },
        output: bytes => term.write(bytes),
        ready() {
          if (signal.aborted) return;
          setPhase("ready");
          term.focus();
          client.resize(term.cols, term.rows).catch(() => client.close("network"));
        },
        closed(reason) {
          if (signal.aborted) return;
          setPhase("closed");
          setError(reason ? "ssh." + reason : "");
        },
      });
      for (const field of ["password", "privateKey", "passphrase"]) data.delete(field);
      session.current = client;
      term.onData(value => client.input(value));
      term.onResize(({ cols, rows }) => client.resize(cols, rows).catch(() => client.close("network")));
    } catch {
      if (signal.aborted) return;
      controller.abort();
      setPhase("login");
      setError("ssh.network");
    }
  }

  function disconnect() {
    if (session.current) session.current.close();
    else {
      attempt.current?.abort();
      setPhase("login");
    }
  }

  function retry() {
    attempt.current?.abort();
    session.current = undefined;
    setError("");
    setPhase("login");
    setExpanded(false);
  }

  if (user?.role !== "admin") return <p>{t("ssh.denied")}</p>;
  if (!agent) return error ? <p>{t(error)}</p> : <LoadingSpinner />;
  return (
    <section ref={panel} className={cn(
      phase === "login" ? "space-y-4" : "ssh-session",
      expanded && phase !== "login" && "fixed inset-x-0 top-0 z-50 bg-background p-3",
    )}>
      <header className="flex items-center gap-2">
        <Button variant="secondary" size="icon" aria-label={t("common.backToList")} onClick={() => navigate("/agents")}>
          <ArrowLeft />
        </Button>
        <h1 className="flex min-w-0 flex-1 items-center gap-2 text-lg font-semibold">
          <SquareTerminal className="hidden shrink-0 text-primary sm:block" />
          <span className="truncate">{agent.name}</span>
        </h1>
        {active && <Button variant="secondary" onClick={disconnect}><Unplug />{t("ssh.disconnect")}</Button>}
        {phase === "closed" && <Button onClick={retry}>{t("ssh.retry")}</Button>}
        {phase !== "login" && (
          <Button size="icon" variant="secondary" aria-label={t(expanded ? "ssh.shrink" : "ssh.expand")} aria-pressed={expanded} onClick={() => setExpanded(!expanded)}>
            {expanded ? <Minimize /> : <Maximize />}
          </Button>
        )}
      </header>
      {error && <p className="text-sm text-rose-500" role="alert">{t(error)}</p>}
      {!ip ? <p>{t("ssh.address")}</p> : phase === "login" && (
        <Card className="mx-auto max-w-lg gap-5 p-6">
          <div>
            <h2 className="text-xl font-semibold">{t("ssh.title")}</h2>
            <p className="mt-2 text-sm break-all text-primary">{ip}</p>
          </div>
          <form autoComplete="off" className="grid gap-5 text-sm" onSubmit={connect}>
            <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-3">
              <label className="grid gap-2">{t("ssh.user")}<Input name="username" required maxLength={128} pattern=".*\S.*" /></label>
              <label className="grid gap-2">{t("ssh.port")}<Input name="port" type="number" min={1} max={65535} defaultValue={22} required /></label>
            </div>
            <div className="grid grid-cols-2 rounded-xl bg-muted p-1">
              {[false, true].map(mode => <Button key={String(mode)} type="button" size="sm" variant={keyLogin === mode ? "outline" : "ghost"}
                aria-pressed={keyLogin === mode} onClick={() => setKeyLogin(mode)}>{t(mode ? "ssh.publickey" : "ssh.password")}</Button>)}
            </div>
            {keyLogin ? (
              <>
                <label className="grid gap-2">{t("ssh.publickey")}<Textarea name="privateKey" rows={5} required spellCheck={false} /></label>
                <label className="grid gap-2">{t("ssh.passphrase")}<Input type="password" name="passphrase" autoComplete="off" /></label>
              </>
            ) : <label className="grid gap-2">{t("ssh.password")}<Input type="password" autoComplete="off" name="password" required /></label>}
            <Button type="submit"><PlugZap />{t("ssh.connect")}</Button>
          </form>
        </Card>
      )}
      {phase === "connecting" && <div className="text-sm text-primary">{t("ssh.connecting")}</div>}
      {phase === "closed" && !error && <div className="text-sm">{t("ssh.closed")}</div>}
      {/* Reserve at least five rows, the minimum size accepted by the SSH session. */}
      <div hidden={phase === "login"} className="min-h-36 flex-1 overflow-hidden rounded-xl border border-slate-700 bg-[#050c13] p-2">
        {/* FitAddon measures its parent, so keep the measured box free of padding and borders. */}
        <div ref={host} className="h-full w-full" />
      </div>
    </section>
  );
}
