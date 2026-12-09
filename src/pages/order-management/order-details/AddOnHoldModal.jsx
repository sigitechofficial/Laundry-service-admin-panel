import { useMemo, useState } from "react";
import { Button, Field, Input, Modal, Select, Textarea } from "../../../design-system";
import useToaster from "../../../components/ui/Toaster";
import { useAddOnHoldItemsMutation, useGetOnHoldCandidatesQuery } from "../../../store/services/api";
import { formatMoney } from "../../../utilities/formatters";
import {
  RISK_OTHER,
  buildHoldRecords,
  emptyHoldRow,
  freeOnLine,
  holdRowIssue,
  needsPiece,
  risksForItem,
  rowTarget,
} from "../../../shared/onHoldAdmin";

const box = { padding: 12, borderRadius: 10, border: "1px solid #E5E7EB", display: "grid", gap: 10 };
const small = { margin: 0, fontSize: 12, color: "#64748B" };

/** Add-ons of one piece, for the piece picker. */
function pieceText(line, pieceNo, currencySymbol) {
  const piece = (line.pieces || []).find((p) => Number(p.pieceNo) === Number(pieceNo));
  const names = (piece?.addOns || []).map((a) => a?.name || "Add-on");
  const amount = piece?.amount != null ? ` · ${formatMoney(piece.amount, currencySymbol)}` : "";
  return `Piece ${pieceNo} of ${line.items}${names.length ? ` · ${names.join(", ")}` : " · no add-ons"}${amount}`;
}

function HoldRow({ row, index, rows, items, currencySymbol, onChange, onRemove, showErrors }) {
  const { item, line } = rowTarget(row, items);
  const issue = holdRowIssue(row, items, rows);
  const resolved = rows.map((r) => ({ ...r, optionId: rowTarget(r, items).line?.optionId }));
  const free = line ? freeOnLine(line, resolved, row.id) : 0;
  const risks = item ? risksForItem(item.serviceName, item.itemName) : [];
  const set = (patch) => onChange({ ...row, ...patch });

  // Items with every piece already on hold can't be picked (the chosen one stays listed).
  const itemOptions = items
    .filter((i) => i.free > 0 || i.key === row.itemKey)
    .map((i) => ({
      value: i.key,
      label: `${[i.serviceName, i.itemName].filter(Boolean).join(" · ") || "Item"} — ${i.free} of ${i.pieces} free`,
    }));
  const lineOptions = (item?.lines || []).map((l) => ({
    value: l.optionId,
    label: `${l.label}${l.onHold ? ` (${l.onHold} on hold)` : ""}`,
  }));
  const pieceOptions = line && needsPiece(line)
    ? Array.from({ length: Number(line.items) || 0 }, (_, k) => k + 1)
        .filter((n) => !(line.heldPieceNos || []).includes(n))
        .map((n) => ({ value: String(n), label: pieceText(line, n, currencySymbol) }))
    : [];

  return (
    <div style={box}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <strong style={{ fontSize: 13, color: "#0F172A" }}>Item {index + 1}</strong>
        {rows.length > 1 ? (
          <Button size="sm" variant="ghost" onClick={onRemove}>
            Remove
          </Button>
        ) : null}
      </div>
      <Field label="Item">
        <Select
          value={row.itemKey}
          options={itemOptions}
          placeholder="Choose the item"
          onChange={(v) => set({ itemKey: v, optionId: "", pieceNo: null, pieces: 1, risk: "" })}
        />
      </Field>
      {item && (item.lines || []).length > 1 ? (
        <Field label="Which line of the invoice">
          <Select
            value={row.optionId}
            options={lineOptions}
            placeholder="Choose the line"
            onChange={(v) => set({ optionId: v, pieceNo: null, pieces: 1 })}
          />
        </Field>
      ) : null}
      {line && needsPiece(line) ? (
        <Field label="Which piece" hint="Its add-ons come off with it if the customer says don't clean.">
          <Select
            value={row.pieceNo ? String(row.pieceNo) : ""}
            options={pieceOptions}
            placeholder="Choose the piece"
            onChange={(v) => set({ pieceNo: Number(v), pieces: 1 })}
          />
        </Field>
      ) : null}
      {line && !needsPiece(line) ? (
        <Field label="Pieces on hold" hint={`${free} piece(s) of this line can still go on hold. The customer answers each piece.`}>
          <Input
            type="number"
            min={1}
            max={Math.max(1, free)}
            value={row.pieces}
            onChange={(e) => set({ pieces: e.target.value === "" ? "" : Number(e.target.value) })}
            style={{ width: 120 }}
          />
        </Field>
      ) : null}
      {item ? (
        <Field label="Risk">
          <Select
            value={row.risk}
            options={risks.map((r) => ({ value: r, label: r }))}
            placeholder="What could go wrong"
            onChange={(v) => set({ risk: v })}
          />
        </Field>
      ) : null}
      {item ? (
        <Field label={row.risk === RISK_OTHER ? "Note for the customer (required)" : "Note for the customer (optional)"}>
          <Textarea
            rows={2}
            maxLength={180}
            value={row.note}
            onChange={(e) => set({ note: e.target.value })}
            placeholder="e.g. Small tear on the left sleeve"
          />
        </Field>
      ) : null}
      {item ? (
        <Field label="Photo (optional)" hint="The customer sees it when answering. The shop app always sends one.">
          <input
            type="file"
            accept="image/*"
            onChange={(e) => set({ photo: e.target.files?.[0] || null })}
            style={{ fontSize: 13 }}
          />
        </Field>
      ) : null}
      {showErrors && issue ? <p style={{ ...small, color: "#B91C1C" }}>{issue}</p> : null}
    </div>
  );
}

