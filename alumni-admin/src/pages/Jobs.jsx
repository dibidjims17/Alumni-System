import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Plus, Pencil, Trash2, Users, Briefcase } from "lucide-react";
import { getJobs, createJob, updateJob, deleteJob } from "../services/jobsApi";
import { SearchBox, useDirtyGuard, cardGrid, card, cardTitle, cardMeta, pill, statusTone, ModalShell, Field, textInput, selectStyle, btn, btnPrimary, toolbar, filterRow, EmptyState, pageWrap } from "../components/kit";
import KebabMenu from "../components/KebabMenu";
import { GridSkeleton } from "../components/Skeleton";
import { notifyError } from "../components/toastBus";
import { askConfirm } from "../components/confirmBus";

const emptyForm = {
  jobTitle: "",
  company: "",
  location: "",
  industry: "",
  employmentType: "",
  salaryMin: "",
  salaryMax: "",
  description: "",
  deadline: "",
  isActive: true,
  isPublished: true,
};

// Pending-applicant badge on the Applicants link — same gold circle
// language as the sidebar nav badge (which counts jobs, not applicants).
const pendingBadge = {
  minWidth: 20,
  height: 20,
  padding: "0 6px",
  borderRadius: 999,
  background: "#F1D66B",
  color: "#18251D",
  fontSize: 12,
  fontWeight: 700,
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  border: "1px solid rgba(0,0,0,0.1)",
  boxShadow: "0 1px 3px rgba(0,0,0,0.2)",
};

