import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { MessageCircle, RefreshCw, CheckCircle2, AlertCircle } from "lucide-react";
import { api, type WeixinConnectionStatus, type WeixinQrPollResponse, type WeixinQrStartResponse } from "@/lib/api";
import { Button } from "@nous-research/ui/ui/components/button";
import { Spinner } from "@nous-research/ui/ui/components/spinner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@nous-research/ui/ui/components/badge";
import { QrCodeImage } from "@/components/QrCodeImage";
import { usePageHeader } from "@/contexts/usePageHeader";
import { useI18n } from "@/i18n";

const POLL_MS = 2000;

export default function WeixinPage() {
  const { t } = useI18n();
  const { setEnd } = usePageHeader();
  const [status, setStatus] = useState<WeixinConnectionStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [qrStart, setQrStart] = useState<WeixinQrStartResponse | null>(null);
  const [qrPoll, setQrPoll] = useState<WeixinQrPollResponse | null>(null);
  const [starting, setStarting] = useState(false);
  const [finalizing, setFinalizing] = useState(false);
  const [done, setDone] = useState(false);
  const sessionRef = useRef<string | null>(null);
  const pollRef = useRef<number | null>(null);

  const loadStatus = useCallback(() => {
    setLoading(true);
    setError(null);
    api
      .getWeixinStatus()
      .then(setStatus)
      .catch((err) => setError(String(err)))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  useLayoutEffect(() => {
    setEnd(
      <Button type="button" size="sm" outlined onClick={loadStatus} disabled={loading} prefix={<RefreshCw className="h-3.5 w-3.5" />}>
        {t.common.refresh}
      </Button>,
    );
    return () => setEnd(null);
  }, [loadStatus, loading, setEnd, t.common.refresh]);

  const stopPolling = useCallback(() => {
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  useEffect(() => () => stopPolling(), [stopPolling]);

  const finalizeBinding = useCallback(async (sessionId: string) => {
    setFinalizing(true);
    try {
      await api.finalizeWeixinBinding(sessionId);
      setDone(true);
      stopPolling();
      sessionRef.current = null;
      setQrStart(null);
      loadStatus();
    } catch (err) {
      setError(String(err));
    } finally {
      setFinalizing(false);
    }
  }, [loadStatus, stopPolling]);

  const pollOnce = useCallback(async (sessionId: string) => {
    try {
      const resp = await api.pollWeixinQr(sessionId);
      setQrPoll(resp);
      if (resp.confirmed) {
        await finalizeBinding(sessionId);
      } else if (resp.status === "failed") {
        stopPolling();
      }
    } catch (err) {
      setError(String(err));
      stopPolling();
    }
  }, [finalizeBinding, stopPolling]);

  const startConnect = useCallback(async () => {
    setError(null);
    setDone(false);
    setQrPoll(null);
    stopPolling();
    setStarting(true);
    try {
      const resp = await api.startWeixinQr();
      setQrStart(resp);
      sessionRef.current = resp.session_id;
      await pollOnce(resp.session_id);
      pollRef.current = window.setInterval(() => {
        if (sessionRef.current) {
          void pollOnce(sessionRef.current);
        }
      }, POLL_MS);
    } catch (err) {
      setError(String(err));
    } finally {
      setStarting(false);
    }
  }, [pollOnce, stopPolling]);

  const scanUrl = qrPoll?.scan_url ?? qrStart?.scan_url ?? "";
  const phaseMessage = qrPoll?.message ?? qrStart?.status ?? "";

  const statusLabel = (() => {
    const s = (qrPoll?.status ?? qrStart?.status ?? "").toLowerCase();
    if (s === "wait") return t.weixin.statusWait;
    if (s === "scaned" || s === "scaned_but_redirect") return t.weixin.statusScanned;
    if (s === "confirmed") return t.weixin.statusConfirmed;
    if (s === "failed") return t.weixin.statusFailed;
    if (phaseMessage && phaseMessage !== s) return phaseMessage;
    return phaseMessage;
  })();

  return (
    <div className="flex flex-col gap-6 max-w-2xl">
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <MessageCircle className="h-5 w-5 text-muted-foreground" />
            <CardTitle className="text-base">{t.weixin.title}</CardTitle>
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 text-sm">
          <p className="text-muted-foreground">{t.weixin.description}</p>

          {loading && (
            <div className="flex items-center gap-2 text-muted-foreground">
              <Spinner className="text-base" />
              {t.common.loading}
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 text-destructive">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {!loading && status?.configured && !qrStart && (
            <div className="flex flex-col gap-3 rounded-md border border-border p-4">
              <div className="flex items-center gap-2 text-success">
                <CheckCircle2 className="h-4 w-4" />
                <span className="font-medium">{t.weixin.connected}</span>
              </div>
              {status.account_id && (
                <p>
                  <span className="text-muted-foreground">{t.weixin.accountId}: </span>
                  <span className="font-mono">{status.account_id}</span>
                </p>
              )}
              <Badge tone="secondary">{t.weixin.dmPolicy}: {status.dm_policy}</Badge>
              <p className="text-xs text-muted-foreground">{t.weixin.connectedHint}</p>
              <Button type="button" size="sm" onClick={startConnect} disabled={starting || finalizing}>
                {t.weixin.reconnect}
              </Button>
            </div>
          )}

          {!loading && !status?.configured && !qrStart && !done && (
            <Button type="button" onClick={startConnect} disabled={starting || finalizing} prefix={starting ? <Spinner /> : undefined}>
              {t.weixin.connectButton}
            </Button>
          )}

          {qrStart && !done && (
            <div className="flex flex-col items-center gap-4 rounded-lg border border-border bg-card p-6 shadow-sm">
              <p className="text-center text-muted-foreground">{t.weixin.scanHint}</p>
              {scanUrl ? (
                <>
                  <QrCodeImage
                    value={scanUrl}
                    alt={t.weixin.qrAlt}
                    size={240}
                    className="rounded-lg border border-border bg-white p-3 shadow-md"
                  />
                  <a
                    href={scanUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-primary underline break-all text-center max-w-full"
                  >
                    {t.weixin.openScanLink}
                  </a>
                </>
              ) : (
                <Spinner className="text-2xl text-primary" />
              )}
              {statusLabel && (
                <p className="text-center text-sm font-medium">{statusLabel}</p>
              )}
              {finalizing && (
                <div className="flex items-center gap-2 text-muted-foreground">
                  <Spinner className="text-base" />
                  {t.weixin.finalizing}
                </div>
              )}
              <Button type="button" size="sm" outlined onClick={startConnect} disabled={starting || finalizing}>
                {t.weixin.refreshQr}
              </Button>
            </div>
          )}

          {done && (
            <div className="flex flex-col gap-2 rounded-md border border-success/30 bg-success/5 p-4">
              <div className="flex items-center gap-2 text-success">
                <CheckCircle2 className="h-4 w-4" />
                <span className="font-medium">{t.weixin.bindSuccess}</span>
              </div>
              <p className="text-muted-foreground text-xs">{t.weixin.bindSuccessHint}</p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
