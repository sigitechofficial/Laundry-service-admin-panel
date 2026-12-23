import { useEffect, useMemo, useState } from "react";
import { Badge, Button } from "../../design-system";
import { Notice, Toggle } from "../misc-kit";
import { DirectoryFormCard } from "../directory-table/directoryTable";
import useToaster from "../../components/ui/Toaster";
import { formatDate, DATE_TIME_FORMAT } from "../../utilities/formatters";
import { useGetWhatsAppStatusQuery, useUpdateRuntimeSettingsMutation } from "../../store/services/api";
import { useAccess } from "../../utilities/useAccess";

const STATUS_TONE = {
  read: "success",
  delivered: "success",
  sent: "brand",
  queued: "neutral",
  accepted: "neutral",
  sending: "neutral",
  failed: "danger",
  undelivered: "danger",
};

const muted = { fontSize: 13, color: "var(--muted, #6b7280)", margin: 0 };
const line = { borderTop: "1px solid var(--line, #e6e9f0)" };

/**
 * Automatic WhatsApp messages to customers (Twilio + Meta-approved templates):
 * master switch, one switch per message, what is set up on the server, the
 * template text to submit to Meta, and the latest messages sent.
 * Saves only its own settings.
 */
export default function WhatsAppMessagesCard({ settings }) {
  const { success, error: showError } = useToaster();
  const { canUpdate } = useAccess("policiesManagement");
  const { data, isLoading, isError, refetch } = useGetWhatsAppStatusQuery();
  const [updateSettings, { isLoading: saving }] = useUpdateRuntimeSettingsMutation();
  const info = useMemo(() => data?.data || {}, [data]);
  const events = useMemo(() => info.events || [], [info]);
  const recent = info.recent || [];
  const autoReply = info.autoReply || null;

  const [master, setMaster] = useState(false);
  const [perEvent, setPerEvent] = useState({});
  const [autoReplyOn, setAutoReplyOn] = useState(true);
  const [showTexts, setShowTexts] = useState(false);

  useEffect(() => {
    setMaster(Boolean(settings?.whatsappEnabled?.value));
    const next = {};
    for (const e of events) next[e.settingKey] = settings?.[e.settingKey]?.value !== false;
    setPerEvent(next);
    if (autoReply?.settingKey) setAutoReplyOn(settings?.[autoReply.settingKey]?.value !== false);
  }, [settings, events, autoReply?.settingKey]);

  const ready = Boolean(info.twilioConfigured && info.senderConfigured);
  const templatesReady = events.filter((e) => e.templateConfigured).length;

  const save = async () => {
    try {
      const extra = autoReply?.settingKey ? { [autoReply.settingKey]: autoReplyOn } : {};
      await updateSettings({ whatsappEnabled: master, ...perEvent, ...extra }).unwrap();
      success("WhatsApp settings saved.");
      refetch();
    } catch (err) {
      showError(err?.data?.message || "Could not save the WhatsApp settings");
    }
  };

  return (
    <DirectoryFormCard
      title="WhatsApp messages to customers"
      hint="Automatic WhatsApp updates through Twilio. Each message is a template approved by Meta. A customer who turned WhatsApp updates off in the app gets none, and the same message is never sent twice for one order."
    >
      {isLoading ? (
        <p style={muted}>Loading WhatsApp set-up…</p>
      ) : isError ? (
        <p style={muted}>Could not load the WhatsApp set-up.</p>
      ) : (
        <>
          <Notice tone={!ready ? "warning" : master ? "success" : "info"}>
            {!info.twilioConfigured
              ? "Twilio is not set up on the server (TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN)."
              : !info.senderConfigured
                ? "No WhatsApp sender yet. Add the approved number as TWILIO_WHATSAPP_FROM in the server .env."
                : master
                  ? `WhatsApp messages are ON. ${templatesReady} of ${events.length} templates set up.`
                  : `WhatsApp messages are OFF. ${templatesReady} of ${events.length} templates set up.`}
          </Notice>

          <div style={{ marginTop: 12 }}>
            <Toggle checked={master} disabled={!canUpdate} onChange={(e) => setMaster(e.target.checked)} label="Send WhatsApp messages" />
          </div>

          <div style={{ marginTop: 12, ...line }}>
            {events.map((e) => (
              <div
                key={e.event}
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  padding: "10px 0",
                  ...line,
                }}
              >
                <Toggle
                  checked={perEvent[e.settingKey] !== false}
                  disabled={!master || !canUpdate}
                  onChange={(ev) => setPerEvent((p) => ({ ...p, [e.settingKey]: ev.target.checked }))}
                  label={e.label}
                />
                {e.templateConfigured ? (
                  <Badge tone="success">Template set up</Badge>
                ) : (
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                    <Badge tone="warning">No template</Badge>
                    <code style={{ fontSize: 12 }}>{e.templateEnv}</code>
                  </span>
                )}
              </div>
            ))}
          </div>

          {autoReply ? (
            <div style={{ padding: "10px 0", ...line }}>
              <Toggle
                checked={autoReplyOn}
                disabled={!master || !canUpdate}
                onChange={(ev) => setAutoReplyOn(ev.target.checked)}
                label={autoReply.label}
              />
              <p style={{ ...muted, marginTop: 6 }}>
                When a customer writes to the WhatsApp number they get this reply, at most once every 12 hours:
              </p>
              <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--ink-2, #38424f)", background: "var(--surface-2, #f5f7fb)", borderRadius: 8, padding: "8px 10px" }}>
                {autoReply.preview}
              </p>
              {!autoReply.supportPhone ? (
                <p style={{ ...muted, marginTop: 6, color: "var(--warning-ink, #92400e)" }}>
                  No support phone is set, so the reply has no number. Add it on the Customer Support page (Support Phone).
                </p>
              ) : (
                <p style={{ ...muted, marginTop: 6 }}>The number and hours come from the Customer Support page (Support Phone, Support Hours).</p>
              )}
              {autoReply.webhookUrl ? (
                <p style={{ ...muted, marginTop: 6 }}>
                  In Twilio, set the WhatsApp sender's incoming message webhook (POST) to{" "}
                  <code style={{ fontSize: 12, wordBreak: "break-all" }}>{autoReply.webhookUrl}</code>
                </p>
              ) : null}
            </div>
          ) : null}

          <div style={{ marginTop: 8 }}>
            <button
              type="button"
              onClick={() => setShowTexts((v) => !v)}
              style={{ background: "none", border: 0, padding: 0, color: "var(--accent, #2c3ba0)", fontWeight: 600, fontSize: 13, cursor: "pointer" }}
            >
              {showTexts ? "Hide" : "Show"} template text to submit to Meta
            </button>
            {showTexts ? (
              <ol style={{ margin: "8px 0 0", paddingLeft: 18, display: "grid", gap: 8 }}>
                {events.map((e) => (
                  <li key={e.event} style={{ fontSize: 13 }}>
                    <strong>{e.label}</strong> <code style={{ fontSize: 12 }}>({e.templateEnv})</code>
                    <p style={{ margin: "2px 0 0", color: "var(--ink-2, #38424f)" }}>{e.text}</p>
                  </li>
                ))}
              </ol>
            ) : null}
          </div>

          {canUpdate ? (
            <div style={{ marginTop: 14 }}>
              <Button onClick={save} disabled={saving}>
                {saving ? "Saving…" : "Save WhatsApp settings"}
              </Button>
            </div>
          ) : null}

          <div style={{ marginTop: 16, paddingTop: 12, ...line }}>
            <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 6 }}>Latest messages ({recent.length})</div>
            {!recent.length ? (
              <p style={muted}>No WhatsApp messages sent yet.</p>
            ) : (
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                  <thead>
                    <tr style={{ textAlign: "left", color: "var(--muted, #6b7280)" }}>
                      <th style={{ padding: "6px 8px 6px 0" }}>Order</th>
                      <th style={{ padding: "6px 8px" }}>Message</th>
                      <th style={{ padding: "6px 8px" }}>To</th>
                      <th style={{ padding: "6px 8px" }}>Status</th>
                      <th style={{ padding: "6px 0 6px 8px" }}>Time</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recent.map((m) => (
                      <tr key={m.id} style={line}>
                        <td style={{ padding: "6px 8px 6px 0", whiteSpace: "nowrap" }}>#{m.orderTrackId || m.bookingId}</td>
                        <td style={{ padding: "6px 8px" }}>{m.label}</td>
                        <td style={{ padding: "6px 8px", whiteSpace: "nowrap" }}>{m.toMasked || "—"}</td>
                        <td style={{ padding: "6px 8px" }}>
                          <Badge tone={STATUS_TONE[m.status] || "neutral"}>{m.status}</Badge>
                          {m.error ? <div style={{ ...muted, fontSize: 12, marginTop: 2 }}>{m.error}</div> : null}
                        </td>
                        <td style={{ padding: "6px 0 6px 8px", whiteSpace: "nowrap" }}>
                          {formatDate(m.sentAt || m.createdAt, DATE_TIME_FORMAT)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </DirectoryFormCard>
  );
}
