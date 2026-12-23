import { useEffect, useState } from "react";
import { Button, Field, Input } from "../../design-system";
import { Notice, Toggle } from "../misc-kit";
import { DirectoryFormCard } from "../directory-table/directoryTable";
import useToaster from "../../components/ui/Toaster";
import { useUpdateRuntimeSettingsMutation } from "../../store/services/api";
import { useAccess } from "../../utilities/useAccess";
import ReadOnlyFields from "../services-management/ReadOnlyFields";

const muted = { fontSize: 13, color: "var(--muted, #6b7280)", margin: 0 };

function intIn(value, min, max) {
  const n = Number(value);
  return Number.isInteger(n) && n >= min && n <= max;
}

/**
 * Reminders to customers who have not answered items a shop put on hold:
 * automatic on/off, hours before each reminder, and how many at most.
 * A shop switched off (Shop details) is reminded by hand instead: the shop
 * app and the order page show "Remind customer". Saves only its own settings.
 */
export default function OnHoldRemindersCard({ settings }) {
  const { success, error: showError } = useToaster();
  const { canUpdate } = useAccess("policiesManagement");
  const [updateSettings, { isLoading: saving }] = useUpdateRuntimeSettingsMutation();
  const [enabled, setEnabled] = useState(true);
  const [hours, setHours] = useState("6");
  const [maxCount, setMaxCount] = useState("3");

  useEffect(() => {
    setEnabled(settings?.onHoldAutoReminderEnabled?.value !== false);
    setHours(String(settings?.onHoldReminderAfterHours?.value ?? 6));
    setMaxCount(String(settings?.onHoldReminderMaxCount?.value ?? 3));
  }, [settings]);

  const hoursOk = intIn(hours, 1, 168);
  const maxOk = intIn(maxCount, 1, 10);

  const save = async () => {
    try {
      await updateSettings({
        onHoldAutoReminderEnabled: enabled,
        onHoldReminderAfterHours: Number(hours),
        onHoldReminderMaxCount: Number(maxCount),
      }).unwrap();
      success("On-hold reminder settings saved.");
    } catch (err) {
      showError(err?.data?.message || "Could not save the on-hold reminder settings");
    }
  };

  const h = Number(hours) || 0;
  const n = Number(maxCount) || 0;

  return (
    <DirectoryFormCard
      title="On-hold reminders to customers"
      hint="When a shop puts items on hold, the customer must answer before cleaning carries on. A reminder is a push notification and a WhatsApp message."
    >
      <div style={{ display: "grid", gap: 14 }}>
        <Toggle
          checked={enabled}
          disabled={!canUpdate}
          onChange={(e) => setEnabled(e.target.checked)}
          label="Send reminders automatically"
        />
        <div style={{ display: "grid", gap: 14, gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 220px), 1fr))" }}>
          <Field
            label="Hours before each reminder"
            hint="After the hold, then after each reminder (1–168)"
            error={hoursOk ? undefined : "Whole hours from 1 to 168"}
          >
            <Input value={hours} onChange={(e) => setHours(e.target.value)} inputMode="numeric" disabled={!enabled || !canUpdate} />
          </Field>
          <Field
            label="Most reminders per hold"
            hint="Automatic reminders stop after this many (1–10)"
            error={maxOk ? undefined : "A whole number from 1 to 10"}
          >
            <Input value={maxCount} onChange={(e) => setMaxCount(e.target.value)} inputMode="numeric" disabled={!enabled || !canUpdate} />
          </Field>
        </div>
        <Notice tone={enabled ? "info" : "warning"}>
          {enabled
            ? `Unanswered holds get a reminder ${h} hour${h === 1 ? "" : "s"} after the hold, then every ${h} hour${h === 1 ? "" : "s"}, ${n} at most. Shops switched off in Shop details are reminded by hand instead ("Remind customer" in the shop app and on the order page).`
            : "Off for every shop: the shop app and the order page show \"Remind customer\" so the shop or an admin can remind by hand."}
        </Notice>
        <p style={muted}>A reminder by hand can be sent once every 30 minutes for an order.</p>
        {canUpdate ? (
          <div>
            <Button onClick={save} disabled={saving || !hoursOk || !maxOk}>
              {saving ? "Saving…" : "Save on-hold reminders"}
            </Button>
          </div>
        ) : null}
      </div>
    </DirectoryFormCard>
  );
}
