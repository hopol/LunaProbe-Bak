import { landBands } from "./earth";
import type { AgentLocation } from "../types/agents";

const rad = Math.PI / 180;
type Vector = [number, number, number];

export interface GlobeNode extends AgentLocation {
  id: number;
  name: string;
  online: boolean;
}

function vector(lat: number, lng: number): Vector {
  const cos = Math.cos(lat * rad);
  return [cos * Math.sin(lng * rad), Math.sin(lat * rad), cos * Math.cos(lng * rad)];
}

const land: Vector[] = [];
for (const [lat, count, ...runs] of landBands) {
  for (let i = 0; i < runs.length; i += 2) {
    for (let x = runs[i]; x < runs[i + 1]; x++) {
      land.push(vector(lat, x / count * 360 - 180));
    }
  }
}

// 球面大圆路径。局部坐标系也适用于日期变更线两侧和对跖点。
function route(from: GlobeNode, to: GlobeNode) {
  const a = vector(from.latitude, from.longitude);
  const b = vector(to.latitude, to.longitude);
  const dot = Math.min(1, Math.max(-1, a[0]*b[0] + a[1]*b[1] + a[2]*b[2]));
  const angle = Math.acos(dot);
  if (angle < 0.001) return [];
  const tangent = b.map((value, i) => value - dot * a[i]);
  const length = Math.hypot(...tangent);
  const direction = length > 1e-6 ? tangent.map(value => value / length)
    : vector(0, from.longitude + 90);
  return Array.from({ length: 81 }, (_, i) => {
    const t = i / 80;
    const height = 1 + Math.sin(Math.PI * t) * Math.min(0.29, angle * 0.23);
    return a.map((v, k) => height * (v * Math.cos(angle*t) + direction[k] * Math.sin(angle*t))) as Vector;
  });
}

const grid: Vector[][] = [];
for (let lat = -60; lat <= 60; lat += 20) {
  grid.push(Array.from({ length: 121 }, (_, i) => vector(lat, i * 3)));
}
for (let lng = 0; lng < 360; lng += 20) {
  grid.push(Array.from({ length: 61 }, (_, i) => vector(i * 3 - 90, lng)));
}

// 以球面平均方向选取中心，跨越国际日期变更线的节点也能正确聚合。
export function centralNode(nodes: GlobeNode[]) {
  const center = [0, 0, 0];
  const points = nodes.map(node => vector(node.latitude, node.longitude));
  for (const point of points) point.forEach((value, i) => { center[i] += value; });
  let best = -Infinity;
  let hub: GlobeNode | undefined;
  const anyOnline = nodes.some(node => node.online);
  nodes.forEach((node, i) => {
    if (anyOnline && !node.online) return;
    const score = points[i].reduce((sum, value, k) => sum + value * center[k], 0);
    if (score > best) { hub = node; best = score; }
  });
  return hub;
}

