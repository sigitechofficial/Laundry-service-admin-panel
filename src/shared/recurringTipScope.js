/**
 * What a recurring-series tip change does, in words, for the admin tip editor.
 * `thisOrder` comes from GET admin/orders/:id/recurringSeries (series.thisOrder):
 * { appliesTo: 'this_and_next' | 'next', reason, canLowerTipForThisOrder }.
 * No `thisOrder` = the change is made for the whole series (customer page).
 */

const REASON_TEXT = {
  closed: "is already delivered or closed",
  invoiced: "is already invoiced",
  paid: "is already paid",
};

export function recurringTipScope(thisOrder) {
  if (!thisOrder) {
    return {
      label: "Tip on each order: ",
      note: "Applies to every open order of the series (if not invoiced yet) and next orders.",
    };
  }
  if (thisOrder.appliesTo === "next") {
    return {
      label: "Tip on future orders: ",
      note:
        `This order ${REASON_TEXT[thisOrder.reason] || "cannot change"}, so a change applies from the next order. ` +
        'To tip this order, the customer uses "Add extra tip" after delivery.',
    };
  }
  return {
    label: "Tip on each order: ",
    note:
      "Applies to this order (if not invoiced yet) and next orders." +
      (thisOrder.canLowerTipForThisOrder === false
        ? " The card is already charged for this order: its tip can go up here, not down (a lower tip starts from the next order)."
        : ""),
  };
}
