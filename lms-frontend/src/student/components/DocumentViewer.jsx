import { useEffect, useState } from "react";
import { File } from "lucide-react";
import { EmptyState, Spinner } from "../../components/ui";
import { getApiBaseUrl } from "../../utils/apiClient";

const DocumentViewer = ({ document, content }) => {
  const [loading, setLoading] = useState(true);
  const [viewerFailed, setViewerFailed] = useState(false);
  const baseUrl = getApiBaseUrl();

  const getDocumentUrl = () => {
    if (document?.id) {
      // Use document ID with the preview endpoint
      return `${baseUrl}/courses/documents/${document.id}/preview`;
    }
    return null;
  };

  const isPdf = document?.mimeType?.includes("pdf");

  // Check if it's an Office document (Word, Excel, PowerPoint)
  const isOfficeDoc =
    document?.mimeType &&
    (document.mimeType.includes("word") ||
      document.mimeType.includes("document") ||
      document.mimeType.includes("spreadsheet") ||
      document.mimeType.includes("excel") ||
      document.mimeType.includes("presentation") ||
      document.mimeType.includes("powerpoint") ||
      document.mimeType.includes("msword") ||
      document.mimeType.includes("officedocument"));

  // Get Office Online Viewer URL
  const getOfficeViewerUrl = () => {
    const docUrl = getDocumentUrl();
    if (!docUrl) return null;
    // Microsoft Office Online Viewer - works when URL is publicly accessible
    return `https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(
      docUrl
    )}`;
  };

  // Get the viewer URL for PDFs
  const getPdfViewerUrl = () => {
    const docUrl = getDocumentUrl();
    if (!docUrl) return null;
    return `${docUrl}#toolbar=0&navpanes=0`;
  };

  // Get document type label
  const getDocumentTypeLabel = () => {
    if (
      document?.mimeType?.includes("word") ||
      document?.mimeType?.includes("msword")
    ) {
      return "Microsoft Word Document";
    } else if (
      document?.mimeType?.includes("excel") ||
      document?.mimeType?.includes("spreadsheet")
    ) {
      return "Microsoft Excel Spreadsheet";
    } else if (
      document?.mimeType?.includes("powerpoint") ||
      document?.mimeType?.includes("presentation")
    ) {
      return "Microsoft PowerPoint Presentation";
    }
    return "Office Document";
  };

  // Timeout fallback for Office docs - if viewer doesn't load in 8 seconds, show fallback
  useEffect(() => {
    if (isOfficeDoc && loading && !viewerFailed) {
      const timeout = setTimeout(() => {
        setLoading(false);
        setViewerFailed(true);
      }, 8000);
      return () => clearTimeout(timeout);
    }
  }, [isOfficeDoc, loading, viewerFailed]);

  const fallback = (
    <EmptyState icon={File} title="This file cannot be shown here" description={`${document?.originalFilename || "The file"} (${getDocumentTypeLabel()}). Ask your teacher for a copy.`} className="py-24" />
  );
  const showPdf = isPdf && getPdfViewerUrl();
  const showOffice = isOfficeDoc && getDocumentUrl() && !viewerFailed;

  return (
    <div className="h-full flex flex-col">
      <div className="px-4 sm:px-6 py-3.5 border-b border-line shrink-0">
        <h2 className="font-semibold">{content.title}</h2>
        <p className="text-[0.8125rem] text-slate-500">{document?.originalFilename}</p>
      </div>
      <div className="flex-1 min-h-0 relative bg-slate-100">
        {!showPdf && !showOffice && fallback}
        {(showPdf || showOffice) && (
          <>
            {loading && <Spinner label="Opening the document" className="absolute inset-0" />}
            <iframe
              src={showPdf ? getPdfViewerUrl() : getOfficeViewerUrl()}
              title={content.title}
              onLoad={() => setLoading(false)}
              onError={() => {
                setLoading(false);
                if (!showPdf) setViewerFailed(true);
              }}
              className={`w-full h-full min-h-[36rem] bg-white ${loading ? "opacity-0" : ""}`}
            />
          </>
        )}
      </div>
    </div>
  );
};

export default DocumentViewer;
