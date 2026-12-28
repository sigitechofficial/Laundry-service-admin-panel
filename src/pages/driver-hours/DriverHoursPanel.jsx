import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button, Select } from "../../design-system";
import { useGetDriverHoursQuery } from "../../store/services/api";
import { downloadCsv } from "../../utilities/csvExport";
import { useAccess } from "../../utilities/useAccess";
import { DirectoryDateInput, DirectoryDotPill, DirectoryError, DirectoryMetrics, PageLoading } from "../directory-table/directoryTable";
import FixTripModal from "./FixTripModal";
import {
  DAY_COLUMNS, RANGES, checkText, clock, dayLabel, duration, outcomeInfo, rangeFor, tripColumns, tripRows, tripSteps,
} from "./driverHoursUtils";
import css from "./DriverHours.module.css";

function Trip({ trip, timeZone, onFix }) {
  const navigate = useNavigate();
  const outcome = outcomeInfo(trip.outcome);
  const steps = tripSteps(trip);
  return (
    <li className={`${css.trip} ${trip.check ? css.tripCheck : ""}`.trim()}>
      <div className={css.tripMain}>
        <div className={css.tripTop}>
          <button type="button" className={css.order} onClick={() => navigate(`/orders/details/${trip.bookingId}`)}>
            #{trip.orderTrackId || trip.bookingId}
          </button>
          <span className={`${css.leg} ${trip.leg === "delivery" ? css.legDelivery : ""}`}>{trip.leg === "delivery" ? "Delivery" : "Pickup"}</span>
          <DirectoryDotPill tone={outcome.tone}>{outcome.label}</DirectoryDotPill>
          {trip.corrected ? <DirectoryDotPill tone="info">Corrected</DirectoryDotPill> : null}
        </div>
        <p className={css.meta}>{[trip.customerName, trip.postcode].filter(Boolean).join(" · ") || "—"}</p>
        <p className={css.times}>
          <span>On the way <b>{clock(trip.startedAt, timeZone)}</b></span>
          <span>Arrived <b>{clock(trip.arrivedAt, timeZone)}</b></span>
          <span>{trip.leg === "delivery" ? "Handed over" : "Collected"} <b>{clock(trip.customerDoneAt, timeZone)}</b></span>
          {trip.outcome !== "completed" && trip.outcome !== "running"
            ? <span>Ended <b>{clock(trip.endedAt, timeZone)}</b></span>
            : trip.leg === "pickup" ? <span>At the shop <b>{clock(trip.endedAt, timeZone)}</b></span> : null}
        </p>
        {steps.length ? (
          <p className={css.steps}>
            {steps.map((s) => <span key={s.label}>{s.label}: <b>{duration(s.seconds)}</b></span>)}
          </p>
        ) : null}
        {trip.check ? <p className={css.check}>{checkText(trip.check)}</p> : null}
        {trip.correction ? (
          <p className={css.meta}>Corrected{trip.correction.by ? ` by ${trip.correction.by}` : ""}: {trip.correction.reason}</p>
        ) : null}
      </div>
      <div className={css.tripSide}>
        <span className={css.tripTime}>{duration(trip.seconds)}</span>
        {trip.unconfirmedSeconds ? <span className={css.notCounted}>+ {duration(trip.unconfirmedSeconds)} to check</span> : null}
        {trip.sharedWithOthers ? <span className={css.meta}>Same time as another order</span> : null}
        {onFix ? <Button variant="secondary" size="sm" onClick={() => onFix(trip)}>Fix time</Button> : null}
      </div>
    </li>
  );
}

function Day({ day, timeZone, defaultOpen, onFix }) {
  const [open, setOpen] = useState(defaultOpen);
  const toCheck = day.trips.filter((t) => t.check).length;
  return (
    <section className={css.day}>
      <button type="button" className={css.dayHead} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className={css.dayMain}>
          <span className={css.dayName}>{dayLabel(day.date)}</span>
          <span className={css.meta}>
            {day.firstStartAt ? `${clock(day.firstStartAt, timeZone)} to ${clock(day.lastFinishAt, timeZone)}` : "No counted time"}
            {` · ${day.trips.length} ${day.trips.length === 1 ? "trip" : "trips"}`}
            {day.betweenJobsSeconds ? ` · ${duration(day.betweenJobsSeconds)} between jobs` : ""}
          </span>
        </span>
        {toCheck ? <DirectoryDotPill tone="warning">{toCheck} to check</DirectoryDotPill> : null}
        <span className={css.dayTime}>{duration(day.workedSeconds)}</span>
        <span className={`${css.chevron} ${open ? css.chevronOpen : ""}`} aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9" /></svg>
        </span>
      </button>
      {open ? (
        <ul className={css.trips}>
          {day.trips.map((t) => <Trip key={t.id} trip={t} timeZone={timeZone} onFix={onFix} />)}
          {!day.trips.length ? <li className={css.meta}>The rest of a trip from the day before.</li> : null}
        </ul>
      ) : null}
    </section>
  );
}

