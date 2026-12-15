import { Link } from "react-router-dom";
import { Button } from "../../design-system";
import { useGetRevenueRampShopsQuery } from "../../store/services/api";
import { RAMP_STEP_SPLIT, filterRampShops, rampNextText } from "./rampShops";

const muted = { color: "var(--muted, #6b7280)" };
const cell = { padding: "10px 12px", verticalAlign: "top", textAlign: "left" };

/** All Shops → "New-shop ramp" filter: each shop's 3 ramp orders and which orders used them. */
export default function RampShopsTable({ view, search, zoneId }) {
  const { data, isLoading, isFetching, isError, refetch } = useGetRevenueRampShopsQuery();
  const all = data?.data?.shops ?? [];
  const enabled = data?.data?.enabled;
  const shops = filterRampShops(all, { view, search, zoneId });
  const left = all.filter((s) => !s.finished).length;

  if (isLoading) return <p style={{ ...muted, padding: 16, margin: 0 }}>Loading shops on the ramp…</p>;
  if (isError) {
    return (
      <div style={{ padding: 16 }}>
        <p style={{ ...muted, margin: "0 0 8px" }}>Could not load the shops on the ramp.</p>
        <Button variant="secondary" onClick={() => refetch()}>Retry</Button>
      </div>
    );
  }

  return (
    <div>
      <p style={{ ...muted, fontSize: 13, margin: 0, padding: "12px 12px 4px" }}>
        {all.length === 0
          ? "No shop has joined the new-shop ramp yet."
          : `${all.length} on the ramp, ${left} still have ramp orders left${enabled === false ? " (the ramp is off for new shops — Runtime checks)" : ""}. `
            + "An order uses its step when the shop accepts it or admin assigns it; a step is not given back if the order is cancelled."}
        {isFetching ? " Updating…" : ""}
      </p>
      {all.length === 0 ? null : (
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
          <thead>
            <tr style={{ ...muted, fontSize: 12 }}>
              <th style={cell}>Shop</th>
              <th style={cell}>Zone</th>
              <th style={cell}>Ramp orders used</th>
              <th style={cell}>Orders</th>
            </tr>
          </thead>
          <tbody>
            {shops.length === 0 ? (
              <tr><td colSpan={4} style={{ ...cell, ...muted, textAlign: "center", padding: 24 }}>No shops on the ramp match these filters</td></tr>
            ) : shops.map((s) => (
              <tr key={s.shopAddressId} style={{ borderTop: "1px solid var(--line, #e6e9f0)" }}>
                <td style={{ ...cell, fontWeight: 600 }}>
                  {s.shopId ? (
                    <Link to={`/shop-management/details/${s.shopId}`} style={{ color: "var(--accent)" }}>{s.shopName || `Shop ${s.shopId}`}</Link>
                  ) : (s.shopName || `Shop address ${s.shopAddressId}`)}
                </td>
                <td style={cell}>{s.zoneName || "—"}</td>
                <td style={{ ...cell, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
                  <strong>{s.ordersTaken} of 3</strong>
                  <div style={{ ...muted, color: s.finished ? "var(--muted, #6b7280)" : "var(--success, #047857)" }}>{rampNextText(s)}</div>
                </td>
                <td style={cell}>
                  {s.orders.length === 0 ? (
                    <span style={muted}>None yet</span>
                  ) : (
                    <div style={{ display: "grid", gap: 4 }}>
                      {s.orders.map((o) => (
                        <div key={o.bookingId}>
                          Order {o.step} ({RAMP_STEP_SPLIT[o.step]}):{" "}
                          <Link to={`/orders/details/${o.bookingId}`}>#{o.orderTrackId || o.bookingId}</Link>
                          {o.statusName ? <span style={muted}> · {o.statusName}</span> : null}
                        </div>
                      ))}
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}
    </div>
  );
}
