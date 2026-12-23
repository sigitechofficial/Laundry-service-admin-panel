import { useState } from "react";
import { Badge, Button } from "../../../design-system";
import { useGetCustomerOutstandingFeesQuery } from "../../../store/services/api";
import { DATE_TIME_FORMAT, formatDate } from "../../../utilities/formatters";
import {
  CollectedWhere,
  FeeHistoryModal,
  FeeShares,
  FeeStatusBadges,
  SmallLink,
  WaiveFeeModal,
} from "./unpaidFeesShared";
import {
  UNPAID_FEES_PATH,
  feeTypeLabel,
  orderLabel,
  orderPath,
  shopSettlementPath,
  useFeeMoney,
} from "./unpaidFees";
import { useAccess } from "../../../utilities/useAccess";

const PANEL = {
  padding: 16,
  border: "1px solid #e6e9f0",
  borderRadius: 16,
  background: "#fff",
  boxShadow: "0 1px 2px rgba(16, 21, 31, 0.04)",
};

const CELL = { padding: 8, verticalAlign: "top" };
const PAGE_SIZE = 10;

/** Customer detail tab: what this customer still owes from earlier orders, and the full fee list. */
export default function CustomerUnpaidFeesPanel({ customerId }) {
  const { canCreate } = useAccess("customerManagement", { allZones: true });
  const money = useFeeMoney();
  const [page, setPage] = useState(1);
  const [historyFee, setHistoryFee] = useState(null);
  const [waiveFee, setWaiveFee] = useState(null);
  const { data, isFetching, isError } = useGetCustomerOutstandingFeesQuery(
    { customerId, page, limit: PAGE_SIZE },
    { skip: !customerId }
  );

  if (isError) return <div style={PANEL}><p style={{ margin: 0, color: "#b42318" }}>Could not load unpaid fees.</p></div>;
  const payload = data?.data;
  if (!payload) return <div style={PANEL}><p style={{ margin: 0 }}>{isFetching ? "Loading…" : ""}</p></div>;

  const summary = payload.summary || {};
  const rows = Array.isArray(payload.rows) ? payload.rows : [];
  const pages = Math.max(1, Number(payload.pagination?.pages) || 1);
  const owes = Number(summary.total) > 0;
  const threshold = Number(summary.blockThreshold) || 0;

  return (
    <div style={{ display: "grid", gap: 16, gridTemplateColumns: "minmax(0, 1fr)" }}>
      <div style={PANEL}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 24, alignItems: "flex-start" }}>
          <div>
            <p style={{ margin: 0, fontSize: 12, color: "var(--ink-2)", textTransform: "uppercase", letterSpacing: 0.4, fontWeight: 700 }}>Owed from earlier orders</p>
            <p style={{ margin: "4px 0 0", fontSize: 28, fontWeight: 800, color: owes ? "#B45309" : undefined }}>
              {money(summary.total || 0, summary.currency)}
            </p>
            <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--ink-2)" }}>
              {owes
                ? `From ${summary.orderCount || 0} ${Number(summary.orderCount) === 1 ? "order" : "orders"} · added to the customer's next bill`
                : "Nothing owed"}
            </p>
          </div>
          <div>
            <p style={{ margin: 0, fontSize: 12, color: "var(--ink-2)", textTransform: "uppercase", letterSpacing: 0.4, fontWeight: 700 }}>Cash orders</p>
            <p style={{ margin: "6px 0 0" }}>
              {summary.cashBlocked ? <Badge tone="danger">Blocked</Badge> : <Badge tone="success">Allowed</Badge>}
            </p>
            <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--ink-2)" }}>
              {threshold > 0
                ? `Blocked when fees from ${threshold} or more orders are unpaid`
                : "Cash is never blocked for unpaid fees"}
            </p>
          </div>
        </div>
        {summary.message ? (
          <p style={{ margin: "12px 0 0", fontSize: 13 }}>{summary.message}</p>
        ) : null}
        <p style={{ margin: "12px 0 0", fontSize: 12, color: "var(--ink-2)" }}>
          Each fee belongs to the shop of the order it came from. See all customers on the{" "}
          <SmallLink to={UNPAID_FEES_PATH}>Customer Fees</SmallLink> page.
        </p>
      </div>

      <div style={PANEL}>
        <h2 style={{ margin: "0 0 12px", fontSize: 16, fontWeight: 700 }}>All fees</h2>
        {rows.length === 0 ? (
          <p style={{ margin: 0, color: "var(--ink-2)" }}>No unpaid fees recorded for this customer.</p>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
              <thead>
                <tr style={{ textAlign: "left", color: "var(--ink-2)", fontSize: 12 }}>
                  <th style={CELL}>Date</th>
                  <th style={CELL}>Fee</th>
                  <th style={CELL}>From order / shop</th>
                  <th style={CELL}>Status</th>
                  <th style={CELL}>Collected</th>
                  <th style={{ ...CELL, textAlign: "right" }}>Amount</th>
                  <th style={CELL} />
                </tr>
              </thead>
              <tbody>
                {rows.map((f) => (
                  <tr key={f.id} style={{ borderTop: "1px solid #eef0f4" }}>
                    <td style={{ ...CELL, whiteSpace: "nowrap" }}>{formatDate(f.createdAt, DATE_TIME_FORMAT)}</td>
                    <td style={CELL}>
                      <div style={{ fontWeight: 600 }}>{feeTypeLabel(f)}</div>
                      {f.reason ? <div style={{ fontSize: 12, color: "var(--ink-2)" }}>{f.reason}</div> : null}
                    </td>
                    <td style={CELL}>
                      <SmallLink to={orderPath(f.sourceBookingId)}>{orderLabel(f.sourceOrderTrackId, f.sourceBookingId) || "—"}</SmallLink>
                      <div style={{ fontSize: 12 }}>
                        {f.sourceShopName ? (
                          <SmallLink to={shopSettlementPath(f.sourceShopId)}>{f.sourceShopName}</SmallLink>
                        ) : (
                          <span style={{ color: "var(--ink-2)" }}>No shop — platform keeps it</span>
                        )}
                      </div>
                    </td>
                    <td style={CELL}>
                      <FeeStatusBadges fee={f} />
                      {f.status === "waived" && f.waiveReason ? (
                        <div style={{ fontSize: 12, color: "var(--ink-2)", marginTop: 4 }}>{f.waiveReason}</div>
                      ) : null}
                    </td>
                    <td style={{ ...CELL, fontSize: 13 }}><CollectedWhere fee={f} /></td>
                    <td style={{ ...CELL, textAlign: "right", fontWeight: 600, whiteSpace: "nowrap" }}>{money(f.amount, f.currency)}<FeeShares fee={f} /></td>
                    <td style={{ ...CELL, whiteSpace: "nowrap", textAlign: "right" }}>
                      <div style={{ display: "inline-flex", gap: 6 }}>
                        <Button size="sm" variant="secondary" onClick={() => setHistoryFee(f)}>History</Button>
                        {canCreate && f.status === "open" ? (
                          <Button size="sm" variant="ghost" onClick={() => setWaiveFee(f)}>Waive</Button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {pages > 1 && (
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 12 }}>
            <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
            <span style={{ alignSelf: "center", fontSize: 13 }}>{page} / {pages}</span>
            <Button size="sm" variant="secondary" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Next</Button>
          </div>
        )}
      </div>

      <FeeHistoryModal fee={historyFee} onClose={() => setHistoryFee(null)} />
      <WaiveFeeModal fee={waiveFee} onClose={() => setWaiveFee(null)} />
    </div>
  );
}
