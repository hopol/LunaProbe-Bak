import api from "./client";
import { decryptBackup, encryptBackup, maxFileBytes } from "../lib/backupFile";

export type Mode = "full" | "compact";
type Row = Record<string, string | number | null>;
interface Snapshot {
  version: 1;
  mode: Mode;
  createdAt: string;
  columns: Record<string, string[]>;
  data: Record<string, Row[]>;
  history: Record<string, { count: number; end: number }>;
}

interface Archive {
  snapshot: Snapshot;
  pages: Record<string, Row[][]>;
}

async function request<T>(params: object) {
  const { data } = await api.post<T>("/api/backups", params);
  return data;
}

function checkSize(snapshot: Snapshot) {
  if (new Blob([JSON.stringify(snapshot)]).size > 4 * 1024 * 1024) {
    throw new Error("backup.coreLimit");
  }
  for (const rows of Object.values(snapshot.data)) {
    if (new Blob([JSON.stringify(rows)]).size > 1500000) throw new Error("backup.coreLimit");
  }
}

export async function createBackup(mode: Mode, password: string, passphrase: string) {
  const snapshot = await request<Snapshot>({ action: "export", mode, password });
  checkSize(snapshot);
  await request({ action: "preview", snapshot });
  const pages: Archive["pages"] = {};
  let bytes = 0;
  for (const [name, { count, end }] of Object.entries(snapshot.history)) {
    let after = 0;
    let total = 0;
    pages[name] = [];
    while (after < end) {
      const rows = await request<Row[]>({ action: "history", name, after, end });
      const next = Number(rows[rows.length - 1]?.id);
      if (!rows.length || !(next > after) || next > end) throw new Error("backup.changed");
      const size = new Blob([JSON.stringify(rows)]).size;
      bytes += size;
      if (bytes > maxFileBytes) throw new Error("backup.tooLarge");
      if (size > 1500000) {
        // D1 单行大小有限，大页拆分后再保存，恢复时每片写入一行。
        for (const row of rows) {
          if (new Blob([JSON.stringify(row)]).size > 1500000) throw new Error("backup.tooLarge");
          pages[name].push([row]);
        }
      } else {
        pages[name].push(rows);
      }
      after = next;
      total += rows.length;
    }
    if (total !== count) throw new Error("backup.changed");
  }
  return encryptBackup({ snapshot, pages }, passphrase);
}

export async function previewBackup(file: File, passphrase: string) {
  const archive = await decryptBackup(file, passphrase) as Archive;
  if (!archive?.snapshot?.data || !archive.pages) throw new Error("backup.invalid");
  const { snapshot, pages } = archive;
  checkSize(snapshot);
  await request({ action: "preview", snapshot });
  for (const [name, bounds] of Object.entries(snapshot.history)) {
    if (!Array.isArray(pages[name])) throw new Error("backup.invalid");
    let after = 0;
    let total = 0;
    for (const rows of pages[name]) {
      if (!Array.isArray(rows) || !rows.length || rows.length > 500) throw new Error("backup.invalid");
      for (const row of rows) {
        if (typeof row?.id !== "number" || row.id <= after) throw new Error("backup.invalid");
        after = row.id;
        total++;
      }
    }
    if (total !== bounds.count || after !== bounds.end) throw new Error("backup.invalid");
  }
  return archive;
}

export async function restoreBackup({ snapshot, pages }: Archive, password: string) {
  const id = crypto.randomUUID();
  try {
    for (const name of Object.keys(snapshot.history)) {
      for (const [part, rows] of pages[name].entries()) {
        await request({ action: "stage", id, name, part, rows });
      }
    }
    await request({ action: "restore", id, snapshot, password, confirm: "REPLACE" });
  } catch (error) {
    await request({ action: "discard", id }).catch(() => undefined);
    throw error;
  }
}
