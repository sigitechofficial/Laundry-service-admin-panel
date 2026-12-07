import { useEffect, useState } from "react";
import { Field, Input, Modal, Select, Textarea } from "../../design-system";
import {
  useCreateSupportTicketMutation,
  useGetSupportTicketCustomerOrdersQuery,
  useSearchSupportTicketCustomersQuery,
} from "../../store/services/api";
import useToaster from "../../components/ui/Toaster";
import { categoryOptions, day, errorText, payloadOf } from "./supportTicketUtils";
import styles from "./SupportTickets.module.css";

const SOURCE_OPTIONS = [
  { value: "phone", label: "Phone" },
  { value: "email", label: "Email" },
];

const MIN_DESCRIPTION = 5;

/**
 * Log a ticket for a customer who phoned or emailed. The ticket is assigned to the
 * admin who creates it; the backend emails and pushes the ticket number to the customer.
 */
export default function NewTicketModal({ open, onClose, meta, onCreated }) {
  const { success, error: showError } = useToaster();
  const [term, setTerm] = useState("");
  const [debounced, setDebounced] = useState("");
  const [customer, setCustomer] = useState(null);
  const [bookingId, setBookingId] = useState("");
  const [categoryCode, setCategoryCode] = useState("");
  const [source, setSource] = useState("phone");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState("");
  const [tried, setTried] = useState(false);
  const [createTicket, { isLoading: saving }] = useCreateSupportTicketMutation();

  useEffect(() => {
    if (!open) return;
    setTerm("");
    setDebounced("");
    setCustomer(null);
    setBookingId("");
    setCategoryCode("");
    setSource("phone");
    setDescription("");
    setPriority("");
    setTried(false);
  }, [open]);

  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(term.trim()), 300);
    return () => window.clearTimeout(t);
  }, [term]);

  const { data: customersData, isFetching: searching } = useSearchSupportTicketCustomersQuery(
    debounced,
    { skip: !open || customer || debounced.length < 2 }
  );
  const customers = payloadOf(customersData).customers || [];

  const { data: ordersData, isFetching: loadingOrders } = useGetSupportTicketCustomerOrdersQuery(
    customer?.id,
    { skip: !open || !customer?.id }
  );
  const orders = payloadOf(ordersData).orders || [];

  const categories = meta?.categories?.customer || [];
  const category = categories.find((c) => c.code === categoryCode);
  const orderOptions = [
    { value: "", label: loadingOrders ? "Loading orders…" : "No order" },
    ...orders.map((o) => ({
      value: String(o.bookingId),
      label: `${o.orderTrackId} · ${o.status}${o.createdAt ? ` · ${day(o.createdAt)}` : ""}`,
    })),
  ];
  const priorityOptions = [
    {
      value: "",
      label: category ? `Default for this problem type (${category.priority})` : "Default for the problem type",
    },
    ...(meta?.priorities || []),
  ];

  const errors = {
    customer: !customer ? "Choose the customer" : null,
    category: !categoryCode ? "Choose the problem type" : null,
    order: category?.needsOrder && !bookingId ? "This problem type needs an order" : null,
    description:
      description.trim().length < MIN_DESCRIPTION ? "Write what the customer told you" : null,
  };
  const valid = !errors.customer && !errors.category && !errors.order && !errors.description;

  const submit = async () => {
    setTried(true);
    if (!valid || saving) return;
    try {
      const res = await createTicket({
        source,
        customerId: customer.id,
        ...(bookingId ? { bookingId: Number(bookingId) } : {}),
        categoryCode,
        description: description.trim(),
        ...(priority ? { priority } : {}),
      }).unwrap();
      const ticket = payloadOf(res).ticket || payloadOf(res);
      success(`Ticket ${ticket?.ticketNumber || ""} created`.trim());
      if (ticket?.id) onCreated?.(ticket.id);
      else onClose?.();
    } catch (err) {
      showError(errorText(err, "Could not create the ticket"));
    }
  };

  return (
    <Modal
      open={open}
      title="New ticket"
      description="Log a problem a customer told you about by phone or email. It is assigned to you."
      onClose={onClose}
      primaryLabel={saving ? "Creating…" : "Create ticket"}
      onPrimary={submit}
      primaryDisabled={saving}
      size="md"
      closeOnBackdrop={false}
    >
      <div className={styles.formStack}>
        <Field label="Customer" error={tried ? errors.customer : undefined}>
          {customer ? (
            <div className={styles.chosen}>
              <div>
                <div style={{ fontWeight: 600 }}>{customer.name}</div>
                <div className={styles.muted}>
                  {[customer.email, customer.phone].filter(Boolean).join(" · ")}
                </div>
              </div>
              <button
                type="button"
                className={styles.linkBtn}
                onClick={() => {
                  setCustomer(null);
                  setBookingId("");
                }}
              >
                Change
              </button>
            </div>
          ) : (
            <div style={{ display: "grid", gap: 8 }}>
              <Input
                id="new-ticket-customer"
                type="search"
                placeholder="Name, email or phone"
                value={term}
                onChange={(e) => setTerm(e.target.value)}
                autoComplete="off"
              />
              {debounced.length >= 2 ? (
                searching ? (
                  <span className={styles.muted}>Searching…</span>
                ) : customers.length ? (
                  <div className={styles.pickList} role="listbox" aria-label="Customers">
                    {customers.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        className={styles.pick}
                        onClick={() => setCustomer(c)}
                      >
                        <span style={{ fontWeight: 600 }}>{c.name || `Customer ${c.id}`}</span>
                        <span className={styles.muted}>
                          {[c.email, c.phone].filter(Boolean).join(" · ")}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <span className={styles.muted}>No customer found</span>
                )
              ) : (
                <span className={styles.muted}>Type at least 2 letters or digits.</span>
              )}
            </div>
          )}
        </Field>

        <Field
          label="Order (optional)"
          hint={customer ? "The customer's latest orders, newest first" : "Choose the customer first"}
          error={tried ? errors.order : undefined}
        >
          <Select
            aria-label="Order"
            value={bookingId}
            onChange={setBookingId}
            options={orderOptions}
            disabled={!customer}
          />
        </Field>

        <Field label="Problem type" hint={category?.hint || undefined} error={tried ? errors.category : undefined}>
          <Select
            aria-label="Problem type"
            value={categoryCode}
            onChange={setCategoryCode}
            options={categoryOptions(categories)}
            placeholder="Choose the problem type"
          />
        </Field>

        <Field label="Source">
          <Select aria-label="Source" value={source} onChange={setSource} options={SOURCE_OPTIONS} />
        </Field>

        <Field
          label="Description"
          hint="What the customer told you. Saved as an internal note; the customer gets an email and a notification with the ticket number."
          error={tried ? errors.description : undefined}
        >
          <Textarea
            id="new-ticket-description"
            rows={4}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={4000}
          />
        </Field>

        <Field label="Priority (optional)">
          <Select aria-label="Priority" value={priority} onChange={setPriority} options={priorityOptions} />
        </Field>
      </div>
    </Modal>
  );
}
