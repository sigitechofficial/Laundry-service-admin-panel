import { useState } from "react";
import { Badge, Button, Modal } from "../../../design-system";
import useToaster from "../../../components/ui/Toaster";
import { useAccess } from "../../../utilities/useAccess";
import { useSetOnHoldLineMutation, useWithdrawOnHoldMutation } from "../../../store/services/api";
import AddOnHoldModal from "./AddOnHoldModal";
import { formatDate, formatMoney, joinMediaUrl } from "../../../utilities/formatters";
import { canChangePiece, changePieceBody, holdPieceSummary, pieceChoices } from "../../../shared/addOnPieces";

const WHEN = "DD MMM YYYY · HH:mm";

/** Customer's answer as a badge: waiting, clean it, or return uncleaned. */
function answerBadge(item) {
  if (!item.customerAnswered) return <Badge tone="warning">Waiting for customer</Badge>;
  return item.customerKeeps ? (
    <Badge tone="success">Clean it · customer accepts risk</Badge>
  ) : (
    <Badge tone="danger">Return uncleaned · off the bill</Badge>
  );
}

function Step({ label, at, done }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
      <span
        aria-hidden="true"
        style={{
          width: 8,
          height: 8,
          borderRadius: "50%",
          flex: "none",
          background: done ? "#2563EB" : "#CBD5E1",
        }}
      />
      <span style={{ fontSize: 12, color: done ? "#0F172A" : "#94A3B8", whiteSpace: "nowrap" }}>
        {label}
        {at ? ` · ${formatDate(at, WHEN)}` : done ? "" : " · pending"}
      </span>
    </div>
  );
}

const CHOSEN_BY = { auto: "automatic", shop: "the shop", customer: "the customer", admin: "an admin" };

/** Add-on names for the given add-on service ids (current line first, then as chosen). */
function addOnNames(options, ids) {
  const list = options.flatMap((o) => (Array.isArray(o?.addOns) ? o.addOns : []));
  return (Array.isArray(ids) ? ids : [])
    .map((id) => list.find((a) => Number(a.addOnServiceId) === Number(id))?.name || `Add-on #${id}`);
}

/** Which invoice line the hold is about, who chose it and add-ons to remove. */
function LineInfo({ line, canChange, onChange, canPiece, onChangePiece, currencySymbol }) {
  const target = line.target;
  // A hold dealt with before its line was saved: nothing useful to show.
  if (line.lineStatus === "done" && !target?.label) return null;
  const removing = addOnNames([target, line.chosen], line.removeAddOnIds);
  // The invoice changed after the line was chosen: show what was chosen too.
  const chosenLabel =
    line.chosen?.label && line.chosen.label !== target?.label ? line.chosen.label : null;
  const piece = holdPieceSummary(line);
  return (
    <div style={{ marginTop: 6, display: "grid", gap: 4 }}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
        <p style={{ margin: 0, fontSize: 13, color: "#334155", minWidth: 0 }}>
          <strong>Line:</strong> {target?.label || "Not chosen"}
          {target && line.targetChosenBy ? (
            <span style={{ color: "#64748B" }}> · chosen by {CHOSEN_BY[line.targetChosenBy] || line.targetChosenBy}</span>
          ) : null}
        </p>
        {line.needsLineChoice ? (
          <Badge tone="danger">Line changed / not chosen — choose before the shop can finish</Badge>
        ) : null}
        {canChange ? (
          <Button size="sm" variant="secondary" onClick={onChange}>
            Change line
          </Button>
        ) : null}
        {canPiece ? (
          <Button size="sm" variant="secondary" onClick={onChangePiece}>
            {piece ? "Change piece" : "Choose piece"}
          </Button>
        ) : null}
      </div>
      {piece ? (
        <div style={{ display: "grid", gap: 2, fontSize: 13, color: "#334155" }}>
          <p style={{ margin: 0 }}>
            <strong>{piece.title}</strong>
            {" · "}add-ons on this piece: {piece.onPiece.length ? piece.onPiece.join(", ") : "none"}
          </p>
          {piece.others.length ? (
            <p style={{ margin: 0, color: "#64748B" }}>
              <strong>Other pieces (stay on the bill):</strong> {piece.others.join(", ")}
            </p>
          ) : null}
          {piece.amountOff != null ? (
            <p style={{ margin: 0, color: "#B91C1C" }}>
              <strong>Comes off if returned uncleaned:</strong> {formatMoney(piece.amountOff, currencySymbol)}
            </p>
          ) : null}
        </div>
      ) : null}
      {chosenLabel ? (
        <p style={{ margin: 0, fontSize: 13, color: "#64748B" }}>
          <strong>When put on hold:</strong> {chosenLabel}
        </p>
      ) : null}
      {removing.length && !piece ? (
        <p style={{ margin: 0, fontSize: 13, color: "#B91C1C" }}>
          <strong>Also remove:</strong> {removing.join(", ")}
        </p>
      ) : null}
    </div>
  );
}

