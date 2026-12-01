import { useState } from "react";
import { Button, Input } from "../../../design-system";
import { formatMoney } from "../../../utilities/formatters";

/**
 * The tip every order of a recurring series carries, with Change / Remove.
 * Used on the order's Recurring card and the customer's Recurring tab.
 */
export default function RecurringTipEditor({
  amount,
  symbol,
  setBy,
  disabled = false,
  busy = false,
  onSave,
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const current = Number(amount || 0);
  const draftValue = draft.trim() === "" ? NaN : Number(draft);
  const draftOk = Number.isFinite(draftValue) && draftValue >= 0 && draftValue <= 100;

  const save = async (value) => {
    const ok = await onSave(value);
    if (ok !== false) setEditing(false);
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
          <span style={{ color: "var(--muted)" }}>Tip on each order: </span>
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
        <div style={{ fontSize: 12, color: "var(--muted)" }}>
          Applies to the next order (if not paid or invoiced yet) and every order after it.
        </div>
      ) : null}
    </div>
  );
}
