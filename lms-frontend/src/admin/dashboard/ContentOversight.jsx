import { useState } from "react";
import { FileText, Video } from "lucide-react";
import ConfirmationModal from "../../components/common/ConfirmationModal";
import { Button, PageHeader, Tabs } from "../../components/ui";
import { Td } from "../../components/ui/DataTable";
import { toast } from "../../components/ui/toast";
import adminApi from "../../utils/adminApi";
import { formatFileSize } from "../../utils/formatTime";
import AdminList from "../AdminList";
import useAdminList from "../useAdminList";

const KINDS = {
  videos: { noun: ["video", "videos"], load: adminApi.getVideos, remove: adminApi.removeVideo, icon: Video },
  documents: { noun: ["document", "documents"], load: adminApi.getDocuments, remove: adminApi.removeDocument, icon: FileText },
};

const Files = ({ kind }) => {
  const { noun, load, remove, icon: Icon } = KINDS[kind];
  const list = useAdminList(load);
  const [asking, setAsking] = useState(null);

  const confirm = async () => {
    const item = asking;
    setAsking(null);
    try {
      await remove(item.id);
      toast.success(`${item.title} was removed`);
    } catch (err) {
      toast.error(err?.message || "The file could not be removed.");
    }
    list.reload();
  };

  return (
    <>
      <AdminList list={list} noun={noun} search="Search by title or file name" columns={[{ title: "File" }, { title: "Teacher", hide: "md" }, { title: "Size", right: true, hide: "sm" }, { title: "Added", right: true, hide: "lg" }, { title: "" }]}>
        {(item) => (
          <tr key={item.id} className="hover:bg-slate-50 transition-colors">
            <Td>
              <div className="flex items-center gap-3.5">
                <span className="grid place-items-center w-9 h-9 rounded-lg bg-brand-50 text-brand-700 shrink-0">{Icon && <Icon className="w-4.5 h-4.5" aria-hidden="true" />}</span>
                <div className="min-w-0"><p className="font-medium text-slate-900">{item.title}</p><p className="text-[0.8125rem] text-slate-500 break-all">{item.originalFilename}</p></div>
              </div>
            </Td>
            <Td hide="md"><p className="text-slate-800">{item.uploaderName}</p><p className="text-[0.8125rem] text-slate-500">{item.uploaderEmail}</p></Td>
            <Td right hide="sm">{formatFileSize(item.fileSize || 0)}</Td>
            <Td right hide="lg">{new Date(item.createdAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}</Td>
            <Td right><span className="inline-flex gap-1">{item.cdnUrl && <a href={item.cdnUrl} target="_blank" rel="noreferrer" className="btn btn-ghost btn-sm">Open</a>}<Button size="sm" variant="danger-quiet" onClick={() => setAsking(item)}>Remove</Button></span></Td>
          </tr>
        )}
      </AdminList>
      <ConfirmationModal isOpen={Boolean(asking)} onClose={() => setAsking(null)} onConfirm={confirm} title={`Remove ${asking?.title}?`} message="Lessons that use this file no longer show it. This cannot be undone." confirmText="Remove" isDanger />
    </>
  );
};

const ContentOversight = () => {
  const [kind, setKind] = useState("videos");
  return (
    <>
      <PageHeader title="Content" description="All files that teachers uploaded." />
      <Tabs label="Kind of file" tabs={[{ id: "videos", label: "Videos" }, { id: "documents", label: "Documents" }]} value={kind} onChange={setKind} className="mb-5" />
      <Files key={kind} kind={kind} />
    </>
  );
};

export default ContentOversight;
