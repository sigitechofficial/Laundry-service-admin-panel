import { useState } from "react";
import { Button, FormAlert, Modal } from "../../design-system";
import useToaster from "../../components/ui/Toaster";
import { useControlDriverShiftMutation, useDeleteDriverShiftMutation } from "../../store/services/api";
import { DirectoryDotPill } from "../directory-table/directoryTable";
import { ACTIONS, clock, duration, idleText, shiftState, shortTime } from "./driverHoursUtils";
import css from "./DriverHours.module.css";

function Reason({ value, onChange, optional, placeholder }) {
  return (
    <label className={css.fixField}>
      <span>Reason{optional ? " (optional, the driver sees it)" : ""}</span>
      <textarea rows={2} maxLength={300} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

/** Asks once before a shift is started, paused, resumed or ended: it changes what is paid. */
function ActionModal({ action, driverId, name, live, timeZone, onClose, onSaved }) {
  const text = ACTIONS[action];
  const [when, setWhen] = useState("now");
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState("");
  const [send, { isLoading }] = useControlDriverShiftMutation();
  const { success } = useToaster();
  const lastJob = action === "end" ? live?.lastJob : null;

  const submit = async () => {
    setProblem("");
    const res = await send({ driverId, action, when: action === "end" ? when : undefined, reason: reason.trim() });
    if (res?.data?.status !== "1") {
      setProblem(res?.error?.data?.message || "The shift could not be changed. Please try again.");
      return;
    }
    success(res.data.data?.changed === false ? "Already done. Nothing changed." : text.done);
    onSaved();
    onClose();
  };

  return (
    <Modal
      open title={`${text.label}: ${name}`} description={text.about} onClose={onClose} onPrimary={submit}
      primaryLabel={isLoading ? "Saving…" : text.label} primaryDisabled={isLoading} danger={action === "end"} closeOnBackdrop={false}
    >
      {problem ? <FormAlert>{problem}</FormAlert> : null}
      {action === "end" ? (
        <fieldset className={css.choices}>
          <legend>When did the shift end?</legend>
          <label className={css.choice}>
            <input type="radio" name="when" checked={when === "now"} onChange={() => setWhen("now")} />
            <span><b>Now</b><small>Paid time {duration(live?.paidSeconds)}</small></span>
          </label>
          {lastJob ? (
            <label className={css.choice}>
              <input type="radio" name="when" checked={when === "last_job"} onChange={() => setWhen("last_job")} />
              <span><b>With the last job, at {shortTime(lastJob.at, timeZone)}</b><small>Paid time {duration(lastJob.paidSeconds)}. The time after it is not paid.</small></span>
            </label>
          ) : null}
        </fieldset>
      ) : null}
      {action === "end" && live?.onJob ? <p className={css.check}>The driver is on a job now. That job is still paid until it is done.</p> : null}
      <Reason optional value={reason} onChange={setReason} placeholder="For example: forgot to tap it in the app" />
    </Modal>
  );
}

/** The driver's shift now, and the buttons that change it. */
export default function ShiftControl({ driverId, name, live, timeZone, canControl, onChanged }) {
  const [action, setAction] = useState(null);
  const state = shiftState(live);
  const idle = idleText(live);
  return (
    <section className={`${css.live} ${css[`live_${state.key}`]}`} aria-label="Shift now">
      <div className={css.liveMain}>
        <span className={css.liveTop}>
          <b>{state.title}</b>
          {live?.onJob ? <DirectoryDotPill tone="info">On a job now</DirectoryDotPill> : null}
          {idle ? <DirectoryDotPill tone={live.idleSeconds >= 3600 ? "warning" : "neutral"}>{idle}</DirectoryDotPill> : null}
        </span>
        <span className={css.meta}>
          {!live ? "Start it if the driver is working but did not tap “Start shift”."
            : [
              `Started ${clock(live.startedAt, timeZone)}`,
              live.onBreakSince ? `break since ${clock(live.onBreakSince, timeZone)}` : null,
              `${duration(live.paidSeconds)} paid so far`,
              live.stillWorkingAt ? `said “still working” at ${shortTime(live.stillWorkingAt, timeZone)}` : null,
            ].filter(Boolean).join(" · ")}
        </span>
      </div>
      {canControl ? (
        <div className={css.liveSide}>
          {state.actions.map((a) => (
            <Button key={a} size="sm" variant={ACTIONS[a].variant} onClick={() => setAction(a)}>{ACTIONS[a].label}</Button>
          ))}
        </div>
      ) : null}
      {action ? (
        <ActionModal action={action} driverId={driverId} name={name} live={live} timeZone={timeZone} onClose={() => setAction(null)} onSaved={onChanged} />
      ) : null}
    </section>
  );
}

/** Removes a shift that should not be there, with a reason. */
export function DeleteShiftModal({ shift, driverId, timeZone, onClose, onSaved }) {
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState("");
  const [remove, { isLoading }] = useDeleteDriverShiftMutation();
  const { success } = useToaster();
  const submit = async () => {
    setProblem("");
    const res = await remove({ driverId, shiftId: shift.id, reason: reason.trim() });
    if (res?.data?.status !== "1") {
      setProblem(res?.error?.data?.message || "The shift could not be deleted. Please try again.");
      return;
    }
    success("Shift deleted.");
    onSaved();
    onClose();
  };
  return (
    <Modal
      open danger title="Delete this shift?" onClose={onClose} onPrimary={submit} closeOnBackdrop={false}
      description={`${clock(shift.startedAt, timeZone)} to ${shift.endedAt ? clock(shift.endedAt, timeZone) : "now"}, ${duration(shift.paidSeconds)} paid. Pickups and deliveries done in it are still paid.`}
      primaryLabel={isLoading ? "Deleting…" : "Delete shift"} primaryDisabled={isLoading || reason.trim().length < 3}
    >
      {problem ? <FormAlert>{problem}</FormAlert> : null}
      <Reason value={reason} onChange={setReason} placeholder="For example: started by mistake" />
    </Modal>
  );
}
