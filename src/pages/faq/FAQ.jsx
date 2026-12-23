import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { TbPlus, TbChevronDown } from "../../shared/icons/index";
import { Button, Modal, PageHeader, Select } from "../../design-system";
import AddFAQModal from "./AddFAQModal";
import {
  useGetAllFAQsQuery,
  useCreateFAQMutation,
  useUpdateFAQMutation,
  useDeleteFAQMutation,
} from "../../store/services/api";
import {
  DirectoryActionDelete,
  DirectoryActionEdit,
  DirectoryActions,
  DirectoryError,
  DirectorySearch,
  DirectoryTableWrap,
  DirectoryToolbar,
  DirectoryToolSelect,
  DirectoryListRow,
  PageLoading,
} from "../directory-table/directoryTable";
import useToaster from "../../components/ui/Toaster";
import { useAccess } from "../../utilities/useAccess";
import styles from "./FAQ.module.css";

function extractFaqs(payload) {
  if (Array.isArray(payload?.message)) return payload.message;
  if (Array.isArray(payload?.data?.faqs)) return payload.data.faqs;
  if (Array.isArray(payload?.faqs)) return payload.faqs;
  if (Array.isArray(payload?.data)) return payload.data;
  if (Array.isArray(payload)) return payload;
  return [];
}

const AUDIENCE_SHORT = { customer: "Customer app", shop: "Shop app", all: "Both apps" };

/** Old rows have no audience: they were written for customers. */
function audienceOf(faq) {
  return faq?.audience || "customer";
}

function previewAnswer(answer) {
  if (!answer) return "";
  return String(answer).replace(/\s+/g, " ").trim();
}

function FAQAnswerClamp({ text }) {
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);
  const ref = useRef(null);

  useLayoutEffect(() => {
    setExpanded(false);
  }, [text]);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || expanded) return;
    setOverflows(el.scrollHeight > el.clientHeight + 1);
  }, [text, expanded]);

  return (
    <div>
      <p
        ref={ref}
        className={`${styles.answer} ${expanded ? "" : styles.answerClamped}`.trim()}
      >
        {text || "—"}
      </p>
      {overflows ? (
        <button
          type="button"
          className={styles.toggle}
          onClick={(e) => {
            e.stopPropagation();
            setExpanded((v) => !v);
          }}
        >
          {expanded ? "Show less" : "Show more"}
        </button>
      ) : null}
    </div>
  );
}

