import { Link } from "react-router-dom";
import LmsLogo from "./common/LmsLogo";

/** The frame around the short account pages: forgotten password, new password, confirmed email */
const AccountPage = ({ title, intro, children }) => (
  <div className="min-h-screen bg-soft-bg flex flex-col items-center justify-center p-4 font-sans text-text-main">
    <Link to="/" className="flex items-center gap-3 mb-8">
      <LmsLogo size={36} />
      <span className="font-bold tracking-tight text-xl">LMS Enterprise</span>
    </Link>
    <main className="w-full max-w-md bg-white rounded-3xl p-8 md:p-10 shadow-card">
      <h1 className="text-2xl font-bold mb-2">{title}</h1>
      {intro && <p className="text-sm text-text-sub mb-6">{intro}</p>}
      {children}
    </main>
    <Link to="/login" className="mt-6 text-sm font-semibold hover:underline">Go to sign in</Link>
  </div>
);

export const AccountNotice = ({ isError = false, children }) => (
  <div
    role={isError ? "alert" : "status"}
    className={`px-4 py-3 rounded-2xl text-sm border ${
      isError ? "bg-red-50 border-red-200 text-red-700" : "bg-emerald-50 border-emerald-200 text-emerald-800"
    }`}
  >
    {children}
  </div>
);

export const accountInput =
  "w-full px-5 py-3.5 bg-gray-50 border border-gray-200 rounded-2xl outline-none focus:bg-white focus:ring-2 focus:ring-indigo-500";
export const accountButton =
  "w-full py-3.5 bg-sky text-black font-bold rounded-pill hover:brightness-95 transition disabled:opacity-60 disabled:cursor-not-allowed";

export default AccountPage;
