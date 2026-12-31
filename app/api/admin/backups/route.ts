import { evidenceIssue, summarizeBackups } from "@/lib/backup-health";
import { NextRequest, NextResponse } from "next/server";
import { requireAdminOrOwner } from "@/lib/admin-guard";
import { safeDbErrorMessage } from "@/lib/server/api-helpers";

export const dynamic = "force-dynamic";

type BackupRunRow = {
  id: string;
  kind: "db" | "storage" | "restore_test";
  status: "success" | "failed";
  started_at: string | null;
  finished_at: string;
  size_bytes: number | null;
  detail: string | null;
};

export async function GET(req: NextRequest) {
  try {
    const { actor, sbAdmin } = await requireAdminOrOwner(req);
    if (actor.role !== "owner") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const { data, error } = await sbAdmin
      .from("backup_runs")
      .select("id, kind, status, started_at, finished_at, size_bytes, detail")
      .order("finished_at", { ascending: false })
      .limit(200)
      .returns<BackupRunRow[]>();

    if (error) return NextResponse.json({ error: safeDbErrorMessage(error, "admin-backups.GET") }, { status: 500 });

    const rows = data ?? [];
    const summary = summarizeBackups(rows);
    const runs = rows.map(row => ({...row, issue:evidenceIssue(row)}));
    return NextResponse.json({ runs, summary }, {headers:{"Cache-Control":"private, no-store"}});
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const status = msg === "Unauthorized" ? 401 : msg === "Forbidden" ? 403 : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}
