function clean(v) {
  const s = v == null ? "" : String(v).trim();
  return s;
}

/** One AllShopsData row → what the picker shows and searches. */
export function shopPickerItem(row) {
  const a = row?.addressDb || {};
  const owner = row?.businessInfo || null;
  const ownerName = clean([owner?.firstName, owner?.lastName].filter(Boolean).join(" "));
  const phone = clean(owner?.phoneNum)
    ? `${clean(owner?.countryCode)} ${clean(owner?.phoneNum)}`.trim()
    : "";
  return {
    id: String(row?.id ?? ""),
    name: clean(row?.shopName) || `Shop ${row?.id}`,
    // The shop list only carries the owner when they are approved.
    approved: Boolean(owner),
    ownerName,
    ownerEmail: clean(owner?.email),
    ownerPhone: phone,
    zone: clean(a.zone?.name),
    area: clean(a.district) || clean(a.province),
    city: clean(a.city?.name),
    address: clean(a.streetAddress),
    staff: owner?.TotalEmployees != null ? Number(owner.TotalEmployees) || 0 : null,
    openOrders: a.PendingBookingCount != null ? Number(a.PendingBookingCount) || 0 : null,
  };
}