/** Pick the invoice line (and add-ons to drop) an on-hold item is about. */
function ChangeLineModal({ item, currencySymbol, onClose, onChanged }) {
  const { success, error: showError } = useToaster();
  const [save, { isLoading: saving }] = useSetOnHoldLineMutation();
  const line = item?.line || {};
  const options = Array.isArray(line.lineOptions) ? line.lineOptions : [];
  const [optionId, setOptionId] = useState(() => line.target?.optionId || "");
  const [removeIds, setRemoveIds] = useState(() =>
    (Array.isArray(line.removeAddOnIds) ? line.removeAddOnIds : []).map(Number)
  );
  const [repairTicked, setRepairTicked] = useState(() => Boolean(line.targetRepairItemId));
  const [pieceNo, setPieceNo] = useState(() => Number(line.targetPieceNo) || null);
  const chosen = options.find((o) => o.optionId === optionId) || null;
  // Lines whose add-ons say which pieces they are on: name the held piece instead
  // of ticking add-ons (the add-ons on that piece come off with it).
  const pieceLine = Boolean(chosen?.piecesKnown) && (Number(chosen?.items) || 0) > 1;
  const removable = pieceLine && pieceNo ? [] : (chosen?.addOns || []).filter((a) => a.removable);
  const oneRepair = chosen?.repairItems?.length === 1 ? chosen.repairItems[0] : null;

  const pick = (option) => {
    if (option.optionId !== optionId) setPieceNo(null);
    setOptionId(option.optionId);
    const ids = new Set((option.addOns || []).filter((a) => a.removable).map((a) => Number(a.addOnServiceId)));
    setRemoveIds((prev) => prev.filter((id) => ids.has(id)));
    setRepairTicked(
      option.repairItems?.length === 1 && Number(option.repairItems[0].id) === Number(line.targetRepairItemId)
    );
  };

  const toggleRemove = (id) =>
    setRemoveIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const onSave = async () => {
    if (!chosen) return;
    const body = {
      onHoldId: item.id,
      targetServiceRowId: chosen.targetServiceRowId,
      targetLineNum: chosen.targetLineNum,
      removeAddOnIds: removeIds,
    };
    if (oneRepair && repairTicked) body.targetRepairItemId = oneRepair.id;
    if (pieceLine) body.targetPieceNo = pieceNo || null;
    try {
      const res = await save(body).unwrap();
      success(res?.message || "On-hold line updated");
      onClose();
      if (onChanged) onChanged();
    } catch (err) {
      showError(err?.data?.message || "Could not change the line");
    }
  };

  return (
    <Modal
      open={Boolean(item)}
      title="Change line"
      description={`Which invoice line is "${[item?.serviceName, item?.itemName].filter(Boolean).join(" · ") || "this item"}" about?`}
      onClose={onClose}
      primaryLabel={saving ? "Saving…" : "Save line"}
      onPrimary={onSave}
      primaryDisabled={saving || !chosen || !chosen.canHold}
      secondaryDisabled={saving}
    >
      <div style={{ display: "grid", gap: 8 }}>
        {options.map((o) => (
          <label
            key={o.optionId}
            style={{
              display: "flex",
              gap: 10,
              alignItems: "flex-start",
              padding: 10,
              borderRadius: 8,
              border: `1px solid ${o.optionId === optionId ? "#2563EB" : "#E5E7EB"}`,
              opacity: o.canHold ? 1 : 0.55,
              cursor: o.canHold ? "pointer" : "not-allowed",
            }}
          >
            <input
              type="radio"
              name={`onhold-line-${item?.id}`}
              checked={o.optionId === optionId}
              disabled={!o.canHold}
              onChange={() => pick(o)}
              style={{ marginTop: 3 }}
            />
            <span style={{ display: "grid", gap: 2, fontSize: 13, minWidth: 0 }}>
              <strong style={{ color: "#0F172A" }}>{o.label}</strong>
              {o.addOns?.length ? (
                <span style={{ color: "#475569" }}>
                  Add-ons: {o.addOns.map((a) => `${a.name} ×${a.items}`).join(", ")}
                </span>
              ) : null}
              {o.repairItems?.length ? (
                <span style={{ color: "#475569" }}>
                  Repairs:{" "}
                  {o.repairItems
                    .map((r) => [r.garmentName, (r.options || []).join(", ")].filter(Boolean).join(" – "))
                    .join("; ")}
                </span>
              ) : null}
              {!o.canHold ? <span style={{ color: "#B91C1C" }}>Not enough pieces on this line</span> : null}
            </span>
          </label>
        ))}
        {pieceLine ? (
          <PiecePicker
            name={`onhold-line-piece-${item?.id}`}
            option={chosen}
            value={pieceNo}
            onChange={setPieceNo}
            currencySymbol={currencySymbol}
          />
        ) : null}
        {oneRepair ? (
          <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13 }}>
            <input type="checkbox" checked={repairTicked} onChange={(e) => setRepairTicked(e.target.checked)} />
            The held piece is the repaired one ({oneRepair.garmentName})
          </label>
        ) : null}
        {removable.length ? (
          <div style={{ display: "grid", gap: 4, marginTop: 4 }}>
            <strong style={{ fontSize: 13 }}>Also remove</strong>
            {removable.map((a) => (
              <label key={a.addOnServiceId} style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={removeIds.includes(Number(a.addOnServiceId))}
                  onChange={() => toggleRemove(Number(a.addOnServiceId))}
                />
                {a.name} ×{a.items}
              </label>
            ))}
          </div>
        ) : null}
      </div>
    </Modal>
  );
}

