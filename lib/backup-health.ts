export const backupKinds = ["db","storage","restore_test"] as const;
export type BackupKind = typeof backupKinds[number];
type Run = {
  kind: BackupKind;
  status: "success" | "failed";
  finished_at: string;
  size_bytes: number | null;
  detail: string | null;
};

const freshnessHours = {db:30, storage:30, restore_test:35 * 24};

export function evidenceIssue(run: Run) {
  if (run.status !== "success") return null;
  if (run.kind === "restore_test") {
    // Only the restore workflow checks the restored table contents.
    const count = /qr_codes satır sayısı\s*:\s*(\d+)\b/i.exec(run.detail ?? "");
    return count && Number(count[1]) > 0 ? null : "Geri yüklenen QR kayıt sayısı doğrulanamadı.";
  }
  const bytes = run.size_bytes;
  if (bytes === null || !Number.isSafeInteger(bytes) || bytes <= 0) return "Dosya boyutu sıfır veya belirtilmemiş.";
  // An encrypted empty stream still has a nonzero header. The populated QR database cannot fit in 1 KiB.
  if (run.kind === "db" && bytes < 1024) return "Veritabanı arşivi 1 KB altında. İçeriği doğrulanamadı.";
  return null;
}

export function summarizeBackups(rows: Run[], now = Date.now()) {
  return backupKinds.map(kind => {
    const runs = rows.filter(row=>row.kind===kind).sort((a,b)=>Date.parse(b.finished_at)-Date.parse(a.finished_at));
    const last = runs[0];
    const lastSuccess = runs.find(row=>row.status==="success" && !evidenceIssue(row) && Date.parse(row.finished_at)<=now);
    const stale = !lastSuccess || now-Date.parse(lastSuccess.finished_at) > freshnessHours[kind]*3600000;
    const state = !last ? "missing" : last.status==="failed" ? "failed" :
      evidenceIssue(last) || !(Date.parse(last.finished_at)<=now) ? "unverified" : stale ? "stale" : "current";
    return {
      kind, state, stale:state!=="current", lastSuccessAt:lastSuccess?.finished_at ?? null,
      lastRunAt:last?.finished_at ?? null, lastRunStatus:last?.status ?? null,
      issue:last ? evidenceIssue(last) : null,
    };
  });
}
