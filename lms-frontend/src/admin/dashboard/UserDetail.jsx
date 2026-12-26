import { useCallback, useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { Avatar, Badge, Button, Card, EmptyState, Field, Notice, PageHeader, Spinner, StatStrip } from "../../components/ui";
import { DataTable, Td } from "../../components/ui/DataTable";
import { toast } from "../../components/ui/toast";
import adminApi from "../../utils/adminApi";
import { formatDateTime } from "../../utils/formatTime";
import { describeFeature, ROLES } from "../auditText";

const PERMISSIONS = [
  ["Users", [["users.view", "See all users"], ["users.manage", "Create and change users"], ["users.delete", "Delete users"], ["admin.manage", "Manage administrators"]]],
  ["Learning", [["courses.view_all", "See all courses"], ["courses.manage", "Unpublish courses"], ["content.view_all", "See all files"], ["content.manage", "Remove files and comments"], ["quizzes.view_all", "See all quizzes"], ["quizzes.manage", "Archive quizzes"]]],
  ["Platform", [["finance.view", "See sales and earnings"], ["finance.manage", "Manage coupons and payouts"], ["llm.view_usage", "See the AI usage"], ["llm.configure", "Change AI limits"], ["system.settings", "Change settings"], ["audit.logs_view", "Read the audit log"]]],
];
const toField = (value) => (value === null || value === undefined ? "" : String(value));
const toNumber = (value) => (value === "" ? null : parseInt(value, 10));

const UserDetail = ({ userId, onBack }) => {
  const [data, setData] = useState(null);
  const [limits, setLimits] = useState({ daily: "", monthly: "" });
  const [permissions, setPermissions] = useState([]);
  const [saving, setSaving] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(
    () =>
      adminApi
        .getUser(userId)
        .then((result) => {
          setData(result);
          setLimits({ daily: toField(result.llmDailyLimit), monthly: toField(result.llmMonthlyLimit) });
          setPermissions(result.roleDetails?.permissions || []);
        })
        .catch((err) => setError(err?.message || "The user could not be loaded.")),
    [userId]
  );
  useEffect(() => {
    load();
  }, [load]);

  const save = async (what, request, message) => {
    try {
      setSaving(what);
      await request();
      toast.success(message);
      load();
    } catch (err) {
      toast.error(err?.message || "The change could not be saved.");
    } finally {
      setSaving("");
    }
  };

  const back = <button onClick={onBack} className="inline-flex items-center gap-1.5 mb-3 text-sm text-slate-600 hover:text-slate-900"><ArrowLeft className="w-4 h-4" aria-hidden="true" /> Users</button>;
  if (error) return <>{back}<Notice>{error}</Notice></>;
  if (!data) return <Spinner label="Loading the user" />;
  const { roleDetails = {}, llmStats = {}, recentLLMLogs = [] } = data;
  const isSuper = roleDetails.adminLevel === "super";

  const own = {
    student: [{ label: "Courses", value: roleDetails.enrollmentCount || 0 }, { label: "Quizzes handed in", value: roleDetails.quizSubmissionsCount || 0 }],
    faculty: [{ label: "Courses", value: roleDetails.courseCount || 0 }, { label: "Files", value: (roleDetails.documentsCount || 0) + (roleDetails.videosCount || 0) }],
  }[data.role] || [{ label: "AI calls today", value: llmStats.callsToday || 0 }];

  return (
    <div className="space-y-6">
      <PageHeader
        back={back}
        title={<span className="flex items-center gap-4"><Avatar user={data} size={48} /> <span>{data.firstName} {data.lastName}</span></span>}
        description={[data.email, data.phoneNumber, `joined ${new Date(data.createdAt).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}`].filter(Boolean).join(", ")}
      >
        <Badge tone="brand">{ROLES[data.role] || data.role}</Badge>
        <Badge tone={data.isActive ? "good" : "neutral"}>{data.isActive ? "Active" : "Inactive"}</Badge>
      </PageHeader>
      <StatStrip items={[...own, { label: "AI calls this month", value: (llmStats.callsMonth || 0).toLocaleString() }, { label: "Tokens in total", value: (llmStats.totalTokens || 0).toLocaleString() }].slice(0, 4)} />

      <Card title="AI limits" description="How often this person can use the AI. Leave a field empty, or write 0, for no limit.">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            save("limits", () => adminApi.setUserLLMLimits(userId, { llmDailyLimit: toNumber(limits.daily), llmMonthlyLimit: toNumber(limits.monthly) }), "The limits are saved");
          }}
          className="flex flex-wrap items-end gap-4"
        >
          <Field id="daily-limit" type="number" min="0" label="Calls a day" value={limits.daily} onChange={(event) => setLimits({ ...limits, daily: event.target.value })} className="w-40" />
          <Field id="monthly-limit" type="number" min="0" label="Calls a month" value={limits.monthly} onChange={(event) => setLimits({ ...limits, monthly: event.target.value })} className="w-40" />
          <Button type="submit" variant="primary" loading={saving === "limits"} className="h-10">Save</Button>
        </form>
      </Card>

      {data.role === "admin" && (
        <Card title="Permissions" description={isSuper ? "This is a super administrator, who may do everything whatever is ticked here." : "What this administrator may do."}>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
            {PERMISSIONS.map(([group, items]) => (
              <fieldset key={group}>
                <legend className="text-sm font-semibold mb-2">{group}</legend>
                <div className="space-y-2">
                  {items.map(([id, label]) => (
                    <label key={id} className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
                      <input type="checkbox" checked={permissions.includes(id)} onChange={() => setPermissions(permissions.includes(id) ? permissions.filter((item) => item !== id) : [...permissions, id])} className="size-4" /> {label}
                    </label>
                  ))}
                </div>
              </fieldset>
            ))}
          </div>
          <Button variant="primary" loading={saving === "permissions"} className="mt-6" onClick={() => save("permissions", () => adminApi.updateAdminPermissions(userId, permissions), "The permissions are saved")}>Save permissions</Button>
        </Card>
      )}

      <Card title="Latest AI calls" flush>
        {recentLLMLogs.length === 0 ? (
          <EmptyState title="No AI calls yet" />
        ) : (
          <DataTable label="Latest AI calls" columns={[{ title: "When" }, { title: "Tool" }, { title: "Model", hide: "md" }, { title: "Tokens", right: true }]}>
            {recentLLMLogs.map((log) => <tr key={log.id}><Td className="text-slate-600 whitespace-nowrap">{formatDateTime(log.createdAt)}</Td><Td>{describeFeature(log.feature)}</Td><Td hide="md" className="text-slate-600">{log.model}</Td><Td right>{(log.totalTokens || 0).toLocaleString()}</Td></tr>)}
          </DataTable>
        )}
      </Card>
    </div>
  );
};

export default UserDetail;
