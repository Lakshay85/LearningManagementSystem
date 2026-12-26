import { AlertCircle, CheckCircle2, Info, Loader2, TriangleAlert } from "lucide-react";

/** The small parts every page is built from. Their look lives in index.css. */

export const Button = ({ variant = "secondary", size, icon: Icon, loading = false, className = "", type = "button", disabled, children, ...props }) => (
  <button type={type} disabled={disabled || loading} className={`btn btn-${variant} ${size ? `btn-${size}` : ""} ${className}`} {...props}>
    {loading ? <Loader2 className="animate-spin" aria-hidden="true" /> : Icon && <Icon aria-hidden="true" />}
    {children}
  </button>
);

export const IconButton = ({ label, icon: Icon, className = "", ...props }) => (
  <button type="button" aria-label={label} title={label} className={`btn btn-ghost btn-icon ${className}`} {...props}>
    {Icon && <Icon aria-hidden="true" />}
  </button>
);

/** The top of a page: what it is, one line of help, and the main action on the right */
export const PageHeader = ({ title, description, back, children }) => (
  <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4 mb-6">
    <div className="min-w-0 max-w-2xl">
      {back}
      <h1 className="text-2xl leading-8 font-bold text-slate-900">{title}</h1>
      {description && <p className="mt-1 text-sm text-slate-500 text-pretty">{description}</p>}
    </div>
    {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
  </div>
);

export const Card = ({ title, description, action, flush = false, className = "", children }) => (
  <section className={`card ${className}`}>
    {title && (
      <div className={`flex items-start justify-between gap-4 px-5 pt-4 ${flush ? "pb-3.5 border-b border-line" : ""}`}>
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-slate-900">{title}</h2>
          {description && <p className="mt-0.5 text-sm text-slate-500">{description}</p>}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
    )}
    <div className={flush ? "" : `px-5 pb-5 ${title ? "pt-4" : "pt-5"}`}>{children}</div>
  </section>
);

/** Several numbers side by side in one frame. Each: { label, value, detail, trend } */
export const StatStrip = ({ items, className = "" }) => (
  <dl className={`card grid grid-cols-2 ${items.length === 3 ? "lg:grid-cols-3" : "lg:grid-cols-4"} overflow-hidden ${className}`}>
    {items.map((item) => (
      <div key={item.label} className="px-5 py-4 shadow-[1px_0_0_var(--color-line),0_1px_0_var(--color-line)]">
        <dt className="text-sm text-slate-500">{item.label}</dt>
        <dd className="mt-1.5 text-2xl leading-8 font-bold text-slate-900 tnum">{item.value}</dd>
        {item.detail && (
          <dd className={`mt-0.5 text-[0.8125rem] ${item.trend === "up" ? "text-emerald-700" : item.trend === "down" ? "text-red-700" : "text-slate-500"}`}>{item.detail}</dd>
        )}
      </div>
    ))}
  </dl>
);

const TONES = {
  neutral: "bg-slate-100 text-slate-700",
  brand: "bg-brand-50 text-brand-700",
  good: "bg-emerald-50 text-emerald-700",
  warning: "bg-amber-50 text-amber-700",
  bad: "bg-red-50 text-red-700",
};

export const Badge = ({ tone = "neutral", icon: Icon, className = "", children }) => (
  <span className={`inline-flex items-center gap-1 h-6 px-2 rounded-md text-xs font-medium whitespace-nowrap ${TONES[tone]} ${className}`}>
    {Icon && <Icon className="w-3.5 h-3.5" aria-hidden="true" />}
    {children}
  </span>
);

/** Tabs: [{ id, label, icon, count }] */
export const Tabs = ({ tabs, value, onChange, label, className = "" }) => (
  <div role="tablist" aria-label={label} className={`flex gap-6 border-b border-line overflow-x-auto no-scrollbar ${className}`}>
    {tabs.map((tab) => (
      <button
        key={tab.id}
        role="tab"
        aria-selected={value === tab.id}
        onClick={() => onChange(tab.id)}
        className={`relative inline-flex items-center gap-2 h-11 text-sm font-medium whitespace-nowrap after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:rounded-full ${value === tab.id ? "text-slate-900 after:bg-brand-600" : "text-slate-500 hover:text-slate-800"}`}
      >
        {tab.icon && <tab.icon className="w-4 h-4" aria-hidden="true" />}
        {tab.label}
        {tab.count > 0 && <span className="min-w-5 h-5 px-1.5 rounded-full bg-slate-100 text-xs leading-5 text-slate-600 tnum text-center">{tab.count}</span>}
      </button>
    ))}
  </div>
);

export const EmptyState = ({ icon: Icon, title, description, children, className = "" }) => (
  <div className={`flex flex-col items-center text-center px-6 py-12 ${className}`}>
    {Icon && (
      <span className="grid place-items-center w-11 h-11 rounded-xl border border-line bg-sunken text-slate-500 mb-4">
        <Icon className="w-5 h-5" aria-hidden="true" />
      </span>
    )}
    <p className="font-semibold text-slate-900">{title}</p>
    {description && <p className="mt-1 text-sm text-slate-500 max-w-sm text-pretty">{description}</p>}
    {children && <div className="mt-5 flex flex-wrap justify-center gap-2">{children}</div>}
  </div>
);

const NOTES = {
  error: ["bg-red-50 border-red-200 text-red-800", AlertCircle],
  success: ["bg-emerald-50 border-emerald-200 text-emerald-800", CheckCircle2],
  warning: ["bg-amber-50 border-amber-200 text-amber-800", TriangleAlert],
  info: ["bg-brand-50 border-brand-200 text-brand-800", Info],
};

export const Notice = ({ kind = "error", action, className = "", children }) => {
  const [look, Icon] = NOTES[kind];
  return (
    <div role={kind === "error" ? "alert" : "status"} className={`flex items-start gap-2.5 px-3.5 py-3 border rounded-lg text-sm ${look} ${className}`}>
      <Icon className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
      <div className="flex-1 min-w-0">{children}</div>
      {action}
    </div>
  );
};

export const Spinner = ({ label = "Loading", className = "" }) => (
  <div role="status" className={`flex items-center justify-center gap-2.5 py-16 text-sm text-slate-500 ${className}`}>
    <Loader2 className="w-5 h-5 animate-spin text-brand-600" aria-hidden="true" />
    {label}
  </div>
);

export const Skeleton = ({ className = "" }) => <div aria-hidden="true" className={`rounded-md bg-slate-100 animate-pulse ${className}`} />;

export const Progress = ({ value, label, className = "" }) => {
  const percent = Math.min(100, Math.max(0, Math.round(Number(value) || 0)));
  return (
    <div role="progressbar" aria-label={label} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} className={`h-1.5 rounded-full bg-slate-200 overflow-hidden ${className}`}>
      <div className={`h-full rounded-full ${percent === 100 ? "bg-emerald-500" : "bg-brand-500"}`} style={{ width: `${percent}%` }} />
    </div>
  );
};

export const Avatar = ({ user, size = 36, className = "" }) => {
  const name = `${user?.firstName || ""} ${user?.lastName || ""}`.trim() || user?.name || user?.email || "?";
  const initials = name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  const picture = user?.profilePictureUrl || user?.profilePicture;
  return (
    <span style={{ width: size, height: size, fontSize: Math.round(size * 0.37) }} className={`grid place-items-center shrink-0 rounded-full overflow-hidden bg-brand-100 text-brand-800 font-semibold ${className}`}>
      {picture ? <img src={picture} alt="" className="w-full h-full object-cover" /> : initials}
    </span>
  );
};

export const Field = ({ id, label, hint, error, optional = false, className = "", children, ...props }) => (
  <div className={className}>
    <label htmlFor={id} className="field-label">
      {label}
      {optional && <span className="font-normal text-slate-500"> (optional)</span>}
    </label>
    {children || <input id={id} aria-invalid={error ? "true" : undefined} aria-describedby={hint || error ? `${id}-help` : undefined} className="input" {...props} />}
    {(error || hint) && <p id={`${id}-help`} className={error ? "mt-1.5 text-[0.8125rem] text-red-700" : "field-hint"}>{error || hint}</p>}
  </div>
);
