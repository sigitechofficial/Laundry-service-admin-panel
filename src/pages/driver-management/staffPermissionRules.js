/**
 * Shop staff permissions: the switches, their groups and the role limits.
 * Mirrors the backend (utils/shopAgentContext.js ROLE_CAPABILITY_CEILINGS and presets):
 * a switch the role does not allow is shown locked and never sent.
 */

export const MANAGER_ROLE_ID = "8";
export const DRIVER_ROLE_ID = "6";

export const GROUPS = [
  {
    title: "Orders",
    items: [
      { key: "canAcceptOrders", label: "Accept new orders", help: "New tab: take or turn down orders sent to the shop." },
      { key: "canViewShopOrders", label: "See all shop orders", help: "Today, Tomorrow and Orders tabs for the whole shop." },
      { key: "canAssignStaff", label: "Assign drivers to orders", help: "Choose who collects and delivers each order." },
      { key: "canAccessInvoice", label: "Make invoices and see prices", help: "Add items, prices and totals; take payment." },
      { key: "canAccessProcessing", label: "Processing", help: "Move orders through cleaning to ready for delivery." },
    ],
  },
  {
    title: "Driving",
    items: [
      { key: "canRunAssignedPickup", label: "Do pickups given to them", help: "Collect laundry from customers." },
      { key: "canRunAssignedDelivery", label: "Do deliveries given to them", help: "Bring clean laundry back to customers." },
    ],
  },
  {
    title: "Team",
    items: [
      {
        key: "canManageTeam",
        label: "Manage drivers",
        help: "Add, edit and remove drivers. Managers can never add managers, change a manager or change permissions.",
      },
      { key: "canViewStaffActivity", label: "See drivers' pickups and deliveries", help: "Driver pickup & delivery screen." },
    ],
  },
  {
    title: "Owner only",
    items: [
      { key: "canManageFinance", label: "Money", help: "Wallet, earnings, reports, bank account and cash remittance." },
      { key: "canManageShopOps", label: "Shop settings", help: "Shop profile, address, business hours, services and prices." },
      { key: "canManageAutoAssign", label: "Auto-assign settings", help: "Rules that hand jobs to drivers automatically." },
    ],
  },
];

export const PERMISSION_KEYS = GROUPS.flatMap((g) => g.items.map((i) => i.key));

const ROLE_LIMITS = {
  [MANAGER_ROLE_ID]: {
    canAcceptOrders: true,
    canViewShopOrders: true,
    canAssignStaff: true,
    canAccessInvoice: true,
    canAccessProcessing: true,
    canRunAssignedPickup: true,
    canRunAssignedDelivery: true,
    canManageTeam: true,
    canViewStaffActivity: true,
  },
  [DRIVER_ROLE_ID]: {
    canRunAssignedPickup: true,
    canRunAssignedDelivery: true,
  },
};

/** Starting switches for a new staff member of this role (same as the backend preset). */
const ROLE_DEFAULTS = {
  [MANAGER_ROLE_ID]: { ...ROLE_LIMITS[MANAGER_ROLE_ID], canManageTeam: false },
  [DRIVER_ROLE_ID]: { ...ROLE_LIMITS[DRIVER_ROLE_ID] },
};

export function roleAllows(roleId, key) {
  return ROLE_LIMITS[String(roleId)]?.[key] === true;
}

export function defaultPermissions(roleId) {
  const defaults = ROLE_DEFAULTS[String(roleId)] || ROLE_DEFAULTS[DRIVER_ROLE_ID];
  return Object.fromEntries(PERMISSION_KEYS.map((k) => [k, defaults[k] === true]));
}

/** Only the switches the role allows: the backend refuses the others. */
export function permissionsPayload(roleId, value) {
  const out = {};
  for (const key of PERMISSION_KEYS) {
    if (roleAllows(roleId, key)) out[key] = value?.[key] === true;
  }
  return out;
}
