import { useState } from "react";
import { Link } from "react-router-dom";
import { FiArrowUpRight } from "react-icons/fi";

/**
 * An in-app link that looks clickable: brand blue, bold, underlined, with an
 * arrow showing it opens another page (darker on hover / keyboard focus).
 */
export default function ActionLink({ to, title, children, style }) {
  const [hot, setHot] = useState(false);
  return (
    <Link
      to={to}
      title={title}
      onMouseEnter={() => setHot(true)}
      onMouseLeave={() => setHot(false)}
      onFocus={() => setHot(true)}
      onBlur={() => setHot(false)}
      style={{
        color: hot ? "var(--accent-ink)" : "var(--accent)",
        fontWeight: 700,
        textDecoration: "underline",
        textUnderlineOffset: 3,
        textDecorationThickness: hot ? 2 : 1,
        display: "inline-flex",
        alignItems: "center",
        gap: 3,
        cursor: "pointer",
        ...style,
      }}
    >
      {children}
      <FiArrowUpRight aria-hidden="true" size="1em" style={{ flexShrink: 0 }} />
    </Link>
  );
}
