import { useEffect, useRef, useState } from "react";
import { Bell, LogOut, Menu, Moon, PanelLeftClose, PanelLeftOpen, Settings, Sun, X } from "lucide-react";
import { useAppearance } from "../../hooks/useAppearance";
import { useAuth } from "../../hooks/useAuth";
import notificationApi from "../../utils/notificationApi";
import LmsLogo from "../common/LmsLogo";
import LogoutModal from "../common/LogoutModal";
import VerifyEmailBanner from "../common/VerifyEmailBanner";
import NotificationSection from "../NotificationSection";
import { Avatar } from "../ui";
import QuickSearch from "./QuickSearch";

const COLLAPSED = "sidebar-collapsed";
const CHECK_EVERY_MS = 60_000;

const NavItem = ({ item, active, compact, onClick }) => (
  <button
    onClick={onClick}
    aria-current={active ? "page" : undefined}
    title={compact ? item.label : undefined}
    className={`w-full flex items-center gap-3 h-9 rounded-lg text-sm transition-colors ${compact ? "justify-center" : "px-3"} ${active ? "bg-white/12 text-white font-medium" : "text-[#a9b4c9] hover:bg-white/6 hover:text-white"}`}
  >
    <item.icon className={`w-4.5 h-4.5 shrink-0 ${active ? "text-[#8fb0ff]" : ""}`} aria-hidden="true" />
    <span className={compact ? "sr-only" : "truncate"}>{item.label}</span>
  </button>
);

const UserMenu = ({ user, area, onSettings, onSignOut }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (event) => !ref.current?.contains(event.target) && setOpen(false);
    const onKey = (event) => event.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const choose = (action) => () => {
    setOpen(false);
    action();
  };

  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen(!open)} aria-expanded={open} aria-label="Your account" className="flex rounded-full ml-1">
        <Avatar user={user} size={34} />
      </button>
      {open && (
        <div className="absolute right-0 top-full mt-2 w-64 card shadow-lg p-1.5 z-50 animate-enter">
          <div className="px-3 py-2.5 mb-1.5 border-b border-line">
            <p className="text-sm font-semibold text-slate-900 truncate">{user?.firstName} {user?.lastName}</p>
            <p className="text-[0.8125rem] text-slate-500 truncate">{user?.email}</p>
            <p className="mt-1 text-xs text-slate-500">{area} account</p>
          </div>
          {onSettings && (
            <button onClick={choose(onSettings)} className="w-full flex items-center gap-2.5 h-9 px-3 rounded-lg text-sm text-slate-700 hover:bg-slate-100"><Settings className="w-4 h-4" aria-hidden="true" /> Settings</button>
          )}
          <button onClick={choose(onSignOut)} className="w-full flex items-center gap-2.5 h-9 px-3 rounded-lg text-sm text-slate-700 hover:bg-slate-100"><LogOut className="w-4 h-4" aria-hidden="true" /> Sign out</button>
        </div>
      )}
    </div>
  );
};

/**
 * The frame around every signed-in page: navigation, search, notifications and account.
 * groups: [{ label, items: [{ id, label, icon }] }]. `flush` gives the page the whole area without margins.
 */
