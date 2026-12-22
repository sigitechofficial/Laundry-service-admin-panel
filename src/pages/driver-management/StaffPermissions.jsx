import styles from "./staffPermissions.module.css";
import { DRIVER_ROLE_ID, GROUPS, MANAGER_ROLE_ID, roleAllows } from "./staffPermissionRules";

/** What a shop staff member may do in the shop app, as switches the admin ticks. */

function lockReason(roleId, groupTitle) {
  if (groupTitle === "Owner only") return "Shop owner only";
  if (String(roleId) === DRIVER_ROLE_ID) return "Managers only";
  return "Not for this role";
}

export default function StaffPermissions({ roleId, value, onChange, loading = false }) {
  const role = String(roleId || DRIVER_ROLE_ID);
  const isManager = role === MANAGER_ROLE_ID;

  const toggle = (key) => {
    if (!roleAllows(role, key)) return;
    onChange?.({ ...value, [key]: !value?.[key] });
  };

  return (
    <section className={styles.wrap} aria-label="What they can do in the shop app">
      <div className={styles.head}>
        <span className={styles.title}>What they can do in the shop app</span>
        <span className={styles.sub}>
          {isManager
            ? "A manager runs the shop's orders. Money and shop settings stay with the shop owner."
            : "A driver only does the pickups and deliveries given to them."}
        </span>
      </div>
      {loading ? (
        <p className={styles.sub}>Loading permissions…</p>
      ) : (
        GROUPS.map((group) => (
          <fieldset key={group.title} className={styles.group}>
            <legend className={styles.legend}>{group.title}</legend>
            {group.items.map((item) => {
              const allowed = roleAllows(role, item.key);
              const checked = allowed && value?.[item.key] === true;
              const id = `perm-${item.key}`;
              return (
                <label
                  key={item.key}
                  htmlFor={id}
                  className={`${styles.row} ${allowed ? "" : styles.locked}`}
                >
                  <input
                    id={id}
                    type="checkbox"
                    checked={checked}
                    disabled={!allowed}
                    onChange={() => toggle(item.key)}
                  />
                  <span className={styles.text}>
                    <span className={styles.label}>
                      {item.label}
                      {!allowed && <span className={styles.tag}>{lockReason(role, group.title)}</span>}
                    </span>
                    <span className={styles.help}>{item.help}</span>
                  </span>
                </label>
              );
            })}
          </fieldset>
        ))
      )}
      <p className={styles.note}>Changes reach the shop app the next time they open it or sign in.</p>
    </section>
  );
}