export default function FAQ() {
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [faqToEdit, setFaqToEdit] = useState(null);
  const [faqToDelete, setFaqToDelete] = useState(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [shownIn, setShownIn] = useState("");
  const [expandedId, setExpandedId] = useState(null);
  const { success, error: showError } = useToaster();
  const { canCreate, canUpdate, canDelete } = useAccess("faq");
  const { data, isLoading, isError, refetch } = useGetAllFAQsQuery();
  const [createFAQ, { isLoading: isCreating }] = useCreateFAQMutation();
  const [updateFAQ, { isLoading: isUpdating }] = useUpdateFAQMutation();
  const [deleteFAQ, { isLoading: isDeleting }] = useDeleteFAQMutation();

  const faqs = extractFaqs(data);

  const filteredFaqs = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    // "Shop app" lists what a shop reads: its own questions and the ones for both.
    const forApp = shownIn
      ? faqs.filter((faq) => audienceOf(faq) === shownIn || (shownIn !== "all" && audienceOf(faq) === "all"))
      : faqs;
    if (!q) return forApp;
    return forApp.filter((faq) => {
      const question = String(faq.question || "").toLowerCase();
      const answer = String(faq.answer || "").toLowerCase();
      return question.includes(q) || answer.includes(q);
    });
  }, [faqs, searchTerm, shownIn]);

  useEffect(() => {
    if (expandedId == null) return;
    const stillVisible = filteredFaqs.some((faq) => faq.id === expandedId);
    if (!stillVisible) setExpandedId(null);
  }, [filteredFaqs, expandedId]);

  const handleEdit = (faq) => {
    setFaqToEdit(faq);
    setAddModalOpen(true);
  };

  const handleDelete = (faq) => {
    setFaqToDelete(faq);
    setDeleteConfirmOpen(true);
  };

  const handleConfirmDelete = async () => {
    if (!faqToDelete || isDeleting) return;
    try {
      await deleteFAQ(faqToDelete.id).unwrap();
      success("FAQ deleted successfully!");
      if (expandedId === faqToDelete.id) setExpandedId(null);
      setDeleteConfirmOpen(false);
      setFaqToDelete(null);
      refetch();
    } catch (err) {
      showError(err?.data?.message || "Failed to delete FAQ. Please try again.");
      setDeleteConfirmOpen(false);
      setFaqToDelete(null);
    }
  };

  const handleCancelDelete = () => {
    setDeleteConfirmOpen(false);
    setFaqToDelete(null);
  };

  const handleAdd = () => {
    setFaqToEdit(null);
    setAddModalOpen(true);
  };

  const handleSave = async (form, faqId) => {
    const body = {
      question: form.question,
      answer: form.answer,
      icon: form.icon ? `${form.icon}-icon.png` : "help-icon.png",
      audience: form.audience || "customer",
      status: true,
    };
    try {
      if (faqId) {
        await updateFAQ({ faqId, body }).unwrap();
        success("FAQ updated successfully!");
      } else {
        await createFAQ(body).unwrap();
        success("FAQ added successfully!");
      }
      refetch();
    } catch (err) {
      showError(err?.data?.message || err?.error || "Failed to save FAQ. Please try again.");
      throw err;
    }
  };

  const toggleExpanded = (id) => {
    setExpandedId((current) => (current === id ? null : id));
  };

  if (isLoading) return <PageLoading label="Loading FAQs…" />;

  return (
    <div>
      <PageHeader
        title="FAQ"
        description="Questions and answers for the customer app and website, and for shops and drivers in the shop app."
        actions={
          canCreate ? (
            <Button onClick={handleAdd}>
              <TbPlus size={18} />
              Add
            </Button>
          ) : null
        }
      />

      {isError ? (
        <DirectoryError onRetry={() => refetch()}>
          Could not load FAQs. Check your connection and try again.
        </DirectoryError>
      ) : (
        <DirectoryTableWrap
          toolbar={
            <DirectoryToolbar>
              <DirectorySearch
                id="faq-search"
                value={searchTerm}
                onChange={setSearchTerm}
                placeholder="Search by question or answer…"
                aria-label="Search FAQs"
              />
              <DirectoryToolSelect label="Shown in">
                <Select
                  aria-label="Shown in"
                  value={shownIn}
                  onChange={setShownIn}
                  options={[
                    { value: "", label: "All apps" },
                    { value: "customer", label: "Customer app and website" },
                    { value: "shop", label: "Shop app" },
                    { value: "all", label: "Only questions for both" },
                  ]}
                />
              </DirectoryToolSelect>
            </DirectoryToolbar>
          }
        >
          {filteredFaqs.length === 0 ? (
            <p className={styles.empty}>
              {searchTerm.trim() || shownIn
                ? "No FAQs match your search."
                : canCreate
                  ? "No FAQs yet. Click Add to create your first FAQ."
                  : "No FAQs yet."}
            </p>
          ) : (
            filteredFaqs.map((faq) => {
              const isOpen = expandedId === faq.id;
              const preview = previewAnswer(faq.answer);

              return (
                <div key={faq.id} className={styles.item}>
                  <DirectoryListRow
                    active={isOpen}
                    className={styles.row}
                    onClick={() => toggleExpanded(faq.id)}
                    role="button"
                    tabIndex={0}
                    aria-expanded={isOpen}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        toggleExpanded(faq.id);
                      }
                    }}
                  >
                    <div className={styles.rowMain}>
                      <TbChevronDown
                        size={18}
                        className={`${styles.chevron} ${isOpen ? styles.chevronOpen : ""}`.trim()}
                        aria-hidden="true"
                      />
                      <div className={styles.question}>
                        <p className={styles.questionTitle} title={faq.question}>
                          {faq.question || "—"}
                        </p>
                        {!isOpen && preview ? (
                          <p className={styles.questionMeta}>{preview}</p>
                        ) : null}
                        <p className={styles.questionId}>
                          <span className={styles.audience} data-audience={audienceOf(faq)}>
                            {AUDIENCE_SHORT[audienceOf(faq)] || "Customer app"}
                          </span>
                          {faq.id != null && faq.id !== "" ? ` · ID ${faq.id}` : ""}
                        </p>
                      </div>
                    </div>

                    {canUpdate || canDelete ? (
                      <DirectoryActions
                        className={styles.actions}
                        onClick={(e) => e.stopPropagation()}
                        onKeyDown={(e) => e.stopPropagation()}
                      >
                        {canUpdate ? <DirectoryActionEdit onClick={() => handleEdit(faq)} /> : null}
                        {canDelete ? <DirectoryActionDelete onClick={() => handleDelete(faq)} /> : null}
                      </DirectoryActions>
                    ) : null}
                  </DirectoryListRow>

                  {isOpen ? (
                    <div className={styles.panel}>
                      <p className={styles.answerLabel}>Answer</p>
                      <FAQAnswerClamp text={faq.answer} />
                    </div>
                  ) : null}
                </div>
              );
            })
          )}
        </DirectoryTableWrap>
      )}

      <AddFAQModal
        open={addModalOpen}
        onClose={() => {
          setAddModalOpen(false);
          setFaqToEdit(null);
        }}
        onSave={handleSave}
        isLoading={isCreating || isUpdating}
        faqToEdit={faqToEdit}
      />

      <Modal
        open={deleteConfirmOpen}
        title="Delete FAQ"
        description="Are you sure you want to delete this FAQ?"
        onClose={handleCancelDelete}
        onPrimary={handleConfirmDelete}
        primaryLabel={isDeleting ? "Deleting…" : "Delete"}
        secondaryLabel="Cancel"
        danger
      >
        {faqToDelete ? (
          <p style={{ margin: 0, color: "var(--muted)", fontStyle: "italic" }}>
            &quot;{faqToDelete.question}&quot;
          </p>
        ) : null}
        <p style={{ margin: "12px 0 0", color: "var(--danger)", fontSize: "var(--text-sm)" }}>
          This action cannot be undone.
        </p>
      </Modal>
    </div>
  );
}
