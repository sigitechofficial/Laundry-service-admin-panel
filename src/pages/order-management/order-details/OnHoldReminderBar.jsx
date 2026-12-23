import { Badge, Button } from "../../../design-system";
import useToaster from "../../../components/ui/Toaster";
import { useAccess } from "../../../utilities/useAccess";
import {
  useGetOrderOnHoldReminderQuery,
  useSendOrderOnHoldReminderMutation,
} from "../../../store/services/api";
import { formatDate } from "../../../utilities/formatters";

const WHO = { system: "automatic", shop: "the shop", admin: "an admin" };

function when(v) {
  return v ? formatDate(v, "DD MMM YYYY, HH:mm") : "—";
}

/**
 * On the order's on-hold card while the customer's answer is awaited:
 * reminders sent, the next automatic one, and "Remind customer" when
 * automatic reminders are off for the shop (push + WhatsApp).
 */
export default function OnHoldReminderBar({ orderId }) {
  const { success, error: showError } = useToaster();
  const { canCreate } = useAccess("orderManagement");
  const { data, isLoading } = useGetOrderOnHoldReminderQuery(orderId, { skip: !orderId });
  const [remind, { isLoading: sending }] = useSendOrderOnHoldReminderMutation();
  const s = data?.data;
  if (isLoading || !s || !s.waitingForCustomer) return null;

  const onRemind = async () => {
    try {
      const res = await remind(orderId).unwrap();
      success(res?.message || "Reminder sent");
    } catch (err) {
      showError(err?.data?.message || "Could not send the reminder");
    }
  };

  return (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 10,
        padding: "12px 14px",
        marginBottom: 14,
        borderRadius: "var(--r-md)",
        background: "var(--warning-bg)",
      }}
    >
      <div style={{ display: "grid", gap: 4, fontSize: 13, minWidth: 0 }}>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
          <strong>Waiting for the customer's answer ({s.waitingItems})</strong>
          <Badge tone={s.automatic ? "success" : "warning"}>
            {s.automatic ? "Automatic reminders" : "Reminders by hand"}
          </Badge>
        </div>
        <span style={{ color: "var(--ink-2)" }}>
          On hold since {when(s.heldAt)}
          {s.lastReminder
            ? ` · Last reminder ${when(s.lastReminder.at)} (${WHO[s.lastReminder.sentBy] || s.lastReminder.sentBy})`
            : " · No reminder yet"}
          {s.automatic
            ? s.nextAutomaticAt
              ? ` · Next automatic ${when(s.nextAutomaticAt)}`
              : ` · All ${s.maxCount} automatic reminders sent`
            : ""}
        </span>
      </div>
      {canCreate && !s.automatic ? (
        <Button size="sm" onClick={onRemind} disabled={sending || !s.canRemind}>
          {sending
            ? "Sending…"
            : s.canRemind
              ? "Remind customer"
              : `Remind again after ${formatDate(s.canRemindFrom, "HH:mm")}`}
        </Button>
      ) : null}
    </div>
  );
}
