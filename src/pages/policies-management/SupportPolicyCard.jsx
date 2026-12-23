import { useEffect, useMemo, useState } from "react";
import { Button, Field, Input } from "../../design-system";
import { Toggle } from "../misc-kit";
import { DirectoryFormCard } from "../directory-table/directoryTable";
import useToaster from "../../components/ui/Toaster";
import { useUpdateRuntimeSettingsMutation } from "../../store/services/api";
import { useAccess } from "../../utilities/useAccess";

/** "Support: shop reply time (hours)" → "Shop reply time (hours)". */
function shortLabel(label = "") {
  const text = String(label).replace(/^[^:]+:\s*/, "");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * One group of runtime settings, rendered from what the API returns: a new setting in the
 * group shows up here without a code change, and a server without the group shows nothing.
 * Saves only its own settings; the server checks the limits and explains a wrong value.
 */
export function SettingsGroupCard({ settings, group, title, hint, name }) {
  const { success, error: showError } = useToaster();
  const { canUpdate } = useAccess("policiesManagement");
  const [updateSettings, { isLoading: saving }] = useUpdateRuntimeSettingsMutation();
  const defs = useMemo(
    () => Object.values(settings || {}).filter((s) => s?.group === group),
    [settings, group]
  );
  const [values, setValues] = useState({});

  useEffect(() => {
    const next = {};
    defs.forEach((d) => {
      next[d.key] = d.type === "boolean" ? Boolean(d.value) : String(d.value ?? "");
    });
    setValues(next);
  }, [defs]);

  if (!defs.length) return null;

  const invalid = defs.filter(
    (d) => d.type === "integer" && !/^\d+$/.test(String(values[d.key] ?? "").trim())
  );

  const save = async () => {
    if (invalid.length) {
      showError(`${shortLabel(invalid[0].label)} must be a whole number`);
      return;
    }
    const body = {};
    defs.forEach((d) => {
      body[d.key] = d.type === "boolean" ? Boolean(values[d.key]) : Number(values[d.key]);
    });
    try {
      await updateSettings(body).unwrap();
      success(`${title} saved.`);
    } catch (err) {
      showError(err?.data?.message || `Could not save the ${name}`);
    }
  };

  const toggles = defs.filter((d) => d.type === "boolean");
  const numbers = defs.filter((d) => d.type !== "boolean");

  return (
    <DirectoryFormCard
      title={title}
      hint={hint}
    >
      <div style={{ display: "grid", gap: 14 }}>
        {toggles.map((d) => (
          <div key={d.key}>
            <Toggle
              checked={Boolean(values[d.key])}
              disabled={!canUpdate}
              onChange={(e) => setValues((v) => ({ ...v, [d.key]: e.target.checked }))}
              label={shortLabel(d.label)}
            />
            {d.description ? (
              <p className="jd-field__hint" style={{ margin: "6px 0 0" }}>
                {d.description}
              </p>
            ) : null}
          </div>
        ))}
        <div
          style={{
            display: "grid",
            gap: 14,
            gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 260px), 1fr))",
          }}
        >
          {numbers.map((d) => (
            <Field
              key={d.key}
              label={shortLabel(d.label)}
              hint={d.description}
              error={invalid.includes(d) ? "A whole number" : undefined}
            >
              <Input
                id={`${group}-${d.key}`}
                type="number"
                min={0}
                step={1}
                inputMode="numeric"
                value={values[d.key] ?? ""}
                disabled={!canUpdate}
                onChange={(e) => setValues((v) => ({ ...v, [d.key]: e.target.value }))}
                style={{ maxWidth: 160 }}
              />
            </Field>
          ))}
        </div>
        {canUpdate ? (
          <div>
            <Button onClick={save} disabled={saving}>
              {saving ? "Saving…" : `Save ${name}`}
            </Button>
          </div>
        ) : null}
      </div>
    </DirectoryFormCard>
  );
}

/** Report windows, reopen window, shop reply time, photos per message, reply promises. */
export default function SupportPolicyCard({ settings }) {
  return (
    <SettingsGroupCard
      settings={settings}
      group="support"
      title="Support policy"
      name="support policy"
      hint="Support tickets: who can open them, report windows, reply times and photos. Changes apply straight away."
    />
  );
}

/** What customers see while their driver has other stops before them. */
export function LiveTrackingCard({ settings }) {
  return (
    <SettingsGroupCard
      settings={settings}
      group="live_tracking"
      title="Live tracking"
      name="live tracking"
      hint="What customers see while their driver has several stops. Changes apply straight away."
    />
  );
}
