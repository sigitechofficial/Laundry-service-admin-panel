import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button, Select } from "../../design-system";
import { useGetDriverHoursQuery } from "../../store/services/api";
import { downloadCsv } from "../../utilities/csvExport";
import { useAccess } from "../../utilities/useAccess";
import { DirectoryDateInput, DirectoryDotPill, DirectoryError, DirectoryMetrics, PageLoading } from "../directory-table/directoryTable";
import FixTripModal from "./FixTripModal";
import ShiftControl, { DeleteShiftModal } from "./ShiftControl";
import {
  DAY_COLUMNS, RANGES, changeText, checkText, clock, dayLabel, duration, extraText, mapLink, milesText, outcomeInfo, placeText, rangeFor, timeParts, tripColumns, tripRows, tripSteps,
} from "./driverHoursUtils";
import css from "./DriverHours.module.css";

/** Where the time went: a bar and its parts. */
function TimeParts({ breakdown }) {
  const list = timeParts(breakdown);
  if (!list.length) return null;
  return (
    <div className={css.parts}>
      <div className={css.bar} aria-hidden="true">
        {list.map((p) => <span key={p.key} style={{ flexGrow: p.seconds, background: p.color }} />)}
      </div>
      <ul className={css.partList}>
        {list.map((p) => (
          <li key={p.key}><i style={{ background: p.color }} aria-hidden="true" />{p.label} <b>{duration(p.seconds)}</b></li>
        ))}
      </ul>
    </div>
  );
}

function Stops({ stops, timeZone }) {
  return (
    <ul className={css.stops}>
      {stops.map((s) => (
        <li key={`${s.startedAt}-${s.place}`}>
          {placeText(s)} <b>{duration(s.seconds)}</b>, {clock(s.startedAt, timeZone)} to {clock(s.endedAt, timeZone)}{" "}
          <a href={mapLink(s)} target="_blank" rel="noreferrer">Show on map</a>
        </li>
      ))}
    </ul>
  );
}

function Shift({ shift, timeZone, onFix, onDelete }) {
  // A correction is shown in its own line below.
  const changes = (shift.changes || []).filter((c) => !(shift.correction && ["fix", "add"].includes(c.action)));
  return (
    <li className={`${css.trip} ${shift.check ? css.tripCheck : ""}`.trim()}>
      <div className={css.tripMain}>
        <div className={css.tripTop}>
          <b>Shift</b>
          {shift.running ? <DirectoryDotPill tone="info">{shift.onBreak ? "On a break" : "Working now"}</DirectoryDotPill> : null}
          {shift.corrected ? <DirectoryDotPill tone="info">Corrected</DirectoryDotPill> : null}
        </div>
        <p className={css.times}>
          <span>Started <b>{clock(shift.startedAt, timeZone)}</b></span>
          <span>Ended <b>{clock(shift.endedAt, timeZone)}</b></span>
          {shift.breaks.map((b) => (
            <span key={b.startedAt}>Break <b>{clock(b.startedAt, timeZone)} to {clock(b.endedAt, timeZone)}</b></span>
          ))}
        </p>
        {shift.startedBy === "job" ? <p className={css.meta}>Started by the first job: the driver did not tap “Start shift”.</p> : null}
        {changes.map((c) => <p key={`${c.at}-${c.action}`} className={css.meta}>{changeText(c, timeZone)}</p>)}
        {shift.check ? <p className={css.check}>The driver never ended this shift. It is counted up to the last time they were seen working.</p> : null}
        {shift.correction ? <p className={css.meta}>Corrected{shift.correction.by ? ` by ${shift.correction.by}` : ""}: {shift.correction.reason}</p> : null}
      </div>
      <div className={css.tripSide}>
        <span className={css.tripTime}>{duration(shift.paidSeconds)}</span>
        {shift.breakSeconds ? <span className={css.meta}>{duration(shift.breakSeconds)} break</span> : null}
        <span className={css.sideButtons}>
          {onFix ? <Button variant="secondary" size="sm" onClick={() => onFix(shift)}>Fix shift</Button> : null}
          {onDelete ? <Button variant="ghost" size="sm" onClick={() => onDelete(shift)}>Delete</Button> : null}
        </span>
      </div>
    </li>
  );
}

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
        {extraText(trip) ? <p className={trip.extraSeconds >= 300 ? css.check : css.meta}>The drive took {extraText(trip)}.</p> : null}
        {trip.stops?.length ? <Stops stops={trip.stops} timeZone={timeZone} /> : null}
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

