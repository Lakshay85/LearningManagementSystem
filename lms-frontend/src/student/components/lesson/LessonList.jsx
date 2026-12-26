import { useState } from "react";
import { BookOpen, Check, ChevronDown, CirclePlay, ClipboardCheck, FileText } from "lucide-react";

const ICONS = { video: CirclePlay, document: FileText, quiz: ClipboardCheck };

const Section = ({ section, selectedId, onSelect, isDone }) => {
  const [open, setOpen] = useState(true);
  const done = section.contents.filter(isDone).length;

  return (
    <li className="border-b border-line">
      <button onClick={() => setOpen(!open)} aria-expanded={open} className="w-full flex items-center gap-2.5 px-4 py-3 text-left hover:bg-slate-50 transition-colors">
        <ChevronDown className={`w-4 h-4 text-slate-500 transition-transform ${open ? "" : "-rotate-90"}`} aria-hidden="true" />
        <span className="flex-1 min-w-0 text-sm font-semibold text-slate-900 truncate">{section.title}</span>
        {section.contents.length > 0 && <span className="text-xs text-slate-500 tnum">{done}/{section.contents.length}</span>}
      </button>
      {open && section.contents.length === 0 && <p className="px-4 pb-3.5 text-sm text-slate-500">No lessons yet</p>}
      {open && section.contents.length > 0 && (
        <ul className="px-2 pb-2.5 space-y-0.5">
          {section.contents.map((content) => {
            const Icon = ICONS[content.contentType] || BookOpen;
            const selected = selectedId === content.id;
            return (
              <li key={content.id}>
                <button onClick={() => onSelect(content)} aria-current={selected ? "true" : undefined} className={`w-full flex items-start gap-3 px-3 py-2 rounded-lg text-left text-sm transition-colors ${selected ? "bg-brand-50 text-brand-700 font-medium" : "text-slate-700 hover:bg-slate-50"}`}>
                  {isDone(content) ? (
                    <span className="grid place-items-center w-4 h-4 mt-0.5 rounded-full bg-emerald-500 text-white shrink-0"><Check className="w-3 h-3" strokeWidth={3} aria-label="Completed" /></span>
                  ) : (
                    <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${selected ? "" : "text-slate-400"}`} aria-hidden="true" />
                  )}
                  <span className="flex-1 min-w-0">{content.title}</span>
                  {content.estimatedMinutes > 0 && <span className="text-xs leading-5 font-normal text-slate-500 tnum">{content.estimatedMinutes} min</span>}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </li>
  );
};

const LessonList = ({ sections, selectedId, onSelect, isDone }) => (
  <ul>
    {sections.map((section) => <Section key={section.id} section={section} selectedId={selectedId} onSelect={onSelect} isDone={isDone} />)}
  </ul>
);

export default LessonList;
