import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { LuBot, LuImagePlus, LuLock, LuMail, LuMessageSquare, LuSend, LuStore } from "react-icons/lu";
import { Button, Modal } from "../../design-system";
import { CheckRow } from "../misc-kit";
import { useSendSupportTicketMessageMutation } from "../../store/services/api";
import { useAccess } from "../../utilities/useAccess";
import useToaster from "../../components/ui/Toaster";
import { TicketPhoto } from "./supportTicketUi";
import { clock, compressImage, day, errorText, initials, mediaUrl, when } from "./supportTicketUtils";
import { fillTemplate, templatesFor } from "./progressText";
import styles from "./TicketPage.module.css";

const TABS = [
  { value: "customer", label: "Customer" },
  { value: "shop", label: "Shop" },
  { value: "internal", label: "Internal note" },
];

const ACCEPT = "image/jpeg,image/png,image/webp,image/heic,image/heif";

/** Full-size photo with previous / next. */
export function PhotoViewer({ photos, index, onClose, onIndex }) {
  const open = index != null && photos[index];
  const photo = open ? photos[index] : null;
  return (
    <Modal open={Boolean(open)} title={photo?.name || "Photo"} onClose={onClose} size="lg">
      {photo ? (
        <div className={styles.viewer}>
          <TicketPhoto url={photo.url} alt={photo.name || "Photo"} goneClassName={styles.viewerGone} />
          {photos.length > 1 ? (
            <div className={styles.viewerNav}>
              <Button size="sm" variant="secondary" disabled={index <= 0} onClick={() => onIndex(index - 1)}>
                Previous
              </Button>
              <span className={styles.muted}>
                {index + 1} of {photos.length}
              </span>
              <Button
                size="sm"
                variant="secondary"
                disabled={index >= photos.length - 1}
                onClick={() => onIndex(index + 1)}
              >
                Next
              </Button>
            </div>
          ) : null}
          <a href={mediaUrl(photo.url)} target="_blank" rel="noreferrer" className={styles.link}>
            Open in a new tab
          </a>
        </div>
      ) : null}
    </Modal>
  );
}

const WHO = { customer: "Customer", shop: "Shop", admin: "Support", system: "Automatic" };
const AVATAR = { customer: styles.avatarCustomer, shop: styles.avatarShop, admin: styles.avatarAdmin };