function Day({ day, timeZone, defaultOpen, onFix, onFixShift, onDeleteShift }) {
  const [open, setOpen] = useState(defaultOpen);
  const toCheck = [...day.trips, ...day.shifts].filter((t) => t.check).length;
  return (
    <section className={css.day}>
      <button type="button" className={css.dayHead} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className={css.dayMain}>
          <span className={css.dayName}>{dayLabel(day.date)}</span>
          <span className={css.meta}>
            {day.firstStartAt ? `${clock(day.firstStartAt, timeZone)} to ${clock(day.lastFinishAt, timeZone)}` : "No counted time"}
            {` · ${day.trips.length} ${day.trips.length === 1 ? "trip" : "trips"}`}
            {day.breakSeconds ? ` · ${duration(day.breakSeconds)} break` : ""}
            {day.metres ? ` · ${milesText(day.metres)}` : ""}
          </span>
        </span>
        {toCheck ? <DirectoryDotPill tone="warning">{toCheck} to check</DirectoryDotPill> : null}
        <span className={css.dayTime}>{duration(day.paidSeconds)}</span>
        <span className={`${css.chevron} ${open ? css.chevronOpen : ""}`} aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9" /></svg>
        </span>
      </button>
      {open ? (
        <ul className={css.trips}>
          {day.shifts.map((s) => <Shift key={`shift-${s.id}`} shift={s} timeZone={timeZone} onFix={onFixShift} onDelete={onDeleteShift} />)}
          {day.shifts.length || day.metres ? (
            <li className={css.where}>
              <TimeParts breakdown={day.breakdown} />
              {day.stops.length ? <><p className={css.meta}>Stops away from the shop and customers:</p><Stops stops={day.stops} timeZone={timeZone} /></> : null}
            </li>
          ) : null}
          {day.trips.map((t) => <Trip key={t.id} trip={t} timeZone={timeZone} onFix={onFix} />)}
          {!day.trips.length ? <li className={css.meta}>{day.shifts.length ? "No pickups or deliveries." : "The rest of the day before."}</li> : null}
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
  const [fixingShift, setFixingShift] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const { canCreate, canUpdate, canDelete } = useAccess("shopManagement");
  const { data, isLoading, isFetching, isError, error, refetch } = useGetDriverHoursQuery(
    { driverId, ...range },
    { skip: !driverId || !range.from || !range.to, refetchOnMountOrArgChange: true, pollingInterval: 60000, skipPollingIfUnfocused: true }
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
        {canCreate && hours ? <Button variant="secondary" size="sm" onClick={() => setFixingShift({})}>Add shift</Button> : null}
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
          {hours.driver?.isOwner ? null : (
            <ShiftControl driverId={driverId} name={hours.driver?.name || "Driver"} live={hours.live} timeZone={hours.timeZone} canControl={canUpdate} onChanged={refetch} />
          )}
          <DirectoryMetrics
            items={[
              { label: "Paid time", value: duration(totals.paidSeconds), tone: "brand", hint: hours.onShift ? "On a shift now" : `${totals.daysWorked} ${totals.daysWorked === 1 ? "day" : "days"} worked` },
              { label: "Time on jobs", value: duration(totals.workedSeconds), tone: "navy", hint: totals.breakSeconds ? `${duration(totals.breakSeconds)} break, not paid` : "Part of the paid time" },
              { label: "Trips", value: totals.trips, tone: "success", hint: `${totals.pickups} pickup · ${totals.deliveries} delivery · ${totals.failed} failed` },
              { label: "To check", value: totals.toCheck, tone: "warning", hint: totals.unconfirmedSeconds ? `${duration(totals.unconfirmedSeconds)} not counted` : "Nothing left out" },
            ]}
          />
          <p className={css.note}>
            Paid time is the whole shift less breaks, so the drive back and waiting at the shop count. A pickup or delivery done
            outside a shift counts too, and orders done at the same time count once.
            {totals.averagePickupSeconds != null ? ` Average pickup: ${duration(totals.averagePickupSeconds)}.` : ""}
            {totals.averageDeliverySeconds != null ? ` Average delivery: ${duration(totals.averageDeliverySeconds)}.` : ""}
          </p>
          {totals.shifts ? <div className={css.overall}><TimeParts breakdown={totals.breakdown} /></div> : null}
          {hours.days.length ? (
            hours.days.map((day, i) => (
              <Day key={`${range.from}-${day.date}`} day={day} timeZone={hours.timeZone} defaultOpen={i === 0} onFix={canUpdate ? setFixing : null} onFixShift={canUpdate ? setFixingShift : null} onDeleteShift={canDelete ? setDeleting : null} />
            ))
          ) : (
            <p className={css.empty}>No shifts, pickups or deliveries in this period.</p>
          )}
        </>
      )}
      {fixingShift ? (
        <FixTripModal shift={fixingShift} driverId={driverId} timeZone={hours.timeZone} onClose={() => setFixingShift(null)} onSaved={refetch} />
      ) : null}
      {deleting ? (
        <DeleteShiftModal shift={deleting} driverId={driverId} timeZone={hours.timeZone} onClose={() => setDeleting(null)} onSaved={refetch} />
      ) : null}
      {fixing ? (
        <FixTripModal trip={fixing} driverId={driverId} timeZone={hours.timeZone} onClose={() => setFixing(null)} onSaved={refetch} />
      ) : null}
    </div>
  );
}
