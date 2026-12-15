const LABELS = { google: "Google", apple: "Apple", facebook: "Facebook" };

/** How a customer account was created, from `users.signedFrom`; no provider means email + password. */
export function signInMethodLabel(customer) {
  // Older API without the field: unknown, not "Email".
  if (!customer || customer.signedFrom === undefined) return "—";
  const value = String(customer.signedFrom ?? "").trim().toLowerCase();
  if (!value || value === "null") return "Email";
  return LABELS[value] || value;
}