function Message({ m, onPhoto }) {
  const mine = m.from === "admin" || m.from === "system";
  const who = WHO[m.from] || m.from;
  const name = m.senderName || who;
  const bubbleClass = [
    styles.bubble,
    m.channel === "internal" ? styles.bubbleInternal : "",
    m.isAuto ? styles.bubbleAuto : "",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <div className={`${styles.msg} ${mine ? styles.msgMine : ""}`.trim()}>
      <span className={`${styles.avatar} ${m.isAuto ? "" : AVATAR[m.from] || ""}`.trim()} aria-hidden="true">
        {m.isAuto ? <LuBot size={17} /> : initials(name)}
      </span>
      <div className={styles.msgMain}>
        <div className={styles.msgMeta}>
          <span className={styles.msgName}>{name}</span>
          <span>{m.isAuto ? "Automatic reply" : who}</span>
          <time title={when(m.createdAt)}>{clock(m.createdAt)}</time>
        </div>
        {m.body ? <div className={bubbleClass}>{m.body}</div> : null}
        {m.attachments?.length ? (
          <div className={styles.photos}>
            {m.attachments.map((a) => (
              <button
                key={a.id}
                type="button"
                className={styles.photo}
                onClick={() => onPhoto(a.id)}
                title={a.name || "Photo"}
                aria-label={`Open photo ${a.name || ""}`.trim()}
              >
                <TicketPhoto url={a.url} lazy />
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function Composer({ ticket, channel, maxPhotos, hint, templates }) {
  const { success, error: showError } = useToaster();
  const [send, { isLoading: sending }] = useSendSupportTicketMessageMutation();
  const [body, setBody] = useState("");
  const [files, setFiles] = useState([]);
  const [askShop, setAskShop] = useState(false);
  const [waitCustomer, setWaitCustomer] = useState(false);
  const inputRef = useRef(null);
  const previews = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);

  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews]);

  const closed = ticket.status === "closed";
  const showAskShop = channel === "shop" && ticket.raisedBy !== "shop";

  const addFiles = (list) => {
    const picked = Array.from(list || []).filter((f) => /^image\//i.test(f.type) || /\.(heic|heif)$/i.test(f.name));
    const room = Math.max(0, maxPhotos - files.length);
    if (picked.length > room) showError(`Up to ${maxPhotos} photos per message`);
    const tooBig = picked.find((f) => f.size > 10 * 1024 * 1024 && !/^image\/(jpeg|png|webp)$/i.test(f.type));
    if (tooBig) {
      showError(`${tooBig.name} is larger than 10 MB`);
      return;
    }
    setFiles((cur) => [...cur, ...picked.slice(0, room)]);
  };

  const submit = async () => {
    const text = body.trim();
    if (!text || sending) return;
    try {
      const fd = new FormData();
      fd.append("channel", channel);
      fd.append("body", text);
      if (showAskShop && askShop) fd.append("askShop", "true");
      if (channel === "customer" && waitCustomer) fd.append("waitForCustomer", "true");
      const ready = await Promise.all(files.map((f) => compressImage(f)));
      ready.forEach((f) => fd.append("photos", f, f.name));
      await send({ id: String(ticket.id), formData: fd }).unwrap();
      success(
        channel === "internal" ? "Note added" : channel === "shop" ? "Sent to the shop" : "Sent to the customer"
      );
      setBody("");
      setFiles([]);
      setAskShop(false);
      setWaitCustomer(false);
    } catch (err) {
      showError(errorText(err, "Could not send the message"));
    }
  };

  if (closed) {
    return (
      <div className={styles.composer}>
        <span className={styles.closedNote}>
          <LuLock size={16} aria-hidden="true" />
          This ticket is closed. Change the status to reopen it before you reply.
        </span>
      </div>
    );
  }

  const insertReply = (key) => {
    const picked = templates.find((t) => t.key === key);
    if (!picked) return;
    const text = fillTemplate(picked, ticket);
    // Keep what is already typed: the ready-made reply goes under it.
    setBody((cur) => (cur.trim() ? `${cur.trimEnd()}\n\n${text}` : text).slice(0, 4000));
    if (picked.askShop) setAskShop(true);
    if (picked.waitForCustomer) setWaitCustomer(true);
    document.getElementById(`composer-${channel}`)?.focus();
  };

  const placeholder = {
    customer: "Write to the customer…",
    shop: "Write to the shop…",
    internal: "Write a note for staff…",
  }[channel];

  const HintIcon = { customer: LuMail, shop: LuStore, internal: LuLock }[channel];

  return (
    <div className={styles.composer}>
      <div className={styles.composerTo}>
        <HintIcon size={15} aria-hidden="true" />
        {hint}
      </div>
      {templates.length ? (
        <div className={styles.replies} role="group" aria-label="Ready-made replies">
          {templates.map((t) => (
            <button key={t.key} type="button" className={styles.reply} onClick={() => insertReply(t.key)}>
              {t.label}
            </button>
          ))}
        </div>
      ) : null}
      <div className={`${styles.box} ${channel === "internal" ? styles.boxInternal : ""}`.trim()}>
        <textarea
          id={`composer-${channel}`}
          className={styles.input}
          aria-label={placeholder}
          rows={3}
          placeholder={placeholder}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          maxLength={4000}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit();
          }}
        />
        {files.length ? (
          <div className={styles.previews}>
            {files.map((f, i) => (
              <div key={`${f.name}-${i}`} className={styles.preview}>
                <img src={previews[i]} alt={f.name} />
                <button
                  type="button"
                  className={styles.previewX}
                  aria-label={`Remove ${f.name}`}
                  onClick={() => setFiles((cur) => cur.filter((_, j) => j !== i))}
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        ) : null}
        <div className={styles.boxBar}>
          <div className={styles.tools}>
            <input
              ref={inputRef}
              type="file"
              accept={ACCEPT}
              multiple
              className={styles.fileInput}
              tabIndex={-1}
              aria-hidden="true"
              onChange={(e) => {
                addFiles(e.target.files);
                e.target.value = "";
              }}
            />
            <Button
              variant="secondary"
              size="sm"
              className={styles.iconBtn}
              disabled={files.length >= maxPhotos}
              onClick={() => inputRef.current?.click()}
            >
              <LuImagePlus size={16} aria-hidden="true" />
              Add photos
            </Button>
            {showAskShop ? (
              <CheckRow
                checked={askShop}
                onChange={(e) => setAskShop(e.target.checked)}
                label="Ask the shop to answer (sets Waiting on shop)"
              />
            ) : null}
            {channel === "customer" ? (
              <CheckRow
                checked={waitCustomer}
                onChange={(e) => setWaitCustomer(e.target.checked)}
                label="Wait for the customer's reply"
              />
            ) : null}
          </div>
          <Button size="sm" className={styles.iconBtn} onClick={submit} disabled={!body.trim() || sending}>
            {channel === "internal" ? null : <LuSend size={15} aria-hidden="true" />}
            {sending ? "Sending…" : channel === "internal" ? "Add note" : "Send"}
          </Button>
        </div>
      </div>
    </div>
  );
}

export default function TicketConversation({ ticket, maxPhotos, templates, goTo }) {
  const hasCustomer = Boolean(ticket.panel?.customer);
  const hasShop = Boolean(ticket.panel?.shop);
  const disabledReason = {
    customer: hasCustomer ? null : "No customer on this ticket: the shop raised it.",
    shop: hasShop ? null : "No shop on this ticket: there is no order with a shop.",
    internal: null,
  };
  // Open on whoever raised the ticket, so the first thing on screen is their message.
  const [tab, setTab] = useState(() => {
    if (hasShop && (ticket.raisedBy === "shop" || !hasCustomer)) return "shop";
    return hasCustomer ? "customer" : "internal";
  });
  const [viewer, setViewer] = useState(null);
  const threadRef = useRef(null);

  // "Write to the customer" on the next-step bar.
  useEffect(() => {
    if (!goTo?.tab) return undefined;
    setTab(goTo.tab);
    const timer = window.setTimeout(() => {
      const box = document.getElementById(`composer-${goTo.tab}`);
      box?.scrollIntoView({ block: "center", behavior: "smooth" });
      box?.focus({ preventScroll: true });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [goTo]);
  const { canCreate } = useAccess("supportTickets");

  const byTab = useMemo(() => {
    const out = { customer: [], shop: [], internal: [] };
    (Array.isArray(ticket.messages) ? ticket.messages : []).forEach((m) => out[m.channel]?.push(m));
    return out;
  }, [ticket.messages]);
  const shown = byTab[tab] || [];
  const photos = shown.flatMap((m) => m.attachments || []);

  useEffect(() => {
    const el = threadRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [tab, shown.length]);

  const hints = {
    customer: "Goes to the customer's app and email.",
    shop: "Goes to the shop app. The shop never sees the customer's contact details.",
    internal: "Only staff can see internal notes.",
  };
  const unavailable = TABS.map((t) => disabledReason[t.value]).filter(Boolean);
  const items = Array.isArray(ticket.items) ? ticket.items : [];

  return (
    <section className={styles.card} aria-label="Conversation">
      <div className={styles.tabs} role="tablist" aria-label="Conversation">
        {TABS.map((t) => {
          const reason = disabledReason[t.value];
          const on = tab === t.value;
          return (
            <button
              key={t.value}
              type="button"
              role="tab"
              aria-selected={on}
              disabled={Boolean(reason)}
              title={reason || undefined}
              className={`${styles.tab} ${on ? styles.tabOn : ""}`.trim()}
              onClick={() => setTab(t.value)}
            >
              {t.label}
              <span className={styles.tabCount}>{byTab[t.value].length}</span>
            </button>
          );
        })}
      </div>
      {items.length ? (
        <div className={styles.context}>
          <span>Items reported:</span>
          {items.map((it) => (
            <span key={`${it.id}-${it.name}`} className={styles.chip}>
              {it.name}
              {it.service ? ` (${it.service})` : ""}
              {it.qty ? ` × ${it.qty}` : ""}
            </span>
          ))}
        </div>
      ) : null}
      {unavailable.length ? <div className={styles.context}>{unavailable.join(" ")}</div> : null}
      <div ref={threadRef} className={styles.thread} role="log" aria-live="polite">
        {shown.length ? (
          shown.map((m, i) => (
            <Fragment key={m.id}>
              {i === 0 || day(shown[i - 1].createdAt) !== day(m.createdAt) ? (
                <div className={styles.daySep}>{day(m.createdAt)}</div>
              ) : null}
              <Message m={m} onPhoto={(attId) => setViewer(photos.findIndex((p) => p.id === attId))} />
            </Fragment>
          ))
        ) : (
          <div className={styles.threadEmpty}>
            <LuMessageSquare size={26} aria-hidden="true" />
            No messages on this tab yet.
          </div>
        )}
      </div>
      {/* One composer per tab, so a draft survives switching tabs. */}
      {TABS.filter((t) => canCreate && !disabledReason[t.value]).map((t) => (
        <div key={t.value} hidden={tab !== t.value}>
          <Composer ticket={ticket} channel={t.value} maxPhotos={maxPhotos} hint={hints[t.value]} templates={templatesFor(templates, ticket, t.value)} />
        </div>
      ))}
      <PhotoViewer photos={photos} index={viewer} onClose={() => setViewer(null)} onIndex={setViewer} />
    </section>
  );
}
