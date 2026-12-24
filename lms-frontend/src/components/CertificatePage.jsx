import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { BadgeCheck, CircleX, Loader2, Printer } from "lucide-react";
import apiClient from "../utils/apiClient";
import LmsLogo from "./common/LmsLogo";

const Notice = ({ title, children }) => (
  <div className="max-w-md mx-auto text-center bg-white rounded-3xl p-10 shadow-sm">
    <CircleX className="w-12 h-12 text-rose-500 mx-auto mb-4" />
    <h1 className="text-xl font-bold text-slate-900 mb-2">{title}</h1>
    <p className="text-sm text-slate-600">{children}</p>
  </div>
);

/** Public page: shows a certificate to anyone who has its link, which is also how it is verified */
const CertificatePage = () => {
  const { code } = useParams();
  const [certificate, setCertificate] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    apiClient(`/certificates/${encodeURIComponent(code)}`, { _suppressRedirect: true })
      .then(setCertificate)
      .catch(setError);
  }, [code]);

  if (!certificate && !error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100">
        <Loader2 aria-label="Loading certificate" className="w-10 h-10 text-indigo-600 animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 px-4 py-10 print:bg-white print:p-0 print:min-h-0">
      <style>{"@page { size: A4 landscape; margin: 0 }"}</style>
      {error?.status === 404 ? (
        <Notice title="Certificate not found">
          No certificate has the code {code}. Check it for typing mistakes.
        </Notice>
      ) : error ? (
        <Notice title="Could not check this certificate">{error.message} Please try again in a moment.</Notice>
      ) : !certificate.valid ? (
        <Notice title="This certificate is no longer valid">
          Certificate {certificate.code} was issued but has since been withdrawn.
        </Notice>
      ) : (
        <>
          <div className="max-w-5xl mx-auto mb-6 flex flex-wrap items-center justify-between gap-4 print:hidden">
            <p className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-800">
              <BadgeCheck className="w-5 h-5" /> Valid certificate, issued by {certificate.platformName}
            </p>
            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700"
            >
              <Printer className="w-4 h-4" /> Print or save as PDF
            </button>
          </div>

          <main className="max-w-5xl mx-auto bg-white p-4 shadow-lg md:aspect-[297/210] print:shadow-none print:max-w-none print:w-[297mm] print:h-[209mm] print:aspect-auto print:p-[8mm] [print-color-adjust:exact]">
            <div className="h-full border-4 border-double border-indigo-900/70 px-6 py-10 md:px-16 flex flex-col items-center justify-between text-center gap-6">
              <div className="flex items-center gap-3">
                <LmsLogo size={40} />
                <span className="text-lg font-bold text-slate-900">{certificate.platformName}</span>
              </div>
              <div className="w-full">
                <h1 className="font-serif text-4xl md:text-5xl text-indigo-950">Certificate of Completion</h1>
                <p className="text-slate-600 mt-8">This certifies that</p>
                <p className="font-serif text-4xl md:text-5xl text-slate-900 mt-3 break-words">{certificate.studentName}</p>
                <p className="text-slate-600 mt-6">has successfully completed the course</p>
                <p className="text-2xl font-semibold text-slate-900 mt-3 break-words">{certificate.courseTitle}</p>
              </div>
              <div className="w-full flex flex-wrap items-end justify-between gap-6 text-sm">
                <div className="text-left">
                  <p className="font-semibold text-slate-900">{certificate.instructorName}</p>
                  <p className="text-slate-500">Instructor</p>
                </div>
                <div>
                  <p className="font-semibold text-slate-900">
                    {new Date(certificate.issuedAt).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}
                  </p>
                  <p className="text-slate-500">Date of issue</p>
                </div>
                <div className="text-right">
                  <p className="font-semibold text-slate-900 tracking-wider">{certificate.code}</p>
                  <p className="text-slate-500">Verify at {window.location.host}/certificate/{certificate.code}</p>
                </div>
              </div>
            </div>
          </main>
        </>
      )}
      <p className="text-center mt-8 print:hidden">
        <Link to="/" className="text-sm font-medium text-indigo-700 hover:underline">Go to the home page</Link>
      </p>
    </div>
  );
};

export default CertificatePage;
