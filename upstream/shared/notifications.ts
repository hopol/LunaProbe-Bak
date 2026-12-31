import type { ReminderRule } from "./renewal";
import type { SubscriptionRules } from "./subscriptions";

interface AlertRules {
  enabled: boolean;
  onRecovery: boolean;
  channels: number[];
}

export interface MonitorRules extends AlertRules {
  onDown: boolean;
}

export interface AgentRules extends AlertRules {
  reminder: ReminderRule;
  onOffline: boolean;
  onCpuThreshold: boolean;
  cpuThreshold: number;
  onMemoryThreshold: boolean;
  memoryThreshold: number;
  onDiskThreshold: boolean;
  onTrafficThreshold: boolean;
  diskThreshold: number;
}

export interface GlobalRules {
  subscriptions: SubscriptionRules;
  monitors: MonitorRules;
  agents: AgentRules;
}

export type NotificationOverride =
  | { mode: "inherit" | "off" }
  | { mode: "custom"; rules: MonitorRules | AgentRules };

export interface ItemNotifications {
  mode: NotificationOverride["mode"];
  rules: MonitorRules | AgentRules;
  globalEnabled: boolean;
  channels: { id: number; name: string; type: string; enabled: boolean }[];
}
