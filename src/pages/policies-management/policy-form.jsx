import { Controller } from "react-hook-form";
import dayjs from "dayjs";
import { Field, Input, Select } from "../../design-system";
import { Notice } from "../misc-kit";
import dirStyles from "./PoliciesDirectory.module.css";
import { PolicyRuleCards } from "./policy-ui";
import { chargesNothing, inputValue } from "./policyRules";

/** One titled block of a policy form. */
export function PolicyFormSection({ title, description, children }) {
  return (
    <section className={dirStyles.formSection}>
      <div>
        <h3 className={dirStyles.formTitle}>{title}</h3>
        {description ? <p className={dirStyles.formHint}>{description}</p> : null}
      </div>
      {children}
    </section>
  );
}

export function PolicyFormGrid({ children }) {
  return <div className={dirStyles.formGrid}>{children}</div>;
}

/**
 * A number box with its unit shown in it (£, %, days). 0 is a real value and stays visible.
 * `whole` allows only whole numbers.
 */
export function PolicyNumberField({ control, name, label, hint, unit, prefix, required, whole, min = 0, max }) {
  return (
    <Controller
      name={name}
      control={control}
      rules={{
        validate: (value) => {
          if (!inputValue(value).trim()) return required ? `${label}: enter a number (0 for none)` : true;
          const n = Number(value);
          if (!Number.isFinite(n)) return `${label} must be a number`;
          if (n < min) return min > 0 ? `${label} must be at least ${min}` : `${label} can't be negative`;
          if (max !== undefined && n > max) return `${label} can't be more than ${max}`;
          if (whole && !Number.isInteger(n)) return `${label} must be a whole number`;
          return true;
        },
      }}
      render={({ field: { onChange, value, ref }, fieldState: { error } }) => (
        <Field label={label} hint={hint} error={error?.message} htmlFor={`policy-${name}`}>
          <div className={dirStyles.unitInput}>
            {prefix ? <span aria-hidden="true">{prefix}</span> : null}
            <Input
              ref={ref}
              id={`policy-${name}`}
              type="number"
              inputMode={whole ? "numeric" : "decimal"}
              min={min}
              max={max}
              step={whole ? 1 : "any"}
              value={inputValue(value)}
              error={Boolean(error)}
              onChange={(e) => onChange(e.target.value)}
              // A mouse wheel over the box must not change a fee.
              onWheel={(e) => e.currentTarget.blur()}
            />
            {unit ? <span aria-hidden="true">{unit}</span> : null}
          </div>
        </Field>
      )}
    />
  );
}

/** A yes/no setting with its explanation next to it (not hidden in a tooltip). */
export function PolicySwitchField({ control, name, label, hint }) {
  return (
    <Controller
      name={name}
      control={control}
      render={({ field: { onChange, value } }) => (
        <label className={dirStyles.switchRow}>
          <input type="checkbox" checked={Boolean(value)} onChange={(e) => onChange(e.target.checked)} />
          <span>
            <strong>{label}</strong>
            {hint ? <small>{hint}</small> : null}
          </span>
        </label>
      )}
    />
  );
}

export function PolicySelectField({ control, name, label, hint, options, onPicked }) {
  return (
    <Controller
      name={name}
      control={control}
      render={({ field: { onChange, value } }) => (
        <Field label={label} hint={hint}>
          <Select
            aria-label={label}
            value={value}
            onChange={(next) => {
              onChange(next);
              onPicked?.(next);
            }}
            options={options}
          />
        </Field>
      )}
    />
  );
}

function PolicyDateField({ control, name, label, hint }) {
  return (
    <Controller
      name={name}
      control={control}
      render={({ field: { onChange, value } }) => (
        <Field label={label} hint={hint}>
          <Input
            type="date"
            value={value && dayjs(value).isValid() ? dayjs(value).format("YYYY-MM-DD") : ""}
            onChange={(e) => onChange(e.target.value ? dayjs(e.target.value) : null)}
          />
        </Field>
      )}
    />
  );
}

/** Name, zone, dates and status: the same for every policy type. */
export function PolicyBasicsSection({ control, editing, zoneOptions, onZonePicked, currencyLabel }) {
  return (
    <PolicyFormSection title="About this policy">
      <PolicyFormGrid>
        <Controller
          name="name"
          control={control}
          rules={{ required: "Policy name is required" }}
          render={({ field: { onChange, value }, fieldState: { error } }) => (
            <Field label="Policy name" hint={editing ? undefined : "Given automatically."} error={error?.message}>
              <Input value={value || ""} onChange={(e) => onChange(e.target.value)} disabled={!editing} />
            </Field>
          )}
        />
        <Controller
          name="zoneId"
          control={control}
          rules={{ required: "Zone is required" }}
          render={({ field: { onChange, value }, fieldState: { error } }) => (
            <Field
              label="Zone"
              error={error?.message}
              hint={
                editing
                  ? "The zone stays as it was created. Add a new policy for another zone."
                  : currencyLabel
                    ? `Fees are in ${currencyLabel}.`
                    : "The zone also sets the currency."
              }
            >
              <Select
                aria-label="Zone"
                value={value || ""}
                disabled={Boolean(editing)}
                onChange={(next) => {
                  const zoneId = String(next ?? "");
                  onChange(zoneId);
                  if (zoneId) onZonePicked(zoneId);
                }}
                options={zoneOptions}
                placeholder="Select zone"
              />
            </Field>
          )}
        />
        <PolicyDateField control={control} name="effectiveFrom" label="Starts on" />
        <PolicyDateField control={control} name="effectiveTo" label="Ends on" hint="Leave empty for no end date." />
      </PolicyFormGrid>
      <Controller
        name="description"
        control={control}
        render={({ field: { onChange, value } }) => (
          <Field label="Note (optional)">
            <Input
              placeholder="For your team, customers don't see it"
              value={value || ""}
              onChange={(e) => onChange(e.target.value)}
            />
          </Field>
        )}
      />
      <PolicyFormGrid>
        <PolicySwitchField
          control={control}
          name="isActive"
          label="Policy is on"
          hint="Off = new orders in this zone don't use it."
        />
        <PolicySwitchField
          control={control}
          name="isDefault"
          label="Default for this zone"
          hint="Used first when a zone has more than one policy."
        />
      </PolicyFormGrid>
    </PolicyFormSection>
  );
}

/** What the settings on screen mean, updated while the admin types. */
export function PolicyFormPreview({ summary, groups }) {
  return (
    <PolicyFormSection title="Check before you save" description="This is how the policy will work with the settings above.">
      {chargesNothing(summary) ? (
        <Notice tone="warning">No fee is set, so customers will be charged nothing.</Notice>
      ) : null}
      <PolicyRuleCards groups={groups} />
      <p className={dirStyles.footNote}>Orders already booked keep the policy they were booked with.</p>
    </PolicyFormSection>
  );
}
