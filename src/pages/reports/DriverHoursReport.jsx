import { useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { Button, Table } from "../../design-system";
import {
  DirectoryDotPill,
  DirectoryIdentity,
  DirectoryMetrics,
  DirectoryTableWrap,
} from "../directory-table/directoryTable";
import { useReportsDriverHoursQuery } from "../../store/services/api";
import DriverHoursPanel from "../driver-hours/DriverHoursPanel";
import { decimalHours, duration, idleText, rangeOfReport } from "../driver-hours/driverHoursUtils";
import ReportToolbar, { ReportPagination } from "./ReportToolbar";
import { useReportFilters } from "./reportQueryUtils";
import { downloadReportCsv, ReportInfo, ReportQueryState, unwrapReport } from "./reportUi.js";

export default function DriverHoursReport() {
  const f = useReportFilters();
  const [searchParams, setSearchParams] = useSearchParams();
  const driverId = Number(searchParams.get("driver")) || null;
  const { data, isLoading, isError, error, refetch } = useReportsDriverHoursQuery(f.params, { skip: Boolean(driverId), refetchOnMountOrArgChange: true });
  const { rows, total, summary } = unwrapReport(data);
  const reportData = useMemo(() => rows.map((row) => ({ ...row, id: row.driverId })), [rows]);
  const open = (id) =>
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (id) next.set("driver", String(id));
      else next.delete("driver");
      return next;
    });

  if (driverId) {
    return (
      <div>
        <div style={{ marginBottom: 14 }}>
          <Button variant="ghost" size="sm" onClick={() => open(null)}>← All drivers</Button>
        </div>
        <DriverHoursPanel key={driverId} driverId={driverId} initialRange={rangeOfReport(f)} />
      </div>
    );
  }

  return (
    <ReportQueryState isLoading={isLoading} isError={isError} error={error} onRetry={refetch}>
      <div>
        <ReportInfo>
          Paid time is the whole shift less breaks, with any pickup or delivery done outside a shift. Orders done at the same time
          count once. Open a driver to see where the time went, order by order. “To check” needs a look from the office.
        </ReportInfo>
        <DirectoryMetrics
          items={[
            { label: "Paid time", value: duration(summary.paidSeconds ?? 0), tone: "brand", hint: `${duration(summary.workedSeconds ?? 0)} on jobs` },
            { label: "Drivers", value: summary.drivers ?? 0, tone: "navy" },
            { label: "Trips", value: summary.trips ?? 0, tone: "success" },
            { label: "To check", value: summary.toCheck ?? 0, tone: "warning", hint: summary.unconfirmedSeconds ? `${duration(summary.unconfirmedSeconds)} not counted` : undefined },
          ]}
        />
        <DirectoryTableWrap
          toolbar={
            <ReportToolbar
              search={f.search}
              onSearch={f.setSearch}
              searchPlaceholder="Search by driver or shop…"
              period={f.period}
              onPeriodChange={f.setPeriod}
              startDate={f.startDate}
              endDate={f.endDate}
              onStartDateChange={f.setStartDate}
              onEndDateChange={f.setEndDate}
              zoneId={f.zoneId}
              onZoneIdChange={f.setZoneId}
              shopId={f.shopId}
              onShopIdChange={f.setShopId}
              onClear={f.clearFilters}
              onExport={() =>
                downloadReportCsv(
                  "driver-hours.csv",
                  [
                    { key: "driverName", header: "Driver" },
                    { key: "shopName", header: "Shop" },
                    { value: (r) => duration(r.paidSeconds), header: "Paid time" },
                    { value: (r) => decimalHours(r.paidSeconds), header: "Paid time (hours)" },
                    { value: (r) => decimalHours(r.breakSeconds), header: "Break (hours)" },
                    { value: (r) => decimalHours(r.workedSeconds), header: "Time on jobs (hours)" },
                    { value: (r) => decimalHours(r.unconfirmedSeconds), header: "To check (hours)" },
                    { key: "pickups", header: "Pickups" },
                    { key: "deliveries", header: "Deliveries" },
                    { key: "failed", header: "Failed" },
                  ],
                  reportData
                )
              }
              exportDisabled={!reportData.length}
            />
          }
          footer={
            <ReportPagination page={f.page} pageSize={f.limit} totalRows={total} onPageChange={f.setPage} onPageSizeChange={f.setLimit} />
          }
        >
          <Table
            columns={[
              {
                key: "driverName",
                header: "Driver",
                render: (row) => (
                  <DirectoryIdentity name={row.driverName} meta={row.isOwner ? "Shop owner" : row.email} title="Open hours" onClick={() => open(row.driverId)} />
                ),
              },
              { key: "shopName", header: "Shop", render: (row) => row.shopName || "—" },
              {
                key: "worked",
                header: "Paid time",
                render: (row) => (
                  <DirectoryIdentity name={duration(row.paidSeconds)} meta={`${duration(row.workedSeconds)} on jobs`} />
                ),
              },
              {
                key: "trips",
                header: "Trips",
                render: (row) => (
                  <DirectoryIdentity
                    name={String(row.trips)}
                    meta={[`${row.pickups} pickup`, `${row.deliveries} delivery`, row.failed ? `${row.failed} failed` : null].filter(Boolean).join(" · ")}
                  />
                ),
              },
              {
                key: "state",
                header: "Status",
                render: (row) =>
                  row.toCheck ? <DirectoryDotPill tone="warning">{row.toCheck} to check</DirectoryDotPill>
                    : row.running ? <DirectoryDotPill tone="info">On a job now</DirectoryDotPill>
                    : row.live?.idleSeconds >= 3600 ? <DirectoryDotPill tone="warning">{idleText(row.live)}</DirectoryDotPill>
                    : row.onShift ? <DirectoryDotPill tone="info">{row.live?.onBreakSince ? "On a break" : "On a shift"}</DirectoryDotPill>
                      : <DirectoryDotPill tone="success">All counted</DirectoryDotPill>,
              },
              { key: "open", header: "", align: "end", render: (row) => <Button variant="secondary" size="sm" onClick={() => open(row.driverId)}>View hours</Button> },
            ]}
            rows={reportData}
            rowKey={(row) => row.id}
            empty="No driver trips in this period"
          />
        </DirectoryTableWrap>
      </div>
    </ReportQueryState>
  );
}
