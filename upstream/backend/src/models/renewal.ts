import { z } from "zod";
import { currencies, type Renewal, type ReminderRule } from "../../../shared/renewal";

export const dueDate = z.string().regex(/^[1-9]\d{3}-\d{2}-\d{2}$/).refine(date =>
  Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date
);

export const reminderSchema: z.ZodType<ReminderRule> = z.object({
  enabled: z.boolean(),
  language: z.enum(["zh", "en"]),
  days: z.array(z.number().int().min(0).max(365)).min(1).max(30)
    .refine(days => new Set(days).size === days.length),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5][05]$/),
  overdue: z.boolean(),
  includeAuto: z.boolean(),
}).strict();

export const renewalSchema: z.ZodType<Renewal> = z.object({
  due: dueDate.nullable(),
  provider: z.string().trim().max(80).regex(/^[^\r\n]*$/),
  amount: z.number().finite().min(0).max(999999999).multipleOf(0.01).nullable(),
  currency: z.enum(currencies),
  months: z.number().int().min(1).max(120).nullable(),
  auto: z.boolean(),
}).strict();