export function globeScene(nodes: GlobeNode[], hub?: GlobeNode) {
  const markers = nodes.map(node => ({ node, point: vector(node.latitude, node.longitude) }));
  const countries = new Map<string, GlobeNode>();
  for (const node of nodes) {
    if (!countries.has(node.country) || node.online) countries.set(node.country, node);
  }
  const paths = hub ? Array.from(countries.values())
    .filter(node => node.country !== hub.country)
    .map(node => route(hub, node)).filter(path => path.length > 0) : [];

  return (ctx: CanvasRenderingContext2D, radius: number, lat: number, lng: number, time: number) => {
    const s = Math.sin(lng * rad);
    const c = Math.cos(lng * rad);
    const u = Math.sin(lat * rad);
    const v = Math.cos(lat * rad);
    const project = ([x, y, z]: Vector): Vector => {
      const depth = x*s + z*c;
      return [(x*c - z*s) * radius, (depth*u - y*v) * radius, y*u + depth*v];
    };

    // A translucent limb keeps the silhouette visible without filling the ocean.
    const atmosphere = ctx.createRadialGradient(0, 0, radius * .72, 0, 0, radius * 1.1);
    atmosphere.addColorStop(0, "#178ade00");
    atmosphere.addColorStop(.62, "#199feb10");
    atmosphere.addColorStop(.73, "#60dbff32");
    atmosphere.addColorStop(.77, "#209deb18");
    atmosphere.addColorStop(1, "#209deb00");
    ctx.beginPath();
    ctx.arc(0, 0, radius * 1.1, 0, Math.PI * 2);
    ctx.fillStyle = atmosphere;
    ctx.fill();

    ctx.save();
    ctx.lineCap = "round";
    ctx.setLineDash([.5, 3.5]);
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.strokeStyle = "#8aeaffaa";
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.setLineDash([1, 5]);
    ctx.strokeStyle = "#72cef538";
    ctx.lineWidth = .8;
    ctx.beginPath();
    for (const line of grid) {
      let start = true;
      for (const point of line) {
        const [x, y, z] = project(point);
        if (z <= .06) { start = true; continue; }
        if (start) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
        start = false;
      }
    }
    ctx.stroke();

    const tint = ctx.createLinearGradient(-radius * .4, -radius, radius * .4, radius);
    tint.addColorStop(0, "#a1ffed");
    tint.addColorStop(.48, "#4ac9ff");
    tint.addColorStop(1, "#7991ff");
    const size = Math.min(2.6, Math.max(.67, radius * .0055));
    // Batch dots by brightness. Only a sparse, dim layer shows through from behind.
    const distant = new Path2D();
    const surface = new Path2D();
    const highlights = new Path2D();
    for (let i = 0; i < land.length; i++) {
      // Avoid allocating a projected tuple per particle on every frame.
      const [px, py, pz] = land[i];
      const rotated = px * s + pz * c;
      const depth = py * u + rotated * v;
      if (depth < 0 && i % 3 !== 0) continue;
      const x = (px * c - pz * s) * radius;
      const y = (rotated * u - py * v) * radius;
      const bright = i % 7 === 0;
      const path = depth < 0 ? distant : bright ? highlights : surface;
      const r = size * (.38 + .62 * Math.sqrt(Math.abs(depth))) * (bright ? 1.2 : 1);
      if (r < 1) {
        const side = r * 1.77;
        path.rect(x - side / 2, y - side / 2, side, side);
      } else {
        path.moveTo(x + r, y);
        path.arc(x, y, r, 0, Math.PI * 2);
      }
    }
    ctx.fillStyle = "#78b6ff3b";
    ctx.fill(distant);
    ctx.fillStyle = tint;
    ctx.globalAlpha = .73;
    ctx.fill(surface);
    ctx.globalAlpha = 1;
    ctx.fill(highlights);

    ctx.setLineDash([3, 5]);
    for (const [index, path] of paths.entries()) {
      const progress = (time / 3600 + index * .39 + .2) % 1;
      let start = true;
      ctx.beginPath();
      for (const point of path) {
        const [x, y, z] = project(point);
        if (z < 0 && x*x + y*y < radius*radius) { start = true; continue; }
        if (start) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
        start = false;
      }
      // Separate the dashed route from the brighter land particles.
      ctx.strokeStyle = "#061422aa";
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.strokeStyle = "#81ffe9de";
      ctx.lineWidth = 1.15;
      ctx.stroke();

      // Interpolate along the arc so lights move smoothly even when zoomed in.
      const position = progress * (path.length - 1);
      const i = Math.floor(position);
      const a = project(path[i]);
      const b = project(path[i + 1]);
      const [x, y, z] = a.map((value, axis) => value + (b[axis] - value) * (position - i));
      if (z < 0 && x*x + y*y < radius*radius) continue;
      const glow = ctx.createRadialGradient(x, y, 0, x, y, 5);
      glow.addColorStop(0, "#f4fffe");
      glow.addColorStop(.24, "#83ffed");
      glow.addColorStop(.45, "#5dffeb55");
      glow.addColorStop(1, "#20ffef00");
      ctx.fillStyle = glow;
      ctx.fillRect(x - 5, y - 5, 10, 10);
    }
    ctx.restore();
    const visible = [];
    for (const { node, point } of markers) {
      const [x, y, z] = project(point);
      if (z < 0) continue;
      visible.push({ node, x, y });
      const pulse = (time / 1900 + node.id * .27) % 1;
      const color = node.online ? "#67ffe4" : "#ff7386";
      ctx.beginPath();
      ctx.arc(x, y, 5 + pulse * 9, 0, Math.PI * 2);
      ctx.strokeStyle = color;
      ctx.globalAlpha = .78 * (1 - pulse);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.arc(x, y, node === hub ? 4.2 : 3, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = 12;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();
    }
    return visible;
  };
}
