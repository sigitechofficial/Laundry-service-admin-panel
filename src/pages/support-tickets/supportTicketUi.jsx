import { DirectoryDotPill } from "../directory-table/directoryTable";
import { PRIORITY_LABEL, PRIORITY_TONE, STATUS_LABEL, STATUS_TONE } from "./supportTicketUtils";

export function PriorityPill({ value, label }) {
  return (
    <DirectoryDotPill tone={PRIORITY_TONE[value] || "neutral"}>
      {label || PRIORITY_LABEL[value] || value || "—"}
    </DirectoryDotPill>
  );
}

export function StatusPill({ value, label }) {
  return (
    <DirectoryDotPill tone={STATUS_TONE[value] || "neutral"}>
      {label || STATUS_LABEL[value] || value || "—"}
    </DirectoryDotPill>
  );
}

export function ManualReviewPill() {
  return <DirectoryDotPill tone="danger">Manual review</DirectoryDotPill>;
}
