import { useEffect, useState } from "react";
import { Card, EmptyState, Notice, PageHeader, Spinner, StatStrip } from "../../components/ui";
import Bars from "../../components/ui/Bars";
import { DataTable, Td } from "../../components/ui/DataTable";
import adminApi from "../../utils/adminApi";
import { describeFeature, ROLES } from "../auditText";

const number = (value) => (value || 0).toLocaleString();
const day = (iso, options) => new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, options);

const LLMUsageDashboard = ({ onSelectUser }) => {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    adminApi.getLLMUsageOverview().then(setData).catch((err) => setError(err?.message || "The usage could not be loaded."));
  }, []);

  if (error) return <Notice>{error}</Notice>;
  if (!data) return <Spinner label="Loading the usage" />;
  const { summary, byFeature, trend, topUsers } = data;

  return (
    <div className="space-y-6">
      <PageHeader title="AI usage" description="How much the AI tutor and the other AI tools are used, and by whom. A token is about three quarters of a word." />
      <StatStrip
        items={[
          { label: "Calls today", value: number(summary.callsToday) },
          { label: "Calls this month", value: number(summary.callsMonth) },
          { label: "Tokens in total", value: number(summary.totalTokens), detail: `${number(summary.promptTokens)} read, ${number(summary.completionTokens)} written` },
        ]}
      />
      <Card title="Calls per day" description="Last 30 days">
        <Bars label="AI calls per day" axis={36} items={trend.map((item, index) => ({ key: item.date, label: (trend.length - 1 - index) % 7 === 0 ? day(item.date, { day: "numeric", month: "short" }) : "", name: day(item.date, { weekday: "long", day: "numeric", month: "long" }), value: item.calls }))} />
      </Card>
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-6 items-start">
        <Card title="By tool" flush>
          {byFeature.length === 0 ? <EmptyState title="No calls yet" /> : (
            <DataTable label="Usage by tool" columns={[{ title: "Tool" }, { title: "Calls", right: true }, { title: "Tokens", right: true }]}>
              {byFeature.map((item) => <tr key={item.feature}><Td className="font-medium text-slate-900">{describeFeature(item.feature)}</Td><Td right>{number(item.calls)}</Td><Td right>{number(item.tokens)}</Td></tr>)}
            </DataTable>
          )}
        </Card>
        <Card title="Heaviest users" flush>
          {topUsers.length === 0 ? <EmptyState title="No calls yet" /> : (
            <DataTable label="Heaviest users" columns={[{ title: "User" }, { title: "Role", hide: "sm" }, { title: "Calls", right: true }, { title: "Tokens", right: true, hide: "sm" }]}>
              {topUsers.map((user) => (
                <tr key={user.id} className="hover:bg-slate-50 transition-colors">
                  <Td><button onClick={() => onSelectUser(user.id)} className="group text-left"><span className="block font-medium text-slate-900 group-hover:text-brand-600">{user.name}</span><span className="block text-[0.8125rem] text-slate-500">{user.email}</span></button></Td>
                  <Td hide="sm" className="text-slate-600">{ROLES[user.role] || user.role}</Td>
                  <Td right>{number(user.calls)}</Td>
                  <Td right hide="sm">{number(user.tokens)}</Td>
                </tr>
              ))}
            </DataTable>
          )}
        </Card>
      </div>
    </div>
  );
};

export default LLMUsageDashboard;
