import { and, asc, desc, eq, lt, sql } from "drizzle-orm";
import { db } from "../config";
import { subscriptions as items, subscriptionPayments as payments, notificationChannels } from "../db/schema";
import { subscriptionRules } from "../models/notification";
import { getGlobalSettings } from "./notification";
import { billingClock } from "../../../shared/renewal";
import { nextSubscriptionDue, type SubscriptionInput } from "../../../shared/subscriptions";

type Row = typeof items.$inferSelect;
const owned = (owner: number, id: number) => and(eq(items.created_by, owner), eq(items.id, id));

export async function listSubscriptions(owner: number) {
  const [subscriptions, history, channels, settings] = await Promise.all([
    db.select().from(items).where(eq(items.created_by, owner)).orderBy(asc(items.due), asc(items.id)),
    db.select({
      id: payments.id, subscriptionId: payments.subscriptionId, date: payments.date, due: payments.due,
      amount: payments.amount, currency: payments.currency, automatic: payments.automatic,
    }).from(payments).innerJoin(items, eq(payments.subscriptionId, items.id))
      .where(eq(items.created_by, owner)).orderBy(desc(payments.date), desc(payments.id)),
    db.select({
      id: notificationChannels.id, name: notificationChannels.name,
      type: notificationChannels.type, enabled: sql<boolean>`${notificationChannels.enabled}`.mapWith(Boolean),
    }).from(notificationChannels).where(eq(notificationChannels.created_by, owner)),
    getGlobalSettings(owner),
  ]);
  return { subscriptions, history, channels, defaults: subscriptionRules(settings.subscriptionSettings) };
}

export async function createSubscription(owner: number, input: SubscriptionInput) {
  const now = new Date().toISOString();
  const insert = db.insert(items).values({
    ...input, created_by: owner, anchor: Number(input.due.slice(-2)), created_at: now, updated_at: now,
  }).returning({ id: items.id });
  const { start, amount, currency } = input.details;
  if (amount !== null && start && start <= billingClock().today) {
    // 在同一 D1 事务内关联首笔付款，不通过名称查找新记录。
    await db.batch([insert, db.insert(payments).values({
      subscriptionId: sql`last_insert_rowid()`, date: start, due: input.due, amount, currency,
      automatic: false, created_at: now, updated_at: now,
    })]);
  } else {
    await insert;
  }
}

export async function editSubscription(owner: number, id: number, revision: number, input: SubscriptionInput) {
  const [updated] = await db.update(items).set({
    ...input, revision: revision + 1, updated_at: new Date().toISOString(),
    anchor: sql`CASE WHEN due = ${input.due} THEN anchor ELSE ${Number(input.due.slice(-2))} END`,
  }).where(and(owned(owner, id), eq(items.revision, revision))).returning({ id: items.id });
  return !!updated;
}

export async function removeSubscription(owner: number, id: number) {
  const [deleted] = await db.delete(items).where(owned(owner, id)).returning({ id: items.id });
  return !!deleted;
}

export async function removePayment(owner: number, id: number, payment: number) {
  const [deleted] = await db.delete(payments).where(and(
    eq(payments.id, payment), eq(payments.subscriptionId, id),
    sql`EXISTS (SELECT 1 FROM subscriptions WHERE id = ${id} AND created_by = ${owner})`,
  )).returning({ id: payments.id });
  return !!deleted;
}

async function advance(row: Row, today: string, amount: number | null, automatic: boolean) {
  const due = nextSubscriptionDue(row, today, automatic);
  if (due <= row.due || due > "9000-12-31") return false;
  const now = new Date().toISOString();
  const reset = row.details.mode === "reset" && !automatic;
  const update = db.update(items).set({
    due, anchor: reset ? Number(today.slice(-2)) : row.anchor,
    revision: row.revision + 1, updated_at: now,
  }).where(and(owned(row.created_by, row.id), eq(items.revision, row.revision), eq(items.enabled, true)))
    .returning({ id: items.id });
  if (amount === null) return (await update).length === 1;

  // 仅在这次乐观锁更新成功时记账，防止定时任务与手工续订重复入账。
  const [updated] = await db.batch([update, db.insert(payments).select(sql`
    SELECT NULL, ${row.id}, ${today}, ${due}, ${amount}, ${row.details.currency}, ${Number(automatic)}, ${now}, ${now}
    WHERE changes() = 1
  `)]);
  return updated.length === 1;
}

export async function renewSubscription(owner: number, id: number, revision: number, today: string, amount: number | null) {
  const [row]: Row[] = await db.select().from(items).where(owned(owner, id));
  if (!row || row.revision !== revision || !row.enabled) return false;
  return advance(row, today, amount, false);
}

export async function advanceSubscriptions(today: string) {
  const due: Row[] = await db.select().from(items)
    .where(and(eq(items.auto, true), eq(items.enabled, true), lt(items.due, today)))
    .orderBy(asc(items.due)).limit(12);
  for (const row of due) await advance(row, today, row.details.amount, true);
}
