import { useCallback, useEffect, useState } from "react";
import { Bell, CalendarDays, LogOut, Loader2, Settings, Users } from "lucide-react";
import Calendar from "../components/calendar/Calendar";
import LmsLogo from "../components/common/LmsLogo";
import VerifyEmailBanner from "../components/common/VerifyEmailBanner";
import NotificationSection from "../components/NotificationSection";
import { useAuth } from "../hooks/useAuth";
import StudentSetting from "../student/dashboard/StudentSetting";
import familyApi from "../utils/familyApi";
import { formatLearningTime } from "../utils/formatTime";
import ChildProgress from "./ChildProgress";

const VIEWS = [
  { id: "children", label: "Children", icon: Users },
  { id: "calendar", label: "Calendar", icon: CalendarDays },
  { id: "settings", label: "Settings", icon: Settings },
];

const LinkForm = ({ onLinked }) => {
  const [code, setCode] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (event) => {
    event.preventDefault();
    try {
      setSaving(true);
      setError("");
      await familyApi.link(code);
      setCode("");
      onLinked();
    } catch (err) {
      setError(err?.message || "The code could not be used. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="bg-white rounded-3xl border border-slate-100 shadow-sm p-6 max-w-xl">
      <label htmlFor="child-code" className="block text-base font-bold text-slate-900">Link a child</label>
      <p className="text-sm text-slate-600 mt-1">Your child finds the code in their own account, under Settings, Parents.</p>
      <div className="flex gap-3 mt-4">
        <input id="child-code" required maxLength={40} autoComplete="off" placeholder="ABCD-EFGH" value={code} onChange={(event) => setCode(event.target.value)} className="flex-1 min-w-0 px-4 py-2.5 rounded-xl border border-slate-300 uppercase tracking-widest focus:outline-none focus:ring-2 focus:ring-indigo-500" />
        <button type="submit" disabled={saving} className="px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60">Link</button>
      </div>
      {error && <p role="alert" className="text-sm text-red-700 mt-3">{error}</p>}
    </form>
  );
};

const ParentDashboard = () => {
  const { user, logout } = useAuth();
  const [view, setView] = useState("children");
  const [children, setChildren] = useState(null);
  const [childId, setChildId] = useState(null);
  const [showNotifications, setShowNotifications] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(
    () => familyApi.children().then(setChildren).catch((err) => setError(err?.message || "This page could not be loaded.")),
    []
  );
  useEffect(() => {
    load();
  }, [load]);

  const backToList = () => {
    setChildId(null);
    load();
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans">
      <VerifyEmailBanner />
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 py-3 flex flex-wrap items-center gap-x-6 gap-y-2">
          <span className="flex items-center gap-3 font-bold"><LmsLogo size={32} /> LMS Enterprise</span>
          <nav className="flex gap-1">
            {VIEWS.map((item) => (
              <button
                key={item.id}
                onClick={() => {
                  setView(item.id);
                  setChildId(null);
                }}
                aria-current={view === item.id ? "page" : undefined}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm font-semibold ${view === item.id ? "bg-indigo-50 text-indigo-700" : "text-slate-600 hover:bg-slate-100"}`}
              >
                <item.icon className="w-4 h-4" /> {item.label}
              </button>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-1">
            <span className="text-sm text-slate-600 mr-2">{user?.firstName} {user?.lastName}</span>
            <button onClick={() => setShowNotifications(true)} aria-label="Notifications" className="p-2 rounded-lg text-slate-600 hover:bg-slate-100"><Bell className="w-5 h-5" /></button>
            <button onClick={logout} aria-label="Sign out" className="p-2 rounded-lg text-slate-600 hover:bg-slate-100"><LogOut className="w-5 h-5" /></button>
          </div>
        </div>
      </header>

      <main className="px-4 py-8">
        {view === "settings" && <StudentSetting />}
        {view === "calendar" && <div className="max-w-6xl mx-auto"><Calendar readOnly /></div>}
        {view === "children" && childId && <ChildProgress childId={childId} onBack={backToList} onUnlinked={backToList} />}
        {view === "children" && !childId && (
          <div className="max-w-6xl mx-auto">
            <h1 className="text-2xl font-bold mb-6">Your children</h1>
            {error && <p role="alert" className="text-sm text-red-700 mb-4">{error}</p>}
            {!children && !error && <Loader2 aria-label="Loading" className="w-8 h-8 text-indigo-600 animate-spin mx-auto my-16" />}
            <ul className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-8 empty:hidden">
              {(children || []).map((child) => (
                <li key={child.id}>
                  <button onClick={() => setChildId(child.id)} className="w-full h-full text-left bg-white rounded-3xl border border-slate-100 shadow-sm p-6 hover:border-indigo-300 transition-colors">
                    <span className="block text-lg font-bold">{child.name}</span>
                    <span className="block text-sm text-slate-600 mt-2">{formatLearningTime(child.secondsThisWeek)} in the last 7 days</span>
                    <span className="block text-sm text-slate-600">
                      {child.activeCourses} active {child.activeCourses === 1 ? "course" : "courses"}, {child.completedCourses} finished
                    </span>
                    {child.overdue > 0 && <span className="block text-sm font-semibold text-rose-700 mt-2">{child.overdue} overdue {child.overdue === 1 ? "assignment" : "assignments"}</span>}
                  </button>
                </li>
              ))}
            </ul>
            {children && <LinkForm onLinked={load} />}
          </div>
        )}
      </main>
      <NotificationSection isOpen={showNotifications} onClose={() => setShowNotifications(false)} />
    </div>
  );
};

export default ParentDashboard;