/** One driver's time on collections and deliveries: totals, days and every trip. */
export default function DriverHoursPanel({ driverId, initialRange }) {
  const [kind, setKind] = useState(initialRange ? "custom" : "week");
  const [range, setRange] = useState(() => initialRange || rangeFor("week"));
  const [fixing, setFixing] = useState(null);
  const { canUpdate } = useAccess("shopManagement");
  const { data, isLoading, isFetching, isError, error, refetch } = useGetDriverHoursQuery(
    { driverId, ...range },
    { skip: !driverId || !range.from || !range.to, refetchOnMountOrArgChange: true }
  );
  const hours = data?.data;
  const totals = hours?.totals;
  const file = `hours-${String(hours?.driver?.name || driverId).trim().toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${range.from}-${range.to}`;

  const choose = (next) => {
    setKind(next);
    if (next !== "custom") setRange(rangeFor(next));
  };

  return (
    <div>
      <div className={css.tools}>
        <div className={css.period}>
          <Select aria-label="Period" value={kind} onChange={choose} options={RANGES} />
        </div>
        {kind === "custom" ? (
          <>
            <DirectoryDateInput aria-label="From" value={range.from} onChange={(from) => setRange((r) => ({ ...r, from }))} />
            <DirectoryDateInput aria-label="To" value={range.to} onChange={(to) => setRange((r) => ({ ...r, to }))} />
          </>
        ) : null}
        <span className={css.grow} />
        <Button variant="secondary" size="sm" onClick={() => refetch()} disabled={isFetching}>{isFetching ? "Loading…" : "Refresh"}</Button>
        <Button
          variant="secondary" size="sm" disabled={!hours?.days?.length}
          onClick={() => downloadCsv(`${file}-days.csv`, DAY_COLUMNS, hours.days.map((d) => ({ ...d, timeZone: hours.timeZone })))}
        >
          Export days
        </Button>
        <Button
          variant="secondary" size="sm" disabled={!totals?.trips}
          onClick={() => downloadCsv(`${file}-trips.csv`, tripColumns(hours.timeZone), tripRows(hours))}
        >
          Export trips
        </Button>
      </div>

      {isLoading ? <PageLoading label="Loading hours…" /> : isError ? (
        <DirectoryError onRetry={refetch}>{error?.data?.message || "Could not load the hours."}</DirectoryError>
      ) : !hours ? null : (
        <>
          <DirectoryMetrics
            items={[
              { label: "Time on jobs", value: duration(totals.workedSeconds), tone: "brand", hint: hours.running ? "On a job now" : `${totals.daysWorked} ${totals.daysWorked === 1 ? "day" : "days"} worked` },
              { label: "First start to last finish", value: duration(totals.spanSeconds), tone: "navy", hint: `${duration(totals.betweenJobsSeconds)} between jobs` },
              { label: "Trips", value: totals.trips, tone: "success", hint: `${totals.pickups} pickup · ${totals.deliveries} delivery · ${totals.failed} failed` },
              { label: "To check", value: totals.toCheck, tone: "warning", hint: totals.unconfirmedSeconds ? `${duration(totals.unconfirmedSeconds)} not counted` : "Nothing left out" },
            ]}
          />
          <p className={css.note}>
            Counted from “I’m on the way” until the delivery is handed over, or the collected laundry is at the shop. Orders done at the
            same time count once. The drive back after a delivery and waiting at the shop are not counted.
            {totals.averagePickupSeconds != null ? ` Average pickup: ${duration(totals.averagePickupSeconds)}.` : ""}
            {totals.averageDeliverySeconds != null ? ` Average delivery: ${duration(totals.averageDeliverySeconds)}.` : ""}
          </p>
          {hours.days.length ? (
            hours.days.map((day, i) => (
              <Day key={`${range.from}-${day.date}`} day={day} timeZone={hours.timeZone} defaultOpen={i === 0} onFix={canUpdate ? setFixing : null} />
            ))
          ) : (
            <p className={css.empty}>No pickups or deliveries in this period.</p>
          )}
        </>
      )}
      {fixing ? (
        <FixTripModal trip={fixing} driverId={driverId} timeZone={hours.timeZone} onClose={() => setFixing(null)} onSaved={refetch} />
      ) : null}
    </div>
  );
}
