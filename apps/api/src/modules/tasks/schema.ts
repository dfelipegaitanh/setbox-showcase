import { z } from "zod";
import {
  idParamSchema,
  myDayDateSchema,
  orderedIdsSchema,
} from "../../lib/validation.js";

export const taskStatusSchema = z.enum(["todo", "in_progress", "done"]);
export type TaskStatus = z.infer<typeof taskStatusSchema>;

export const taskPrioritySchema = z.enum(["low", "normal", "high"]);
export type TaskPriority = z.infer<typeof taskPrioritySchema>;

const booleanQuerySchema = z
  .enum(["true", "false"])
  .transform((value) => value === "true");

const isoDateTimeSchema = z
  .string()
  .datetime({ offset: true, message: "dueAt must be a valid ISO-8601 timestamp." })
  .transform((value) => new Date(value));

export const tagIdsSchema = z
  .array(idParamSchema)
  .max(100, "Cannot attach more than 100 tags at once.")
  .transform((ids) => [...new Set(ids)]);

export const taskListFilterSchema = z.union([
  z.literal("unlisted"),
  idParamSchema,
]);

export const taskQuerySchema = z.object({
  listId: taskListFilterSchema.optional(),
  status: taskStatusSchema.optional(),
  priority: taskPrioritySchema.optional(),
  tagId: idParamSchema.optional(),
  myDayDate: myDayDateSchema.optional(),
  includeGrocery: booleanQuerySchema.optional(),
  q: z.string().trim().min(1).max(200).optional(),
});

export type TaskQueryInput = z.infer<typeof taskQuerySchema>;

export const createTaskSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Task title is required.")
    .max(300, "Task title must be 300 characters or fewer."),
  notes: z.string().max(10000).nullable().optional(),
  listId: idParamSchema.nullable().optional(),
  assigneeUserId: idParamSchema.nullable().optional(),
  status: taskStatusSchema.default("todo"),
  priority: taskPrioritySchema.default("normal"),
  dueAt: isoDateTimeSchema.nullable().optional(),
  myDayDate: myDayDateSchema.nullable().optional(),
  recurrenceRule: z.string().trim().min(1).max(500).nullable().optional(),
  groceryAisle: z.string().trim().min(1).max(100).nullable().optional(),
  tagIds: tagIdsSchema.optional(),
});

export type CreateTaskInput = z.infer<typeof createTaskSchema>;

export const updateTaskSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, "Task title is required.")
      .max(300, "Task title must be 300 characters or fewer.")
      .optional(),
    notes: z.string().max(10000).nullable().optional(),
    listId: idParamSchema.nullable().optional(),
    assigneeUserId: idParamSchema.nullable().optional(),
    status: taskStatusSchema.optional(),
    priority: taskPrioritySchema.optional(),
    dueAt: isoDateTimeSchema.nullable().optional(),
    myDayDate: myDayDateSchema.nullable().optional(),
    recurrenceRule: z.string().trim().min(1).max(500).nullable().optional(),
    groceryAisle: z.string().trim().min(1).max(100).nullable().optional(),
    position: z.number().int().min(0).max(100000).optional(),
    tagIds: tagIdsSchema.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one field must be provided for update.",
  });

export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;

export const toggleTaskSchema = z.object({
  completed: z.boolean().optional(),
});

export type ToggleTaskInput = z.infer<typeof toggleTaskSchema>;

export const reorderTasksSchema = z.object({
  orderedIds: orderedIdsSchema,
  listId: idParamSchema.nullable().optional(),
  status: taskStatusSchema.optional(),
});

export type ReorderTasksInput = z.infer<typeof reorderTasksSchema>;

export const replaceTaskTagsSchema = z.object({
  tagIds: tagIdsSchema,
});

export interface TaskSubtaskDto {
  id: string;
  taskId: string;
  title: string;
  completed: boolean;
  position: number;
  createdAt: string;
}

export interface TaskTagDto {
  id: string;
  name: string;
  color: string;
}

export interface TaskDto {
  id: string;
  workspaceId: string;
  userId: string;
  assigneeUserId: string | null;
  listId: string | null;
  title: string;
  notes: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  dueAt: string | null;
  myDayDate: string | null;
  recurrenceRule: string | null;
  groceryAisle: string | null;
  position: number;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  subtasks: TaskSubtaskDto[];
  tags: TaskTagDto[];
}
