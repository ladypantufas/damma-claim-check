// GET /api/report/{id}  The stored report and its SHA-256 (over the canonical JSON of "report").

import { loadReport } from "@/lib/report/store";

export async function GET(_request: Request, ctx: RouteContext<"/api/report/[id]">) {
  const { id } = await ctx.params;
  const stored = await loadReport(id);
  if (!stored) return Response.json({ error: "Report not found." }, { status: 404 });
  return Response.json(stored);
}
