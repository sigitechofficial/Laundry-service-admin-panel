import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button, Modal, PageHeader, Select, Table } from "../../design-system";
import { formatAmount, formatDate, resolveCurrencySymbol } from "../../utilities/formatters";
import { formatUserPhone } from "../../utilities/contactLinks";
import { csvFormat } from "../../utilities/csvExport";
import { useCsvExport } from "../../hooks/useCsvExport";
import {
  DirectoryActionDelete,
  DirectoryActionEdit,
  DirectoryActions,
  DirectoryActionView,
  DirectoryClearButton,
  DirectoryDateInput,
  DirectoryDotPill,
  DirectoryExportButton,
  DirectoryIdentity,
  DirectoryMetric,
  DirectoryMetrics,
  DirectorySearch,
  DirectoryStatusPill,
  DirectoryTableWrap,
  DirectoryToolSelect,
  DirectoryToolbar,
  DirectoryToolbarEnd,
  DirectoryViewModal,
} from "../directory-table/directoryTable";
import NewDriverModal from "./NewDriverModal";
import EditDriverModal from "./EditDriverModal";
import {
  useGetAllDriverMiniDetailsQuery,
  useGetAllEmployeesWithShopInfoQuery,
  useReportsDriverHoursQuery,
  useDeleteDriverMutation,
} from "../../store/services/api";
import { duration, idleText } from "../driver-hours/driverHoursUtils";
import { unwrapReport } from "../reports/reportUi.js";
import { Delay } from "../../components/shared/Loaders";
import useToaster from "../../components/ui/Toaster";
import { useAccess } from "../../utilities/useAccess";

const STATUS_OPTIONS = [
  { value: "", label: "All statuses" },
  { value: "active", label: "Active" },
  { value: "inactive", label: "Blocked" },
];

const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const legsText = (pickups = 0, deliveries = 0) =>
  `${count(pickups, "pickup", "pickups")} · ${count(deliveries, "delivery", "deliveries")}`;

const DRIVER_CSV_COLUMNS = [
  { header: "Driver ID", key: "driverId" },
  { header: "First name", key: "firstName" },
  { header: "Last name", key: "lastName" },
  { header: "Email", key: "email" },
  { header: "Phone", key: "phone" },
  { header: "Country code", key: "countryCode" },
  { header: "Role", key: "role" },
  { header: "Type", value: (row) => (row.laundaryShopId ? "Shop agent" : "Freelance") },
  { header: "Shop", key: "shopName" },
  { header: "Total orders", key: "totalOrders" },
  { header: "Pickups", key: "pickupOrders" },
  { header: "Deliveries", key: "deliveryOrders" },
  { header: "Completed orders", key: "completedOrders" },
  { header: "Pending orders", key: "pendingOrders" },
  { header: "Completed order value", value: (row) => csvFormat.money(row.driverEarnings) },
  { header: "Paid time last 7 days (hours)", value: (row) => (row.week ? (row.week.paidSeconds / 3600).toFixed(2) : "0.00") },
  { header: "Pickups last 7 days", value: (row) => row.week?.pickups ?? 0 },
  { header: "Deliveries last 7 days", value: (row) => row.week?.deliveries ?? 0 },
  { header: "Status", value: (row) => (row.status ? "Active" : "Blocked") },
  { header: "Created", value: (row) => csvFormat.date(row.createdAt) },
];

function matchesStatus(row, status) {
  if (!status) return true;
  return status === "active" ? Boolean(row.status) : !row.status;
}

function matchesSearch(row, term) {
  if (!term) return true;
  const q = term.toLowerCase();
  return Object.entries(row).some(([key, value]) => {
    if (key === "actions") return false;
    return String(value ?? "").toLowerCase().includes(q);
  });
}

function matchesDateRange(row, dateRange) {
  if (!dateRange.startDate && !dateRange.endDate) return true;
  if (!row.createdAt) return false;

  const createdAt = new Date(row.createdAt);
  if (Number.isNaN(createdAt.getTime())) return false;

  const start = dateRange.startDate
    ? new Date(`${dateRange.startDate}T00:00:00`)
    : null;
  const end = dateRange.endDate
    ? new Date(`${dateRange.endDate}T23:59:59.999`)
    : null;

  return (!start || createdAt >= start) && (!end || createdAt <= end);
}