/** "Which piece has the problem?": one radio per piece of the line, with its add-ons. */
function PiecePicker({ name, option, value, onChange, currencySymbol }) {
  const choices = pieceChoices(option);
  return (
    <div style={{ display: "grid", gap: 6, marginTop: 4 }}>
      <strong style={{ fontSize: 13 }}>Which piece?</strong>
      {choices.map((p) => (
        <label
          key={p.pieceNo}
          style={{
            display: "flex",
            gap: 10,
            alignItems: "flex-start",
            padding: 8,
            borderRadius: 8,
            border: `1px solid ${value === p.pieceNo ? "#2563EB" : "#E5E7EB"}`,
            cursor: "pointer",
            fontSize: 13,
          }}
        >
          <input
            type="radio"
            name={name}
            checked={value === p.pieceNo}
            onChange={() => onChange(p.pieceNo)}
            style={{ marginTop: 3 }}
          />
          <span style={{ display: "grid", gap: 2, minWidth: 0 }}>
            <strong style={{ color: "#0F172A" }}>
              Piece {p.pieceNo} of {choices.length}
            </strong>
            <span style={{ color: "#475569" }}>
              Add-ons: {p.addOns.length ? p.addOns.map((a) => a?.name || "Add-on").join(", ") : "none"}
              {p.amount != null && currencySymbol != null ? ` · ${formatMoney(p.amount, currencySymbol)} off if returned` : ""}
            </span>
          </span>
        </label>
      ))}
    </div>
  );
}

/** Pick which piece of its line an on-hold item is. */
function ChangePieceModal({ item, currencySymbol, onClose, onChanged }) {
  const { success, error: showError } = useToaster();
  const [save, { isLoading: saving }] = useSetOnHoldLineMutation();
  const target = item?.line?.target || null;
  const [pieceNo, setPieceNo] = useState(() => Number(item?.line?.targetPieceNo) || null);

  const onSave = async () => {
    const body = changePieceBody(item, pieceNo);
    if (!body || !pieceNo) return;
    try {
      const res = await save(body).unwrap();
      success(res?.message || "On-hold piece updated");
      onClose();
      if (onChanged) onChanged();
    } catch (err) {
      showError(err?.data?.message || "Could not change the piece");
    }
  };

  return (
    <Modal
      open={Boolean(item)}
      title="Change piece"
      description={`Which piece of ${target?.label ? `"${target.label}"` : "this line"} has the problem?`}
      onClose={onClose}
      primaryLabel={saving ? "Saving…" : "Save piece"}
      onPrimary={onSave}
      primaryDisabled={saving || !pieceNo || !target}
      secondaryDisabled={saving}
    >
      <PiecePicker
        name={`onhold-piece-${item?.id}`}
        option={target}
        value={pieceNo}
        onChange={setPieceNo}
        currencySymbol={currencySymbol}
      />
    </Modal>
  );
}

