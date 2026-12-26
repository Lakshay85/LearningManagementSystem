import { useState } from "react";
import { Link } from "react-router-dom";
import { Eye, EyeOff } from "lucide-react";
import LmsLogo from "./common/LmsLogo";
import TutorScene from "./TutorScene";
import { Notice } from "./ui";

/** The frame around every page about the account: sign in, sign up, forgotten password, confirmed email */
const AccountPage = ({ title, intro, footer, children }) => (
  <div className="min-h-dvh grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] bg-surface text-slate-900">
    <div className="flex flex-col px-6 sm:px-10 py-6">
      <Link to="/" className="flex items-center gap-3 w-fit font-semibold">
        <LmsLogo size={30} /> LMS Enterprise
      </Link>
      <main className="flex-1 flex flex-col justify-center w-full max-w-[26rem] mx-auto py-10">
        <h1 className="text-[1.75rem] leading-9 font-bold">{title}</h1>
        {intro && <p className="mt-2 text-slate-600 text-pretty">{intro}</p>}
        <div className="mt-7">{children}</div>
        <div className="mt-8 text-sm text-slate-600">{footer || <Link to="/login" className="link">Go to sign in</Link>}</div>
      </main>
    </div>
    <aside className="hidden lg:flex flex-col justify-center bg-ink px-14 xl:px-20 py-12">
      <div className="max-w-lg mx-auto">
        <TutorScene />
        <p className="mt-12 pt-6 border-t border-white/12 text-[#a9b4c9] text-pretty">
          The tutor answers from the material of your own course, and shows the lesson and the minute where it found the answer.
        </p>
      </div>
    </aside>
  </div>
);

export const AccountNotice = ({ isError = false, children }) => <Notice kind={isError ? "error" : "success"}>{children}</Notice>;

export const PasswordInput = ({ id, className = "", ...props }) => {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <input id={id} type={visible ? "text" : "password"} className={`input input-lg pr-11 ${className}`} {...props} />
      <button type="button" onClick={() => setVisible(!visible)} aria-label={visible ? "Hide the password" : "Show the password"} aria-pressed={visible} className="absolute inset-y-0 right-0 grid place-items-center w-11 text-slate-500 hover:text-slate-800">
        {visible ? <EyeOff className="w-4.5 h-4.5" /> : <Eye className="w-4.5 h-4.5" />}
      </button>
    </div>
  );
};

export default AccountPage;
