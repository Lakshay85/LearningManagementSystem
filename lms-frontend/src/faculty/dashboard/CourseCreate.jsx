import { useState, useRef, useCallback, useEffect } from "react";
import { ArrowLeft, ChevronDown, CircleAlert, CircleCheckBig, CirclePlay, FileText, Plus, Trash2, Upload, X } from "lucide-react";
import facultyApi from "../../utils/facultyApi";
import ConfirmationModal from "../../components/common/ConfirmationModal";
import CustomSelect from "../../components/common/CustomSelect";
import { Button, Card, EmptyState, Field, IconButton, Notice, PageHeader, Progress } from "../../components/ui";
import { CATEGORIES, formatCategory, formatLevel, LEVELS } from "../../utils/courseText";
import { formatMoney } from "../../utils/formatMoney";
import { formatFileSize } from "../../utils/formatTime";

// Constants for validation
const ALLOWED_DOCUMENT_TYPES = [
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "text/plain",
];

const ALLOWED_VIDEO_TYPES = [
  "video/mp4",
  "video/webm",
  "video/ogg",
  "video/quicktime",
];

const ALLOWED_DOCUMENT_EXTENSIONS = [
  ".pdf",
  ".doc",
  ".docx",
  ".ppt",
  ".pptx",
  ".xls",
  ".xlsx",
  ".txt",
];

const MAX_DOCUMENT_SIZE = 5 * 1024 * 1024; // 5MB
const MAX_VIDEO_SIZE = 500 * 1024 * 1024; // 500MB
const MAX_TITLE_LENGTH = 200;
const MAX_DESCRIPTION_LENGTH = 2000;

// Payments (Razorpay) only accept rupees
const CURRENCY = "INR";

// Validate file type
const isValidDocumentType = (file) => {
  const extension = `.${file.name.split(".").pop()?.toLowerCase()}`;
  return (
    ALLOWED_DOCUMENT_TYPES.includes(file.type) ||
    ALLOWED_DOCUMENT_EXTENSIONS.includes(extension)
  );
};

const isValidVideoType = (file) => {
  return ALLOWED_VIDEO_TYPES.includes(file.type);
};

