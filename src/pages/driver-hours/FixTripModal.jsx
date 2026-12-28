import { useState } from "react";
import { FormAlert, Modal } from "../../design-system";
import useToaster from "../../components/ui/Toaster";
import { useCorrectDriverTripMutation, useSaveDriverShiftMutation } from "../../store/services/api";
import { duration, fromLocalInput, toLocalInput } from "./driverHoursUtils";
import css from "./DriverHours.module.css";

/** Sets the real start and finish of a trip or a shift, with a reason. A `shift` of {} adds a new one. */
export default function FixTripModal({ trip, shift, driverId, timeZone, onClose, onSaved }) {
  const row = trip || shift;
  const [start, setStart] = useState(() => toLocalInput(row.startedAt || row.endedAt, timeZone));
  const [end, setEnd] = useState(() => toLocalInput(row.endedAt || row.customerDoneAt || row.arrivedAt || row.startedAt, timeZone));
  const [pause, setPause] = useState(() => String(Math.round((shift?.breakSeconds || 0) / 60)));
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState("");
  const [saveTrip, trips] = useCorrectDriverTripMutation();
  const [saveShift, shifts] = useSaveDriverShiftMutation();
  const { success } = useToaster();

  const saving = trips.isLoading || shifts.isLoading;
  const startedAt = fromLocalInput(start, timeZone);
  const endedAt = fromLocalInput(end, timeZone);
  const minutes = Number(pause || 0);
  const badBreak = Boolean(shift) && !(minutes >= 0);
  const seconds = startedAt && endedAt ? (Date.parse(endedAt) - Date.parse(startedAt)) / 1000 - (shift ? minutes * 60 : 0) : null;

  const submit = async () => {
    setProblem("");
    const body = { driverId, startedAt, endedAt, reason: reason.trim() };
    const res = shift
      ? await saveShift({ ...body, shiftId: shift.id, breakMinutes: minutes })
      : await saveTrip({ ...body, tripId: trip.id });
    if (res?.data?.status === "1") {
      success(shift ? "Shift saved." : "Trip time saved.");
      onSaved?.();
      onClose();
      return;
    }
    setProblem(res?.error?.data?.message || "The time could not be saved. Please try again.");
  };

  return (
    <Modal
      open
      title={trip ? `Fix time: order #${trip.orderTrackId || trip.bookingId}` : shift.id ? "Fix shift" : "Add shift"}
      description={`Times are on the shop's clock (${timeZone}).${row.id ? " The old times are kept in the record." : ""}`}
      onClose={onClose}
      onPrimary={submit}
      primaryLabel={saving ? "Saving…" : shift ? "Save shift" : "Save time"}
      primaryDisabled={saving || badBreak || !(seconds > 0) || reason.trim().length < 3}
      closeOnBackdrop={false}
    >
      {problem ? <FormAlert>{problem}</FormAlert> : null}
      <div className={css.fixGrid}>
        <label className={css.fixField}>
          <span>Started</span>
          <input type="datetime-local" step="1" value={start} onChange={(e) => setStart(e.target.value)} />
        </label>
        <label className={css.fixField}>
          <span>Finished</span>
          <input type="datetime-local" step="1" value={end} onChange={(e) => setEnd(e.target.value)} />
        </label>
        {shift ? (
          <label className={css.fixField}>
            <span>Break (minutes, not paid)</span>
            <input type="number" min="0" step="1" value={pause} onChange={(e) => setPause(e.target.value)} />
          </label>
        ) : null}
        <label className={`${css.fixField} ${css.fixWide}`}>
          <span>Reason</span>
          <textarea rows={2} maxLength={300} value={reason} placeholder={shift ? "For example: forgot to end the shift" : "For example: forgot to tap Finish"} onChange={(e) => setReason(e.target.value)} />
        </label>
      </div>
      <p className={css.fixTotal}>
        {badBreak ? "Enter the break in minutes."
          : seconds > 0 ? <>This {shift ? "shift" : "trip"} will count as <b>{duration(seconds)}</b>.</>
            : shift && minutes > 0 ? "The shift must be longer than the break." : "The finish must be after the start."}
      </p>
    </Modal>
  );
}
