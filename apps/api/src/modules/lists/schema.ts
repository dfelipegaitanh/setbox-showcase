import { z } from "zod";
import { hexColorSchema, orderedIdsSchema } from "../../lib/validation.js";

export const listKindSchema = z.enum(["tasks", "grocery", "board"]);
export type ListKind = z.infer<typeof listKindSchema>;

export const listQuerySchema = z.object({
  kind: listKindSchema.optional(),
});

export const createListSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "List name is required.")
    .max(100, "List name must be 100 characters or fewer."),
  kind: listKindSchema.default("tasks"),
  color: hexColorSchema.default("#38bdf8"),
});

export type CreateListInput = z.infer<typeof createListSchema>;

export const updateListSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "List name is required.")
      .max(100, "List name must be 100 characters or fewer.")
      .optional(),
    kind: listKindSchema.optional(),
    color: hexColorSchema.optional(),
    position: z.number().int().min(0).max(100000).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one field must be provided for update.",
  });

export type UpdateListInput = z.infer<typeof updateListSchema>;

export const reorderListsSchema = z.object({
  orderedIds: orderedIdsSchema,
});

export type ReorderListsInput = z.infer<typeof reorderListsSchema>;

export interface ListDto {
  id: string;
  workspaceId: string;
  userId: string;
  name: string;
  kind: ListKind;
  color: string;
  position: number;
  createdAt: string;
  updatedAt: string;
}
