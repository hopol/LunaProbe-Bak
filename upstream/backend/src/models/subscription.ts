import { z } from "zod";
import { currencies } from "../../../shared/renewal";
import { dueDate, reminderSchema } from "./renewal";

export const subscriptionRulesSchema = z.object({
  enabled: z.boolean(),
  channels: z.array(z.number().int().positive()).max(50).refine(ids => new Set(ids).size === ids.length),
  reminder: reminderSchema,
}).refine(rule => !rule.enabled || (rule.reminder.enabled && rule.channels.length > 0));

export const price = z.number().finite().min(0).max(999999999).multipleOf(0.01);
const label = z.string().trim().max(80).regex(/^[^\r\n]*$/);

export const subscriptionSchema = z.object({
  name: label.refine(value => value.length > 0),
  due: dueDate,
  enabled: z.boolean(),
  auto: z.boolean(),
  details: z.object({
    category: label,
    provider: label,
    notes: z.string().trim().max(1000),
    start: dueDate.nullable(),
    amount: price.nullable(),
    currency: z.enum(currencies),
    mode: z.enum(["cycle", "reset"]),
    period: z.number().int().min(1).max(365),
    unit: z.enum(["day", "month", "year"]),
    lunar: z.boolean(),
    notification: subscriptionRulesSchema.nullable(),
  }),
}).refine(item => !item.details.start || item.details.start <= item.due)
  .refine(item => item.due <= "9000-12-31");
