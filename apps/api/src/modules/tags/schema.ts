import { z } from "zod";
import { hexColorSchema } from "../../lib/validation.js";

export const createTagSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Tag name is required.")
    .max(60, "Tag name must be 60 characters or fewer."),
  color: hexColorSchema.default("#94a3b8"),
});

export type CreateTagInput = z.infer<typeof createTagSchema>;

export const updateTagSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Tag name is required.")
      .max(60, "Tag name must be 60 characters or fewer.")
      .optional(),
    color: hexColorSchema.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one field must be provided for update.",
  });

export type UpdateTagInput = z.infer<typeof updateTagSchema>;

export interface TagDto {
  id: string;
  workspaceId: string;
  userId: string;
  name: string;
  color: string;
  createdAt: string;
}
