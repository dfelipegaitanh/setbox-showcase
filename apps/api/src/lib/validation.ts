import { z } from "zod";

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const MY_DAY_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidCalendarDate(value: string): boolean {
  if (!MY_DAY_DATE_RE.test(value)) {
    return false;
  }
  const parts = value.split("-");
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    return false;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export const idParamSchema = z.string().trim().min(1).max(128);

export const hexColorSchema = z
  .string()
  .trim()
  .regex(HEX_COLOR_RE, "Color must be a #RRGGBB hex string.");

export const myDayDateSchema = z
  .string()
  .trim()
  .refine(isValidCalendarDate, "Date must be a valid YYYY-MM-DD calendar date.");

export const orderedIdsSchema = z
  .array(idParamSchema)
  .min(1, "At least one ID is required.")
  .max(500, "Cannot reorder more than 500 items at once.")
  .refine((ids) => new Set(ids).size === ids.length, {
    message: "Duplicate IDs are not allowed.",
  });
