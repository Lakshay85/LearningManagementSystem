import { useCallback, useEffect, useState } from "react";
import { CalendarDays, ChevronRight, Settings, Users } from "lucide-react";
import Calendar from "../components/calendar/Calendar";
import AppShell from "../components/layout/AppShell";
import { Avatar, Badge, Button, Card, Notice, PageHeader, Spinner } from "../components/ui";
import StudentSetting from "../student/dashboard/StudentSetting";
import familyApi from "../utils/familyApi";
import { formatLearningTime } from "../utils/formatTime";
import ChildProgress from "./ChildProgress";

const NAV = [
  {
    items: [
      { id: "children", label: "Children", icon: Users },
      { id: "calendar", label: "Calendar", icon: CalendarDays },
      { id: "settings", label: "Settings", icon: Settings },
    ],
  },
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
    <Card title="Link a child" description="Your child finds the code in their own account, under Settings, Parents." className="max-w-xl">
      <form onSubmit={handleSubmit}>
        <label htmlFor="child-code" className="field-label">Code</label>
        <div className="flex gap-2">
          <input id="child-code" required maxLength={40} autoComplete="off" placeholder="ABCD-EFGH" value={code} onChange={(event) => setCode(event.target.value)} className="input flex-1 font-mono uppercase" />
          <Button type="submit" variant="primary" loading={saving} className="h-10">Link</Button>
        </div>
        {error && <Notice className="mt-3">{error}</Notice>}
      </form>
    </Card>
  );
};

const ChildCard = ({ child, onOpen }) => (
  <button onClick={onOpen} className="card card-link w-full p-5 text-left">
    <span className="flex items-center gap-3">
      <Avatar user={child} size={40} />
      <span className="flex-1 min-w-0 font-semibold text-slate-900 truncate">{child.name}</span>
      <ChevronRight className="w-4 h-4 text-slate-400" aria-hidden="true" />
    </span>
    <span className="mt-5 grid grid-cols-3 gap-3">
      {[[formatLearningTime(child.secondsThisWeek), "last 7 days"], [child.activeCourses, "active courses"], [child.completedCourses, "finished"]].map(([value, label]) => (
        <span key={label}>
          <span className="block text-lg leading-6 font-bold text-slate-900 tnum">{value}</span>
          <span className="block text-[0.8125rem] text-slate-500">{label}</span>
        </span>
      ))}
    </span>
    {child.overdue > 0 && <Badge tone="bad" className="mt-4">{child.overdue} overdue {child.overdue === 1 ? "assignment" : "assignments"}</Badge>}
  </button>
);

const ParentDashboard = () => {
  const [view, setView] = useState("children");
  const [children, setChildren] = useState(null);
  const [childId, setChildId] = useState(null);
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
  const navigate = (id) => {
    setView(id);
    setChildId(null);
  };

  return (
    <AppShell
      area="Parent"
      groups={NAV}
      active={view}
      onNavigate={navigate}
      search={(children || []).map((child) => ({
        key: child.id,
        label: child.name,
        group: "Child",
        icon: Users,
        run: () => {
          setView("children");
          setChildId(child.id);
        },
      }))}
    >
      {view === "settings" && <StudentSetting />}
      {view === "calendar" && <><PageHeader title="Calendar" description="Classes and due dates of your children." /><Calendar readOnly /></>}
      {view === "children" && childId && <ChildProgress childId={childId} onBack={backToList} onUnlinked={backToList} />}
      {view === "children" && !childId && (
        <>
          <PageHeader title="Your children" description="Progress, results and attendance. You see what your child achieves, not what they write to others." />
          {error && <Notice className="mb-5">{error}</Notice>}
          {!children && !error && <Spinner />}
          <ul className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 mb-8 empty:hidden">
            {(children || []).map((child) => <li key={child.id}><ChildCard child={child} onOpen={() => setChildId(child.id)} /></li>)}
          </ul>
          {children && <LinkForm onLinked={load} />}
        </>
      )}
    </AppShell>
  );
};

export default ParentDashboard;
