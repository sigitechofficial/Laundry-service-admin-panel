import { Badge } from "../../../design-system";
import { formatMoney } from "../../../utilities/formatters";
import { returnedBreakdown } from "../../../shared/onHoldAdmin";

const wrap = {
  border: "1px solid #FECACA",
  background: "#FFFBFB",
  borderRadius: 10,
  padding: 12,
  display: "grid",
  gap: 10,
};
const row = { display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, fontSize: 13 };
const num = { fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", textAlign: "right" };
const muted = { color: "#64748B" };

/**
 * Payment card: items sent back uncleaned after an on-hold, each with its pieces, price,
 * add-ons and what it took off the bill (or will, once the shop finishes the hold).
 */
export default function ReturnedItemsBreakdown({ items, currencySymbol }) {
  const data = returnedBreakdown(items);
  if (!data.rows.length) return null;
  const money = (v) => (v == null ? "—" : formatMoney(v, currencySymbol));
  return (
    <div style={wrap}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <p style={{ margin: 0, fontSize: 13, fontWeight: 700, color: "#991B1B" }}>
          Returned uncleaned (on hold)
        </p>
        <span style={{ fontSize: 12, ...muted }}>
          {data.rows.length} item{data.rows.length === 1 ? "" : "s"} · {data.pieces} piece{data.pieces === 1 ? "" : "s"}
        </span>
      </div>

      {data.rows.map((r) => (
        <div key={r.id} style={{ display: "grid", gap: 4, paddingTop: 8, borderTop: "1px dashed #FECACA" }}>
          <div style={row}>
            <span style={{ minWidth: 0, fontWeight: 600, color: "#0F172A" }}>
              {r.name}
              {r.piece ? <span style={{ fontWeight: 500, color: "#2563EB" }}> · {r.piece}</span> : null}
            </span>
            {r.status === "pending" ? (
              <Badge tone="warning">Comes off when the shop finishes</Badge>
            ) : (
              <Badge tone="danger">Off the bill</Badge>
            )}
          </div>
          <div style={row}>
            <span style={muted}>
              {r.unitPrice != null ? `${r.pieces} × ${money(r.unitPrice)}` : `${r.pieces} piece${r.pieces === 1 ? "" : "s"}`}
            </span>
            <span style={num}>{r.itemAmount != null ? money(r.itemAmount) : ""}</span>
          </div>
          {r.addOns.map((a, i) => (
            <div key={`${r.id}-a${i}`} style={row}>
              <span style={muted}>
                + {a.name} · {a.units} × {money(a.price)}
              </span>
              <span style={num}>{money(a.amount)}</span>
            </div>
          ))}
          <div style={{ ...row, fontWeight: 700 }}>
            <span>{r.status === "pending" ? "Will come off" : "Taken off"}</span>
            <span style={{ ...num, color: "#B91C1C" }}>−{money(r.amount)}</span>
          </div>
          {r.reason ? (
            <p style={{ margin: 0, fontSize: 12, color: "#B91C1C" }}>
              <strong>Customer's reason:</strong> {r.reason}
            </p>
          ) : null}
          {r.customerNote ? (
            <p style={{ margin: 0, fontSize: 12, color: "#1D4ED8" }}>
              <strong>Customer's note:</strong> {r.customerNote}
            </p>
          ) : null}
          {r.estimated && r.status === "removed" ? (
            <p style={{ margin: 0, fontSize: 11, ...muted }}>
              Worked out from the line the hold was on (removed before amounts were saved).
            </p>
          ) : null}
        </div>
      ))}

      <div style={{ display: "grid", gap: 4, paddingTop: 8, borderTop: "1px solid #FECACA" }}>
        {data.removedTotal > 0 || !data.pendingTotal ? (
          <div style={{ ...row, fontWeight: 700 }}>
            <span>Total taken off the bill</span>
            <span style={{ ...num, color: "#B91C1C" }}>−{money(data.removedTotal)}</span>
          </div>
        ) : null}
        {data.pendingTotal > 0 ? (
          <div style={{ ...row, fontWeight: 700 }}>
            <span>Still to come off</span>
            <span style={{ ...num, color: "#B45309" }}>−{money(data.pendingTotal)}</span>
          </div>
        ) : null}
        {data.anyUnknown ? (
          <p style={{ margin: 0, fontSize: 11, ...muted }}>— amount not known for an older hold.</p>
        ) : null}
      </div>
    </div>
  );
}
