import { useState, type FormEvent } from "react";
import { Download, FileLock2, HardDriveUpload, LoaderCircle, ShieldCheck } from "lucide-react";
import { useTranslation } from "react-i18next";
import { isAxiosError } from "axios";
import { Button, Card, Input } from "../../components/ui";
import { createBackup, previewBackup, restoreBackup, type Mode } from "../../api/backups";
import { useAuth } from "../../providers/AuthProvider";

function download(file: Blob, label: string) {
  const link = document.createElement("a");
  const url = URL.createObjectURL(file);
  link.href = url;
  link.download = `LunaProbe-${label}-${new Date().toISOString().replace(/[:.]/g, "-")}.lunaprobe`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export default function Backups() {
  const { t } = useTranslation();
  const { logout } = useAuth();
  const [mode, setMode] = useState<Mode>("full");
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof previewBackup>>>();
  const [rollback, setRollback] = useState<Blob>();
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const snapshot = preview?.snapshot;

  function resetPreview() {
    setPreview(undefined);
    setRollback(undefined);
    setError("");
    setMessage("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const password = String(values.get("password") ?? "");
    const passphrase = String(values.get("passphrase"));
    const exporting = form.id === "export";
    setMessage("");
    setError("");
    try {
      if (!window.crypto?.subtle) throw new Error("backup.https");
      if (exporting) {
        if (passphrase !== values.get("repeat")) throw new Error("backup.mismatch");
        setBusy("backup.exporting");
        download(await createBackup(mode, password, passphrase), mode);
        form.reset();
        setMessage(t("backup.downloaded"));
      } else if (!preview) {
        setBusy("backup.reading");
        setPreview(await previewBackup(values.get("file") as File, passphrase));
      } else if (!rollback) {
        setBusy("backup.exporting");
        const copy = await createBackup("full", password, passphrase);
        setRollback(copy);
        download(copy, "before-restore");
      } else {
        setBusy("backup.restoring");
        await restoreBackup(preview, password);
        logout();
      }
    } catch (err) {
      if (isAxiosError(err) && err.response?.data?.message) setError(err.response.data.message);
      else if (err instanceof Error && err.message.startsWith("backup.")) setError(t(err.message));
      else setError(t("backup.failed"));
    } finally {
      setBusy("");
    }
  }

  const adminField = (
    <label className="grid gap-2 text-sm font-medium">
      {t("backup.adminPassword")}
      <Input type="password" autoComplete="current-password" name="password" required />
    </label>
  );

  return (
    <div className="space-y-5">
      <h2 className="text-2xl font-semibold tracking-tight">{t("backup.title")}</h2>
      <Card className="gap-5 p-5 sm:p-6">
        <div className="flex items-center gap-3">
          <FileLock2 size={20} className="text-primary" />
          <h3 className="text-lg font-semibold">{t("backup.create")}</h3>
        </div>
        <form id="export" onSubmit={submit}>
          <fieldset disabled={!!busy} className="grid gap-5">
            <div className="grid gap-3 sm:grid-cols-2">
              {(["full", "compact"] as const).map(option => (
                <label key={option} className="flex cursor-pointer items-start gap-3 rounded-lg border p-4 has-checked:border-primary has-checked:bg-primary/5">
                  <input type="radio" name="mode" checked={mode === option} onChange={() => setMode(option)} className="luna-radio mt-1" />
                  <span className="grid gap-1 text-sm">
                    <strong>{t("backup." + option)}</strong>
                    <span className="text-muted-foreground">{t("backup." + option + "Hint")}</span>
                  </span>
                </label>
              ))}
            </div>
            <div className="grid gap-4 lg:grid-cols-3">
              {adminField}
              <label className="grid gap-2 text-sm font-medium">
                {t("backup.passphrase")}
                <Input type="password" name="passphrase" minLength={12} placeholder={t("backup.length")} autoComplete="new-password" required />
              </label>
              <label className="grid gap-2 text-sm font-medium">
                {t("backup.repeat")}
                <Input type="password" name="repeat" autoComplete="new-password" required />
              </label>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <p className="max-w-lg text-sm text-muted-foreground">{t("backup.security")}</p>
              <Button type="submit"><Download />{t("backup.download")}</Button>
            </div>
          </fieldset>
        </form>
      </Card>
      <Card className="gap-4 p-5 sm:p-6">
        <div className="flex items-center gap-3">
          <HardDriveUpload size={20} className="text-primary" />
          <h3 className="text-lg font-semibold">{t("backup.restore")}</h3>
        </div>
        <form id="restore" onSubmit={submit}>
          <fieldset className="grid gap-5" disabled={!!busy}>
            <div className="grid items-end gap-4 lg:grid-cols-[1fr_1fr_auto]">
              <label className="grid min-w-0 gap-2 text-sm font-medium">
                {t("backup.file")}
                <Input type="file" name="file" accept=".lunaprobe" required onChange={resetPreview} />
              </label>
              <label className="grid gap-2 text-sm font-medium">
                {t("backup.passphrase")}
                <Input type="password" name="passphrase" autoComplete="off" required onChange={resetPreview} />
              </label>
              {!snapshot && <Button variant="outline" type="submit"><ShieldCheck />{t("backup.preview")}</Button>}
            </div>
            {snapshot && (
              <>
                <div className="rounded-lg bg-muted p-4 text-sm">
                  <p className="font-semibold">{t("backup." + snapshot.mode)} · {new Date(snapshot.createdAt).toLocaleString()}</p>
                  <p className="mt-2">{t("backup.summary", {
                    users: snapshot.data.users.length,
                    agents: snapshot.data.agents.length,
                    monitors: snapshot.data.monitors.length,
                    history: Object.values(snapshot.history).reduce((sum, item) => sum + item.count, snapshot.data.monitor_daily_stats.length),
                  })}</p>
                </div>
                <p className="text-sm text-destructive">
                  {t("backup.warning")} {snapshot.mode === "compact" && t("backup.clearHistory")}
                </p>
                {adminField}
                {!rollback ? (
                  <>
                    <p className="text-sm text-muted-foreground">{t("backup.safetyHint")}</p>
                    <Button className="justify-self-start" type="submit">{t("backup.safety")}</Button>
                  </>
                ) : (
                  <>
                    <Button type="button" className="justify-self-start" variant="outline" onClick={() => download(rollback, "before-restore")}>
                      <Download />{t("backup.again")}
                    </Button>
                    <label className="flex items-start gap-2 text-sm">
                      <input type="checkbox" className="luna-confirm mt-1" required />{t("backup.confirm")}
                    </label>
                    <div className="flex flex-wrap gap-3">
                      <Button type="button" variant="outline" onClick={resetPreview}>{t("common.cancel")}</Button>
                      <Button variant="destructive" type="submit">{t("backup.replace")}</Button>
                    </div>
                  </>
                )}
              </>
            )}
          </fieldset>
        </form>
      </Card>
      <div role="status" className="sticky bottom-[calc(var(--bottom-nav)+1rem)] text-sm">
        {(busy || error || message) && (
          <div className="flex items-center gap-2 rounded-xl border bg-card p-4 shadow-md">
            {busy && <LoaderCircle size={16} className="animate-spin" />}
            <span className={error ? "text-destructive" : ""}>{busy ? t(busy) : error || message}</span>
          </div>
        )}
      </div>
    </div>
  );
}
