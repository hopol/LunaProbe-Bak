import type { Subscription, SubscriptionInput, SubscriptionPayment, SubscriptionRules } from "../../../shared/subscriptions";
import type { ChannelSelectorProps } from "@/types/components";
import api from "./client";

export interface SubscriptionData {
  subscriptions: Subscription[];
  history: SubscriptionPayment[];
  defaults: SubscriptionRules;
  channels: ChannelSelectorProps["channels"];
}

const path = "/api/subscriptions";
export async function getSubscriptions() {
  return (await api.get<SubscriptionData>(path)).data;
}

export function saveSubscription(input: SubscriptionInput, item?: Subscription) {
  return item
    ? api.put(path + "/" + item.id, { ...input, revision: item.revision })
    : api.post(path, input);
}

export function renewSubscription(item: Subscription, amount: number | null) {
  return api.post(path + "/" + item.id + "/renew", { revision: item.revision, amount });
}

export function deleteSubscription(id: number) {
  return api.delete(path + "/" + id);
}

export function deletePayment(id: number, payment: number) {
  return api.delete(path + "/" + id + "/payments/" + payment);
}
