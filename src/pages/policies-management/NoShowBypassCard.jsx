import { useEffect, useState } from "react";
import { Button, Field, Input } from "../../design-system";
import { Notice, Toggle } from "../misc-kit";
import { DirectoryFormCard } from "../directory-table/directoryTable";
import useToaster from "../../components/ui/Toaster";
import { useUpdateRuntimeSettingsMutation } from "../../store/services/api";
import { useAccess } from "../../utilities/useAccess";

/**
 * "Customer not available" outside the booked window: on/off, and how long the driver waits
 * after "Arrived". Saves only its own settings.
 */
export default function NoShowBypassCard({ settings }) {
  const { success, error: showError } = useToaster();
  const { canUpdate } = useAccess("policiesManagement");
  const [updateSettings, { isLoading: saving }] = useUpdateRuntimeSettingsMutation();
  const [on, setOn] = useState(false);
  const [minutes, setMinutes] = useState("15");

  useEffect(() => {
    setOn(settings?.noShowBypassEnabled?.value === true);
    setMinutes(String(settings?.noShowBypassMinutes?.value ?? 15));
  }, [settings]);

  const n = Number(minutes);
  const ok = minutes.trim() !== "" && Number.isInteger(n) && n >= 0 && n <= 1440;

  const save = async () => {
    try {
      await updateSettings({ noShowBypassEnabled: on, ...(ok ? { noShowBypassMinutes: n } : {}) }).unwrap();
      success("No-show setting saved.");
    } catch (err) {
      showError(err?.data?.message || "Could not save the no-show setting");
    }
  };

  const wait = n === 0 ? "at once after “Arrived”" : `${n} minute${n === 1 ? "" : "s"} after “Arrived”`;

  return (
    <DirectoryFormCard
      title="No-show outside the booked time"
      hint="For a driver who has arrived but the booked window is another time or another day, past or to come."
    >
      <div style={{ display: "grid", gap: 14 }}>
        <Toggle
          checked={on}
          disabled={!canUpdate}
          onChange={(e) => setOn(e.target.checked)}
          label="Let drivers mark a no-show outside the booked time"
        />
        <div style={{ maxWidth: 320 }}>
          <Field
            label="Wait after “Arrived” (minutes)"
            hint="0 = at once. Up to 1440 (24 hours)"
            error={ok || !on ? undefined : "Whole minutes from 0 to 1440"}
          >
            <Input value={minutes} onChange={(e) => setMinutes(e.target.value)} inputMode="numeric" disabled={!on || !canUpdate} />
          </Field>
        </div>
        <Notice tone={on ? "warning" : "info"}>
          {on
            ? `Outside the booked window the driver can mark “Customer not available” ${ok ? wait : "after the wait above"}. Before the window starts the customer pays no fee, but it still counts as an attempt. Inside the window the no-show policy’s wait applies.`
            : "Drivers can mark “Customer not available” only once the booked window has started and the no-show policy’s wait is over."}
        </Notice>
        {canUpdate ? (
          <div>
            <Button onClick={save} disabled={saving || (on && !ok)}>{saving ? "Saving…" : "Save no-show setting"}</Button>
          </div>
        ) : null}
      </div>
    </DirectoryFormCard>
  );
}
