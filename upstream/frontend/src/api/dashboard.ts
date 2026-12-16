import api from "./client";
import { Monitor, Agent } from "../types";

export interface HourlySeries {
  hours: (number | null)[];
  rate: number | null;
}

export const getDashboardData = async (hourly = false): Promise<{
  monitors: Monitor[];
  agents: Agent[];
  history?: {
    start: number;
    sites: Record<number, HourlySeries>;
    hosts: Record<number, HourlySeries>;
  };
}> => {
  const response = await api.get("/api/dashboard", { params: hourly ? { history: "hourly" } : {} });
  return response.data;
};
