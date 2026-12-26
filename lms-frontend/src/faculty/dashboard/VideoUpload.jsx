import { useState, useRef, useCallback, useEffect } from "react";
import { ArrowLeft, CircleCheckBig, Upload, X } from "lucide-react";
import { Button, EmptyState, Field, Notice, PageHeader, Progress } from "../../components/ui";
import facultyApi from "../../utils/facultyApi";
import CustomSelect from "../../components/common/CustomSelect";
import { formatFileSize, formatTimestamp } from "../../utils/formatTime";

// Constants for validation
const ALLOWED_VIDEO_TYPES = [
  "video/mp4",
  "video/webm",
  "video/ogg",
  "video/quicktime",
  "video/x-msvideo",
];

const ALLOWED_EXTENSIONS = [".mp4", ".webm", ".ogg", ".mov", ".avi"];

const MAX_FILE_SIZE = 500 * 1024 * 1024; // 500MB
const MAX_TITLE_LENGTH = 200;
const MAX_DESCRIPTION_LENGTH = 2000;

// Sanitize filename to prevent path traversal and special characters
const sanitizeFilename = (filename) => {
  // Remove path separators and special characters
  return filename
    .replace(/[/\\:*?"<>|]/g, "_")
    .replace(/\.{2,}/g, "_")
    .trim();
};

// Validate file type
const isValidFileType = (file) => {
  const extension = `.${file.name.split(".").pop()?.toLowerCase()}`;
  return (
    ALLOWED_VIDEO_TYPES.includes(file.type) ||
    ALLOWED_EXTENSIONS.includes(extension)
  );
};

const VideoUpload = ({ onDone }) => {
  const [dragActive, setDragActive] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);
  const [videoPreview, setVideoPreview] = useState(null);
  const [videoDuration, setVideoDuration] = useState(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadStatus, setUploadStatus] = useState("idle"); // idle, uploading, success, error
  const [errorMessage, setErrorMessage] = useState("");
  const [formData, setFormData] = useState({
    title: "",
    description: "",
    category: "",
    visibility: "private",
  });
  const [validationErrors, setValidationErrors] = useState({});

  const fileInputRef = useRef(null);
  const abortControllerRef = useRef(null);

  // Validate form data
  const validateForm = useCallback(() => {
    const errors = {};

    if (!formData.title.trim()) {
      errors.title = "Title is required";
    } else if (formData.title.length > MAX_TITLE_LENGTH) {
      errors.title = `Title must be less than ${MAX_TITLE_LENGTH} characters`;
    }

    if (formData.description.length > MAX_DESCRIPTION_LENGTH) {
      errors.description = `Description must be less than ${MAX_DESCRIPTION_LENGTH} characters`;
    }

    if (!selectedFile) {
      errors.file = "Please select a video file";
    }

    setValidationErrors(errors);
    return Object.keys(errors).length === 0;
  }, [formData, selectedFile]);

  // Handle file validation and selection
  const handleFileSelect = useCallback((file) => {
    setErrorMessage("");
    setValidationErrors((prev) => ({ ...prev, file: undefined }));

    // Validate file type
    if (!isValidFileType(file)) {
      setErrorMessage(
        `Invalid file type. Allowed types: ${ALLOWED_EXTENSIONS.join(", ")}`
      );
      return;
    }

    // Validate file size
    if (file.size > MAX_FILE_SIZE) {
      setErrorMessage(`File size exceeds ${formatFileSize(MAX_FILE_SIZE)} limit`);
      return;
    }

    // Sanitize filename
    const sanitizedName = sanitizeFilename(file.name);
    
    // Create a new file object with sanitized name for display
    setSelectedFile({
      file,
      sanitizedName,
      size: file.size,
      type: file.type,
    });

    // Create video preview and get duration
    const videoUrl = URL.createObjectURL(file);
    setVideoPreview(videoUrl);

    // Get video duration without revoking preview URL
    const video = document.createElement("video");
    video.preload = "metadata";
    video.onloadedmetadata = () => {
      setVideoDuration(video.duration);
    };
    video.src = videoUrl;

    // Auto-fill title if empty
    setFormData((prev) => ({
      ...prev,
      title: prev.title || sanitizedName.replace(/\.[^/.]+$/, ""),
    }));
  }, []);

  // Handle drag events
  const handleDrag = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  }, []);

  // Handle drop
  const handleDrop = useCallback(
    (e) => {
      e.preventDefault();
      e.stopPropagation();
      setDragActive(false);

      const files = e.dataTransfer?.files;
      if (files && files.length > 0) {
        handleFileSelect(files[0]);
      }
    },
    [handleFileSelect]
  );

  // Handle file input change
  const handleFileInputChange = useCallback(
    (e) => {
      const files = e.target.files;
      if (files && files.length > 0) {
        handleFileSelect(files[0]);
      }
    },
    [handleFileSelect]
  );

  // Handle form input changes
  const handleInputChange = useCallback((e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    setValidationErrors((prev) => ({ ...prev, [name]: undefined }));
  }, []);

  // Handle file removal
  const handleRemoveFile = useCallback(() => {
    if (videoPreview) {
      URL.revokeObjectURL(videoPreview);
    }
    setSelectedFile(null);
    setVideoPreview(null);
    setVideoDuration(null);
    setUploadProgress(0);
    setUploadStatus("idle");
    setErrorMessage("");
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }, [videoPreview]);

  // Cleanup object URL on unmount
  useEffect(() => {
    return () => {
      if (videoPreview) {
        URL.revokeObjectURL(videoPreview);
      }
    };
  }, [videoPreview]);

  // Handle upload cancellation
  const handleCancelUpload = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    setUploadStatus("idle");
    setUploadProgress(0);
  }, []);

  // Handle upload
  const handleUpload = useCallback(async () => {
    if (!validateForm()) {
      return;
    }

    setUploadStatus("uploading");
    setUploadProgress(0);
    setErrorMessage("");

    abortControllerRef.current = new AbortController();

    try {
      const formDataToSend = new FormData();
      formDataToSend.append("file", selectedFile.file);
      formDataToSend.append("video", selectedFile.file);
      formDataToSend.append("title", formData.title.trim());
      formDataToSend.append("description", (formData.description || "").trim());
      formDataToSend.append("category", formData.category || "other");
      formDataToSend.append("visibility", formData.visibility || "private");

      await facultyApi.uploadVideo(
        formDataToSend,
        (progress) => setUploadProgress(progress),
        abortControllerRef.current.signal
      );

      setUploadStatus("success");
    } catch (error) {
      if (error.message !== "Upload cancelled") {
        setUploadStatus("error");
        setErrorMessage(error.message || "Failed to upload video");
      }
    }
  }, [selectedFile, formData, validateForm]);

  // Reset form
  const handleReset = useCallback(() => {
    handleRemoveFile();
    setFormData({
      title: "",
      description: "",
      category: "",
      visibility: "private",
    });
    setValidationErrors({});
  }, [handleRemoveFile]);

  const uploading = uploadStatus === "uploading";

  if (uploadStatus === "success") {
    return (
      <div className="card max-w-2xl mx-auto">
        <EmptyState icon={CircleCheckBig} title="Your video is uploaded" description="It is being prepared now. A transcript and captions follow by themselves, and you can already add it to a course." className="py-16">
          <Button onClick={handleReset}>Upload another</Button>
          <Button variant="primary" onClick={onDone}>Go to the library</Button>
        </EmptyState>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto">
      <PageHeader
        title="Upload a video"
        description="MP4, WebM, OGG, MOV or AVI, up to 500 MB. 1080p works best."
        back={<button onClick={onDone} className="inline-flex items-center gap-1.5 mb-3 text-sm text-slate-600 hover:text-slate-900"><ArrowLeft className="w-4 h-4" aria-hidden="true" /> Library</button>}
      />
      {errorMessage && <Notice className="mb-5">{errorMessage}</Notice>}

      {!selectedFile && (
        <label
          onDragEnter={handleDrag}
          onDragLeave={handleDrag}
          onDragOver={handleDrag}
          onDrop={handleDrop}
          className={`flex flex-col items-center px-6 py-16 rounded-2xl border-2 border-dashed text-center cursor-pointer transition-colors focus-within:border-brand-500 ${dragActive ? "border-brand-500 bg-brand-50" : "border-slate-300 bg-surface hover:border-slate-400"}`}
        >
          <Upload className="w-7 h-7 text-slate-500" aria-hidden="true" />
          <span className="mt-4 font-semibold">Drop your video here</span>
          <span className="mt-1 text-sm text-slate-500">or <span className="link">choose a file</span></span>
          <input ref={fileInputRef} type="file" accept={ALLOWED_VIDEO_TYPES.join(",")} onChange={handleFileInputChange} className="sr-only" />
        </label>
      )}

      {selectedFile && (
        <div className="card overflow-hidden">
          {videoPreview && <video src={videoPreview} controls className="w-full max-h-80 bg-black" />}
          <div className="flex items-center gap-4 px-5 py-3.5 border-b border-line">
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium truncate">{selectedFile.sanitizedName}</p>
              <p className="text-[0.8125rem] text-slate-500">{formatFileSize(selectedFile.size)}{videoDuration ? `, ${formatTimestamp(videoDuration)}` : ""}</p>
            </div>
            {uploading ? <Button variant="danger-quiet" size="sm" onClick={handleCancelUpload}>Stop</Button> : <Button variant="ghost" size="sm" icon={X} onClick={handleRemoveFile}>Other file</Button>}
          </div>
          {uploading && (
            <div className="px-5 py-4 border-b border-line" role="status">
              <div className="flex justify-between mb-2 text-sm"><span>{uploadProgress < 100 ? "Uploading" : "Saving the file, this can take a moment"}</span><span className="tnum">{uploadProgress}%</span></div>
              <Progress value={uploadProgress} label="Upload" />
            </div>
          )}
          <form
            onSubmit={(event) => {
              event.preventDefault();
              handleUpload();
            }}
            className="p-5 space-y-4"
          >
            <Field id="title" name="title" label="Title" maxLength={MAX_TITLE_LENGTH} disabled={uploading} value={formData.title} onChange={handleInputChange} error={validationErrors.title} />
            <Field id="description" label="Description" optional error={validationErrors.description}>
              <textarea id="description" name="description" rows={4} maxLength={MAX_DESCRIPTION_LENGTH} disabled={uploading} value={formData.description} onChange={handleInputChange} className="input" />
            </Field>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field id="category" label="Kind">
                <CustomSelect
                  id="category"
                  name="category"
                  value={formData.category}
                  onChange={handleInputChange}
                  disabled={uploading}
                  options={[
                    { value: "", label: "Choose" },
                    { value: "lecture", label: "Lecture" },
                    { value: "tutorial", label: "Tutorial" },
                    { value: "lab", label: "Lab session" },
                    { value: "seminar", label: "Seminar" },
                    { value: "workshop", label: "Workshop" },
                    { value: "other", label: "Other" },
                  ]}
                />
              </Field>
              <Field id="visibility" label="Who can see it" hint="You can change this later.">
                <CustomSelect
                  id="visibility"
                  name="visibility"
                  value={formData.visibility}
                  onChange={handleInputChange}
                  disabled={uploading}
                  options={[
                    { value: "private", label: "Only in courses" },
                    { value: "public", label: "Open to everyone" },
                    { value: "unlisted", label: "With the link" },
                  ]}
                />
              </Field>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button onClick={handleReset} disabled={uploading}>Cancel</Button>
              <Button type="submit" variant="primary" icon={Upload} loading={uploading}>Upload</Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default VideoUpload;
