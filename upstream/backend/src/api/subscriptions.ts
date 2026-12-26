import { Hono, type Context } from "hono";
import { z } from "zod";
import { billingClock } from "../../../shared/renewal";
import type { AppEnv } from "../models/db";
import { subscriptionSchema, price } from "../models/subscription";
import { ownsChannels } from "../repositories/alertRules";
import * as repo from "../repositories/subscriptions";

export const subscriptions = new Hono<AppEnv>();
const revision = z.number().int().positive().safe();

function validId(value: string) {
  return /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value));
}

subscriptions.get("/", async c => {
  c.header("Cache-Control", "no-store");
  return c.json(await repo.listSubscriptions(c.get("jwtPayload").id));
});

subscriptions.post("/", c => save(c));
subscriptions.put("/:id", c => save(c, c.req.param("id")));

async function save(c: Context<AppEnv>, id?: string) {
  const owner = c.get("jwtPayload").id;
  const body = await c.req.json().catch(() => null);
  const result = subscriptionSchema.safeParse(body);
  if (!result.success) return c.json({ success: false }, 400);
  const input = result.data;
  const rule = input.details.notification;
  if (rule?.enabled && !await ownsChannels(owner, rule.channels)) return c.json({ success: false }, 400);
  if (id === undefined) {
    await repo.createSubscription(owner, input);
    return c.json({ success: true }, 201);
  }
  if (!validId(id) || !revision.safeParse(body.revision).success) {
    return c.json({ success: false }, 400);
  }
  const success = await repo.editSubscription(owner, Number(id), body.revision, input);
  return c.json({ success }, success ? 200 : 409);
}

subscriptions.post("/:id/renew", async c => {
  if (!validId(c.req.param("id"))) return c.json({ success: false }, 400);
  const result = z.object({ revision, amount: price.nullable() }).safeParse(await c.req.json().catch(() => null));
  if (!result.success) return c.json({ success: false }, 400);
  const success = await repo.renewSubscription(c.get("jwtPayload").id, Number(c.req.param("id")),
    result.data.revision, billingClock().today, result.data.amount);
  return c.json({ success }, success ? 200 : 409);
});

subscriptions.delete("/:id", async c => {
  if (!validId(c.req.param("id"))) return c.json({ success: false }, 400);
  const success = await repo.removeSubscription(c.get("jwtPayload").id, Number(c.req.param("id")));
  return c.json({ success }, success ? 200 : 404);
});

subscriptions.delete("/:id/payments/:payment", async c => {
  if (!validId(c.req.param("id")) || !validId(c.req.param("payment"))) return c.json({ success: false }, 400);
  const success = await repo.removePayment(c.get("jwtPayload").id,
    Number(c.req.param("id")), Number(c.req.param("payment")));
  return c.json({ success }, success ? 200 : 404);
});
