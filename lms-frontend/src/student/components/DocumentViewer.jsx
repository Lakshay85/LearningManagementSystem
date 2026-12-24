import { useEffect, useState } from "react";
import { File, FileText, Loader2 } from "lucide-react";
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

  // Fallback card for when viewer fails
  const renderFallbackCard = () => (
    <div className="flex flex-col items-center justify-center h-full text-center">
      <div className="bg-white rounded-xl shadow-lg p-8 max-w-md">
        <File className="w-16 h-16 text-blue-500 mx-auto mb-4" />
        <h4 className="text-lg font-medium text-gray-900 mb-2">
          {document?.originalFilename}
        </h4>
        <p className="text-gray-500 mb-4">{getDocumentTypeLabel()}</p>
        <div className="text-sm text-gray-400 mb-4">
          {document?.fileSize
            ? `${(document.fileSize / 1024).toFixed(1)} KB`
            : ""}
        </div>
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-3">
          <p className="text-sm text-amber-700">
            📄 This document will be viewable after deployment. For now, please
            contact your instructor if you need access.
          </p>
        </div>
        <span className="inline-block mt-4 px-3 py-1 bg-gray-100 text-gray-600 text-sm rounded-full">
          Preview Only - No Editing
        </span>
      </div>
    </div>
  );

  return (
    <div className="h-full flex flex-col">
      <div className="flex items-center justify-between p-4 border-b border-gray-200 bg-white">
        <div className="flex items-center gap-3">
          <FileText className="w-6 h-6 text-green-500" />
          <div>
            <h3 className="font-semibold text-gray-900">{content.title}</h3>
            <p className="text-sm text-gray-500">
              {document?.originalFilename}
            </p>
          </div>
        </div>
        <span className="px-3 py-1 bg-gray-100 text-gray-600 text-sm rounded-full">
          Preview Only
        </span>
      </div>

      <div className="flex-1 bg-gray-100 p-4 overflow-auto">
        {isPdf && getPdfViewerUrl() ? (
          <div className="h-full">
            {loading && (
              <div className="flex items-center justify-center h-full">
                <Loader2 className="w-8 h-8 animate-spin text-indigo-500" />
              </div>
            )}
            <iframe
              src={getPdfViewerUrl()}
              className="w-full h-full rounded-lg shadow-lg bg-white"
              onLoad={() => setLoading(false)}
              style={{
                display: loading ? "none" : "block",
                minHeight: "600px",
              }}
              title={content.title}
            />
          </div>
        ) : isOfficeDoc && getDocumentUrl() ? (
          viewerFailed ? (
            renderFallbackCard()
          ) : (
            <div className="h-full">
              {loading && (
                <div className="flex items-center justify-center h-full">
                  <Loader2 className="w-8 h-8 animate-spin text-indigo-500" />
                  <p className="ml-3 text-gray-500">
                    Loading document viewer...
                  </p>
                </div>
              )}
              <iframe
                src={getOfficeViewerUrl()}
                className="w-full h-full rounded-lg shadow-lg bg-white"
                onLoad={() => setLoading(false)}
                onError={() => {
                  setLoading(false);
                  setViewerFailed(true);
                }}
                style={{
                  display: loading ? "none" : "block",
                  minHeight: "600px",
                }}
                title={content.title}
              />
            </div>
          )
        ) : (
          <div className="flex flex-col items-center justify-center h-full text-center">
            <File className="w-16 h-16 text-gray-400 mb-4" />
            <h4 className="text-lg font-medium text-gray-900 mb-2">
              Document Preview
            </h4>
            <p className="text-gray-500 mb-2">
              This document type cannot be previewed in the browser.
            </p>
            <p className="text-sm text-gray-400">
              Preview only - editing is not allowed
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

export default DocumentViewer;
