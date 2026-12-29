import { z } from "zod";

export const workspaceSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  kind: z.enum(["personal", "family", "team"]),
  role: z.enum(["owner", "admin", "member"]),
  createdAt: z.string(),
});

export type WorkspaceSummary = z.infer<typeof workspaceSummarySchema>;

export const workspaceHeaderIdSchema = z.string().trim().min(1).max(128);

export const updateWorkspaceSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Workspace name is required.")
    .max(100, "Workspace name must be 100 characters or fewer."),
});

export type UpdateWorkspaceInput = z.infer<typeof updateWorkspaceSchema>;
