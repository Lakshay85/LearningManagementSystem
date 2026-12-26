import { Monitor, Moon, Sun } from "lucide-react";
import { useAppearance } from "../../hooks/useAppearance";
import { Card } from "../ui";

const CHOICES = [
  { id: "light", label: "Light", icon: Sun, colors: ["#f5f6f8", "#ffffff", "#c9ced8"] },
  { id: "dark", label: "Dark", icon: Moon, colors: ["#0c111b", "#141b28", "#3b475d"] },
  { id: "system", label: "Like my device", icon: Monitor, colors: ["#f5f6f8", "#141b28", "#8f98a8"] },
];

const AppearanceSettings = () => {
  const [appearance, setAppearance] = useAppearance();

  return (
    <Card title="Appearance" description="Applies to this browser.">
      <div role="radiogroup" aria-label="Appearance" className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {CHOICES.map(({ id, label, icon: Icon, colors: [page, panel, line] }) => (
          <button
            key={id}
            role="radio"
            aria-checked={appearance === id}
            onClick={() => setAppearance(id)}
            className={`p-2 rounded-xl border text-left transition-colors ${appearance === id ? "border-brand-500 ring-1 ring-brand-500" : "border-line hover:border-slate-300"}`}
          >
            <span className="flex gap-1.5 h-20 p-2 rounded-lg border border-line" style={{ background: page }} aria-hidden="true">
              <span className="w-1/4 rounded" style={{ background: "#0e1729" }} />
              <span className="flex-1 rounded p-2 space-y-1.5" style={{ background: panel }}>
                <span className="block h-1.5 w-2/3 rounded-full" style={{ background: line }} />
                <span className="block h-1.5 w-1/2 rounded-full" style={{ background: line }} />
                <span className="block h-2.5 w-1/3 rounded" style={{ background: "#3a67ea" }} />
              </span>
            </span>
            <span className="flex items-center gap-2 px-1 pt-2.5 pb-1 text-sm font-medium text-slate-800">{Icon && <Icon className="w-4 h-4 text-slate-500" aria-hidden="true" />} {label}</span>
          </button>
        ))}
      </div>
    </Card>
  );
};

export default AppearanceSettings;
