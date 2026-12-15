import centers from "../../../shared/countries.json";
import { z } from "zod";

export const manualLocation = z.object({
  country: z.string().regex(/^[A-Z]{2}$/).refine(code => Object.hasOwn(centers, code)),
  city: z.string().trim().max(80),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
}).strict();

export const automaticLocation = manualLocation.extend({ ip: z.string().ip().optional() });
export type AgentLocation = z.infer<typeof automaticLocation>;

// 只信任 Cloudflare 为本次请求提供的位置，不采用客户端 body 里的地址。
export function requestLocation(request: Request & { cf?: unknown }): AgentLocation | null {
  const cf = request.cf as Record<string, unknown> | undefined;
  const country = cf?.country;
  if (!cf || typeof country !== "string" || !Object.hasOwn(centers, country)) return null;
  const [latitude, longitude] = centers[country as keyof typeof centers];
  const hasCoordinates = [cf.latitude, cf.longitude].every(value =>
    (typeof value === "number" || (typeof value === "string" && value.trim() !== "")) && Number.isFinite(Number(value))
  );
  const result = manualLocation.safeParse({
    country,
    city: cf.city || cf.region || "",
    latitude: hasCoordinates ? Number(cf.latitude) : latitude,
    longitude: hasCoordinates ? Number(cf.longitude) : longitude,
  });
  if (!result.success) return null;
  const ip = request.headers.get("CF-Connecting-IP");
  const address = z.string().ip().safeParse(ip);
  return address.success ? { ...result.data, ip: address.data } : result.data;
}