const CourseCreate = ({ setActiveTab, editingCourse, setEditingCourse }) => {
  // Course basic info
  const [courseData, setCourseData] = useState({
    title: "",
    subtitle: "",
    description: "",
    category: "",
    level: "beginner",
    language: "en",
    visibility: "public",
    isFree: true,
    price: "",
    discountPrice: "",
  });

  // Sections state
  const [sections, setSections] = useState([]);
  const [expandedSections, setExpandedSections] = useState({});
  const [originalSectionIds, setOriginalSectionIds] = useState([]); // Track original sections for editing

  // Upload state
  const [uploadProgress, setUploadProgress] = useState({});
  const [uploadStatus, setUploadStatus] = useState("idle"); // idle, creating, success, error
  const [errorMessage, setErrorMessage] = useState("");
  const [validationErrors, setValidationErrors] = useState({});
  const [createdCourse, setCreatedCourse] = useState(null);
  const [lessonsToDelete, setLessonsToDelete] = useState([]);

  const fileInputRefs = useRef({});
  const abortControllerRef = useRef(null);

  // Handle back navigation
  const handleBack = useCallback(() => {
    if (setEditingCourse) {
      setEditingCourse(null);
    }
    if (setActiveTab) {
      setActiveTab("courses");
    }
  }, [setActiveTab, setEditingCourse]);

  // Load editing course data
  useEffect(() => {
    if (editingCourse) {
      setCourseData({
        title: editingCourse.title || "",
        subtitle: editingCourse.subtitle || "",
        description: editingCourse.description || "",
        category: editingCourse.category || "",
        level: editingCourse.level || "beginner",
        language: editingCourse.language || "en",
        visibility: editingCourse.visibility || "private",
        isFree:
          editingCourse.isFree !== undefined && editingCourse.isFree !== null
            ? editingCourse.isFree
            : true,
        price: editingCourse.price != null ? String(editingCourse.price) : "",
        discountPrice:
          editingCourse.discountPrice != null
            ? String(editingCourse.discountPrice)
            : "",
      });
      // Load sections if available
      if (editingCourse.sections) {
        setSections(editingCourse.sections);
        // Track original section IDs to detect deletions
        setOriginalSectionIds(editingCourse.sections.map(s => s.id));
      }
    } else {
      // Reset original section IDs when not editing
      setOriginalSectionIds([]);
    }
  }, [editingCourse]);

  // Validate course form
  const validateCourseForm = useCallback(() => {
    const errors = {};

    if (!courseData.title.trim()) {
      errors.title = "Course title is required";
    } else if (courseData.title.length > MAX_TITLE_LENGTH) {
      errors.title = `Title must be less than ${MAX_TITLE_LENGTH} characters`;
    }

    if (
      courseData.description &&
      courseData.description.length > MAX_DESCRIPTION_LENGTH
    ) {
      errors.description = `Description must be less than ${MAX_DESCRIPTION_LENGTH} characters`;
    }

    // Validate pricing
    if (!courseData.isFree) {
      const priceNum = parseFloat(courseData.price);
      if (!courseData.price || isNaN(priceNum) || priceNum <= 0) {
        errors.price = "A valid price greater than 0 is required for paid courses";
      } else if (priceNum < 1) {
        errors.price = "Minimum price is 1.00";
      }

      if (courseData.discountPrice) {
        const discountNum = parseFloat(courseData.discountPrice);
        if (isNaN(discountNum) || discountNum < 0) {
          errors.discountPrice = "Discount price cannot be negative";
        } else if (discountNum >= priceNum) {
          errors.discountPrice = "Discount price must be less than regular price";
        }
      }
    }

    setValidationErrors(errors);
    return Object.keys(errors).length === 0;
  }, [courseData]);

  // Handle course input changes
  const handleCourseInputChange = useCallback((e) => {
    const { name, value } = e.target;
    setCourseData((prev) => ({ ...prev, [name]: value }));
    setValidationErrors((prev) => ({ ...prev, [name]: undefined }));
  }, []);

  // Handle pricing toggle change
  const handlePricingTypeChange = useCallback((isFree) => {
    setCourseData((prev) => ({
      ...prev,
      isFree,
      ...(isFree ? { price: "", discountPrice: "" } : {}),
    }));
    setValidationErrors((prev) => ({
      ...prev,
      price: undefined,
      discountPrice: undefined,
    }));
  }, []);

  // Add new section
  const addSection = useCallback(() => {
    const newSection = {
      id: `section-${Date.now()}`,
      title: `Section ${sections.length + 1}`,
      description: "",
      order: sections.length,
      contents: [],
    };
    setSections((prev) => [...prev, newSection]);
    setExpandedSections((prev) => ({ ...prev, [newSection.id]: true }));
  }, [sections.length]);

  // Update section
  const updateSection = useCallback((sectionId, updates) => {
    setSections((prev) =>
      prev.map((section) =>
        section.id === sectionId ? { ...section, ...updates } : section
      )
    );
  }, []);

  // Remove section
  const removeSection = useCallback((sectionId) => {
    setSections((prev) => prev.filter((section) => section.id !== sectionId));
    setExpandedSections((prev) => {
      const newState = { ...prev };
      delete newState[sectionId];
      return newState;
    });
  }, []);

  // Toggle section expand/collapse
  const toggleSection = useCallback((sectionId) => {
    setExpandedSections((prev) => ({
      ...prev,
      [sectionId]: !prev[sectionId],
    }));
  }, []);

  // Add content to section
  const addContentToSection = useCallback((sectionId, file, type) => {
    const content = {
      id: `content-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      title: file.name.replace(/\.[^/.]+$/, ""),
      type,
      file,
      size: file.size,
      mimeType: file.type,
      uploadStatus: "pending",
      progress: 0,
    };

    setSections((prev) =>
      prev.map((section) =>
        section.id === sectionId
          ? { ...section, contents: [...section.contents, content] }
          : section
      )
    );
  }, []);

  // Remove content from section
  const removeContentFromSection = useCallback((sectionId, contentId) => {
    setSections((prev) =>
      prev.map((section) =>
        section.id === sectionId
          ? {
            ...section,
            contents: section.contents.filter((c) => c.id !== contentId),
          }
          : section
      )
    );
  }, []);

  // Update content title
  const updateContentTitle = useCallback((sectionId, contentId, title) => {
    setSections((prev) =>
      prev.map((section) =>
        section.id === sectionId
          ? {
            ...section,
            contents: section.contents.map((c) =>
              c.id === contentId ? { ...c, title } : c
            ),
          }
          : section
      )
    );
  }, []);

  const togglePreview = useCallback((sectionId, contentId) => {
    setSections((prev) =>
      prev.map((section) =>
        section.id === sectionId
          ? {
            ...section,
            contents: section.contents.map((c) =>
              c.id === contentId ? { ...c, isPreview: !c.isPreview } : c
            ),
          }
          : section
      )
    );
  }, []);

  // Handle file drop for section
  const handleFileDrop = useCallback(
    (sectionId, e) => {
      e.preventDefault();
      e.stopPropagation();

      const files = Array.from(e.dataTransfer?.files || []);
      files.forEach((file) => {
        if (isValidVideoType(file)) {
          if (file.size <= MAX_VIDEO_SIZE) {
            addContentToSection(sectionId, file, "video");
          } else {
            setErrorMessage(`Video file "${file.name}" exceeds 500MB limit`);
          }
        } else if (isValidDocumentType(file)) {
          if (file.size <= MAX_DOCUMENT_SIZE) {
            addContentToSection(sectionId, file, "document");
          } else {
            setErrorMessage(`Document "${file.name}" exceeds 5MB limit`);
          }
        } else {
          setErrorMessage(`File type not supported: ${file.name}`);
        }
      });
    },
    [addContentToSection]
  );

  // Handle file input change for section
  const handleFileInputChange = useCallback(
    (sectionId, e) => {
      const files = Array.from(e.target.files || []);
      files.forEach((file) => {
        if (isValidVideoType(file)) {
          if (file.size <= MAX_VIDEO_SIZE) {
            addContentToSection(sectionId, file, "video");
          } else {
            setErrorMessage(`Video file "${file.name}" exceeds 500MB limit`);
          }
        } else if (isValidDocumentType(file)) {
          if (file.size <= MAX_DOCUMENT_SIZE) {
            addContentToSection(sectionId, file, "document");
          } else {
            setErrorMessage(`Document "${file.name}" exceeds 5MB limit`);
          }
        } else {
          setErrorMessage(`File type not supported: ${file.name}`);
        }
      });
      // Reset input
      e.target.value = "";
    },
    [addContentToSection]
  );

  // Saved lessons that are gone from the form, also those in removed sections
  const removedLessons = () => {
    const kept = new Set(sections.flatMap((section) => section.contents.map((content) => content.id)));
    return (editingCourse?.sections || [])
      .flatMap((section) => section.contents)
      .filter((content) => !kept.has(content.id));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    setErrorMessage("");

    if (!validateCourseForm()) {
      return;
    }
    const removed = removedLessons();
    if (removed.length > 0) {
      setLessonsToDelete(removed); // cannot be undone, so ask first
    } else {
      saveCourse();
    }
  };

  // Create or update course and upload content
  const saveCourse = async () => {
    setLessonsToDelete([]);

    setUploadStatus("creating");
    abortControllerRef.current = new AbortController();

    try {
      // Step 1: Create or update the course
      const coursePayload = {
        title: courseData.title.trim(),
        ...(courseData.subtitle && { subtitle: courseData.subtitle.trim() }),
        ...(courseData.description && {
          description: courseData.description.trim(),
        }),
        ...(courseData.category && { category: courseData.category }),
        level: courseData.level,
        language: courseData.language,
        visibility: courseData.visibility,
        isFree: courseData.isFree,
        price: courseData.isFree ? null : parseFloat(courseData.price),
        discountPrice:
          courseData.isFree || !courseData.discountPrice
            ? null
            : parseFloat(courseData.discountPrice),
        currency: CURRENCY,
      };

      let course;
      if (editingCourse) {
        // Update existing course
        course = await facultyApi.updateCourse(editingCourse.id, coursePayload);
      } else {
        // Create new course
        course = await facultyApi.createCourse(coursePayload);
      }

      if (!course || !course.id) {
        throw new Error(editingCourse ? "Failed to update course - invalid response" : "Failed to create course - invalid response");
      }

      setCreatedCourse(course);

      // Step 2: Handle sections - different logic for edit vs create
      if (editingCourse) {
        // EDITING MODE: Update/Delete/Create sections as needed
        const currentSectionIds = sections.map(s => s.id);

        // Delete sections that were removed (in original but not in current)
        const sectionsToDelete = originalSectionIds.filter(
          id => !currentSectionIds.includes(id)
        );

        for (const sectionId of sectionsToDelete) {
          try {
            await facultyApi.deleteSection(sectionId);
          } catch (error) {
            console.error(`Failed to delete section: ${sectionId}`, error);
          }
        }

        // Delete lessons removed from sections that stay (the others went with their section)
        const deletedWithSection = new Set(
          editingCourse.sections
            .filter((s) => sectionsToDelete.includes(s.id))
            .flatMap((s) => s.contents.map((c) => c.id))
        );
        for (const lesson of removedLessons()) {
          if (!deletedWithSection.has(lesson.id)) {
            await facultyApi.deleteContent(lesson.id);
          }
        }

        // Process each current section
        for (const section of sections) {
          // Check if this is an existing section (UUID format) or new (section-timestamp format)
          const isExistingSection = originalSectionIds.includes(section.id);

          let targetSectionId;

          if (isExistingSection) {
            // Update existing section
            try {
              await facultyApi.updateSection(section.id, {
                title: section.title,
                description: section.description || undefined,
                order: section.order,
              });
              targetSectionId = section.id;
            } catch (error) {
              console.error(`Failed to update section: ${section.title}`, error);
              continue;
            }
          } else {
            // Create new section
            try {
              const sectionResponse = await facultyApi.addSection(course.id, {
                title: section.title,
                description: section.description || undefined,
                order: section.order,
              });

              if (!sectionResponse || !sectionResponse.id) {
                console.error(`Failed to create section: ${section.title}`);
                continue;
              }
              targetSectionId = sectionResponse.id;
            } catch (error) {
              console.error(`Failed to create section: ${section.title}`, error);
              continue;
            }
          }

          for (const content of section.contents) {
            // Existing lesson: save what changed. New ones have a file to upload.
            if (!content.file) {
              const original = editingCourse.sections
                ?.flatMap((s) => s.contents)
                .find((c) => c.id === content.id);
              if (
                original &&
                (original.title !== content.title || Boolean(original.isPreview) !== Boolean(content.isPreview))
              ) {
                await facultyApi.updateContent(content.id, {
                  title: content.title.trim() || original.title,
                  isPreview: Boolean(content.isPreview),
                });
              }
              continue;
            }

            if (content.type === "video") {
              try {
                const videoFormData = new FormData();
                videoFormData.append("video", content.file);
                videoFormData.append("title", content.title);
                videoFormData.append("category", "lecture");
                videoFormData.append("visibility", "private");

                const videoResponse = await facultyApi.uploadVideo(
                  videoFormData,
                  (progress) => {
                    setUploadProgress((prev) => ({
                      ...prev,
                      [content.id]: progress,
                    }));
                  },
                  abortControllerRef.current?.signal
                );

                const videoId = videoResponse?.data?.id || videoResponse?.id;

                if (!videoId) {
                  throw new Error("Video upload succeeded but no video ID returned");
                }

                await facultyApi.addContent(targetSectionId, {
                  title: content.title,
                  videoId: videoId,
                  isPreview: Boolean(content.isPreview),
                });

                setSections((prev) =>
                  prev.map((s) =>
                    s.id === section.id
                      ? {
                        ...s,
                        contents: s.contents.map((c) =>
                          c.id === content.id
                            ? { ...c, uploadStatus: "success" }
                            : c
                        ),
                      }
                      : s
                  )
                );
              } catch (error) {
                console.error(`Failed to upload video: ${content.title}`, error);
                setSections((prev) =>
                  prev.map((s) =>
                    s.id === section.id
                      ? {
                        ...s,
                        contents: s.contents.map((c) =>
                          c.id === content.id
                            ? { ...c, uploadStatus: "error" }
                            : c
                        ),
                      }
                      : s
                  )
                );
              }
            } else if (content.type === "document") {
              try {
                const formData = new FormData();
                formData.append("file", content.file);
                formData.append("title", content.title);
                formData.append("isPreview", Boolean(content.isPreview));

                await facultyApi.uploadDocument(
                  targetSectionId,
                  formData,
                  (progress) => {
                    setUploadProgress((prev) => ({
                      ...prev,
                      [content.id]: progress,
                    }));
                  },
                  abortControllerRef.current?.signal
                );

                setSections((prev) =>
                  prev.map((s) =>
                    s.id === section.id
                      ? {
                        ...s,
                        contents: s.contents.map((c) =>
                          c.id === content.id
                            ? { ...c, uploadStatus: "success" }
                            : c
                        ),
                      }
                      : s
                  )
                );
              } catch (error) {
                console.error(`Failed to upload document: ${content.title}`, error);
                setSections((prev) =>
                  prev.map((s) =>
                    s.id === section.id
                      ? {
                        ...s,
                        contents: s.contents.map((c) =>
                          c.id === content.id
                            ? { ...c, uploadStatus: "error" }
                            : c
                        ),
                      }
                      : s
                  )
                );
              }
            }
          }
        }
      } else {
        // CREATE MODE: Create all sections and upload content
        for (const section of sections) {
          const sectionResponse = await facultyApi.addSection(course.id, {
            title: section.title,
            description: section.description || undefined,
            order: section.order,
          });

          const createdSection = sectionResponse;

          if (!createdSection || !createdSection.id) {
            console.error(`Failed to create section: ${section.title}`);
            continue;
          }

          for (const content of section.contents) {
            if (content.type === "video") {
              try {
                const videoFormData = new FormData();
                videoFormData.append("video", content.file);
                videoFormData.append("title", content.title);
                videoFormData.append("category", "lecture");
                videoFormData.append("visibility", "private");

                const videoResponse = await facultyApi.uploadVideo(
                  videoFormData,
                  (progress) => {
                    setUploadProgress((prev) => ({
                      ...prev,
                      [content.id]: progress,
                    }));
                  },
                  abortControllerRef.current?.signal
                );

                const videoId = videoResponse?.data?.id || videoResponse?.id;

                if (!videoId) {
                  throw new Error("Video upload succeeded but no video ID returned");
                }

                await facultyApi.addContent(createdSection.id, {
                  title: content.title,
                  videoId: videoId,
                  isPreview: Boolean(content.isPreview),
                });

                setSections((prev) =>
                  prev.map((s) =>
                    s.id === section.id
                      ? {
                        ...s,
                        contents: s.contents.map((c) =>
                          c.id === content.id
                            ? { ...c, uploadStatus: "success" }
                            : c
                        ),
                      }
                      : s
                  )
                );
              } catch (error) {
                console.error(`Failed to upload video: ${content.title}`, error);
                setSections((prev) =>
                  prev.map((s) =>
                    s.id === section.id
                      ? {
                        ...s,
                        contents: s.contents.map((c) =>
                          c.id === content.id
                            ? { ...c, uploadStatus: "error" }
                            : c
                        ),
                      }
                      : s
                  )
                );
              }
            } else if (content.type === "document") {
              try {
                const formData = new FormData();
                formData.append("file", content.file);
                formData.append("title", content.title);
                formData.append("isPreview", Boolean(content.isPreview));

                await facultyApi.uploadDocument(
                  createdSection.id,
                  formData,
                  (progress) => {
                    setUploadProgress((prev) => ({
                      ...prev,
                      [content.id]: progress,
                    }));
                  },
                  abortControllerRef.current?.signal
                );

                setSections((prev) =>
                  prev.map((s) =>
                    s.id === section.id
                      ? {
                        ...s,
                        contents: s.contents.map((c) =>
                          c.id === content.id
                            ? { ...c, uploadStatus: "success" }
                            : c
                        ),
                      }
                      : s
                  )
                );
              } catch (error) {
                console.error(`Failed to upload document: ${content.title}`, error);
                setSections((prev) =>
                  prev.map((s) =>
                    s.id === section.id
                      ? {
                        ...s,
                        contents: s.contents.map((c) =>
                          c.id === content.id
                            ? { ...c, uploadStatus: "error" }
                            : c
                        ),
                      }
                      : s
                  )
                );
              }
            }
          }
        }
      }

      setUploadStatus("success");
    } catch (error) {
      console.error("Course creation error:", error);
      setErrorMessage(error.message || "Failed to create course");
      setUploadStatus("error");
    }
  };

  // Reset form
  const resetForm = useCallback(() => {
    setCourseData({
      title: "",
      subtitle: "",
      description: "",
      category: "",
      level: "beginner",
      language: "en",
      visibility: "private",
      isFree: true,
      price: "",
      discountPrice: "",
    });
    setSections([]);
    setExpandedSections({});
    setUploadProgress({});
    setUploadStatus("idle");
    setErrorMessage("");
    setValidationErrors({});
    setCreatedCourse(null);
    if (setEditingCourse) {
      setEditingCourse(null);
    }
  }, [setEditingCourse]);

  if (uploadStatus === "success") {
    return (
      <div className="card max-w-2xl mx-auto">
        <EmptyState icon={CircleCheckBig} title={editingCourse ? "Your changes are saved" : `${createdCourse?.title} is created`} description={editingCourse ? undefined : "It is a draft until you publish it from the list of courses."} className="py-16">
          <Button onClick={resetForm}>New course</Button>
          <Button variant="primary" onClick={handleBack}>Go to your courses</Button>
        </EmptyState>
      </div>
    );
  }

  const saving = uploadStatus === "creating";
  const finalPrice = courseData.discountPrice && Number(courseData.discountPrice) < Number(courseData.price) ? courseData.discountPrice : courseData.price;
  const saveLabel = editingCourse ? "Save changes" : "Create course";

  return (
    <form onSubmit={handleSubmit} className="max-w-4xl mx-auto space-y-6">
      <PageHeader
        title={editingCourse ? editingCourse.title : "New course"}
        description={editingCourse ? "Change the details, or add and remove lessons." : "Start with the basics. You can add lessons now or later."}
        back={<button type="button" onClick={handleBack} className="inline-flex items-center gap-1.5 mb-3 text-sm text-slate-600 hover:text-slate-900"><ArrowLeft className="w-4 h-4" aria-hidden="true" /> Courses</button>}
      >
        <Button type="submit" variant="primary" loading={saving}>{saveLabel}</Button>
      </PageHeader>

      {errorMessage && <Notice action={<button type="button" onClick={() => setErrorMessage("")} aria-label="Close"><X className="w-4 h-4" /></button>}>{errorMessage}</Notice>}

      <Card title="About the course">
        <div className="space-y-4">
          <Field id="course-title" name="title" label="Title" maxLength={MAX_TITLE_LENGTH} value={courseData.title} onChange={handleCourseInputChange} error={validationErrors.title} />
          <Field id="course-subtitle" name="subtitle" label="Subtitle" optional hint="One sentence, shown on the course card" value={courseData.subtitle} onChange={handleCourseInputChange} />
          <Field id="course-description" label="Description" optional error={validationErrors.description} hint={`${courseData.description.length} of ${MAX_DESCRIPTION_LENGTH} characters`}>
            <textarea id="course-description" name="description" rows={5} value={courseData.description} onChange={handleCourseInputChange} className="input" />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Field id="course-category" label="Subject">
              <CustomSelect id="course-category" name="category" value={courseData.category} onChange={handleCourseInputChange} options={[{ value: "", label: "Choose" }, ...CATEGORIES.map((value) => ({ value, label: formatCategory(value) }))]} />
            </Field>
            <Field id="course-level" label="Level">
              <CustomSelect id="course-level" name="level" value={courseData.level} onChange={handleCourseInputChange} options={LEVELS.map((value) => ({ value, label: formatLevel(value) }))} />
            </Field>
            <Field id="course-visibility" label="Who can find it">
              <CustomSelect
                id="course-visibility"
                name="visibility"
                value={courseData.visibility}
                onChange={handleCourseInputChange}
                options={[
                  { value: "public", label: "Everyone" },
                  { value: "unlisted", label: "With the link" },
                  { value: "private", label: "Only its students" },
                ]}
              />
            </Field>
          </div>
        </div>
      </Card>

      <Card title="Price">
        <div role="radiogroup" aria-label="Price" className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {[
            { isFree: true, title: "Free", text: "Everyone who finds the course can join." },
            { isFree: false, title: "Paid", text: "Students pay once through Razorpay, then the course opens." },
          ].map((option) => (
            <button
              key={option.title}
              type="button"
              role="radio"
              aria-checked={courseData.isFree === option.isFree}
              onClick={() => handlePricingTypeChange(option.isFree)}
              className={`flex items-start gap-3 p-4 rounded-xl border text-left transition-colors ${courseData.isFree === option.isFree ? "border-brand-500 bg-brand-50" : "border-line hover:border-slate-300"}`}
            >
              <span className={`grid place-items-center w-4.5 h-4.5 mt-0.5 rounded-full border-2 shrink-0 ${courseData.isFree === option.isFree ? "border-brand-600" : "border-slate-300"}`}>{courseData.isFree === option.isFree && <span className="w-2 h-2 rounded-full bg-brand-600" />}</span>
              <span>
                <span className="block text-sm font-semibold text-slate-900">{option.title}</span>
                <span className="block mt-0.5 text-[0.8125rem] text-slate-600">{option.text}</span>
              </span>
            </button>
          ))}
        </div>
        {!courseData.isFree && (
          <div className="mt-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-lg">
              <Field id="course-price" name="price" type="number" min="1" step="0.01" label="Price in rupees" value={courseData.price} onChange={handleCourseInputChange} error={validationErrors.price} />
              <Field id="course-discount" name="discountPrice" type="number" min="0" step="0.01" label="Reduced price" optional value={courseData.discountPrice} onChange={handleCourseInputChange} error={validationErrors.discountPrice} />
            </div>
            {finalPrice && !validationErrors.price && <p className="mt-3 text-sm text-slate-600">Students pay <span className="font-semibold text-slate-900">{formatMoney(Math.round(Number(finalPrice) * 100))}</span>.</p>}
          </div>
        )}
      </Card>

      <Card title="Lessons" description="Videos up to 500 MB, documents up to 5 MB (PDF, Word, PowerPoint, Excel, text)." action={<Button size="sm" icon={Plus} onClick={addSection}>Add a section</Button>}>
        {sections.length === 0 && <EmptyState icon={FileText} title="No sections yet" description="A section groups lessons, for example by week." className="py-8"><Button icon={Plus} onClick={addSection}>Add a section</Button></EmptyState>}
        <ul className="space-y-3">
          {sections.map((section) => {
            const open = Boolean(expandedSections[section.id]);
            return (
              <li key={section.id} className="rounded-xl border border-line overflow-hidden">
                <div className="flex items-center gap-2 p-2.5 bg-sunken">
                  <button type="button" onClick={() => toggleSection(section.id)} aria-expanded={open} aria-label={`${open ? "Close" : "Open"} ${section.title || "the section"}`} className="btn btn-ghost btn-icon"><ChevronDown className={`transition-transform ${open ? "" : "-rotate-90"}`} /></button>
                  <input type="text" aria-label="Title of the section" value={section.title} onChange={(event) => updateSection(section.id, { title: event.target.value })} placeholder="Title of the section" className="input flex-1 min-w-0 font-medium" />
                  <span className="hidden sm:block px-2 text-[0.8125rem] text-slate-500 whitespace-nowrap">{section.contents.length} {section.contents.length === 1 ? "lesson" : "lessons"}</span>
                  <IconButton label={`Remove ${section.title || "the section"}`} icon={Trash2} onClick={() => removeSection(section.id)} />
                </div>
                {open && (
                  <div className="p-4 border-t border-line">
                    <textarea aria-label="Description of the section" value={section.description} onChange={(event) => updateSection(section.id, { description: event.target.value })} placeholder="Description of the section (optional)" rows={2} className="input" />
                    {section.contents.length > 0 && (
                      <ul className="mt-4 divide-y divide-line border-y border-line">
                        {section.contents.map((content) => (
                          <li key={content.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5">
                            {content.mimeType?.startsWith("video/") ? <CirclePlay className="w-4.5 h-4.5 text-slate-500 shrink-0" aria-label="Video" /> : <FileText className="w-4.5 h-4.5 text-slate-500 shrink-0" aria-label="Document" />}
                            <input type="text" aria-label="Title of the lesson" value={content.title} onChange={(event) => updateContentTitle(section.id, content.id, event.target.value)} className="input flex-1 min-w-48" />
                            {content.size > 0 && <span className="text-[0.8125rem] text-slate-500 tnum">{formatFileSize(content.size)}</span>}
                            <label className="flex items-center gap-2 text-[0.8125rem] text-slate-700 whitespace-nowrap cursor-pointer" title="Anyone with an account can open this lesson before joining">
                              <input type="checkbox" checked={Boolean(content.isPreview)} onChange={() => togglePreview(section.id, content.id)} className="size-4" /> Free preview
                            </label>
                            {uploadProgress[content.id] !== undefined && content.uploadStatus !== "success" && <Progress value={uploadProgress[content.id]} label={`Upload of ${content.title}`} className="w-20" />}
                            {content.uploadStatus === "success" && <CircleCheckBig className="w-4.5 h-4.5 text-emerald-600" aria-label="Uploaded" />}
                            {content.uploadStatus === "error" && <CircleAlert className="w-4.5 h-4.5 text-red-600" aria-label="Upload failed" />}
                            <IconButton label={`Remove ${content.title}`} icon={X} onClick={() => removeContentFromSection(section.id, content.id)} />
                          </li>
                        ))}
                      </ul>
                    )}
                    <label onDragOver={(event) => event.preventDefault()} onDrop={(event) => handleFileDrop(section.id, event)} className="flex flex-col items-center mt-4 px-6 py-7 rounded-xl border-2 border-dashed border-slate-300 hover:border-slate-400 focus-within:border-brand-500 text-center text-sm cursor-pointer transition-colors">
                      <Upload className="w-5 h-5 mb-2 text-slate-500" aria-hidden="true" />
                      <span>Drop videos and documents here, or <span className="link">choose files</span></span>
                      <input
                        type="file"
                        multiple
                        accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.mp4,.webm,.ogg,.mov"
                        onChange={(event) => handleFileInputChange(section.id, event)}
                        className="sr-only"
                        ref={(element) => {
                          fileInputRefs.current[section.id] = element;
                        }}
                      />
                    </label>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </Card>

      <div className="flex justify-end gap-2">
        <Button onClick={handleBack} disabled={saving}>Cancel</Button>
        <Button type="submit" variant="primary" loading={saving}>{saveLabel}</Button>
      </div>

      <ConfirmationModal
        isOpen={lessonsToDelete.length > 0}
        onClose={() => setLessonsToDelete([])}
        onConfirm={saveCourse}
        title={lessonsToDelete.length === 1 ? "Delete this lesson?" : `Delete ${lessonsToDelete.length} lessons?`}
        message={`${lessonsToDelete.map((lesson) => lesson.title).join(", ")}. Students lose access and their progress in ${
          lessonsToDelete.length === 1 ? "it" : "them"
        }, and uploaded documents are deleted. This cannot be undone.`}
        confirmText="Delete and save"
        isDanger
      />
    </form>
  );
};

export default CourseCreate;
