import SearchPicker from "./SearchPicker";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { LocateFixed, Maximize, Minimize, Minus, Pause, Play, Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { centralNode, globeScene, type GlobeNode } from "../lib/globe";
import { locationOf, locationText } from "../lib/location";
import CountryFlag from "./CountryFlag";
import type { Agent } from "../types";

interface ServerGlobeProps { agents: Agent[] }

function ServerGlobe({ agents }: ServerGlobeProps) {
  const { t, i18n } = useTranslation();
  const nodes = useMemo(() => agents.flatMap(agent => {
    const geo = locationOf(agent);
    if (!geo || !Number.isFinite(geo.latitude) || !Number.isFinite(geo.longitude)) return [];
    return [{ ...geo, id: agent.id, name: agent.name, online: ["active", "online"].includes(agent.status) }];
  }), [agents]);
  const choices = useMemo(() => nodes.map(node => ({
    value: String(node.id),
    label: node.name,
    prefix: <CountryFlag code={node.country} />,
    description: locationText(node, i18n.language),
  })), [nodes, i18n.language]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [focus, setFocus] = useState<number>();
  const hub = useMemo(() => nodes.find(node => node.id === focus) ?? centralNode(nodes), [focus, nodes]);
  const draw = useMemo(() => globeScene(nodes, hub), [nodes, hub]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const camera = useRef({ lat: hub?.latitude ?? 26, lng: hub?.longitude ?? 90 });
  const elapsed = useRef(0);
  const redraw = useRef<() => void>();
  const [zoom, setZoom] = useState(1);
  const [expanded, setExpanded] = useState(false);
  const [rotating, setRotating] = useState(() => !matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [hover, setHover] = useState<GlobeNode>();
  const drag = useRef<{ x: number; y: number; moved: boolean }>();
  const hits = useRef<ReturnType<typeof draw>>([]);

  function select(node: GlobeNode) {
    setRotating(false);
    setFocus(node.id);
    camera.current = { lat: node.latitude, lng: node.longitude };
    setHover(node);
  }

  useEffect(() => {
    const preference = matchMedia("(prefers-reduced-motion: reduce)");
    const stop = () => {
      if (preference.matches) setRotating(false);
    };
    preference.addEventListener("change", stop);
    return () => preference.removeEventListener("change", stop);
  }, []);

  useEffect(() => {
    if (!expanded || pickerOpen) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) setExpanded(false);
    };
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [expanded, pickerOpen]);

  useEffect(() => {
    const element = canvas.current;
    const ctx = element?.getContext("2d");
    if (!element || !ctx) return;
    let frame = 0;
    let last = 0;
    let visible = false;
    let width = 0;
    let height = 0;
    let scale = 1;
    const running = rotating && !hover && !pickerOpen;
    const allowed = () => visible && !document.hidden && !document.body.hasAttribute("data-scroll-locked");
    const schedule = () => {
      if (allowed() && !frame) frame = requestAnimationFrame(animate);
    };
    const animate = (time: number) => {
      frame = 0;
      if (!allowed() || !width || !height) return;
      if (running) {
        schedule();
        const interval = width < 600 ? 40 : 1000 / 30;
        if (!drag.current && time - last < interval - 1) return;
        const delta = last ? Math.min(time - last, 70) : 0;
        elapsed.current += delta;
        if (!drag.current) camera.current.lng += delta * .004;
      }
      last = time;
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.translate(width / 2, height / 2);
      hits.current = draw(ctx, Math.min(width, height) * (width < 460 ? .37 : .414) * zoom, camera.current.lat, camera.current.lng, elapsed.current);
    };
    redraw.current = schedule;
    const resize = new ResizeObserver(([entry]) => {
      ({ width, height } = entry.contentRect);
      if (!width || !height) return;
      // Bound the backing store on high-DPI phones and full-screen displays.
      scale = Math.min(devicePixelRatio, width < 600 ? 1.5 : 2, Math.sqrt(2500000 / (width * height)));
      const pixelsX = Math.round(width * scale);
      const pixelsY = Math.round(height * scale);
      if (element.width !== pixelsX) element.width = pixelsX;
      if (element.height !== pixelsY) element.height = pixelsY;
      schedule();
    });
    resize.observe(element);
    const syncVisibility = () => {
      if (allowed()) schedule();
      else {
        cancelAnimationFrame(frame);
        frame = 0;
        last = 0;
      }
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      syncVisibility();
    });
    observer.observe(element);
    const modal = new MutationObserver(syncVisibility);
    modal.observe(document.body, { attributeFilter: ["data-scroll-locked"] });
    document.addEventListener("visibilitychange", syncVisibility);
    return () => {
      document.removeEventListener("visibilitychange", syncVisibility);
      modal.disconnect();
      observer.disconnect();
      resize.disconnect();
      cancelAnimationFrame(frame);
      redraw.current = undefined;
    };
  }, [draw, zoom, rotating, hover, pickerOpen]);

  function nearest(event: React.PointerEvent<HTMLCanvasElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - rect.left - rect.width / 2;
    const y = event.clientY - rect.top - rect.height / 2;
    return hits.current.find(point => Math.hypot(point.x - x, point.y - y) < 14)?.node;
  }

  return (
    <section className={expanded ? "planet fixed inset-0 z-50" : "planet relative min-h-[360px] overflow-hidden rounded-2xl lg:row-span-2"}>
      <canvas ref={canvas} className={`absolute inset-0 size-full cursor-grab active:cursor-grabbing ${expanded ? "touch-none" : "touch-pan-y"}`}
        aria-label={t("geo.title")}
        onPointerDown={event => {
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { x: event.clientX, y: event.clientY, moved: false };
        }}
        onPointerMove={event => {
          const prev = drag.current;
          if (!prev) { setHover(nearest(event)); return; }
          const dx = event.clientX - prev.x;
          const dy = event.clientY - prev.y;
          if (!prev.moved && Math.hypot(dx, dy) < 3) return;
          setHover(undefined);
          camera.current.lng -= dx * .38 / zoom;
          camera.current.lat = Math.max(-89, Math.min(89, camera.current.lat + dy * .38 / zoom));
          redraw.current?.();
          drag.current = { x: event.clientX, y: event.clientY, moved: true };
        }}
        onPointerLeave={() => setHover(undefined)}
        onPointerCancel={() => { drag.current = undefined; }}
        onPointerUp={event => {
          const node = nearest(event);
          if (!drag.current?.moved && node) select(node);
          drag.current = undefined;
        }}
      />
      <div className="pointer-events-none absolute left-5 top-4">
        <h2 className="hidden font-semibold sm:block">{t("geo.title")}</h2>
        <p className="mt-1 text-xs text-slate-300">
          {t("geo.nodes", { count: nodes.length })} · {t("geo.countries", { count: new Set(nodes.map(n => n.country)).size })}
        </p>
      </div>
      <div className="absolute right-3 top-3 flex gap-1">
        <button type="button" title={t(rotating ? "geo.stop" : "geo.rotate")} onClick={() => { setRotating(!rotating); setHover(undefined); }}>
          {rotating ? <Pause /> : <Play />}
        </button>
        <button type="button" title={t(expanded ? "geo.collapse" : "geo.expand")} onClick={() => setExpanded(!expanded)}>
          {expanded ? <Minimize /> : <Maximize />}
        </button>
      </div>
      <div className="absolute bottom-4 right-3 flex gap-1">
        <button type="button" title={t("geo.zoomOut")} disabled={zoom <= .6} onClick={() => setZoom(Math.max(.6, zoom - .2))}><Minus /></button>
        <button type="button" title={t("geo.zoomIn")} disabled={zoom >= 3} onClick={() => setZoom(Math.min(3, zoom + .2))}><Plus /></button>
      </div>
      {!!nodes.length && (
        <div className="absolute bottom-4 left-4 max-w-[55%]">
          <SearchPicker label={t("geo.focus")} value={focus ? String(focus) : ""} options={choices}
            className="h-9 max-w-48 border-white/15 bg-slate-900/90 text-xs text-slate-100"
            icon={<LocateFixed className="shrink-0 text-teal-200" />} onOpenChange={setPickerOpen}
            onChange={id => {
              const node = nodes.find(item => item.id === Number(id));
              if (node) select(node);
            }} />
        </div>
      )}
      {hover && (
        <div className="pointer-events-none absolute bottom-16 left-1/2 max-w-[85%] -translate-x-1/2 rounded-xl border border-white/20 bg-slate-950/90 px-4 py-2 text-center text-sm">
          <div className="truncate font-semibold"><CountryFlag code={hover.country} /> {hover.name}</div>
          <div className="truncate text-xs text-slate-300">{locationText(hover, i18n.language)}</div>
        </div>
      )}
    </section>
  );
}

export default memo(ServerGlobe);
