import { Link } from "react-router-dom";
import { Badge } from "../../design-system";
import { Toggle } from "../misc-kit";
import useToaster from "../../components/ui/Toaster";
import {
  useGetShopOnHoldReminderQuery,
  useSetShopOnHoldReminderMutation,
} from "../../store/services/api";
import { useAccess } from "../../utilities/useAccess";

const CARD = {
  padding: 16,
  border: "1px solid #e6e9f0",
  borderRadius: 16,
  background: "#fff",
  boxShadow: "0 1px 2px rgba(16, 21, 31, 0.04)",
};
const HINT = { margin: "4px 0 0", fontSize: 13, color: "var(--muted)", lineHeight: 1.5 };

/**
 * Automatic on-hold reminders for this shop. Off: the shop app and the order
 * page show "Remind customer" so the shop or an admin reminds by hand.
 */
export default function ShopOnHoldReminderCard({ businessId }) {
  const { success, error: showError } = useToaster();
  const { data, isLoading, isError } = useGetShopOnHoldReminderQuery(businessId, { skip: !businessId });
  const [setSetting, { isLoading: saving }] = useSetShopOnHoldReminderMutation();
  const s = data?.data;
  const { canUpdate } = useAccess("shopManagement");

  const onToggle = async (e) => {
    const next = e.target.checked;
    try {
      const res = await setSetting({ businessId, onHoldAutoReminder: next }).unwrap();
      success(res?.message || "Saved");
    } catch (err) {
      showError(err?.data?.message || "Could not save");
    }
  };

  const automatic = s ? s.automaticGlobal && s.onHoldAutoReminder : false;

  return (
    <div style={CARD}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <strong>On-hold reminders</strong>
        {s ? (
          <Badge tone={automatic ? "success" : "warning"}>{automatic ? "Automatic" : "By hand"}</Badge>
        ) : null}
      </div>
      {isLoading ? (
        <p style={HINT}>Loading…</p>
      ) : isError || !s ? (
        <p style={HINT}>Could not load this shop's reminder setting.</p>
      ) : (
        <>
          <p style={HINT}>
            When this shop puts items on hold and the customer has not answered, remind the customer
            (push notification + WhatsApp).
          </p>
          <div style={{ marginTop: 12 }}>
            <Toggle
              checked={s.onHoldAutoReminder}
              onChange={onToggle}
              disabled={saving || !canUpdate}
              label="Remind customers automatically for this shop"
            />
          </div>
          <p style={HINT}>
            {!s.automaticGlobal
              ? "Automatic reminders are off for all shops ("
              : s.onHoldAutoReminder
                ? `Every ${s.afterHours} hour${s.afterHours === 1 ? "" : "s"}, ${s.maxCount} at most (`
                : "Off: the shop app and the order page show \"Remind customer\" for this shop ("}
            <Link to="/policies-management/runtime-checks">Runtime checks</Link>).
          </p>
        </>
      )}
    </div>
  );
}
