import { useState } from "react";
import { FormAlert, Modal } from "../../design-system";
import useToaster from "../../components/ui/Toaster";
import { useCorrectDriverTripMutation } from "../../store/services/api";
import { duration, fromLocalInput, toLocalInput } from "./driverHoursUtils";
import css from "./DriverHours.module.css";

/** Sets the real start and finish of a trip, with a reason. */
export default function FixTripModal({ trip, driverId, timeZone, onClose, onSaved }) {
  const [start, setStart] = useState(() => toLocalInput(trip.startedAt || trip.endedAt, timeZone));
  const [end, setEnd] = useState(() => toLocalInput(trip.endedAt || trip.customerDoneAt || trip.arrivedAt || trip.startedAt, timeZone));
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState("");
  const [save, { isLoading }] = useCorrectDriverTripMutation();
  const { success } = useToaster();

  const startedAt = fromLocalInput(start, timeZone);
  const endedAt = fromLocalInput(end, timeZone);
  const seconds = startedAt && endedAt ? (Date.parse(endedAt) - Date.parse(startedAt)) / 1000 : null;

  const submit = async () => {
    setProblem("");
    const res = await save({ driverId, tripId: trip.id, startedAt, endedAt, reason: reason.trim() });
    if (res?.data?.status === "1") {
      success("Trip time saved.");
      onSaved?.();
      onClose();
      return;
    }
    setProblem(res?.error?.data?.message || "The time could not be saved. Please try again.");
  };

  return (
    <Modal
      open
      title={`Fix time: order #${trip.orderTrackId || trip.bookingId}`}
      description={`Times are on the shop's clock (${timeZone}). The old times are kept in the record.`}
      onClose={onClose}
      onPrimary={submit}
      primaryLabel={isLoading ? "Saving…" : "Save time"}
      primaryDisabled={isLoading || !(seconds > 0) || reason.trim().length < 3}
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
        <label className={`${css.fixField} ${css.fixWide}`}>
          <span>Reason</span>
          <textarea rows={2} maxLength={300} value={reason} placeholder="For example: forgot to tap Finish" onChange={(e) => setReason(e.target.value)} />
        </label>
      </div>
      <p className={css.fixTotal}>
        {seconds > 0 ? <>This trip will count as <b>{duration(seconds)}</b>.</> : "The finish must be after the start."}
      </p>
    </Modal>
  );
}
