import { useState } from "react";
import CustomSelect from "../../components/common/CustomSelect";
import Modal from "../../components/common/Modal";
import { Badge, Button, PageHeader } from "../../components/ui";
import { Td } from "../../components/ui/DataTable";
import adminApi from "../../utils/adminApi";
import { formatDateTime } from "../../utils/formatTime";
import AdminList from "../AdminList";
import { ACTIONS, describeAction } from "../auditText";
import useAdminList from "../useAdminList";

const TARGETS = [["", "Everything"], ["user", "Users"], ["course", "Courses"], ["document", "Documents"], ["video", "Videos"], ["quiz", "Quizzes"], ["system", "Settings"]];

const AuditLogViewer = () => {
  const list = useAdminList(adminApi.getAuditLogs, { action: "", targetType: "" });
  const [open, setOpen] = useState(null);

  return (
    <>
      <PageHeader title="Audit log" description="Every change an administrator made. Entries cannot be edited or deleted here." />
      <AdminList
        list={list}
        noun={["entry", "entries"]}
        filters={
          <>
            <CustomSelect aria-label="Action" value={list.query.action} onChange={list.setFilter("action")} options={[{ value: "", label: "Every action" }, ...Object.entries(ACTIONS).map(([value, [label]]) => ({ value, label }))]} className="w-60" />
            <CustomSelect aria-label="About" value={list.query.targetType} onChange={list.setFilter("targetType")} options={TARGETS.map(([value, label]) => ({ value, label }))} className="w-40" />
          </>
        }
        columns={[{ title: "When" }, { title: "Action" }, { title: "Who", hide: "sm" }, { title: "Address", hide: "lg" }, { title: "" }]}
      >
        {(entry) => {
          const [label, tone] = describeAction(entry.action);
          return (
            <tr key={entry.id} className="hover:bg-slate-50 transition-colors">
              <Td className="whitespace-nowrap text-slate-600">{formatDateTime(entry.createdAt)}</Td>
              <Td><Badge tone={tone}>{label}</Badge></Td>
              <Td hide="sm"><p className="text-slate-800">{entry.actorName}</p><p className="text-[0.8125rem] text-slate-500">{entry.actorEmail}</p></Td>
              <Td hide="lg" className="text-slate-600 tnum">{entry.ipAddress}</Td>
              <Td right><Button size="sm" onClick={() => setOpen(entry)}>Details</Button></Td>
            </tr>
          );
        }}
      </AdminList>
      {open && (
        <Modal title={describeAction(open.action)[0]} onClose={() => setOpen(null)}>
          <dl className="grid grid-cols-[7rem_minmax(0,1fr)] gap-y-2.5 text-sm">
            {[["When", new Date(open.createdAt).toLocaleString()], ["Who", `${open.actorName}, ${open.actorEmail || ""}`], ["About", `${open.targetType || "system"} ${open.targetId || ""}`], ["Address", open.ipAddress || "unknown"]].map(([label, value]) => (
              <div key={label} className="contents"><dt className="text-slate-500">{label}</dt><dd className="break-all">{value}</dd></div>
            ))}
          </dl>
          {open.details && <pre className="mt-5 p-4 rounded-lg border border-line bg-sunken text-[0.8125rem] font-mono overflow-x-auto">{JSON.stringify(open.details, null, 2)}</pre>}
        </Modal>
      )}
    </>
  );
};

export default AuditLogViewer;
