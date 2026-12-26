import { useState } from "react";
import { PageHeader } from "../ui";

/** Settings with their sections on the left. sections: [{ id, label, icon, content }] */
const SettingsPage = ({ sections }) => {
  const [current, setCurrent] = useState(sections[0].id);

  return (
    <>
      <PageHeader title="Settings" description="Your profile, sign-in and preferences." />
      <div className="grid grid-cols-1 lg:grid-cols-[13rem_minmax(0,1fr)] gap-6 lg:gap-10">
        <nav aria-label="Settings" className="flex lg:flex-col gap-1 overflow-x-auto no-scrollbar -mx-1 px-1">
          {sections.map((section) => (
            <button
              key={section.id}
              onClick={() => setCurrent(section.id)}
              aria-current={current === section.id ? "page" : undefined}
              className={`flex items-center gap-2.5 h-9 px-3 rounded-lg text-sm whitespace-nowrap transition-colors ${current === section.id ? "bg-brand-50 text-brand-700 font-medium" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"}`}
            >
              <section.icon className="w-4 h-4" aria-hidden="true" /> {section.label}
            </button>
          ))}
        </nav>
        <div className="min-w-0 max-w-3xl">{sections.find((section) => section.id === current).content}</div>
      </div>
    </>
  );
};

export default SettingsPage;