/** Confirm taking one item off hold (office). */
function WithdrawModal({ item, bookingId, label, onClose, onChanged }) {
  const { success, error: showError } = useToaster();
  const [withdraw, { isLoading }] = useWithdrawOnHoldMutation();
  const name = [item?.serviceName, item?.itemName].filter(Boolean).join(" · ") || "this item";
  const answeredReturn = item?.customerAnswered && item?.customerKeeps === false;
  const onConfirm = async () => {
    try {
      const res = await withdraw({ bookingId, onHoldId: item.id }).unwrap();
      success(res?.message || "Item taken off hold");
      onClose();
      if (onChanged) onChanged();
    } catch (err) {
      showError(err?.data?.message || "Could not take the item off hold");
    }
  };
  return (
    <Modal
      open={Boolean(item)}
      title="Take off hold?"
      description={`${name}${label ? ` · ${label}` : ""}`}
      onClose={onClose}
      primaryLabel={isLoading ? "Removing…" : "Take off hold"}
      onPrimary={onConfirm}
      primaryDisabled={isLoading}
      secondaryDisabled={isLoading}
      danger
    >
      <div style={{ display: "grid", gap: 6, fontSize: 13, color: "#334155" }}>
        <p style={{ margin: 0 }}>The item is cleaned as normal and stays on the bill. The hold is deleted, so it no longer shows to the customer or the shop.</p>
        {answeredReturn ? (
          <p style={{ margin: 0, color: "#B91C1C" }}>
            The customer asked to get it back uncleaned. That answer is dropped too.
          </p>
        ) : null}
        <p style={{ margin: 0, color: "#64748B" }}>
          The customer gets a message. If nothing else is on hold, the order goes back to the status it had before the hold.
        </p>
      </div>
    </Modal>
  );
}

/**
 * The shop's on-hold items for one order: what was found, the customer's
 * answer and when each step happened. The office can take an item off hold and put
 * more items on hold.
 */