export default function Jobs() {
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState(null);

  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  const { setDirty, withGuard } = useDirtyGuard();
  const pristineRef = useRef("");
  const modalFormRef = useRef(null);

  const FORM_SALARY_CAP = 500000;
  const FORM_SALARY_STEP = 1000;

  function formatPeso(value) {
    if (value === "" || value == null) return "Undisclosed";
    return `₱${Number(value).toLocaleString()}`;
  }

  function formatSalaryRange(job) {
    const hasMin = job.salaryMin !== "" && job.salaryMin != null;
    const hasMax = job.salaryMax !== "" && job.salaryMax != null;
    if (!hasMin && !hasMax) return "";
    return `${hasMin ? formatPeso(job.salaryMin) : "—"} – ${hasMax ? formatPeso(job.salaryMax) : "—"}`;
  }

  function stepSalary(field, delta) {
    const current = Number(form[field]) || 0;
    const next = Math.min(FORM_SALARY_CAP, Math.max(0, current + delta));
    updateField({ [field]: next });
  }

  function updateField(patch) {
    const next = { ...form, ...patch };
    setForm(next);
    setDirty(JSON.stringify(next) !== pristineRef.current);
  }

  async function loadJobs(activeSearch = "", activeStatus = "") {
    setLoading(true);
    try {
      const data = await getJobs(activeSearch, null, null, activeStatus);
      setJobs(data);
    } catch (err) {
      notifyError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadJobs();
  }, []);

  function submitSearch(e) {
    e.preventDefault();
    loadJobs(searchTerm, statusFilter);
  }

  function resetSearch() {
    setSearchTerm("");
    loadJobs("", statusFilter);
  }

  function changeStatusFilter(e) {
    const next = e.target.value;
    setStatusFilter(next);
    loadJobs(searchTerm, next);
  }

  function openCreateModal() {
    setEditingId(null);
    setForm(emptyForm);
    pristineRef.current = JSON.stringify(emptyForm);
    setDirty(false);
    setShowModal(true);
  }

  function openEditModal(job) {
    setEditingId(job.id);
    const next = {
      jobTitle: job.jobTitle || "",
      company: job.company || "",
      location: job.location || "",
      industry: job.industry || "",
      employmentType: job.employmentType || "",
      salaryMin: job.salaryMin ?? "",
      salaryMax: job.salaryMax ?? "",
      description: job.description || "",
      deadline: job.deadline ? job.deadline.slice(0, 10) : "",
      isActive: job.isActive,
      isPublished: job.isPublished !== false,
    };
    setForm(next);
    pristineRef.current = JSON.stringify(next);
    setDirty(false);
    setShowModal(true);
  }

  function closeModal() {
    setShowModal(false);
    setEditingId(null);
    setForm(emptyForm);
  }

  function closeModalGuarded() {
    withGuard(closeModal, { onSaveDraft: saveDraft });
  }

  async function save(isPublished) {
    setSaving(true);
    try {
      const payload = {
        ...form,
        isPublished,
        salaryMin: form.salaryMin === "" ? null : Number(form.salaryMin),
        salaryMax: form.salaryMax === "" ? null : Number(form.salaryMax),
        deadline: form.deadline ? new Date(form.deadline).toISOString() : null,
      };

      if (editingId) {
        await updateJob(editingId, payload);
      } else {
        await createJob(payload);
      }
      setDirty(false);
      closeModal();
      loadJobs(searchTerm, statusFilter);
      return true;
    } catch (err) {
      notifyError(err.message);
      return false;
    } finally {
      setSaving(false);
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    save(true);
  }

  function saveDraft() {
    if (!modalFormRef.current?.reportValidity()) return false;
    return save(false);
  }

  function handleSaveDraft() {
    saveDraft();
  }

  async function handleDelete(job) {
    const ok = await askConfirm(`Move "${job.jobTitle}" to trash?`, {
      confirmLabel: "Move to trash",
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteJob(job.id);
      loadJobs(searchTerm, statusFilter);
    } catch (err) {
      notifyError(err.message);
    }
  }

  return (
    <div style={pageWrap}>
      <div style={{ ...toolbar, justifyContent: "flex-end" }}>
        <button onClick={openCreateModal} style={btnPrimary}>
          <Plus size={15} />
          Add New Job
        </button>
      </div>

      <form
        onSubmit={submitSearch}
        style={filterRow}
      >
        <SearchBox
          placeholder="Search title or company"
          value={searchTerm}
          onChange={setSearchTerm}
          onReset={resetSearch}
        />
        <select
          aria-label="Filter jobs by status"
          value={statusFilter}
          onChange={changeStatusFilter}
          style={{ ...selectStyle, width: "auto", minWidth: 160 }}
        >
          <option value="">All jobs</option>
          <option value="draft">Draft</option>
          <option value="active">Active</option>
          <option value="closed">Closed</option>
        </select>
      </form>

      {loading ? (
        <GridSkeleton count={6} />
      ) : jobs.length === 0 ? (
        <EmptyState
          icon={Briefcase}
          title="No jobs found"
          hint={searchTerm ? "Try a different search." : "Post the first job to see it here."}
        />
      ) : (
        <div style={cardGrid}>
          {jobs.map((job) => {
            const salaryLine = formatSalaryRange(job);
            const deadlineDate = job.deadline ? new Date(job.deadline).toLocaleDateString() : "—";
            const isClosed = job.deadline ? new Date(job.deadline).getTime() < Date.now() : false;
            const isJobActive = job.isActive !== false && !isClosed;
            const stateLabel = job.isPublished === false ? "Draft" : isJobActive ? "Active" : "Closed";
            const stateTone = job.isPublished === false
              ? statusTone("warning")
              : isJobActive
                ? statusTone("success")
                : statusTone("danger");
            return (
              <div key={job.id} style={card}>
                <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                  <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 6 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <h3 style={cardTitle}>{job.jobTitle}</h3>
                      <span style={{ ...pill, ...stateTone }}>
                        {stateLabel}
                      </span>
                    </div>
                    <p style={{ ...cardMeta, fontWeight: 700, color: "var(--text)", fontSize: 13.5 }}>{job.company || "—"} • {job.location || "—"}</p>
                    <p style={cardMeta}>{job.employmentType || "—"} • {job.industry || "—"}</p>
                    {salaryLine && <p style={cardMeta}>Salary: {salaryLine}</p>}
                    <p style={cardMeta}>
                      Deadline: {deadlineDate}
                      {isClosed ? " (Closed)" : ""}
                    </p>
                  </div>
                </div>
                <div
                  style={{
                    borderTop: "1px solid var(--border)",
                    paddingTop: 12,
                    marginTop: 8,
                    display: "flex",
                    gap: 8,
                    flexWrap: "wrap",
                    alignItems: "center",
                  }}
                >
                  <Link
                    to={`/jobs/${job.id}/applicants`}
                    style={{ ...btn, textDecoration: "none" }}
                  >
                    <Users size={15} />
                    Applicants
                    {job.pendingApplicationCount > 0 && (
                      <span
                        style={pendingBadge}
                        title={`${job.pendingApplicationCount} pending application${job.pendingApplicationCount === 1 ? "" : "s"}`}
                      >
                        {job.pendingApplicationCount}
                      </span>
                    )}
                  </Link>
                  <div style={{ marginLeft: "auto" }}>
                    <KebabMenu
                      label={`More actions for ${job.jobTitle}`}
                      items={[
                        { key: "edit", label: "Edit job", icon: Pencil, onClick: () => openEditModal(job) },
                        { key: "delete", label: "Delete job", icon: Trash2, danger: true, dividerBefore: true, onClick: () => handleDelete(job) },
                      ]}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showModal && (
        <ModalShell title={editingId ? "Edit Job" : "Post New Job"} onClose={closeModalGuarded} width={560}>
          <form ref={modalFormRef} onSubmit={handleSubmit}>
            <Field label="Job Title">
              <input
                type="text"
                value={form.jobTitle}
                onChange={(e) => updateField({ jobTitle: e.target.value })}
                required
                style={textInput}
              />
            </Field>

            <Field label="Company">
              <input
                type="text"
                value={form.company}
                onChange={(e) => updateField({ company: e.target.value })}
                required
                style={textInput}
              />
            </Field>

            <div style={{ display: "flex", gap: 12 }}>
              <div style={{ flex: 1 }}>
                <Field label="Location">
                  <input
                    type="text"
                    value={form.location}
                    onChange={(e) => updateField({ location: e.target.value })}
                    style={textInput}
                  />
                </Field>
              </div>
              <div style={{ flex: 1 }}>
                <Field label="Industry">
                  <input
                    type="text"
                    value={form.industry}
                    onChange={(e) => updateField({ industry: e.target.value })}
                    style={textInput}
                  />
                </Field>
              </div>
            </div>

            <div style={{ display: "flex", gap: 12 }}>
              <div style={{ flex: 1 }}>
                <Field label="Employment Type">
                  <select
                    value={form.employmentType}
                    onChange={(e) => updateField({ employmentType: e.target.value })}
                    required
                    style={selectStyle}
                  >
                    <option value="">Select...</option>
                    <option value="Full-time">Full-time</option>
                    <option value="Part-time">Part-time</option>
                    <option value="Contract">Contract</option>
                  </select>
                </Field>
              </div>
              <div style={{ flex: 1 }}>
                <Field label="Application Deadline">
                  <input
                    type="date"
                    value={form.deadline}
                    onChange={(e) => updateField({ deadline: e.target.value })}
                    style={textInput}
                  />
                </Field>
              </div>
            </div>

            <div style={{ display: "flex", gap: 12 }}>
              <div style={{ flex: 1 }}>
                <Field label={`Salary Min — ${formatPeso(form.salaryMin)}`}>
                  <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <button type="button" onClick={() => stepSalary("salaryMin", -FORM_SALARY_STEP)} style={{ ...btn, minHeight: 28, padding: "0 9px", borderRadius: 6 }}>−</button>
                    <input
                      type="range"
                      min={0}
                      max={FORM_SALARY_CAP}
                      step={FORM_SALARY_STEP}
                      value={Number(form.salaryMin) || 0}
                      onChange={(e) => updateField({ salaryMin: Number(e.target.value) })}
                      style={{ flex: 1 }}
                    />
                    <button type="button" onClick={() => stepSalary("salaryMin", FORM_SALARY_STEP)} style={{ ...btn, minHeight: 28, padding: "0 9px", borderRadius: 6 }}>+</button>
                  </div>
                  <input
                    type="number"
                    value={form.salaryMin}
                    onChange={(e) => updateField({ salaryMin: e.target.value })}
                    placeholder="Undisclosed"
                    style={{ ...textInput, marginTop: 6 }}
                  />
                </Field>
              </div>
              <div style={{ flex: 1 }}>
                <Field label={`Salary Max — ${formatPeso(form.salaryMax)}`}>
                  <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <button type="button" onClick={() => stepSalary("salaryMax", -FORM_SALARY_STEP)} style={{ ...btn, minHeight: 28, padding: "0 9px", borderRadius: 6 }}>−</button>
                    <input
                      type="range"
                      min={0}
                      max={FORM_SALARY_CAP}
                      step={FORM_SALARY_STEP}
                      value={Number(form.salaryMax) || 0}
                      onChange={(e) => updateField({ salaryMax: Number(e.target.value) })}
                      style={{ flex: 1 }}
                    />
                    <button type="button" onClick={() => stepSalary("salaryMax", FORM_SALARY_STEP)} style={{ ...btn, minHeight: 28, padding: "0 9px", borderRadius: 6 }}>+</button>
                  </div>
                  <input
                    type="number"
                    value={form.salaryMax}
                    onChange={(e) => updateField({ salaryMax: e.target.value })}
                    placeholder="Undisclosed"
                    style={{ ...textInput, marginTop: 6 }}
                  />
                </Field>
              </div>
            </div>

            <Field label="Description">
              <textarea
                value={form.description}
                onChange={(e) => updateField({ description: e.target.value })}
                rows={5}
                required
                style={{ ...textInput, resize: "vertical" }}
              />
            </Field>

            <div style={{ marginBottom: 14 }}>
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14, color: "var(--text)", cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => updateField({ isActive: e.target.checked })}
                />{" "}
                Active
              </label>
            </div>

            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap" }}>
              <button type="button" onClick={closeModalGuarded} disabled={saving} style={btn}>
                Cancel
              </button>
              <button type="button" onClick={handleSaveDraft} disabled={saving} style={btn}>
                Save Draft
              </button>
              <button type="submit" disabled={saving} style={btnPrimary}>
                {saving ? "Saving..." : editingId ? "Update & Publish" : "Post Job"}
              </button>
            </div>
          </form>
        </ModalShell>
      )}
    </div>
  );
}
