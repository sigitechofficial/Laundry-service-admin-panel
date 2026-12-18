/**
 * The inbox's "Raised by" choices → the API's filter. A shop role narrows to shop
 * tickets written by that person (owner, manager or driver).
 */
export const RAISED_BY_OPTIONS = [
  { value: "", label: "Anyone" },
  { value: "customer", label: "Customers" },
  { value: "shop", label: "Shops (anyone)" },
  { value: "owner", label: "Shop owners" },
  { value: "manager", label: "Shop managers" },
  { value: "driver", label: "Drivers" },
  { value: "admin", label: "Admins" },
];

export function raisedByQuery(value) {
  if (!value) return {};
  if (["owner", "manager", "driver"].includes(value)) return { raisedByRole: value };
  if (["customer", "shop", "admin"].includes(value)) return { raisedBy: value };
  return {};
}
