import { useEffect, useState } from "react";
import { Link, NavLink, Route, Routes, useNavigate, useParams } from "react-router-dom";

const API_BASE = "/app/api";

async function apiFetch(url, options = {}) {
  const response = await fetch(`${API_BASE}${url}`, {
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
    ...options,
  });
  const text = await response.text();
  const data = text ? JSON.parse(text) : {};
  if (!response.ok) {
    throw new Error(data.error || "Request failed");
  }
  return data;
}

function useTheme() {
  const [theme, setTheme] = useState(() => localStorage.getItem("dashboard-theme") || "dark");

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    localStorage.setItem("dashboard-theme", theme);
  }, [theme]);

  return { theme, setTheme };
}

function formatDateTime(value, timezone) {
  if (!value) return "Not available";
  return new Intl.DateTimeFormat("en-AU", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: timezone || "Australia/Sydney",
  }).format(new Date(value));
}

function percent(job) {
  return Number(job.percentComplete || 0).toFixed(1);
}

function AuthScreen({ onAuth }) {
  const [mode, setMode] = useState("login");
  const [form, setForm] = useState({
    email: "",
    password: "",
    fullName: "",
    timezone: "Australia/Sydney",
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (mode === "login") {
        const data = await apiFetch("/auth/login", {
          method: "POST",
          body: JSON.stringify({ email: form.email, password: form.password }),
        });
        onAuth(data.user);
      } else {
        await apiFetch("/auth/register", {
          method: "POST",
          body: JSON.stringify(form),
        });
        setMode("login");
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen px-4 py-10">
      <div className="mx-auto grid max-w-6xl gap-8 lg:grid-cols-[1.2fr_0.8fr]">
        <section className="rounded-[2rem] border border-slate-200/70 bg-white/75 p-8 shadow-2xl shadow-slate-200/60 backdrop-blur dark:border-slate-800 dark:bg-slate-950/65 dark:shadow-black/30">
          <div className="mb-8 inline-flex rounded-full border border-sky-300/60 bg-sky-100/70 px-4 py-1 text-sm font-medium text-sky-900 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-200">
            Mango ERP Translation Control Center
          </div>
          <h1 className="max-w-3xl font-serif text-4xl leading-tight text-slate-950 dark:text-white md:text-6xl">
            Track translation jobs, review finished files, and resume safely from the latest filesystem state.
          </h1>
          <p className="mt-6 max-w-2xl text-base leading-7 text-slate-600 dark:text-slate-300 md:text-lg">
            This dashboard sits on top of the existing Paperclip translation pipeline. The job files remain the source of truth,
            so if the app or server fails, the translation queue can still resume from the last completed file.
          </p>
          <div className="mt-10 grid gap-4 sm:grid-cols-3">
            {[
              ["Default timezone", "Australia/Sydney"],
              ["Current sample job", "04-module-ap-20260414t094459z-3-001"],
              ["Source of truth", "Filesystem progress + Postgres UI layer"],
            ].map(([label, value]) => (
              <div key={label} className="rounded-3xl border border-slate-200 bg-slate-50/80 p-5 dark:border-slate-800 dark:bg-slate-900/70">
                <p className="text-xs uppercase tracking-[0.2em] text-slate-500 dark:text-slate-400">{label}</p>
                <p className="mt-2 break-words font-medium text-slate-900 dark:text-slate-100">{value}</p>
              </div>
            ))}
          </div>
        </section>
        <section className="rounded-[2rem] border border-slate-200/70 bg-white/80 p-8 shadow-2xl shadow-slate-200/60 backdrop-blur dark:border-slate-800 dark:bg-slate-950/65 dark:shadow-black/30">
          <div className="mb-6 flex gap-2 rounded-full bg-slate-100 p-1 dark:bg-slate-900">
            {["login", "register"].map((entry) => (
              <button
                key={entry}
                type="button"
                onClick={() => setMode(entry)}
                className={`flex-1 rounded-full px-4 py-2 text-sm font-medium capitalize ${
                  mode === entry
                    ? "bg-slate-950 text-white dark:bg-sky-400 dark:text-slate-950"
                    : "text-slate-600 dark:text-slate-300"
                }`}
              >
                {entry}
              </button>
            ))}
          </div>
          <form className="space-y-4" onSubmit={submit}>
            {mode === "register" && (
              <Field label="Full name">
                <input
                  required
                  value={form.fullName}
                  onChange={(event) => setForm({ ...form, fullName: event.target.value })}
                  className={inputClass}
                />
              </Field>
            )}
            <Field label="Email">
              <input
                type="email"
                required
                value={form.email}
                onChange={(event) => setForm({ ...form, email: event.target.value })}
                className={inputClass}
              />
            </Field>
            <Field label="Password">
              <input
                type="password"
                required
                value={form.password}
                onChange={(event) => setForm({ ...form, password: event.target.value })}
                className={inputClass}
              />
            </Field>
            {mode === "register" && (
              <Field label="Timezone">
                <select
                  value={form.timezone}
                  onChange={(event) => setForm({ ...form, timezone: event.target.value })}
                  className={inputClass}
                >
                  {["Australia/Sydney", "Asia/Bangkok", "UTC", "Europe/Berlin", "America/New_York"].map((tz) => (
                    <option key={tz} value={tz}>
                      {tz}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            {error && <div className="rounded-2xl bg-rose-100 px-4 py-3 text-sm text-rose-700 dark:bg-rose-950/60 dark:text-rose-200">{error}</div>}
            {mode === "register" && (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                New accounts are created as pending. An admin must approve them before they can access jobs.
              </p>
            )}
            <button
              disabled={busy}
              className="w-full rounded-2xl bg-slate-950 px-4 py-3 font-medium text-white hover:bg-slate-800 disabled:opacity-60 dark:bg-sky-400 dark:text-slate-950 dark:hover:bg-sky-300"
            >
              {busy ? "Working..." : mode === "login" ? "Sign in" : "Request access"}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}

function Field({ label, children }) {
  return (
    <label className="block space-y-2">
      <span className="text-sm font-medium text-slate-700 dark:text-slate-200">{label}</span>
      {children}
    </label>
  );
}

const inputClass =
  "w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-slate-900 outline-none ring-0 transition focus:border-sky-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-50";

function PendingView({ user, onLogout }) {
  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="max-w-xl rounded-[2rem] border border-amber-300 bg-white/90 p-8 text-center shadow-xl dark:border-amber-700 dark:bg-slate-950/80">
        <p className="text-sm uppercase tracking-[0.25em] text-amber-700 dark:text-amber-300">Account status</p>
        <h1 className="mt-4 font-serif text-4xl text-slate-950 dark:text-white">{user.status === "denied" ? "Access denied" : "Awaiting approval"}</h1>
        <p className="mt-4 leading-7 text-slate-600 dark:text-slate-300">
          Signed in as <span className="font-semibold">{user.email}</span>. Your account timezone is {user.timezone}. An admin needs
          to {user.status === "denied" ? "review this account again before access is restored." : "approve this account before jobs become visible."}
        </p>
        <button onClick={onLogout} className="mt-8 rounded-2xl bg-slate-950 px-5 py-3 text-white dark:bg-sky-400 dark:text-slate-950">
          Sign out
        </button>
      </div>
    </div>
  );
}

function AppShell({ user, setUser, timezones, theme, setTheme }) {
  const navigate = useNavigate();
  async function logout() {
    await apiFetch("/auth/logout", { method: "POST" });
    setUser(null);
    navigate("/");
  }

  async function updateTimezone(timezone) {
    const data = await apiFetch("/me/settings", {
      method: "PATCH",
      body: JSON.stringify({ timezone }),
    });
    setUser(data.user);
  }

  return (
    <div className="min-h-screen px-3 py-3 sm:px-4 sm:py-4">
      <div className="mx-auto flex min-h-[calc(100vh-2rem)] max-w-7xl flex-col rounded-[2rem] border border-white/40 bg-white/70 shadow-2xl shadow-slate-300/50 backdrop-blur dark:border-slate-800 dark:bg-slate-950/70 dark:shadow-black/40">
        <header className="border-b border-slate-200/80 px-4 py-4 dark:border-slate-800 sm:px-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <Link to="/" className="text-xs uppercase tracking-[0.3em] text-sky-700 dark:text-sky-300">
                base.tonyai.au/app
              </Link>
              <h1 className="mt-2 font-serif text-3xl text-slate-950 dark:text-white">Translation Dashboard</h1>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Sydney is the default timezone. Each user can override it individually.
              </p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <nav className="flex flex-wrap gap-2">
                <NavPill to="/">Dashboard</NavPill>
                {user.role === "admin" && <NavPill to="/admin">Admin</NavPill>}
              </nav>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
                  className="rounded-full border border-slate-200 px-4 py-2 text-sm dark:border-slate-700"
                >
                  {theme === "dark" ? "Day mode" : "Dark mode"}
                </button>
                <select
                  value={user.timezone}
                  onChange={(event) => updateTimezone(event.target.value)}
                  className="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                >
                  {timezones.map((tz) => (
                    <option key={tz} value={tz}>
                      {tz}
                    </option>
                  ))}
                </select>
                <button type="button" onClick={logout} className="rounded-full bg-slate-950 px-4 py-2 text-sm text-white dark:bg-sky-400 dark:text-slate-950">
                  Sign out
                </button>
              </div>
            </div>
          </div>
        </header>
        <main className="flex-1 px-4 py-5 sm:px-6">
          <Routes>
            <Route path="/" element={<DashboardPage user={user} />} />
            <Route path="/jobs/:jobId" element={<JobDetailPage user={user} />} />
            {user.role === "admin" && <Route path="/admin" element={<AdminPage user={user} />} />}
          </Routes>
        </main>
      </div>
    </div>
  );
}

function NavPill({ to, children }) {
  return (
    <NavLink
      to={to}
      end={to === "/"}
      className={({ isActive }) =>
        `rounded-full px-4 py-2 text-sm font-medium ${
          isActive
            ? "bg-slate-950 text-white dark:bg-sky-400 dark:text-slate-950"
            : "border border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-200"
        }`
      }
    >
      {children}
    </NavLink>
  );
}

function StatCard({ label, value, accent }) {
  return (
    <div className={`rounded-3xl border p-5 ${accent || "border-slate-200 bg-slate-50/80 dark:border-slate-800 dark:bg-slate-900/70"}`}>
      <p className="text-xs uppercase tracking-[0.2em] text-slate-500 dark:text-slate-400">{label}</p>
      <p className="mt-3 text-3xl font-semibold text-slate-950 dark:text-white">{value}</p>
    </div>
  );
}

function JobDownloadOptions({ jobId }) {
  const options = [
    ["all", "All files"],
    ["docx", "DOCX only"],
    ["pdf", "PDF only"],
    ["html", "HTML only"],
  ];
  return (
    <div className="flex flex-wrap gap-2">
      {options.map(([type, label]) => (
        <a
          key={type}
          href={`${API_BASE}/jobs/${jobId}/download?type=${type}`}
          className={type === "all"
            ? "rounded-full bg-slate-950 px-4 py-2 text-sm text-white dark:bg-sky-400 dark:text-slate-950"
            : "rounded-full border border-slate-200 px-4 py-2 text-sm dark:border-slate-700"}
        >
          {label}
        </a>
      ))}
    </div>
  );
}

function DashboardPage({ user }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [actionMessage, setActionMessage] = useState("");
  const [uploadState, setUploadState] = useState({ busy: false, result: null, error: "" });

  async function load() {
    return apiFetch("/dashboard")
      .then(setData)
      .catch((err) => setError(err.message));
  }

  useEffect(() => {
    load();
  }, []);

  async function controlTranslator(action) {
    setActionMessage("");
    try {
      const result = await apiFetch(`/admin/translator/${action}`, { method: "POST" });
      setData((current) => current ? { ...current, translator: result.translator } : current);
      await apiFetch("/admin/import-jobs", { method: "POST" });
      await load();
      setActionMessage(action === "resume" ? "Translation timer resumed." : "Translation timer stopped.");
    } catch (err) {
      setError(err.message);
    }
  }

  async function checkUpload(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploadState({ busy: true, result: null, error: "" });
    const formData = new FormData();
    formData.append("archive", file);
    try {
      const response = await fetch(`${API_BASE}/jobs/check-upload`, {
        method: "POST",
        credentials: "include",
        body: formData,
      });
      const uploadData = await response.json();
      if (!response.ok) throw new Error(uploadData.error || "Upload check failed");
      setUploadState({ busy: false, result: uploadData, error: "" });
    } catch (err) {
      setUploadState({ busy: false, result: null, error: err.message });
    } finally {
      event.target.value = "";
    }
  }

  async function createJob(force = false) {
    if (!uploadState.result) return;
    setUploadState((current) => ({ ...current, busy: true, error: "" }));
    try {
      const result = await apiFetch("/jobs/create-from-upload", {
        method: "POST",
        body: JSON.stringify({
          token: uploadState.result.upload.token,
          originalName: uploadState.result.upload.originalName,
          force,
        }),
      });
      setActionMessage(`Created job ${result.jobId}.`);
      setUploadState({ busy: false, result: null, error: "" });
      await load();
    } catch (err) {
      setUploadState((current) => ({ ...current, busy: false, error: err.message }));
    }
  }

  if (error) return <ErrorBlock message={error} />;
  if (!data) return <LoadingBlock label="Loading dashboard..." />;

  return (
    <div className="space-y-6">
      {user.role === "admin" && (
        <TranslatorControl
          translator={data.translator}
          jobs={data.jobs}
          onResume={() => controlTranslator("resume")}
          onStop={() => controlTranslator("stop")}
        />
      )}
      {actionMessage && (
        <div className="rounded-2xl bg-emerald-100 px-4 py-3 text-sm text-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200">
          {actionMessage}
        </div>
      )}
      <NewJobPanel
        uploadState={uploadState}
        onUpload={checkUpload}
        onCreate={() => createJob(false)}
        onForce={() => createJob(true)}
      />
      <section className="grid gap-4 md:grid-cols-4">
        <StatCard label="Jobs" value={data.summary.totalJobs} />
        <StatCard label="Files" value={data.summary.totalFiles} />
        <StatCard label="Done" value={data.summary.doneFiles} accent="border-emerald-200 bg-emerald-50/80 dark:border-emerald-900 dark:bg-emerald-950/30" />
        <StatCard label="Failed" value={data.summary.failedFiles} accent="border-rose-200 bg-rose-50/80 dark:border-rose-900 dark:bg-rose-950/30" />
      </section>
      <section className="grid gap-6">
        {data.jobs.map((job) => (
          <article key={job.id} className="overflow-hidden rounded-[2rem] border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950">
            <div className="grid gap-6 p-6 lg:grid-cols-[1.2fr_0.8fr]">
              <div>
                <div className="flex flex-wrap items-center gap-3">
                  <Link to={`/jobs/${job.id}`} className="font-serif text-2xl text-slate-950 hover:text-sky-700 dark:text-white dark:hover:text-sky-300">
                    {job.id}
                  </Link>
                  <JobStatusBadge job={job} />
                </div>
                <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">{job.sourceRootName || "Source folder not set"}</p>
                <div className="mt-6 h-3 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div className="h-full rounded-full bg-gradient-to-r from-sky-500 via-cyan-400 to-emerald-400" style={{ width: `${Math.max(2, job.percentComplete)}%` }} />
                </div>
                <div className="mt-3 flex flex-wrap gap-4 text-sm text-slate-600 dark:text-slate-300">
                  <span>{percent(job)}%</span>
                  <span>{job.doneFiles} of {job.totalFiles} done</span>
                  <span>{job.pendingFiles} pending</span>
                  <span>{job.failedFiles} failed</span>
                </div>
                <div className="mt-6 flex flex-wrap gap-3">
                  <JobDownloadOptions jobId={job.id} />
                  <Link to={`/jobs/${job.id}`} className="rounded-full border border-slate-200 px-4 py-2 text-sm dark:border-slate-700">
                    Open job
                  </Link>
                </div>
              </div>
              <div className="rounded-[1.5rem] bg-slate-50 p-5 dark:bg-slate-900/80">
                <div className="grid gap-3 text-sm">
                  <InfoRow label="Created" value={formatDateTime(job.createdAt, user.timezone)} />
                  <InfoRow label="ETA" value={job.etaSeconds ? `${Math.round(job.etaSeconds / 60)} minutes` : "Complete or not available"} />
                  <InfoRow label="Estimated finish" value={job.estimatedFinishAt ? formatDateTime(job.estimatedFinishAt, user.timezone) : "Not available"} />
                  <InfoRow label="Resume command" value={job.resumeCommand} mono />
                  <InfoRow label="Source of truth" value={job.sourceOfTruth} />
                </div>
                <div className="mt-5">
                  <p className="text-xs uppercase tracking-[0.2em] text-slate-500 dark:text-slate-400">Finished sample files</p>
                  <div className="mt-3 space-y-3">
                    {job.recentCompletedFiles.map((file) => (
                      <div key={file.slug} className="rounded-2xl border border-slate-200 p-3 dark:border-slate-800">
                        <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">{file.translatedName}</p>
                        <div className="mt-2 flex flex-wrap gap-2 text-xs">
                          <a className="rounded-full bg-slate-200 px-3 py-1 dark:bg-slate-800" href={file.reviewUrl} target="_blank" rel="noreferrer">Review</a>
                          <a className="rounded-full bg-slate-200 px-3 py-1 dark:bg-slate-800" href={file.docxUrl} target="_blank" rel="noreferrer">DOCX</a>
                          <a className="rounded-full bg-slate-200 px-3 py-1 dark:bg-slate-800" href={file.pdfUrl} target="_blank" rel="noreferrer">PDF</a>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </article>
        ))}
      </section>
    </div>
  );
}

function NewJobPanel({ uploadState, onUpload, onCreate, onForce }) {
  return (
    <section className="rounded-[2rem] border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-950">
      <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <p className="text-xs uppercase tracking-[0.25em] text-sky-700 dark:text-sky-300">New job</p>
          <h2 className="mt-2 font-serif text-3xl text-slate-950 dark:text-white">Upload ZIP and check workflow pattern</h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500 dark:text-slate-400">
            Create a translation job from a ZIP archive. The checker validates `.docx` files, folder structure, and timestamp transcript rows before the job enters the queue.
          </p>
        </div>
        <label className="inline-flex cursor-pointer items-center justify-center rounded-full bg-slate-950 px-5 py-3 text-sm font-medium text-white dark:bg-sky-400 dark:text-slate-950">
          {uploadState.busy ? "Checking..." : "Upload ZIP"}
          <input type="file" accept=".zip" className="hidden" onChange={onUpload} disabled={uploadState.busy} />
        </label>
      </div>
      {uploadState.error && <div className="mt-5 rounded-2xl bg-rose-100 px-4 py-3 text-sm text-rose-800 dark:bg-rose-950/30 dark:text-rose-200">{uploadState.error}</div>}
      {uploadState.result && (
        <UploadCheckResult result={uploadState.result} busy={uploadState.busy} onCreate={onCreate} onForce={onForce} />
      )}
    </section>
  );
}

function TranslatorControl({ translator, jobs = [], onResume, onStop }) {
  const isTimerReady = translator?.timer === "active";
  const isServiceRunning = translator?.service === "active" || translator?.service === "activating";
  const activeAgents = jobs.reduce((total, job) => total + Number(job.processingFiles || 0), 0);
  const hasPendingJobs = jobs.some((job) => Number(job.pendingFiles || 0) > 0 || Number(job.processingFiles || 0) > 0);
  const headline = isServiceRunning
    ? "Workers are processing"
    : isTimerReady
      ? hasPendingJobs
        ? "Workers ready, waiting for next batch"
        : "Workers ready, all jobs done"
      : "Workers paused";
  return (
    <section className="relative overflow-hidden rounded-[2rem] border border-sky-200 bg-sky-50/90 p-5 dark:border-sky-900 dark:bg-sky-950/30">
      {isServiceRunning && (
        <div className="pointer-events-none absolute inset-0 opacity-60">
          <div className="absolute -left-24 top-0 h-full w-24 animate-[workerSweep_2.8s_linear_infinite] bg-gradient-to-r from-transparent via-sky-300/50 to-transparent dark:via-sky-400/20" />
        </div>
      )}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative">
          <div className="flex items-center gap-3">
            <p className="text-xs uppercase tracking-[0.25em] text-sky-700 dark:text-sky-300">Worker system</p>
            {isServiceRunning && <WorkerDots />}
          </div>
          <h2 className="mt-2 font-serif text-2xl text-slate-950 dark:text-white">{headline}</h2>
          <div className="mt-2 flex flex-wrap gap-3 text-sm text-slate-600 dark:text-slate-300">
            <span>Queue watcher: {isTimerReady ? "ready" : "paused"}</span>
            <span>Current batch: {isServiceRunning ? "running" : "idle"}</span>
            <span>Configured agents: {translator?.workerCount || 1}</span>
            <span>Active agents now: {activeAgents}</span>
            <span>Cadence: {translator?.cadence || "scheduled"}</span>
          </div>
          <div className="mt-3 flex flex-wrap gap-2 text-xs">
            <span className={`rounded-full px-3 py-1 font-semibold ${isTimerReady ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200" : "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-200"}`}>
              Worker ready: {isTimerReady ? "Yes" : "No"}
            </span>
            <span className={`rounded-full px-3 py-1 font-semibold ${hasPendingJobs ? "bg-sky-100 text-sky-800 dark:bg-sky-950/40 dark:text-sky-200" : "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"}`}>
              Job queue: {hasPendingJobs ? "Has work" : "All done"}
            </span>
          </div>
          <div className="mt-4 flex gap-2">
            {Array.from({ length: translator?.workerCount || 2 }).map((_, index) => (
              <div
                key={index}
                className={`h-2 rounded-full transition-all ${isServiceRunning ? "w-16 animate-[workerPulse_1.4s_ease-in-out_infinite] bg-emerald-500" : isTimerReady ? "w-12 bg-emerald-300 dark:bg-emerald-800" : "w-10 bg-slate-300 dark:bg-slate-700"}`}
                style={{ animationDelay: `${index * 180}ms` }}
              />
            ))}
          </div>
        </div>
        <div className="relative flex flex-wrap gap-3">
          <button
            type="button"
            onClick={onResume}
            disabled={isTimerReady}
            className="rounded-full bg-emerald-600 px-5 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50 dark:bg-emerald-400 dark:text-slate-950"
          >
            Start worker
          </button>
          <button
            type="button"
            onClick={onStop}
            disabled={!isTimerReady && !isServiceRunning}
            className="rounded-full border border-slate-300 px-5 py-2 text-sm font-medium text-slate-700 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:text-slate-200"
          >
            Stop worker
          </button>
        </div>
      </div>
      <p className="mt-4 break-words font-mono text-xs text-slate-500 dark:text-slate-400">
        Worker command: {translator?.resumeCommand || "systemctl start paperclip-translator.timer"}
      </p>
    </section>
  );
}

function WorkerDots() {
  return (
    <span className="inline-flex items-center gap-1">
      {[0, 1, 2].map((index) => (
        <span
          key={index}
          className="h-2 w-2 animate-[workerDot_1s_ease-in-out_infinite] rounded-full bg-emerald-500"
          style={{ animationDelay: `${index * 130}ms` }}
        />
      ))}
    </span>
  );
}

function JobStatusBadge({ job }) {
  const isDone = Number(job.percentComplete || 0) >= 100 && Number(job.pendingFiles || 0) === 0 && Number(job.processingFiles || 0) === 0;
  const isProcessing = Number(job.processingFiles || 0) > 0;
  const isQueued = Number(job.pendingFiles || 0) > 0;
  if (isDone) {
    return <span className="rounded-full bg-emerald-600 px-3 py-1 text-xs font-semibold uppercase tracking-[0.16em] text-white">Job done</span>;
  }
  if (isProcessing) {
    return <span className="rounded-full bg-sky-600 px-3 py-1 text-xs font-semibold uppercase tracking-[0.16em] text-white">Processing</span>;
  }
  if (isQueued) {
    return <span className="rounded-full bg-amber-500 px-3 py-1 text-xs font-semibold uppercase tracking-[0.16em] text-white">Queued</span>;
  }
  return <span className="rounded-full border border-slate-200 px-3 py-1 text-xs font-semibold uppercase tracking-[0.16em] text-slate-500 dark:border-slate-700 dark:text-slate-400">{job.status}</span>;
}

function JobDetailPage({ user }) {
  const { jobId } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [selectedFolder, setSelectedFolder] = useState("all");
  const [page, setPage] = useState(1);
  const pageSize = 15;

  useEffect(() => {
    apiFetch(`/jobs/${jobId}`)
      .then(setData)
      .catch((err) => setError(err.message));
  }, [jobId]);

  if (error) return <ErrorBlock message={error} />;
  if (!data) return <LoadingBlock label="Loading job..." />;

  const folders = buildFolderGroups(data.files);
  const visibleFiles = selectedFolder === "all" ? data.files : folders.find((folder) => folder.path === selectedFolder)?.files || [];
  const totalPages = Math.max(1, Math.ceil(visibleFiles.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedFiles = visibleFiles.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <div className="space-y-6">
      <section className="rounded-[2rem] border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-950">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <p className="text-xs uppercase tracking-[0.25em] text-sky-700 dark:text-sky-300">Job detail</p>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <h2 className="break-words font-serif text-3xl text-slate-950 dark:text-white">{data.job.id}</h2>
              <JobStatusBadge job={data.job} />
            </div>
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">{data.job.sourceZip}</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <JobDownloadOptions jobId={data.job.id} />
            <a href={data.job.publicBaseUrl} target="_blank" rel="noreferrer" className="rounded-full border border-slate-200 px-4 py-2 text-sm dark:border-slate-700">
              Open static sample
            </a>
          </div>
        </div>
        <div className="mt-6 grid gap-4 md:grid-cols-4">
          <StatCard label="Progress" value={`${percent(data.job)}%`} />
          <StatCard label="Done" value={data.job.doneFiles} />
          <StatCard label="Pending" value={data.job.pendingFiles} />
          <StatCard label="Failed" value={data.job.failedFiles} />
        </div>
      </section>

      <section className="grid gap-6 xl:grid-cols-[1.25fr_0.75fr]">
        <div className="rounded-[2rem] border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-950">
          <div className="mb-5 flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
            <div>
              <h3 className="font-serif text-2xl text-slate-950 dark:text-white">Files by folder</h3>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Completed files use the `_TH-EN` naming convention. Source files are separated by their original folder structure.
              </p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <select
                value={selectedFolder}
                onChange={(event) => {
                  setSelectedFolder(event.target.value);
                  setPage(1);
                }}
                className="min-w-72 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm dark:border-slate-700 dark:bg-slate-900"
              >
                <option value="all">All folders ({data.files.length})</option>
                {folders.map((folder) => (
                  <option key={folder.path} value={folder.path}>
                    {folder.path} ({folder.files.length})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="mb-5 grid gap-3 md:grid-cols-2">
            {folders.map((folder) => (
              <button
                key={folder.path}
                type="button"
                onClick={() => {
                  setSelectedFolder(folder.path);
                  setPage(1);
                }}
                className={`rounded-2xl border p-4 text-left transition ${folderCardClass(folder, selectedFolder === folder.path)}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <p className="break-words text-sm font-medium text-slate-950 dark:text-slate-100">{folder.path}</p>
                  <FolderStatusBadge folder={folder} />
                </div>
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/70 dark:bg-slate-950/60">
                  <div
                    className={`h-full rounded-full ${folder.failed ? "bg-rose-500" : folder.done === folder.files.length ? "bg-emerald-500" : "bg-sky-500"}`}
                    style={{ width: `${Math.max(4, (folder.done / folder.files.length) * 100)}%` }}
                  />
                </div>
                <div className="mt-3 flex flex-wrap gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>{folder.files.length} files</span>
                  <span>{folder.done} done</span>
                  <span>{folder.processing} processing</span>
                  <span>{folder.pending} pending</span>
                  {folder.failed > 0 && <span>{folder.failed} failed</span>}
                </div>
              </button>
            ))}
          </div>

          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <tr>
                  <th className="pb-3 pr-4">Status</th>
                  <th className="pb-3 pr-4">Source</th>
                  <th className="pb-3 pr-4">Translated</th>
                  <th className="pb-3">Links</th>
                </tr>
              </thead>
              <tbody>
                {pagedFiles.map((file) => (
                  <tr key={file.slug} className="border-b border-slate-100 align-top dark:border-slate-900">
                    <td className="py-4 pr-4">
                      <StatusPill status={file.status} />
                    </td>
                    <td className="max-w-xs py-4 pr-4 text-slate-600 dark:text-slate-300">{file.sourceRel}</td>
                    <td className="max-w-xs py-4 pr-4 font-medium text-slate-950 dark:text-slate-100">{file.translatedName}</td>
                    <td className="py-4">
                      {file.status === "done" ? (
                        <div className="flex flex-wrap gap-2">
                          <a className={linkChip} href={file.reviewUrl} target="_blank" rel="noreferrer">Review</a>
                          <a className={linkChip} href={file.htmlUrl} target="_blank" rel="noreferrer">HTML</a>
                          <a className={linkChip} href={file.pdfUrl} target="_blank" rel="noreferrer">PDF</a>
                          <a className={linkChip} href={file.docxUrl} target="_blank" rel="noreferrer">DOCX</a>
                        </div>
                      ) : file.errorMessage ? (
                        <span className="text-rose-600 dark:text-rose-300">{file.errorMessage}</span>
                      ) : (
                        <span className="text-slate-400">Waiting</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Showing {pagedFiles.length ? (safePage - 1) * pageSize + 1 : 0}-{Math.min(safePage * pageSize, visibleFiles.length)} of {visibleFiles.length}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPage((current) => Math.max(1, current - 1))}
                disabled={safePage <= 1}
                className="rounded-full border border-slate-200 px-4 py-2 text-sm disabled:opacity-40 dark:border-slate-700"
              >
                Previous
              </button>
              <span className="rounded-full bg-slate-100 px-4 py-2 text-sm dark:bg-slate-900">
                Page {safePage} / {totalPages}
              </span>
              <button
                type="button"
                onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
                disabled={safePage >= totalPages}
                className="rounded-full border border-slate-200 px-4 py-2 text-sm disabled:opacity-40 dark:border-slate-700"
              >
                Next
              </button>
            </div>
          </div>
        </div>
        <aside className="space-y-6">
          <section className="rounded-[2rem] border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-950">
            <h3 className="font-serif text-2xl text-slate-950 dark:text-white">Resumability</h3>
            <div className="mt-4 space-y-3 text-sm text-slate-600 dark:text-slate-300">
              <InfoRow label="Source of truth" value={data.job.sourceOfTruth} />
              <InfoRow label="Progress file" value={data.job.progressJsonPath} mono />
              <InfoRow label="Job file" value={data.job.jobJsonPath} mono />
              <InfoRow label="Latest completed" value={data.job.latestCompletedFile || "Not available"} />
              <InfoRow label="Next pending" value={data.job.latestPendingFile || "Not available"} />
              <InfoRow label="Resume command" value={data.job.resumeCommand} mono />
            </div>
          </section>
          <section className="rounded-[2rem] border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-950">
            <h3 className="font-serif text-2xl text-slate-950 dark:text-white">Members</h3>
            <div className="mt-4 space-y-3">
              {data.members.map((member) => (
                <div key={member.id} className="rounded-2xl border border-slate-200 p-4 dark:border-slate-800">
                  <p className="font-medium text-slate-950 dark:text-slate-100">{member.fullName}</p>
                  <p className="text-sm text-slate-500 dark:text-slate-400">{member.email}</p>
                  <p className="mt-2 text-xs uppercase tracking-[0.2em] text-slate-500 dark:text-slate-400">
                    {member.accessLevel} • {member.role} • {member.status}
                  </p>
                </div>
              ))}
            </div>
          </section>
        </aside>
      </section>
    </div>
  );
}

function fileFolder(sourceRel) {
  const parts = sourceRel.split("/");
  parts.pop();
  return parts.join("/") || "Root";
}

function buildFolderGroups(files) {
  const groups = new Map();
  for (const file of files) {
    const folder = fileFolder(file.sourceRel);
    if (!groups.has(folder)) {
      groups.set(folder, { path: folder, files: [], done: 0, pending: 0, processing: 0, failed: 0 });
    }
    const group = groups.get(folder);
    group.files.push(file);
    group[file.status] = (group[file.status] || 0) + 1;
  }
  return Array.from(groups.values()).sort((a, b) => a.path.localeCompare(b.path));
}

function folderCardClass(folder, isSelected) {
  if (folder.failed > 0) {
    return isSelected
      ? "border-rose-500 bg-rose-50 dark:border-rose-600 dark:bg-rose-950/40"
      : "border-rose-200 bg-rose-50/70 hover:border-rose-400 dark:border-rose-900 dark:bg-rose-950/20";
  }
  if (folder.done === folder.files.length) {
    return isSelected
      ? "border-emerald-500 bg-emerald-100 dark:border-emerald-500 dark:bg-emerald-950/50"
      : "border-emerald-300 bg-emerald-50 hover:border-emerald-500 dark:border-emerald-800 dark:bg-emerald-950/25";
  }
  if (folder.processing > 0) {
    return isSelected
      ? "border-sky-500 bg-sky-100 dark:border-sky-600 dark:bg-sky-950/50"
      : "border-sky-200 bg-sky-50/80 hover:border-sky-400 dark:border-sky-900 dark:bg-sky-950/25";
  }
  return isSelected
    ? "border-sky-400 bg-sky-50 dark:border-sky-700 dark:bg-sky-950/40"
    : "border-slate-200 bg-slate-50 hover:border-sky-300 dark:border-slate-800 dark:bg-slate-900/70";
}

function FolderStatusBadge({ folder }) {
  if (folder.failed > 0) {
    return <span className="shrink-0 rounded-full bg-rose-600 px-3 py-1 text-xs font-semibold text-white">Failed</span>;
  }
  if (folder.done === folder.files.length) {
    return <span className="shrink-0 rounded-full bg-emerald-600 px-3 py-1 text-xs font-semibold text-white">Done</span>;
  }
  if (folder.processing > 0) {
    return <span className="shrink-0 rounded-full bg-sky-600 px-3 py-1 text-xs font-semibold text-white">Running</span>;
  }
  return <span className="shrink-0 rounded-full bg-slate-200 px-3 py-1 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">Pending</span>;
}

const linkChip = "rounded-full bg-slate-200 px-3 py-1 text-xs dark:bg-slate-800";

function StatusPill({ status }) {
  const map = {
    done: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300",
    pending: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
    processing: "bg-sky-100 text-sky-800 dark:bg-sky-950/40 dark:text-sky-300",
    failed: "bg-rose-100 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300",
  };
  return <span className={`rounded-full px-3 py-1 text-xs font-medium uppercase tracking-[0.15em] ${map[status]}`}>{status}</span>;
}

function InfoRow({ label, value, mono = false }) {
  return (
    <div className="grid gap-1">
      <span className="text-xs uppercase tracking-[0.2em] text-slate-500 dark:text-slate-400">{label}</span>
      <span className={`break-words ${mono ? "font-mono text-xs" : ""}`}>{value}</span>
    </div>
  );
}

function AdminPage() {
  const [users, setUsers] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [approvedUsers, setApprovedUsers] = useState([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [assignments, setAssignments] = useState({});

  async function load() {
    try {
      const [usersData, jobsData] = await Promise.all([apiFetch("/admin/users"), apiFetch("/admin/jobs")]);
      setUsers(usersData.users);
      setJobs(jobsData.jobs);
      setApprovedUsers(jobsData.users);
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function patchUser(userId, payload) {
    await apiFetch(`/admin/users/${userId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
    await load();
    setMessage("User updated.");
  }

  async function assignMember(jobId) {
    const entry = assignments[jobId];
    if (!entry?.userId) return;
    await apiFetch(`/admin/jobs/${jobId}/members`, {
      method: "POST",
      body: JSON.stringify(entry),
    });
    setMessage("Member assigned.");
  }

  async function deleteJob(jobId) {
    const confirmed = window.confirm(`Delete job ${jobId}? This removes database records and result files.`);
    if (!confirmed) return;
    await apiFetch(`/admin/jobs/${jobId}`, { method: "DELETE" });
    setMessage(`Deleted job ${jobId}.`);
    await load();
  }

  async function importJobs() {
    await apiFetch("/admin/import-jobs", { method: "POST" });
    setMessage("Jobs re-imported from filesystem.");
    await load();
  }

  if (error) return <ErrorBlock message={error} />;

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-[2rem] border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-950">
        <div>
          <h2 className="font-serif text-3xl text-slate-950 dark:text-white">Admin</h2>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">Approve users, deny access, and assign jobs to members.</p>
        </div>
        <button onClick={importJobs} className="rounded-full bg-slate-950 px-4 py-2 text-sm text-white dark:bg-sky-400 dark:text-slate-950">
          Sync jobs from filesystem
        </button>
      </section>
      {message && <div className="rounded-2xl bg-emerald-100 px-4 py-3 text-sm text-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200">{message}</div>}
      <section className="grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
        <div className="rounded-[2rem] border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-950">
          <h3 className="font-serif text-2xl text-slate-950 dark:text-white">Users</h3>
          <div className="mt-4 space-y-4">
            {users.map((user) => (
              <div key={user.id} className="rounded-2xl border border-slate-200 p-4 dark:border-slate-800">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                  <div>
                    <p className="font-medium text-slate-950 dark:text-slate-100">{user.fullName}</p>
                    <p className="text-sm text-slate-500 dark:text-slate-400">{user.email}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <select value={user.status} onChange={(event) => patchUser(user.id, { status: event.target.value })} className="rounded-full border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900">
                      {["pending", "approved", "denied"].map((status) => (
                        <option key={status} value={status}>{status}</option>
                      ))}
                    </select>
                    <select value={user.role} onChange={(event) => patchUser(user.id, { role: event.target.value })} className="rounded-full border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900">
                      {["member", "admin"].map((role) => (
                        <option key={role} value={role}>{role}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <p className="mt-3 text-xs uppercase tracking-[0.2em] text-slate-500 dark:text-slate-400">{user.timezone}</p>
              </div>
            ))}
          </div>
        </div>
        <div className="rounded-[2rem] border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-950">
          <h3 className="font-serif text-2xl text-slate-950 dark:text-white">Job access</h3>
          <div className="mt-4 space-y-4">
            {jobs.map((job) => (
              <div key={job.id} className="rounded-2xl border border-slate-200 p-4 dark:border-slate-800">
                <p className="font-medium text-slate-950 dark:text-slate-100">{job.id}</p>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{job.doneFiles} / {job.totalFiles} complete</p>
                <div className="mt-3 flex flex-col gap-2">
                  <select
                    value={assignments[job.id]?.userId || ""}
                    onChange={(event) => setAssignments({
                      ...assignments,
                      [job.id]: { ...(assignments[job.id] || {}), userId: Number(event.target.value) },
                    })}
                    className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm dark:border-slate-700 dark:bg-slate-900"
                  >
                    <option value="">Select approved user</option>
                    {approvedUsers.map((user) => (
                      <option key={user.id} value={user.id}>{user.email}</option>
                    ))}
                  </select>
                  <select
                    value={assignments[job.id]?.accessLevel || "viewer"}
                    onChange={(event) => setAssignments({
                      ...assignments,
                      [job.id]: { ...(assignments[job.id] || {}), accessLevel: event.target.value },
                    })}
                    className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm dark:border-slate-700 dark:bg-slate-900"
                  >
                    {["viewer", "editor", "owner"].map((accessLevel) => (
                      <option key={accessLevel} value={accessLevel}>{accessLevel}</option>
                    ))}
                  </select>
                  <button onClick={() => assignMember(job.id)} className="rounded-2xl bg-slate-950 px-4 py-3 text-sm text-white dark:bg-sky-400 dark:text-slate-950">
                    Assign to job
                  </button>
                  <button onClick={() => deleteJob(job.id)} className="rounded-2xl border border-rose-300 px-4 py-3 text-sm font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:text-rose-300 dark:hover:bg-rose-950/30">
                    Delete job
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}

function UploadCheckResult({ result, busy, onCreate, onForce }) {
  const check = result.check;
  return (
    <div className={`mt-6 rounded-[1.5rem] border p-5 ${check.ok ? "border-emerald-300 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/25" : "border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/25"}`}>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <span className={`rounded-full px-3 py-1 text-xs font-semibold text-white ${check.ok ? "bg-emerald-600" : "bg-amber-600"}`}>
              {check.ok ? "Pattern match" : "Needs review"}
            </span>
            <span className="text-sm text-slate-600 dark:text-slate-300">Score: {check.patternScore}%</span>
          </div>
          <h4 className="mt-3 break-words text-lg font-semibold text-slate-950 dark:text-white">{check.originalName}</h4>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            Job ID: <span className="font-mono">{check.jobId}</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy || !check.ok}
            onClick={onCreate}
            className="rounded-full bg-emerald-600 px-5 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            Create job
          </button>
          {!check.ok && (
            <button
              type="button"
              disabled={busy}
              onClick={onForce}
              className="rounded-full border border-amber-500 px-5 py-2 text-sm font-medium text-amber-800 disabled:opacity-40 dark:text-amber-200"
            >
              Force create
            </button>
          )}
        </div>
      </div>
      <div className="mt-5 grid gap-3 md:grid-cols-4">
        <StatCard label="DOCX" value={check.docxCount} />
        <StatCard label="Bug notes" value={check.bugTxtCount} />
        <StatCard label="Folders" value={check.folders.length} />
        <StatCard label="Entries" value={check.totalEntries} />
      </div>
      {check.warnings.length > 0 && (
        <div className="mt-5 rounded-2xl bg-white/70 p-4 dark:bg-slate-950/50">
          <p className="text-sm font-semibold text-slate-950 dark:text-white">Warnings</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-600 dark:text-slate-300">
            {check.warnings.map((warning) => <li key={warning}>{warning}</li>)}
          </ul>
        </div>
      )}
      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <div>
          <p className="mb-2 text-xs uppercase tracking-[0.2em] text-slate-500 dark:text-slate-400">Folder structure</p>
          <div className="max-h-64 overflow-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950">
            {check.folders.map((folder) => (
              <div key={folder.folder} className="flex justify-between gap-3 border-b border-slate-100 px-4 py-3 text-sm last:border-b-0 dark:border-slate-900">
                <span className="break-words">{folder.folder}</span>
                <span className="shrink-0 font-semibold">{folder.count}</span>
              </div>
            ))}
          </div>
        </div>
        <div>
          <p className="mb-2 text-xs uppercase tracking-[0.2em] text-slate-500 dark:text-slate-400">Sample DOCX checks</p>
          <div className="max-h-64 overflow-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950">
            {check.samples.map((sample) => (
              <div key={sample.path} className="border-b border-slate-100 px-4 py-3 text-sm last:border-b-0 dark:border-slate-900">
                <div className="flex items-start justify-between gap-3">
                  <span className="break-words">{sample.path}</span>
                  <span className={`shrink-0 rounded-full px-2 py-1 text-xs ${sample.patternMatch ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200" : "bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-200"}`}>
                    {sample.timestampCount} timestamps
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function ErrorBlock({ message }) {
  return <div className="rounded-2xl bg-rose-100 px-4 py-3 text-sm text-rose-800 dark:bg-rose-950/30 dark:text-rose-200">{message}</div>;
}

function LoadingBlock({ label }) {
  return <div className="rounded-2xl border border-slate-200 bg-white px-4 py-10 text-center text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">{label}</div>;
}

export default function App() {
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState(null);
  const [timezones, setTimezones] = useState(["Australia/Sydney"]);
  const { theme, setTheme } = useTheme();

  useEffect(() => {
    Promise.allSettled([apiFetch("/auth/me"), apiFetch("/timezones")])
      .then(([meResult, tzResult]) => {
        if (meResult.status === "fulfilled") {
          setUser(meResult.value.user);
        }
        if (tzResult.status === "fulfilled") {
          setTimezones(tzResult.value.timezones);
        }
      })
      .finally(() => setBooting(false));
  }, []);

  if (booting) {
    return <LoadingBlock label="Booting translation dashboard..." />;
  }
  if (!user) {
    return <AuthScreen onAuth={setUser} />;
  }
  if (user.status !== "approved") {
    return <PendingView user={user} onLogout={async () => {
      await apiFetch("/auth/logout", { method: "POST" });
      setUser(null);
    }} />;
  }
  return <AppShell user={user} setUser={setUser} timezones={timezones} theme={theme} setTheme={setTheme} />;
}
