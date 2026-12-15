import type { AgentGeography, AgentLocation } from "../types/agents";

export function locationOf(agent: AgentGeography) {
  return agent.geo_override ?? agent.geo_auto;
}

const locales = new Map<string, Intl.DisplayNames>();

export function countryName(code: string, language: string) {
  if (!/^[A-Z]{2}$/.test(code)) return "";
  let names = locales.get(language);
  if (!names) {
    names = new Intl.DisplayNames([language], { type: "region" });
    locales.set(language, names);
  }
  return names.of(code) ?? code;
}

export function locationText(location: AgentLocation | null | undefined, language: string) {
  if (!location) return "";
  return [countryName(location.country, language), location.city].filter(Boolean).join(" · ");
}

export function flag(code: string) {
  if (!/^[A-Z]{2}$/.test(code)) return "";
  return String.fromCodePoint(...Array.from(code, char => char.charCodeAt(0) + 127397));
}