const AppShell = ({ area, groups, active, onNavigate, settingsId = "settings", sidebar, search = [], flush = false, children }) => {
  const { user, logout } = useAuth();
  const [appearance, setAppearance] = useAppearance();
  const [compact, setCompact] = useState(() => localStorage.getItem(COLLAPSED) === "yes");
  const [menuOpen, setMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [unread, setUnread] = useState(0);
  const mainRef = useRef(null);
  const dark = appearance === "dark" || (appearance === "system" && document.documentElement.dataset.theme === "dark");

  useEffect(() => {
    if (showNotifications) return undefined;
    const check = () => notificationApi.getUnreadCount().then((result) => setUnread(result?.unreadCount || 0)).catch(() => {});
    check();
    const timer = setInterval(check, CHECK_EVERY_MS);
    return () => clearInterval(timer);
  }, [showNotifications]);

  useEffect(() => {
    mainRef.current?.scrollTo(0, 0);
  }, [active]);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKey = (event) => event.key === "Escape" && setMenuOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  const go = (id) => {
    setMenuOpen(false);
    onNavigate(id);
  };
  const toggleCompact = () => {
    localStorage.setItem(COLLAPSED, compact ? "no" : "yes");
    setCompact(!compact);
  };
  const small = compact && !menuOpen;
  const entries = [
    ...groups.flatMap((group) => group.items.map((item) => ({ key: item.id, label: item.label, group: "Page", icon: item.icon, run: () => go(item.id) }))),
    ...search,
  ];

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-canvas text-slate-900">
      {menuOpen && <div className="lg:hidden fixed inset-0 z-40 bg-slate-950/50" onClick={() => setMenuOpen(false)} aria-hidden="true" />}
      <aside className={`${menuOpen ? "flex" : "hidden"} lg:flex fixed lg:static inset-y-0 left-0 z-50 flex-col shrink-0 bg-ink text-white ${small ? "w-16" : "w-64"}`}>
        <div className={`flex items-center h-15 shrink-0 ${small ? "justify-center" : "gap-3 px-5"}`}>
          <button onClick={() => go(groups[0].items[0].id)} className="flex items-center gap-3 min-w-0" aria-label="Home">
            <LmsLogo size={30} />
            {!small && (
              <span className="text-left min-w-0">
                <span className="block text-[0.9375rem] leading-5 font-semibold truncate">LMS Enterprise</span>
                <span className="block text-xs leading-4 text-[#8d9ab3]">{area}</span>
              </span>
            )}
          </button>
          {menuOpen && <button onClick={() => setMenuOpen(false)} aria-label="Close the menu" className="ml-auto p-2 -mr-2 rounded-lg text-[#a9b4c9] hover:text-white"><X className="w-5 h-5" /></button>}
        </div>
        <nav aria-label="Main" className={`flex-1 overflow-y-auto no-scrollbar pb-4 ${small ? "px-2.5" : "px-3"}`}>
          {groups.map((group, index) => (
            <div key={group.label || index} className={index ? "mt-6" : "mt-2"}>
              {group.label && !small && <p className="px-3 mb-1.5 text-xs text-[#7a87a1]">{group.label}</p>}
              {group.label && small && <div className="mx-2 mb-3 border-t border-white/10" />}
              <div className="space-y-0.5">
                {group.items.map((item) => <NavItem key={item.id} item={item} active={active === item.id} compact={small} onClick={() => go(item.id)} />)}
              </div>
            </div>
          ))}
          {!small && sidebar && <div className="mt-6" onClick={(event) => event.target.closest("button") && setMenuOpen(false)}>{sidebar}</div>}
        </nav>
        <div className={`hidden lg:flex shrink-0 border-t border-white/8 ${small ? "justify-center p-2.5" : "px-3 py-2.5"}`}>
          <button onClick={toggleCompact} aria-label={small ? "Show the menu" : undefined} title={small ? "Show the menu" : undefined} className={`flex items-center gap-3 h-9 rounded-lg text-sm text-[#8d9ab3] hover:text-white hover:bg-white/6 ${small ? "px-2.5" : "w-full px-3"}`}>
            {small ? <PanelLeftOpen className="w-4.5 h-4.5" /> : <><PanelLeftClose className="w-4.5 h-4.5" aria-hidden="true" /> Collapse menu</>}
          </button>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <VerifyEmailBanner />
        <header className="flex items-center gap-2 h-15 px-3 sm:px-6 shrink-0 bg-surface border-b border-line">
          <button onClick={() => setMenuOpen(true)} aria-label="Open the menu" className="lg:hidden btn btn-ghost btn-icon"><Menu /></button>
          <QuickSearch entries={entries} />
          <div className="ml-auto flex items-center gap-1">
            <button onClick={() => setAppearance(dark ? "light" : "dark")} aria-label={dark ? "Use the light look" : "Use the dark look"} title={dark ? "Light look" : "Dark look"} className="btn btn-ghost btn-icon">{dark ? <Sun /> : <Moon />}</button>
            <button onClick={() => setShowNotifications(true)} aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"} title="Notifications" className="relative btn btn-ghost btn-icon">
              <Bell />
              {unread > 0 && <span className="absolute top-0.5 right-0.5 min-w-4 h-4 px-1 rounded-full bg-[#d9433c] text-white text-[0.6875rem] leading-4 font-semibold tnum">{unread > 99 ? "99+" : unread}</span>}
            </button>
            <UserMenu user={user} area={area} onSettings={settingsId ? () => go(settingsId) : null} onSignOut={() => setSigningOut(true)} />
          </div>
        </header>
        <main ref={mainRef} className="flex-1 overflow-y-auto">
          {flush ? children : <div className="mx-auto w-full max-w-[78rem] px-4 sm:px-8 py-7">{children}</div>}
        </main>
      </div>

      <NotificationSection isOpen={showNotifications} onClose={() => setShowNotifications(false)} />
      <LogoutModal isOpen={signingOut} onClose={() => setSigningOut(false)} onConfirm={logout} />
    </div>
  );
};

export default AppShell;