export default function DriverManagement() {
  const navigate = useNavigate();
  const { success, error: showError } = useToaster();
  const [dateRange, setDateRange] = useState({ startDate: "", endDate: "" });
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [isNewDriverModalOpen, setIsNewDriverModalOpen] = useState(false);
  const [isEditDriverModalOpen, setIsEditDriverModalOpen] = useState(false);
  const [selectedDriver, setSelectedDriver] = useState(null);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [driverToDelete, setDriverToDelete] = useState(null);
  const [viewRow, setViewRow] = useState(null);
  const { canCreate, canUpdate, canDelete } = useAccess("driverManagement");

  const { data: driversResponse, isLoading, refetch: refetchDrivers } = useGetAllDriverMiniDetailsQuery({ includeInactive: 1 });
  const [deleteDriver, { isLoading: isDeleting }] = useDeleteDriverMutation();

  const drivers = useMemo(() => driversResponse?.data || [], [driversResponse?.data]);

  // Shop of each driver, and the last 7 days of hours. Both are extras: the list works without them.
  const { data: staffResponse } = useGetAllEmployeesWithShopInfoQuery();
  const { data: hoursResponse, isError: hoursFailed } = useReportsDriverHoursQuery(
    { period: "this_week", limit: 100 },
    { refetchOnMountOrArgChange: true }
  );
  const shopById = useMemo(() => {
    const map = new Map();
    const list = staffResponse?.data?.employees;
    (Array.isArray(list) ? list : []).forEach((emp) => {
      if (emp?.shopInfo?.shopName) map.set(Number(emp.id), emp.shopInfo.shopName);
    });
    return map;
  }, [staffResponse?.data?.employees]);
  const week = useMemo(() => {
    const { rows, summary } = unwrapReport(hoursResponse);
    const byId = new Map(rows.map((r) => [Number(r.driverId), r]));
    return { byId, summary, ready: Boolean(hoursResponse) && !hoursFailed };
  }, [hoursResponse, hoursFailed]);

  const sortedDrivers = useMemo(
    () =>
      [...drivers].sort((a, b) => {
        const dateA = new Date(a.createdAt || 0);
        const dateB = new Date(b.createdAt || 0);
        return dateB - dateA;
      }),
    [drivers]
  );

  const driversData = useMemo(
    () =>
      sortedDrivers.map((driver, index) => ({
        id: driver.id,
        sl: index + 1,
        driverId: driver.id,
        name: `${driver.firstName || ""} ${driver.lastName || ""}`.trim(),
        email: driver.email || "",
        phone: formatUserPhone(driver),
        role: driver.role?.name || "",
        isManager: Number(driver.roleId) === 8,
        shopName: shopById.get(Number(driver.id)) || "",
        week: week.byId.get(Number(driver.id)) || null,
        pickupOrders: driver.DriverPickUpOrders || 0,
        deliveryOrders: driver.DriverDeliveryOrders || 0,
        totalOrders: driver.totalOrders || 0,
        completedOrders: driver.completedOrders || 0,
        pendingOrders: driver.pendingOrders || 0,
        driverEarnings: driver.driverEarnings || 0,
        currencySymbol: resolveCurrencySymbol(driver),
        createdAt: driver.createdAt,
        status: driver.status,
        changeStatus: driver.status,
        firstName: driver.firstName || "",
        lastName: driver.lastName || "",
        classifiedAsId: driver.classifiedAsId || null,
        phoneNum: driver.phoneNum || driver.phone || "",
        countryCode: driver.countryCode || "",
        laundaryShopId: driver.laundaryShopId || driver.classifiedAsId || null,
      })),
    [sortedDrivers, shopById, week.byId]
  );

  const visibleRows = useMemo(
    () =>
      driversData.filter(
        (row) =>
          matchesStatus(row, statusFilter) &&
          matchesSearch(row, searchTerm) &&
          matchesDateRange(row, dateRange)
      ),
    [dateRange, driversData, searchTerm, statusFilter]
  );

  const hasActiveFilters = Boolean(
    searchTerm || statusFilter || dateRange.startDate || dateRange.endDate
  );

  const csvFilenameFilters = useMemo(
    () => ({
      search: searchTerm.trim(),
      status: statusFilter,
      from: dateRange.startDate,
      to: dateRange.endDate,
    }),
    [searchTerm, statusFilter, dateRange.startDate, dateRange.endDate]
  );

  const csv = useCsvExport({
    filenameBase: "drivers",
    columns: DRIVER_CSV_COLUMNS,
    rows: visibleRows,
    filenameFilters: csvFilenameFilters,
  });

  const driverStats = useMemo(() => {
    const working = driversData.filter((d) => d.week?.running || d.week?.onShift).length;
    return {
      total: driversData.length,
      active: driversData.filter((d) => d.status).length,
      blocked: driversData.filter((d) => !d.status).length,
      inShop: driversData.filter((d) => d.shopName).length,
      working,
    };
  }, [driversData]);
  const openDetails = (row) => row?.id && navigate(`/driver-management/details/${row.id}`);

  const handleDateChange = (part, value) => {
    setDateRange((prev) => ({ ...prev, [part]: value }));
  };

  const handleSearchChange = (value) => {
    setSearchTerm(value);
  };

  const closeDeleteModal = () => {
    setIsDeleteModalOpen(false);
    setDriverToDelete(null);
  };

  const handleConfirmDelete = async () => {
    if (!driverToDelete?.id || isDeleting) return;
    try {
      const res = await deleteDriver(driverToDelete.id).unwrap();
      if (res?.status === "1") {
        success(res?.message || "Driver deleted successfully!");
        closeDeleteModal();
        refetchDrivers();
      } else {
        showError(res?.message || "Failed to delete driver");
      }
    } catch (err) {
      const errorMessage =
        err?.data?.message ||
        err?.data?.error ||
        err?.message ||
        "Failed to delete driver";
      showError(errorMessage);
    }
  };

  const columns = [
    {
      key: "name",
      header: "Driver",
      render: (row) => (
        <DirectoryIdentity
          name={row.name || "—"}
          meta={[row.isManager ? "Shop manager" : null, row.email, row.phone].filter(Boolean).join(" · ")}
          id={row.driverId}
          title="Open driver"
          onClick={() => openDetails(row)}
        />
      ),
    },
    {
      key: "shopName",
      header: "Shop",
      render: (row) =>
        row.shopName ? (
          <span style={{ display: "inline-block", minWidth: 110 }}>{row.shopName}</span>
        ) : (
          <span style={{ color: "var(--muted)" }}>—</span>
        ),
    },
    {
      key: "status",
      header: "Status",
      render: (row) => (
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 6 }}>
          <DirectoryStatusPill active={row.status} inactiveLabel="Blocked" />
          {row.week?.running ? (
            <DirectoryDotPill tone="info">On a job now</DirectoryDotPill>
          ) : row.week?.onShift ? (
            <DirectoryDotPill tone="info">{row.week.live?.onBreakSince ? "On a break" : "On a shift"}</DirectoryDotPill>
          ) : null}
          {row.week?.live?.idleSeconds >= 3600 ? <DirectoryDotPill tone="warning">{idleText(row.week.live)}</DirectoryDotPill> : null}
        </div>
      ),
    },
    {
      key: "totalOrders",
      header: "Orders",
      render: (row) => (
        <DirectoryMetric
          value={row.totalOrders}
          hint={[
            legsText(row.pickupOrders, row.deliveryOrders),
            row.pendingOrders > 0 ? `${row.pendingOrders} open` : null,
          ].filter(Boolean).join(" · ")}
        />
      ),
    },
    {
      key: "week",
      header: "Last 7 days",
      render: (row) =>
        !week.ready ? (
          <span style={{ color: "var(--muted)" }}>—</span>
        ) : row.week ? (
          <DirectoryMetric
            value={duration(row.week.paidSeconds || 0)}
            hint={legsText(row.week.pickups, row.week.deliveries)}
          />
        ) : (
          <DirectoryMetric value="0m" hint="No trips" />
        ),
    },
    {
      key: "actions",
      header: "Actions",
      render: (row) => (
        <DirectoryActions>
          <DirectoryActionView onClick={() => setViewRow(row)} />
          {canUpdate ? (
            <DirectoryActionEdit
              onClick={() => {
                setSelectedDriver(row);
                setIsEditDriverModalOpen(true);
              }}
            />
          ) : null}
          {canDelete ? (
            <DirectoryActionDelete
              onClick={() => {
                setDriverToDelete(row);
                setIsDeleteModalOpen(true);
              }}
            />
          ) : null}
        </DirectoryActions>
      ),
    },
  ];

  if (isLoading) return <Delay />;

  const driverName = driverToDelete
    ? `${driverToDelete.firstName || ""} ${driverToDelete.lastName || ""}`.trim() || driverToDelete.name
    : "this driver";

  return (
    <div>
      <PageHeader
        title="Driver Management"
        description="Drivers and shop staff who collect and deliver. Open a driver for their hours, pickups and deliveries."
        actions={
          <>
            <Button variant="secondary" onClick={() => navigate("/reports/driver-hours")}>
              Driver hours report
            </Button>
            {canCreate ? (
              <Button onClick={() => setIsNewDriverModalOpen(true)}>
                New Driver
              </Button>
            ) : null}
          </>
        }
      />

      <DirectoryMetrics
        items={[
          {
            label: "Drivers",
            value: driverStats.total,
            tone: "brand",
            hint: `${driverStats.active} active · ${driverStats.inShop} with a shop`,
          },
          {
            label: "Working now",
            value: week.ready ? driverStats.working : "—",
            tone: "success",
            hint: "on a shift or a job",
          },
          {
            label: "Paid time · last 7 days",
            value: week.ready ? duration(week.summary.paidSeconds || 0) : "—",
            tone: "navy",
            hint: week.ready
              ? legsText(week.summary.pickups, week.summary.deliveries)
              : "Driver hours report not available",
          },
          {
            label: "Blocked",
            value: driverStats.blocked,
            tone: "danger",
            hint: "can't sign in to the app",
          },
        ]}
      />

      <DirectoryTableWrap
        toolbar={
          <DirectoryToolbar>
            <DirectorySearch
              id="driver-search"
              value={searchTerm}
              onChange={handleSearchChange}
              placeholder="Search by driver ID, name, email, shop…"
            />
            <DirectoryToolSelect>
              <Select
                aria-label="Driver status"
                value={statusFilter}
                onChange={(value) => setStatusFilter(value ?? "")}
                options={STATUS_OPTIONS}
                placeholder="All statuses"
              />
            </DirectoryToolSelect>
            <DirectoryDateInput
              id="driver-start-date"
              value={dateRange.startDate}
              onChange={(value) => handleDateChange("startDate", value)}
              aria-label="Start date"
              title="Start date"
            />
            <DirectoryDateInput
              id="driver-end-date"
              value={dateRange.endDate}
              onChange={(value) => handleDateChange("endDate", value)}
              aria-label="End date"
              title="End date"
            />
            <DirectoryToolbarEnd>
              {hasActiveFilters ? (
                <DirectoryClearButton
                  onClick={() => {
                    handleSearchChange("");
                    setStatusFilter("");
                    setDateRange({ startDate: "", endDate: "" });
                  }}
                />
              ) : null}
              <DirectoryExportButton
                onClick={csv.run}
                loading={csv.isExporting}
                count={visibleRows.length}
              />
            </DirectoryToolbarEnd>
          </DirectoryToolbar>
        }
      >
        <Table
          columns={columns}
          rows={visibleRows}
          rowKey={(row) => row.id}
          empty="No drivers found"
        />
      </DirectoryTableWrap>

      <DirectoryViewModal
        open={Boolean(viewRow)}
        title={viewRow?.name || "Driver"}
        onClose={() => setViewRow(null)}
        primaryLabel="Open hours & orders"
        onPrimary={() => openDetails(viewRow)}
        fields={[
          { label: "Driver ID", value: viewRow?.driverId },
          { label: "Email", value: viewRow?.email },
          { label: "Phone", value: viewRow?.phone },
          { label: "Role", value: viewRow?.role },
          { label: "Shop", value: viewRow?.shopName || "—" },
          { label: "Total orders", value: viewRow?.totalOrders },
          { label: "Pickups", value: viewRow?.pickupOrders },
          { label: "Deliveries", value: viewRow?.deliveryOrders },
          { label: "Completed", value: viewRow?.completedOrders },
          { label: "Open", value: viewRow?.pendingOrders },
          {
            label: "Paid time · last 7 days",
            value: viewRow?.week ? duration(viewRow.week.paidSeconds || 0) : "0m",
          },
          {
            label: "Completed order value",
            value: formatAmount(viewRow?.driverEarnings, viewRow),
          },
          { label: "Status", value: viewRow?.status ? "Active" : "Blocked" },
          { label: "Created", value: formatDate(viewRow?.createdAt) },
        ]}
      />

      <NewDriverModal
        open={isNewDriverModalOpen}
        onClose={() => setIsNewDriverModalOpen(false)}
        onDriverAdded={() => {
          refetchDrivers();
        }}
      />
      <EditDriverModal
        open={isEditDriverModalOpen}
        onClose={() => {
          setIsEditDriverModalOpen(false);
          setSelectedDriver(null);
        }}
        driverData={selectedDriver}
        onDriverUpdated={() => {
          refetchDrivers();
        }}
      />
      <Modal
        open={isDeleteModalOpen}
        title="Delete Driver"
        description={`This will permanently remove ${driverName} and all saved details. This action can't be undone.`}
        onClose={closeDeleteModal}
        onPrimary={handleConfirmDelete}
        primaryLabel={isDeleting ? "Deleting…" : "Delete"}
        secondaryLabel="Cancel"
        danger
      />
    </div>
  );
}
