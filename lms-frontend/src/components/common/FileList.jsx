import { useState } from "react";
import { Download, Paperclip, X } from "lucide-react";
import assignmentApi from "../../utils/assignmentApi";
import { formatFileSize } from "../../utils/formatTime";

/** Assignment files. Stored ones can be downloaded; with onRemove each gets a button to take it off the list. */
const FileList = ({ files, onRemove }) => {
  const [error, setError] = useState("");

  const download = (file) => {
    setError("");
    assignmentApi.download(file).catch(() => setError(`${file.name} could not be downloaded.`));
  };

  if (files.length === 0) return null;
  return (
    <div>
      <ul className="space-y-2">
        {files.map((file) => (
          <li key={file.id || `${file.name}-${file.size}`} className="flex items-center gap-3 px-3 py-2 rounded-xl bg-slate-50 text-sm">
            <Paperclip className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
            <span className="flex-1 min-w-0 truncate text-slate-800">{file.name}</span>
            <span className="text-xs text-slate-500 shrink-0">{formatFileSize(file.size)}</span>
            {file.id && (
              <button type="button" onClick={() => download(file)} aria-label={`Download ${file.name}`} className="p-1.5 rounded-lg text-brand-700 hover:bg-brand-50">
                <Download className="w-4 h-4" />
              </button>
            )}
            {onRemove && (
              <button type="button" onClick={() => onRemove(file)} aria-label={`Remove ${file.name}`} className="p-1.5 rounded-lg text-red-600 hover:bg-red-50">
                <X className="w-4 h-4" />
              </button>
            )}
          </li>
        ))}
      </ul>
      {error && <p role="alert" className="text-sm text-red-700 mt-2">{error}</p>}
    </div>
  );
};

/** Picks files; checking type and size is up to the server, which explains what it does not accept */
export const FilePicker = ({ id, label, onPick, disabled }) => (
  <label
    htmlFor={id}
    className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold border border-slate-300 text-slate-700 focus-within:ring-2 focus-within:ring-brand-500 ${
      disabled ? "opacity-50" : "cursor-pointer hover:bg-slate-50"
    }`}
  >
    <Paperclip className="w-4 h-4" aria-hidden="true" />
    {label}
    <input
      id={id}
      type="file"
      multiple
      disabled={disabled}
      className="sr-only"
      onChange={(event) => {
        onPick([...event.target.files]);
        event.target.value = "";
      }}
    />
  </label>
);

export default FileList;