export default function OnHoldItemsList({ items, onChanged, currencySymbol, bookingId, canAdd }) {
  const { canCreate, canUpdate } = useAccess("orderManagement");
  const [preview, setPreview] = useState(null);
  const [lineItem, setLineItem] = useState(null);
  const [pieceItem, setPieceItem] = useState(null);
  const [withdrawItem, setWithdrawItem] = useState(null);
  const [adding, setAdding] = useState(false);
  const list = Array.isArray(items) ? items : [];
  // "Piece k of n": several pieces of the same item (same line and note) put on
  // hold together, one photo and one answer each.
  const pieceOf = {};
  const groups = {};
  list.forEach((it) => {
    const key = [it.serviceName, it.itemName, it.line?.target?.optionId || "", it.risk || "", it.shopNote || it.description || ""].join("|");
    (groups[key] = groups[key] || []).push(it.id);
  });
  Object.values(groups).forEach((ids) => {
    if (ids.length > 1) ids.forEach((id, i) => { pieceOf[id] = `Piece ${i + 1} of ${ids.length}`; });
  });
  // The hold names its piece of the line: that is the piece label.
  list.forEach((it) => {
    const piece = holdPieceSummary(it.line);
    if (piece) pieceOf[it.id] = piece.title;
  });
  const addBar = canAdd && canCreate ? (
    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
      <p style={{ margin: 0, color: "#64748B", fontSize: 13 }}>
        {list.length ? "Found something else? The customer is asked about it too." : "No items have been put on hold on this order."}
      </p>
      <Button size="sm" variant="secondary" onClick={() => setAdding(true)}>
        Put items on hold
      </Button>
    </div>
  ) : null;
  const addModal = adding ? (
    <AddOnHoldModal
      open
      bookingId={bookingId}
      currencySymbol={currencySymbol}
      onClose={() => setAdding(false)}
      onAdded={onChanged}
    />
  ) : null;
  if (!list.length) {
    return (
      <div className="space-y-3">
        {addModal}
        {addBar || (
          <p style={{ margin: 0, color: "#64748B", fontSize: 13 }}>
            No items have been put on hold on this order.
          </p>
        )}
      </div>
    );
  }
  return (
    <div className="space-y-3">
      {addModal}
      {addBar}
      {withdrawItem ? (
        <WithdrawModal
          key={withdrawItem.id}
          item={withdrawItem}
          bookingId={bookingId}
          label={pieceOf[withdrawItem.id]}
          onClose={() => setWithdrawItem(null)}
          onChanged={onChanged}
        />
      ) : null}
      <Modal
        open={Boolean(preview)}
        title={preview?.name || "On-hold item"}
        description={preview?.risk ? `Risk: ${preview.risk}` : undefined}
        onClose={() => setPreview(null)}
        hideFooter
        size="lg"
      >
        {preview ? (
          <div style={{ display: "grid", gap: 10 }}>
            <img
              src={preview.src}
              alt={`Photo of ${preview.name}`}
              style={{ display: "block", width: "100%", maxHeight: "70vh", objectFit: "contain", borderRadius: 8, background: "#0F172A" }}
            />
            <a href={preview.src} target="_blank" rel="noreferrer" style={{ fontSize: 13, fontWeight: 600, justifySelf: "end" }}>
              Open full size in a new tab
            </a>
          </div>
        ) : null}
      </Modal>
      {lineItem ? (
        <ChangeLineModal key={lineItem.id} item={lineItem} currencySymbol={currencySymbol} onClose={() => setLineItem(null)} onChanged={onChanged} />
      ) : null}
      {pieceItem ? (
        <ChangePieceModal
          key={pieceItem.id}
          item={pieceItem}
          currencySymbol={currencySymbol}
          onClose={() => setPieceItem(null)}
          onChanged={onChanged}
        />
      ) : null}
      {list.map((item) => {
        const name = [item.serviceName, item.itemName].filter(Boolean).join(" · ") || "Item";
        const photo = item.photo ? joinMediaUrl(item.photo) : null;
        return (
          <div
            key={item.id}
            style={{
              padding: 12,
              borderRadius: 10,
              border: "1px solid #E5E7EB",
              background: item.customerAnswered ? "#F8FAFC" : "#FFFBEB",
              opacity: item.handledByShop ? 0.75 : 1,
            }}
          >
            <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
              {photo ? (
                <button
                  type="button"
                  onClick={() => setPreview({ src: photo, name, risk: item.risk })}
                  title="View photo"
                  aria-label={`View photo of ${name}`}
                  style={{ flex: "none", padding: 0, border: 0, background: "none", cursor: "zoom-in" }}
                >
                  <img
                    src={photo}
                    alt={`Photo of ${name}`}
                    style={{ width: 72, height: 72, objectFit: "cover", borderRadius: 8, border: "1px solid #E5E7EB", display: "block" }}
                  />
                </button>
              ) : null}
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <p style={{ margin: 0, fontWeight: 700, fontSize: 14, color: "#0F172A" }}>
                    {name}
                    {item.pieces > 1 ? (
                      <span style={{ fontWeight: 500, color: "#64748B" }}> · {item.pieces} pieces</span>
                    ) : null}
                    {pieceOf[item.id] ? (
                      <span style={{ fontWeight: 600, color: "#2563EB" }}> · {pieceOf[item.id]}</span>
                    ) : null}
                  </p>
                  {answerBadge(item)}
                </div>
                {item.line ? (
                  <LineInfo
                    line={item.line}
                    canChange={canUpdate && (item.line.hasChoice || item.line.needsLineChoice || (item.line.lineOptions || []).length > 1) && !item.handledByShop}
                    onChange={() => setLineItem(item)}
                    canPiece={canUpdate && canChangePiece(item)}
                    onChangePiece={() => setPieceItem(item)}
                    currencySymbol={currencySymbol}
                  />
                ) : null}
                {item.risk ? (
                  <p style={{ margin: "6px 0 0", fontSize: 13, color: "#92400E" }}>
                    <strong>Risk:</strong> {item.risk}
                  </p>
                ) : null}
                {item.shopNote ? (
                  <p style={{ margin: "4px 0 0", fontSize: 13, color: "#334155" }}>
                    <strong>Shop's note:</strong> {item.shopNote}
                  </p>
                ) : null}
                {item.returnReasonLabel ? (
                  <p style={{ margin: "4px 0 0", fontSize: 13, color: "#B91C1C" }}>
                    <strong>Why it goes back:</strong> {item.returnReasonLabel}
                  </p>
                ) : null}
                {item.customerNote ? (
                  <p style={{ margin: "4px 0 0", fontSize: 13, color: "#1D4ED8" }}>
                    <strong>Customer's note:</strong> {item.customerNote}
                  </p>
                ) : null}
                {item.handledByShop ? (
                  <p style={{ margin: "4px 0 0", fontSize: 12, color: "#64748B" }}>
                    Taken off the invoice by the shop.
                  </p>
                ) : null}
                {canCreate && item.canWithdraw && bookingId ? (
                  <div style={{ marginTop: 8 }}>
                    <Button size="sm" variant="danger" onClick={() => setWithdrawItem(item)}>
                      Take off hold
                    </Button>
                  </div>
                ) : null}
                <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 14px", marginTop: 8 }}>
                  <Step label="Put on hold" at={item.heldAt} done />
                  <Step label="Customer answered" at={item.respondedAt} done={item.customerAnswered} />
                  <Step label="Shop resolved" at={item.resolvedAt} done={Boolean(item.resolvedAt)} />
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
