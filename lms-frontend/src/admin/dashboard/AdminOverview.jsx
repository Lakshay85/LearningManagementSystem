import { useEffect, useState } from "react";
import { Badge, Button, Card, EmptyState, Notice, PageHeader, Skeleton, StatStrip } from "../../components/ui";
import adminApi from "../../utils/adminApi";
import { formatDateTime, formatFileSize } from "../../utils/formatTime";
import { describeAction } from "../auditText";

const number = (value) => (value || 0).toLocaleString();

const AdminOverview = ({ setActiveTab }) => {
  const [stats, setStats] = useState(null);
  const [waiting, setWaiting] = useState(0);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    adminApi
      .getDashboardStats()
      .then((result) => {
        setStats(result);
        setError("");
      })
      .catch((err) => setError(err?.message || "The overview could not be loaded."));
    adminApi.getUsers({ status: "pending", limit: 1 }).then((result) => setWaiting(result.total || 0)).catch(() => {});
  }, [attempt]);

  if (error) return <Notice action={<button onClick={() => setAttempt(attempt + 1)} className="font-semibold underline">Try again</button>}>{error}</Notice>;
  if (!stats) return <div role="status" aria-label="Loading" className="space-y-6"><Skeleton className="h-9 w-52" /><Skeleton className="h-28 rounded-2xl" /><Skeleton className="h-80 rounded-2xl" /></div>;
  const { users, courses, content, llm, recentActivities } = stats;

  const facts = [
    ["Students", number(users.students), "users"],
    ["Teachers", number(users.faculty), "users"],
    ["Administrators", number(users.admins), "users"],
    ["Inactive accounts", number(users.inactive), "users"],
    ["Videos", number(content.videos), "content"],
    ["Documents", number(content.documents), "content"],
    ["Quizzes", number(content.quizzes), "quizzes"],
    ["Storage in use", formatFileSize(content.storageBytes || 0), "content"],
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Overview" description="Your platform at a glance."><Button variant="primary" onClick={() => setActiveTab("users")}>Manage users</Button></PageHeader>
      {waiting > 0 && (
        <Notice kind="warning" action={<button onClick={() => setActiveTab("users")} className="font-semibold underline whitespace-nowrap">Look at them</button>}>
          {waiting} {waiting === 1 ? "teacher account waits" : "teacher accounts wait"} for your approval.
        </Notice>
      )}
      <StatStrip
        items={[
          { label: "Users", value: number(users.total), detail: `${number(users.active)} active` },
          { label: "Courses", value: number(courses.total), detail: `${number(courses.published)} published, ${number(courses.drafts)} in draft` },
          { label: "Enrolments", value: number(courses.enrollments), detail: "In all courses" },
          { label: "AI calls today", value: number(llm.callsToday), detail: `${number(llm.callsMonth)} this month` },
        ]}
      />
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-6 items-start">
        <Card title="Latest changes by administrators" flush action={<button onClick={() => setActiveTab("audit-logs")} className="link text-sm">Audit log</button>}>
          {recentActivities.length === 0 && <EmptyState title="Nothing yet" description="Changes to users, courses and settings are recorded here." />}
          <ul className="divide-y divide-line">
            {recentActivities.map((item) => {
              const [label, tone] = describeAction(item.action);
              return (
                <li key={item.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3 text-sm">
                  <Badge tone={tone}>{label}</Badge>
                  <span className="flex-1 min-w-32 text-slate-700">{item.actorName}</span>
                  <span className="text-[0.8125rem] text-slate-500">{formatDateTime(item.createdAt)}</span>
                </li>
              );
            })}
          </ul>
        </Card>
        <Card title="In numbers" flush>
          <ul className="divide-y divide-line text-sm">
            {facts.map(([label, value, tab]) => (
              <li key={label}><button onClick={() => setActiveTab(tab)} className="w-full flex justify-between px-5 py-2.5 text-left hover:bg-slate-50 transition-colors"><span className="text-slate-600">{label}</span><span className="font-semibold text-slate-900 tnum">{value}</span></button></li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
};

export default AdminOverview;
