import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import { auth } from "./auth.js";
import { env } from "./env.js";

function createMcpServer(userId: string) {
  const server = new McpServer({
    name: "setbox-mcp",
    version: "0.1.0",
  });

  server.tool(
    "server_status",
    "Verify the authenticated connection to the Setbox MCP server.",
    {},
    async () => ({
      content: [
        {
          type: "text",
          text: JSON.stringify({
            ok: true,
            userId,
            mcpUrl: env.MCP_PUBLIC_URL,
            status: "ready",
          }),
        },
      ],
    }),
  );

  server.tool(
    "echo_task_draft",
    "Preview a structured task draft (placeholder until workspace-scoped CRUD tools are wired).",
    {
      title: z.string().min(1),
      listKind: z.enum(["tasks", "grocery", "board"]).default("tasks"),
    },
    async ({ title, listKind }) => ({
      content: [
        {
          type: "text",
          text: JSON.stringify({
            preview: true,
            userId,
            title,
            listKind,
            note: "Next iteration: persist into the tasks table scoped by workspace_id.",
          }),
        },
      ],
    }),
  );

  return server;
}

export async function handleMcpRequest(request: Request): Promise<Response> {
  // Never expose multi-tenant data without a valid session or OAuth token.
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) {
    return new Response(
      JSON.stringify({
        error: "unauthorized",
        message:
          "Authentication required. Sign in or connect via OAuth 2.0 before calling /mcp.",
      }),
      {
        status: 401,
        headers: {
          "content-type": "application/json",
          "www-authenticate": `Bearer resource="${env.MCP_PUBLIC_URL}"`,
        },
      },
    );
  }

  const server = createMcpServer(session.user.id);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
  });

  await server.connect(transport);
  return transport.handleRequest(request);
}
