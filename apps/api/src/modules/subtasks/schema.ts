import { z } from "zod";
import { idParamSchema, orderedIdsSchema } from "../../lib/validation.js";

export const subtaskQuerySchema = z.object({
  taskId: idParamSchema,
});

export const createSubtaskSchema = z.object({
  taskId: idParamSchema,
  title: z
    .string()
    .trim()
    .min(1, "Subtask title is required.")
    .max(300, "Subtask title must be 300 characters or fewer."),
  completed: z.boolean().default(false),
});

export type CreateSubtaskInput = z.infer<typeof createSubtaskSchema>;

export const updateSubtaskSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, "Subtask title is required.")
      .max(300, "Subtask title must be 300 characters or fewer.")
      .optional(),
    completed: z.boolean().optional(),
    position: z.number().int().min(0).max(100000).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one field must be provided for update.",
  });

export type UpdateSubtaskInput = z.infer<typeof updateSubtaskSchema>;

export const toggleSubtaskSchema = z.object({
  completed: z.boolean().optional(),
});

export const reorderSubtasksSchema = z.object({
  taskId: idParamSchema,
  orderedIds: orderedIdsSchema,
});

export type ReorderSubtasksInput = z.infer<typeof reorderSubtasksSchema>;

export interface SubtaskDto {
  id: string;
  workspaceId: string;
  userId: string;
  taskId: string;
  title: string;
  completed: boolean;
  position: number;
  createdAt: string;
}
