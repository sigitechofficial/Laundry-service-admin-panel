import dirStyles from "./PoliciesDirectory.module.css";
import { Notice } from "../misc-kit";
import { DirectoryDotPill } from "../directory-table/directoryTable";
import { formatPolicyDate, policyDatesText } from "./policyUtils";
import { chargesNothing, NO_FEE, policyState } from "./policyRules";

export function PolicyIdentity({ primary, secondary }) {
  return (
    <div className={dirStyles.identity}>
      <span className={dirStyles.primary}>{primary || "—"}</span>
      {secondary ? <span className={dirStyles.secondary}>{secondary}</span> : null}
    </div>
  );
}

export function PolicyMoney({ children }) {
  return <span className={dirStyles.money}>{children}</span>;
}

export function PolicyMeta({ children }) {
  return <span className={dirStyles.meta}>{children}</span>;
}

export function PolicyDetailRow({ label, value }) {
  return (
    <div className={dirStyles.detailRow}>
      <span className={dirStyles.detailLabel}>{label}</span>
      <span className={dirStyles.detailValue}>{value ?? "—"}</span>
    </div>
  );
}

export function PolicyDetailSection({ title, children }) {
  return (
    <div className={dirStyles.detailSection}>
      <h4 className={dirStyles.detailTitle}>{title}</h4>
      <div className={dirStyles.detailBody}>{children}</div>
    </div>
  );
}

export function PolicyDetailStack({ children }) {
  return <div className={dirStyles.detailStack}>{children}</div>;
}

/** Status for the list: in use / scheduled / expired / off, with its dates underneath. */
export function PolicyStatus({ policy }) {
  const state = policyState(policy);
  return (
    <div className={dirStyles.status}>
      <DirectoryDotPill tone={state.tone}>{state.label}</DirectoryDotPill>
      <span className={dirStyles.secondary}>{policyDatesText(policy)}</span>
    </div>
  );
}

/** The fees of a policy in the list, one line per stage. */
export function PolicyFeeSummary({ lines }) {
  return (
    <dl className={dirStyles.summary}>
      {(lines || []).map((line) => (
        <div key={line.label} className={dirStyles.summaryLine}>
          <dt>{line.label}</dt>
          <dd>
            <strong className={line.value === NO_FEE ? dirStyles.noFee : undefined}>{line.value}</strong>
            {line.note ? <span>{line.note}</span> : null}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** The rules of a policy as readable cards (view popup and form preview). */
export function PolicyRuleCards({ groups }) {
  return (
    <div className={dirStyles.ruleCards}>
      {(groups || []).map((group) => (
        <section key={group.title} className={dirStyles.ruleCard}>
          <h4 className={dirStyles.ruleTitle}>{group.title}</h4>
          <dl className={dirStyles.ruleList}>
            {group.items.map((rule) => (
              <div key={rule.label}>
                <dt>{rule.label}</dt>
                <dd>{rule.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}

/** Everything the view popup shows for one policy. */
export function PolicyView({ policy, zoneName, currencyLabel, summary, groups }) {
  const state = policyState(policy);
  return (
    <div className={dirStyles.detailStack}>
      <div className={dirStyles.viewHead}>
        <div className={dirStyles.identity}>
          <span className={dirStyles.viewName}>{policy.name || `Policy #${policy.id}`}</span>
          <span className={dirStyles.secondary}>
            {[zoneName, currencyLabel, policyDatesText(policy)].filter(Boolean).join(" · ")}
          </span>
          {policy.description ? <span className={dirStyles.viewText}>{policy.description}</span> : null}
        </div>
        <div className={dirStyles.viewPills}>
          <DirectoryDotPill tone={state.tone}>{state.label}</DirectoryDotPill>
          {policy.isDefault ? <DirectoryDotPill tone="info">Default</DirectoryDotPill> : null}
        </div>
      </div>
      {chargesNothing(summary) ? (
        <Notice tone="warning">No fee is set in this policy, so customers are charged nothing.</Notice>
      ) : null}
      <PolicyRuleCards groups={groups} />
      <p className={dirStyles.footNote}>
        Policy #{policy.id} · last changed {formatPolicyDate(policy.updatedAt)}. An order keeps the policy it
        was booked with, so a change here applies to new orders.
      </p>
    </div>
  );
}