/**
 * The office puts more items of an order on hold. The customer is asked about each
 * piece (push, WhatsApp, email) and the order goes On hold, same as when the shop does it.
 */
export default function AddOnHoldModal({ open, bookingId, currencySymbol, onClose, onAdded }) {
  const { success, error: showError } = useToaster();
  const { data, isFetching, isError } = useGetOnHoldCandidatesQuery(bookingId, { skip: !open || !bookingId });
  const [save, { isLoading: saving }] = useAddOnHoldItemsMutation();
  const [rows, setRows] = useState(() => [emptyHoldRow(1)]);
  const [showErrors, setShowErrors] = useState(false);
  const items = useMemo(() => (Array.isArray(data?.data?.items) ? data.data.items : []), [data]);
  const canAdd = data?.data?.canAdd !== false;
  const issues = rows.map((r) => holdRowIssue(r, items, rows));
  const ready = canAdd && items.length > 0 && issues.every((x) => !x);
  const pieceCount = rows.reduce((s, r) => {
    const { line } = rowTarget(r, items);
    if (!line) return s;
    return s + (needsPiece(line) ? 1 : Number(r.pieces) || 0);
  }, 0);

  const onSave = async () => {
    if (!ready) {
      setShowErrors(true);
      return;
    }
    const { records, photos } = buildHoldRecords(bookingId, rows, items);
    const form = new FormData();
    form.append("records", JSON.stringify(records));
    photos.forEach((file) => form.append("onHoldImg", file));
    try {
      const res = await save(form).unwrap();
      success(res?.message || "Items put on hold");
      onClose();
      if (onAdded) onAdded();
    } catch (err) {
      showError(err?.data?.message || "Could not put the items on hold");
    }
  };

  return (
    <Modal
      open={open}
      title="Put items on hold"
      description="The customer is asked about each piece and the order goes On hold until they answer."
      onClose={onClose}
      primaryLabel={saving ? "Saving…" : pieceCount > 0 ? `Put ${pieceCount} piece${pieceCount === 1 ? "" : "s"} on hold` : "Put on hold"}
      onPrimary={onSave}
      primaryDisabled={saving || isFetching || !canAdd || items.length === 0}
      secondaryDisabled={saving}
      closeOnBackdrop={false}
      size="lg"
    >
      {isFetching ? <p style={small}>Loading the invoice…</p> : null}
      {isError ? <p style={{ ...small, color: "#B91C1C" }}>Could not load the order's invoice lines.</p> : null}
      {!isFetching && !isError && !canAdd ? (
        <p style={{ ...small, color: "#B91C1C" }}>Items can only be put on hold while the order is at the shop.</p>
      ) : null}
      {!isFetching && !isError && canAdd && items.length === 0 ? (
        <p style={small}>There are no items on this order's invoice yet.</p>
      ) : null}
      {!isFetching && items.length > 0 && canAdd ? (
        <div style={{ display: "grid", gap: 12 }}>
          {rows.map((row, i) => (
            <HoldRow
              key={row.id}
              row={row}
              index={i}
              rows={rows}
              items={items}
              currencySymbol={currencySymbol}
              showErrors={showErrors}
              onChange={(next) => setRows((prev) => prev.map((r) => (r.id === row.id ? next : r)))}
              onRemove={() => setRows((prev) => prev.filter((r) => r.id !== row.id))}
            />
          ))}
          <div>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setRows((prev) => [...prev, emptyHoldRow(Math.max(0, ...prev.map((r) => r.id)) + 1)])}
            >
              Add another item
            </Button>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}
