import { useCallback, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  useGetAllOrderStatusesQuery,
  useGetPendingOrdersQuery,
  useGetShopsDataQuery,
  useLazyGetPendingOrdersQuery,
} from "../../../store/services/api";
import DeleteOrderModal from "../../order-management/order-modals/DeleteOrderModal";
import AssignOrderModal from "../../order-management/order-modals/AssignOrderModal";
import OrderListDataTable from "../../order-management/OrderListDataTable";
import { useOrderListColumns } from "../../order-management/useOrderListColumns";
import { mapBookingToOrderListRow } from "../../order-management/orderListUtils";
import { useOrderListTableFilters } from "../../order-management/useOrderListTableFilters";
import { useOrderListPageQueries } from "../../order-management/useOrderListPageQueries";
import { useOrderListCsvExport } from "../../order-management/useOrderListCsvExport";

/** Pending orders of one shop (address id); waits until the shop is known. */
function useShopPendingOrdersQuery(params) {
  return useGetPendingOrdersQuery(params, { skip: !params?.shopId });
}

/**
 * The manager's shop orders, shown exactly like Order Management → Pending
 * orders (same columns, search, filters, paging, View / Assign / Delete),
 * locked to this employee's shop.
 */
export default function ShopOrdersTab({ shop }) {
  const navigate = useNavigate();

  // The order list filters by the shop's address id; the overview gives the
  // shop (business) id, so look the address up in the shop list.
  const { data: shopsResponse } = useGetShopsDataQuery(undefined, { skip: !shop?.id || shop?.addressId != null });
  const shopAddressId = useMemo(() => {
    if (shop?.addressId != null) return String(shop.addressId);
    const row = (shopsResponse?.data?.AllShopsData || []).find((s) => String(s.id) === String(shop?.id));
    return row?.shopAddressId != null ? String(row.shopAddressId) : "";
  }, [shop?.addressId, shop?.id, shopsResponse?.data?.AllShopsData]);

  const baseFilters = useOrderListTableFilters(25);
  // Always this shop: "Clear filters" must never widen the list to every shop.
  const tableFilters = useMemo(
    () => ({
      ...baseFilters,
      shopId: shopAddressId,
      apiParams: { ...baseFilters.apiParams, shopId: shopAddressId },
    }),
    [baseFilters, shopAddressId]
  );

  const pickRows = useCallback((res) => res?.data?.orderDetails, []);
  const { rows: bookings, totalRows, isTableLoading, isError, refetch } = useOrderListPageQueries({
    tableFilters,
    useListQuery: useShopPendingOrdersQuery,
    pickRows,
    totalCountField: "pendingOrdersCount",
  });

  const { data: statusesResponse } = useGetAllOrderStatusesQuery();
  const orderStatuses = useMemo(
    () => (Array.isArray(statusesResponse?.data) ? statusesResponse.data : []),
    [statusesResponse?.data]
  );

  const [fetchPendingOrders] = useLazyGetPendingOrdersQuery();
  const csv = useOrderListCsvExport({
    tableFilters,
    fetchList: fetchPendingOrders,
    pickRows,
    filenameBase: `orders-${String(shop?.name || "shop").replace(/[^a-z0-9]+/gi, "-").toLowerCase()}`,
    orderStatuses,
  });

  const [deleteModal, setDeleteModal] = useState({ open: false, orderId: null });
  const [assignModal, setAssignModal] = useState({ open: false, orderId: null, booking: null });

  const rows = useMemo(() => bookings.map((booking) => mapBookingToOrderListRow(booking)), [bookings]);
  const columns = useOrderListColumns({
    navigate,
    orderStatuses,
    setDeleteModal,
    setAssignModal,
    showAssign: true,
  });

  if (!shop?.id) {
    return <p className="jd-lead">This employee is not linked to a shop.</p>;
  }

  return (
    <>
      {isError ? (
        <p className="jd-lead" style={{ margin: "0 0 12px" }}>
          Could not load this shop's orders. Adjust the filters or refresh the page.
        </p>
      ) : null}
      <OrderListDataTable
        data={rows}
        columns={columns}
        totalRows={totalRows}
        page={tableFilters.page}
        pageSize={tableFilters.pageSize}
        onPageChange={tableFilters.setPage}
        onPageSizeChange={tableFilters.setPageSize}
        statusId={tableFilters.statusId}
        onStatusIdChange={tableFilters.setStatusId}
        recurringType={tableFilters.recurringType}
        onRecurringTypeChange={tableFilters.setRecurringType}
        dateRange={tableFilters.dateRange}
        onDateRangeChange={tableFilters.setDateRange}
        orderStatuses={orderStatuses}
        showStatusFilter
        onClearFilters={tableFilters.clearFilters}
        hasActiveFilters={tableFilters.hasActiveFilters}
        searchInput={tableFilters.searchInput}
        onSearchInputChange={tableFilters.setSearchInput}
        searchPlaceholder="Search this shop's orders by order ID, customer or service…"
        sortBy={tableFilters.sortBy}
        onSortByChange={tableFilters.setSortBy}
        sortDir={tableFilters.sortDir}
        onSortDirChange={tableFilters.setSortDir}
        isTableLoading={isTableLoading || (!shopAddressId && !isError)}
        emptyText="No open orders at this shop."
        onDownload={csv.run}
        downloading={csv.isExporting}
      />
      <DeleteOrderModal
        open={deleteModal.open}
        orderId={deleteModal.orderId}
        onClose={() => setDeleteModal({ open: false, orderId: null })}
        onSuccess={() => refetch()}
      />
      <AssignOrderModal
        open={assignModal.open}
        bookingId={assignModal.orderId}
        bookingSnapshot={assignModal.booking}
        onClose={() => setAssignModal({ open: false, orderId: null, booking: null })}
        onSuccess={() => refetch()}
      />
    </>
  );
}
