import { useState } from "react";
import { Button, Input } from "../../../design-system";
import { formatMoney } from "../../../utilities/formatters";
import { recurringTipScope } from "../../../shared/recurringTipScope";

/**
 * The tip every order of a recurring series carries, with Change / Remove.
 * Used on the order's Recurring card and the customer's Recurring tab.
 * `thisOrder` (series.thisOrder) says whether a change also goes on the order
 * being looked at; `onSave` may return the server's message, shown under it.
 */
export default function RecurringTipEditor({
  amount,
  symbol,
  setBy,
  thisOrder = null,
  disabled = false,
  busy = false,
  onSave,
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [result, setResult] = useState("");
  const scope = recurringTipScope(thisOrder);
  const current = Number(amount || 0);
  const draftValue = draft.trim() === "" ? NaN : Number(draft);
  const draftOk = Number.isFinite(draftValue) && draftValue >= 0 && draftValue <= 100;

  const save = async (value) => {
    const ok = await onSave(value);
    if (ok !== false) {
      setEditing(false);
      setResult(typeof ok === "string" ? ok : "");
    }
  };

  return (
    <div style={{ display: "grid", gap: 8 }}>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <div style={{ fontSize: 14 }}>
          <span style={{ color: "var(--muted)" }}>{scope.label}</span>
          <strong>{current > 0 ? formatMoney(current, symbol) : "No tip"}</strong>
          {setBy ? (
            <span style={{ color: "var(--muted)", fontSize: 12.5 }}>
              {" "}· set by {setBy}
            </span>
          ) : null}
        </div>
        {!editing && !disabled ? (
          <div style={{ display: "flex", gap: 8 }}>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={() => {
                setDraft(current > 0 ? String(current) : "");
                setEditing(true);
              }}
            >
              Change tip
            </Button>
            {current > 0 ? (
              <Button
                type="button"
                size="sm"
                variant="danger"
                disabled={busy}
                onClick={() => save(0)}
              >
                {busy ? "Saving…" : "Remove tip"}
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
      {editing ? (
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
          <div style={{ width: 120 }}>
            <Input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              inputMode="decimal"
              placeholder="0.00"
              aria-label="Tip amount"
            />
          </div>
          <Button
            type="button"
            size="sm"
            disabled={busy || !draftOk}
            onClick={() => save(draftValue)}
          >
            {busy ? "Saving…" : "Save tip"}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={() => setEditing(false)}
          >
            Cancel
          </Button>
        </div>
      ) : null}
      {!disabled ? (
        <div style={{ fontSize: 12, color: "var(--muted)" }}>{scope.note}</div>
      ) : null}
      {result ? (
        <div role="status" style={{ fontSize: 12.5, color: "var(--ink-2)" }}>
          {result}
        </div>
      ) : null}
    </div>
  );
}
