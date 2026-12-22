import { useEffect, useId, useMemo, useRef, useState } from "react";
import css from "./ShopPicker.module.css";
import { shopPickerItem } from "./shopPickerItem";

/**
 * Choose a shop for a new staff member: search by name, owner, zone, area,
 * city, address or id, and see each shop's details before picking it.
 * `shops` are AllShopsData rows (admin/getShopsData); `value` is the shop's
 * business id (row.id) as a string.
 */

function placeLine(item) {
  return [item.zone && `Zone ${item.zone}`, item.area, item.city].filter(Boolean).join(" · ");
}

function initials(name) {
  const parts = String(name).split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] || "") + (parts[1]?.[0] || "")).toUpperCase() || "S";
}

function matches(item, q) {
  if (!q) return true;
  const hay = [
    item.id,
    item.name,
    item.ownerName,
    item.ownerEmail,
    item.ownerPhone,
    item.zone,
    item.area,
    item.city,
    item.address,
  ]
    .join(" ")
    .toLowerCase();
  return q
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => hay.includes(word));
}

function PinIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 21s-7-6.1-7-11.5A7 7 0 0 1 19 9.5C19 14.9 12 21 12 21Z" />
      <circle cx="12" cy="9.5" r="2.5" />
    </svg>
  );
}

function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

function Chevron({ open }) {
  return (
    <svg className={`${css.chev} ${open ? css.chevOpen : ""}`} viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 12l5 5L20 6" />
    </svg>
  );
}

export default function ShopPicker({
  shops = [],
  value,
  onChange,
  loading = false,
  error = false,
  disabled = false,
  placeholder = "Select shop",
  fallbackLabel,
  "aria-label": ariaLabel = "Shop",
}) {
  const uid = useId();
  const listId = `${uid}-list`;
  const wrapRef = useRef(null);
  const searchRef = useRef(null);
  const listRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);

  const items = useMemo(() => {
    const all = (Array.isArray(shops) ? shops : []).map(shopPickerItem).filter((i) => i.id);
    // Approved shops first; within each, the list's own order (newest first).
    return [...all.filter((i) => i.approved), ...all.filter((i) => !i.approved)];
  }, [shops]);
  const filtered = useMemo(() => items.filter((i) => matches(i, query.trim())), [items, query]);
  const selected = items.find((i) => i.id === String(value ?? ""));

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    requestAnimationFrame(() => searchRef.current?.focus());
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  useEffect(() => {
    setActive(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) return;
    const el = listRef.current?.querySelector(`[data-index="${active}"]`);
    el?.scrollIntoView?.({ block: "nearest" });
  }, [active, open]);

  const pick = (item) => {
    onChange?.(item.id);
    setOpen(false);
    setQuery("");
  };

  const onKeyDown = (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(i + 1, Math.max(filtered.length - 1, 0)));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (filtered[active]) pick(filtered[active]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    }
  };

  const triggerClass = [
    "jd-input",
    css.trigger,
    open ? css.triggerOpen : "",
    error ? css.triggerError : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={css.wrap} ref={wrapRef}>
      <button
        type="button"
        className={triggerClass}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-invalid={error || undefined}
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
      >
        {selected ? (
          <span className={css.trigBody}>
            <span className={css.trigName}>{selected.name}</span>
            <span className={css.trigMeta}>
              {placeLine(selected) || selected.address || `Shop #${selected.id}`}
            </span>
          </span>
        ) : value && fallbackLabel ? (
          <span className={css.trigBody}>
            <span className={css.trigName}>{fallbackLabel}</span>
          </span>
        ) : (
          <span className={css.placeholder}>{loading ? "Loading shops…" : placeholder}</span>
        )}
        <Chevron open={open} />
      </button>

      {open ? (
        <div className={css.panel}>
          <div className={css.searchRow}>
            <span className={css.searchIcon}>
              <SearchIcon />
            </span>
            <input
              ref={searchRef}
              className={css.search}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder="Search name, owner, zone, area or address"
              aria-label="Search shops"
              aria-controls={listId}
              aria-activedescendant={filtered[active] ? `${uid}-opt-${filtered[active].id}` : undefined}
              autoComplete="off"
            />
            <span className={css.count}>
              {filtered.length} of {items.length}
            </span>
          </div>

          <ul className={css.list} id={listId} role="listbox" aria-label="Shops" ref={listRef}>
            {loading ? <li className={css.empty}>Loading shops…</li> : null}
            {!loading && filtered.length === 0 ? (
              <li className={css.empty}>
                {items.length === 0 ? "No shops yet." : `No shop matches “${query.trim()}”.`}
              </li>
            ) : null}
            {!loading &&
              filtered.map((item, index) => {
                const isOn = selected?.id === item.id;
                const place = placeLine(item);
                return (
                  <li
                    key={item.id}
                    id={`${uid}-opt-${item.id}`}
                    data-index={index}
                    role="option"
                    aria-selected={isOn}
                    className={[
                      css.opt,
                      index === active ? css.optActive : "",
                      isOn ? css.optOn : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    onMouseEnter={() => setActive(index)}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => pick(item)}
                  >
                    <span className={`${css.avatar} ${item.approved ? "" : css.avatarPending}`} aria-hidden>
                      {initials(item.name)}
                    </span>
                    <span className={css.optMain}>
                      <span className={css.optTop}>
                        <span className={css.optName}>{item.name}</span>
                        <span className={css.optId}>#{item.id}</span>
                        {!item.approved ? (
                          <span className={css.chipWarn}>Owner not approved</span>
                        ) : null}
                      </span>
                      {place ? <span className={css.optPlace}>{place}</span> : null}
                      {item.address ? (
                        <span className={css.optAddr}>
                          <PinIcon />
                          <span>{item.address}</span>
                        </span>
                      ) : null}
                      <span className={css.optFacts}>
                        {item.ownerName ? <span>Owner: {item.ownerName}</span> : null}
                        {item.staff != null ? (
                          <span>
                            {item.staff} staff
                          </span>
                        ) : null}
                        {item.openOrders != null ? (
                          <span>
                            {item.openOrders} open order{item.openOrders === 1 ? "" : "s"}
                          </span>
                        ) : null}
                      </span>
                    </span>
                    <span className={css.optCheck} aria-hidden>
                      {isOn ? <CheckIcon /> : null}
                    </span>
                  </li>
                );
              })}
          </ul>
        </div>
      ) : null}

      {selected && !open && !selected.approved ? (
        <p className={css.warn}>
          This shop&apos;s owner is not approved yet. Staff can be added, but they can&apos;t sign in until the shop is approved.
        </p>
      ) : null}
    </div>
  );
}
