import { useEffect, useState } from "react";
import { Card, Notice, PageHeader, Spinner } from "../../components/ui";
import { toast } from "../../components/ui/toast";
import adminApi from "../../utils/adminApi";
import EmailSettings from "./EmailSettings";

const GROUPS = [
  {
    title: "Sign-up",
    options: [
      { key: "allowRegistrations", label: "People can create their own account", hint: "When this is off, only administrators add users." },
      { key: "requireFacultyApproval", label: "New teachers wait for approval", hint: "You approve them under Users." },
    ],
  },
  {
    title: "AI tools",
    options: [
      { key: "enableStudentRAG", label: "AI tutor for students", hint: "Answers questions from the material of the course." },
      { key: "enableQuizAI", label: "Quiz drafts for teachers", hint: "Writes questions from a topic or from documents." },
      { key: "enableTranscripts", label: "Transcripts of videos", hint: "Sends the sound of course videos to Groq." },
      { key: "enableStudyAI", label: "Summaries, flashcards and practice", hint: "Teachers check summaries and flashcards before students see them." },
      { key: "defaultDailyLLMLimit", label: "AI calls a day for each new user", hint: "0 means no limit.", number: { min: 0 } },
      { key: "defaultMonthlyLLMLimit", label: "AI calls a month for each new user", hint: "0 means no limit.", number: { min: 0 } },
    ],
  },
  {
    title: "Sales",
    options: [
      { key: "platformCommissionPercent", label: "Share of the platform", hint: "In percent, taken from every new sale.", number: { min: 0, max: 100, step: "0.01" } },
      { key: "payoutHoldDays", label: "Days until a sale can be paid out", hint: "Leaves time for refunds.", number: { min: 0, max: 365 } },
    ],
  },
];

const Option = ({ option, value, onSave }) => {
  const id = `setting-${option.key}`;
  return (
    <li className="flex items-center justify-between gap-6 px-5 py-3.5">
      <div>
        <label htmlFor={id} className="text-sm font-medium text-slate-900">{option.label}</label>
        <p className="text-[0.8125rem] text-slate-500">{option.hint}</p>
      </div>
      {option.number ? (
        <input
          key={value}
          id={id}
          type="number"
          {...option.number}
          defaultValue={value}
          onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
          onBlur={(event) => event.target.value !== "" && Number(event.target.value) !== Number(value) && onSave(Number(event.target.value))}
          className="input w-24 text-right tnum"
        />
      ) : (
        <span className="relative inline-flex shrink-0">
          <input id={id} type="checkbox" role="switch" checked={Boolean(value)} onChange={() => onSave(!value)} className="peer absolute inset-0 z-10 w-full h-full opacity-0 cursor-pointer" />
          <span className="h-6 w-11 rounded-full bg-slate-300 transition-colors peer-checked:bg-brand-600 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand-500" />
          <span className="absolute left-1 top-1 h-4 w-4 rounded-full bg-white transition-transform peer-checked:translate-x-5" />
        </span>
      )}
    </li>
  );
};

const SystemSettings = () => {
  const [settings, setSettings] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    adminApi.getSettings().then(setSettings).catch((err) => setError(err?.message || "The settings could not be loaded."));
  }, []);

  const save = async (key, value) => {
    const before = settings;
    setSettings({ ...before, [key]: { ...before[key], value } });
    try {
      await adminApi.updateSetting(key, value);
      toast.success("Saved");
    } catch (err) {
      setSettings(before);
      toast.error(err?.message || "The setting could not be saved.");
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title="Settings" description="For the whole platform. Every change is saved at once and recorded in the audit log." />
      {error && <Notice>{error}</Notice>}
      {!settings && !error && <Spinner label="Loading the settings" />}
      {settings &&
        GROUPS.map((group) => (
          <Card key={group.title} title={group.title} flush>
            <ul className="divide-y divide-line">
              {group.options.map((option) => <Option key={option.key} option={option} value={settings[option.key]?.value} onSave={(value) => save(option.key, value)} />)}
            </ul>
          </Card>
        ))}
      {settings && <EmailSettings />}
    </div>
  );
};

export default SystemSettings;
