import uuid
from sqlalchemy import (
    Column, Integer, String, Boolean, DateTime, ForeignKey, 
    Numeric, Text, Date, Index, UniqueConstraint, CheckConstraint, func, text
)
from sqlalchemy.dialects.postgresql import UUID, JSONB, ENUM as pgEnum
from sqlalchemy.orm import relationship as orm_relationship
from app.database import Base
from app.models.enums import (
    UserRole, UserStatus, SubscriptionType, SubscriptionStatus,
    CourseCategory, CourseLevel, CourseStatus, CourseVisibility,
    ContentType, DocumentType, EnrollmentStatus, VideoStatus,
    VideoVisibility, VideoCategory, DocumentVisibility,
    NotificationType, NotificationReferenceType, QuizStatus
)

enum_val = lambda x: [item.value for item in x]

class User(Base):
    __tablename__ = 'users'
    __table_args__ = {'extend_existing': True}

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    email = Column(String, unique=True, nullable=False, index=True)
    password = Column(String, nullable=False)
    role = Column(pgEnum('admin', 'faculty', 'student', 'parent', name='users_role_enum', create_type=False), nullable=False)
    firstName = Column(String, nullable=False)
    lastName = Column(String, nullable=False)
    phoneNumber = Column(String, nullable=True)
    dateOfBirth = Column(Date, nullable=True)
    gender = Column(String, nullable=True)
    profilePicture = Column(String, nullable=True)
    address = Column(String, nullable=True)
    city = Column(String, nullable=True)
    state = Column(String, nullable=True)
    country = Column(String, nullable=True)
    postalCode = Column(String, nullable=True)
    isActive = Column(Boolean, default=True)
    isEmailVerified = Column(Boolean, default=False)
    isPhoneVerified = Column(Boolean, default=False)
    status = Column(pgEnum('active', 'inactive', 'suspended', 'pending', name='users_status_enum', create_type=False), default=UserStatus.ACTIVE)
    subscriptionType = Column(pgEnum('free', 'premium', 'enterprise', name='users_subscriptiontype_enum', create_type=False), default=SubscriptionType.FREE)
    subscriptionStatus = Column(pgEnum('active', 'expired', 'trial', 'cancelled', name='users_subscriptionstatus_enum', create_type=False), default=SubscriptionStatus.TRIAL)
    subscriptionStartDate = Column(DateTime, nullable=True)
    subscriptionEndDate = Column(DateTime, nullable=True)
    lastLogin = Column(DateTime, nullable=True)
    refreshToken = Column(String, nullable=True)
    passwordResetToken = Column(String, nullable=True)
    passwordResetExpires = Column(DateTime, nullable=True)
    emailVerificationToken = Column(String, nullable=True)
    emailVerificationExpires = Column(DateTime, nullable=True)
    passwordChangedAt = Column(DateTime, nullable=True)
    preferredLanguage = Column(String, nullable=True)
    timezone = Column(String, nullable=True)
    bio = Column(Text, nullable=True)
    llmDailyLimit = Column(Integer, nullable=True, default=None)    # None = unlimited
    llmMonthlyLimit = Column(Integer, nullable=True, default=None)  # None = unlimited
    createdAt = Column(DateTime, server_default=func.now())
    updatedAt = Column(DateTime, server_default=func.now(), onupdate=func.now())

    student = orm_relationship("Student", back_populates="user", uselist=False, cascade="all, delete-orphan")
    teacher = orm_relationship("Teacher", back_populates="user", uselist=False, cascade="all, delete-orphan")
    parent = orm_relationship("Parent", back_populates="user", uselist=False, cascade="all, delete-orphan")
    admin = orm_relationship("Admin", back_populates="user", uselist=False, cascade="all, delete-orphan")


class Student(Base):
    __tablename__ = 'students'
    __table_args__ = {'extend_existing': True}

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    userId = Column(UUID(as_uuid=True), ForeignKey('users.id', ondelete='CASCADE'), unique=True, nullable=False)
    enrollmentNumber = Column(String, unique=True, nullable=True)
    grade = Column(String, nullable=True)
    section = Column(String, nullable=True)
    rollNumber = Column(String, nullable=True)
    parentId = Column(UUID(as_uuid=True), ForeignKey('parents.id', ondelete='SET NULL'), nullable=True)
    enrollmentDate = Column(Date, nullable=True)
    createdAt = Column(DateTime, server_default=func.now())
    updatedAt = Column(DateTime, server_default=func.now(), onupdate=func.now())

    user = orm_relationship("User", back_populates="student")
    parent = orm_relationship("Parent", back_populates="children")


class Teacher(Base):
    __tablename__ = 'teachers'
    __table_args__ = {'extend_existing': True}

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    userId = Column(UUID(as_uuid=True), ForeignKey('users.id', ondelete='CASCADE'), unique=True, nullable=False)
    employeeId = Column(String, unique=True, nullable=True)
    department = Column(String, nullable=True)
    specialization = Column(String, nullable=True)
    qualification = Column(String, nullable=True)
    experience = Column(Numeric(10, 2), nullable=True)
    joiningDate = Column(Date, nullable=True)
    createdAt = Column(DateTime, server_default=func.now())
    updatedAt = Column(DateTime, server_default=func.now(), onupdate=func.now())

    user = orm_relationship("User", back_populates="teacher")


class Parent(Base):
    __tablename__ = 'parents'
    __table_args__ = {'extend_existing': True}

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    userId = Column(UUID(as_uuid=True), ForeignKey('users.id', ondelete='CASCADE'), unique=True, nullable=False)
    occupation = Column(String, nullable=True)
    relationship = Column(String, nullable=True)
    createdAt = Column(DateTime, server_default=func.now())
    updatedAt = Column(DateTime, server_default=func.now(), onupdate=func.now())

    user = orm_relationship("User", back_populates="parent")
    children = orm_relationship("Student", back_populates="parent")


class Admin(Base):
    __tablename__ = 'admins'
    __table_args__ = {'extend_existing': True}

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    userId = Column(UUID(as_uuid=True), ForeignKey('users.id', ondelete='CASCADE'), unique=True, nullable=False)
    adminLevel = Column(String, nullable=True)
    permissions = Column(JSONB, nullable=True)
    department = Column(String, nullable=True)
    createdAt = Column(DateTime, server_default=func.now())
    updatedAt = Column(DateTime, server_default=func.now(), onupdate=func.now())

    user = orm_relationship("User", back_populates="admin")


class Video(Base):
    __tablename__ = 'videos'

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    title = Column(String(200), nullable=False)
    description = Column(Text, nullable=True)
    category = Column(pgEnum('lecture', 'tutorial', 'lab', 'seminar', 'workshop', 'other', name='videos_category_enum', create_type=False), default=VideoCategory.OTHER)
    visibility = Column(pgEnum('private', 'public', 'unlisted', name='videos_visibility_enum', create_type=False), default=VideoVisibility.PRIVATE)
    status = Column(pgEnum('processing', 'ready', 'failed', 'deleted', name='videos_status_enum', create_type=False), default=VideoStatus.PROCESSING)
    originalFilename = Column(String, nullable=False)
    storedFilename = Column(String, nullable=False)
    mimeType = Column(String, nullable=False)
    fileSize = Column(Numeric(20, 0), nullable=False)
    duration = Column(Numeric, nullable=True)
    thumbnailPath = Column(String, nullable=True)
    storagePath = Column(String, nullable=True)
    imagekitFileId = Column(String, nullable=True)
    cdnUrl = Column(String, nullable=True)
    viewCount = Column(Integer, default=0)
    uploaderId = Column(UUID(as_uuid=True), ForeignKey('users.id', ondelete='CASCADE'), nullable=False, index=True)
    metadata_json = Column("metadata", JSONB, nullable=True)
    createdAt = Column(DateTime, server_default=func.now())
    updatedAt = Column(DateTime, server_default=func.now(), onupdate=func.now())

    uploader = orm_relationship("User")

    __table_args__ = (
        Index('ix_videos_uploaderId_status', 'uploaderId', 'status'),
        Index('ix_videos_visibility_status', 'visibility', 'status'),
        {'extend_existing': True}
    )


class Document(Base):
    __tablename__ = 'documents'
    __table_args__ = {'extend_existing': True}

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    title = Column(String(200), nullable=False)
    description = Column(Text, nullable=True)
    originalFilename = Column(String, nullable=False)
    storedFilename = Column(String, nullable=False)
    storagePath = Column(String, nullable=False)
    mimeType = Column(String, nullable=False)
    fileSize = Column(Numeric(20, 0), nullable=False)
    documentType = Column(pgEnum('pdf', 'word', 'powerpoint', 'excel', 'other', name='documents_documenttype_enum', create_type=False), default=DocumentType.OTHER)
    visibility = Column(pgEnum('private', 'public', 'unlisted', name='documents_visibility_enum', create_type=False), default=DocumentVisibility.PRIVATE)
    imagekitFileId = Column(String, nullable=True)
    cdnUrl = Column(String, nullable=True)
    pageCount = Column(Integer, nullable=True)
    isDownloadable = Column(Boolean, default=True)
    uploaderId = Column(UUID(as_uuid=True), ForeignKey('users.id', ondelete='CASCADE'), nullable=False, index=True)
    metadata_json = Column("metadata", JSONB, nullable=True)
    createdAt = Column(DateTime, server_default=func.now())
    updatedAt = Column(DateTime, server_default=func.now(), onupdate=func.now())

    uploader = orm_relationship("User")


class Course(Base):
    __tablename__ = 'courses'

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    title = Column(String(200), nullable=False)
    subtitle = Column(String(300), nullable=True)
    description = Column(Text, nullable=True)
    slug = Column(String(250), unique=True, nullable=False)
    thumbnailUrl = Column(String, nullable=True)
    promoVideoUrl = Column(String, nullable=True)
    category = Column(pgEnum('programming', 'web_development', 'mobile_development', 'data_science', 'machine_learning', 'design', 'business', 'marketing', 'photography', 'music', 'language', 'academics', 'other', name='courses_category_enum', create_type=False), default=CourseCategory.OTHER)
    subcategory = Column(String(100), nullable=True)
    tags = Column(Text, nullable=True)
    language = Column(String(10), default='en')
    level = Column(pgEnum('beginner', 'intermediate', 'advanced', 'all_levels', name='courses_level_enum', create_type=False), default=CourseLevel.ALL_LEVELS)
    prerequisites = Column(Text, nullable=True)
    learningObjectives = Column(Text, nullable=True)
    targetAudience = Column(Text, nullable=True)
    status = Column(pgEnum('draft', 'pending_review', 'published', 'archived', name='courses_status_enum', create_type=False), default=CourseStatus.DRAFT)
    visibility = Column(pgEnum('private', 'public', 'unlisted', name='courses_visibility_enum', create_type=False), default=CourseVisibility.PRIVATE)
    isFree = Column(Boolean, default=True)
    price = Column(Numeric(10, 2), nullable=True)
    discountPrice = Column(Numeric(10, 2), nullable=True)
    currency = Column(String(3), default='INR')
    estimatedDuration = Column(Integer, nullable=True)
    totalVideos = Column(Integer, default=0)
    totalDocuments = Column(Integer, default=0)
    enrollmentCount = Column(Integer, default=0)
    averageRating = Column(Numeric(3, 2), default=0.0)
    ratingCount = Column(Integer, default=0)
    publishedAt = Column(DateTime, nullable=True)
    instructorId = Column(UUID(as_uuid=True), ForeignKey('users.id', ondelete='CASCADE'), nullable=False, index=True)
    createdAt = Column(DateTime, server_default=func.now())
    updatedAt = Column(DateTime, server_default=func.now(), onupdate=func.now())

    instructor = orm_relationship("User")
    sections = orm_relationship("CourseSection", back_populates="course", cascade="all, delete-orphan", order_by="CourseSection.order")

    __table_args__ = (
        Index('ix_courses_instructorId_status', 'instructorId', 'status'),
        Index('ix_courses_status_visibility', 'status', 'visibility'),
        {'extend_existing': True}
    )


class CourseSection(Base):
    __tablename__ = 'course_sections'

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    title = Column(String(200), nullable=False)
    description = Column(Text, nullable=True)
    order = Column(Integer, nullable=False)
    isPreview = Column(Boolean, default=False)
    courseId = Column(UUID(as_uuid=True), ForeignKey('courses.id', ondelete='CASCADE'), nullable=False, index=True)
    createdAt = Column(DateTime, server_default=func.now())
    updatedAt = Column(DateTime, server_default=func.now(), onupdate=func.now())

    course = orm_relationship("Course", back_populates="sections")
    contents = orm_relationship("CourseContent", back_populates="section", cascade="all, delete-orphan", order_by="CourseContent.order")

    __table_args__ = (
        Index('ix_course_sections_courseId_order', 'courseId', 'order'),
        {'extend_existing': True}
    )


class Quiz(Base):
    __tablename__ = 'quizzes'

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    courseId = Column(UUID(as_uuid=True), ForeignKey('courses.id', ondelete='CASCADE'), nullable=False, index=True)
    title = Column(String(200), nullable=False)
    description = Column(Text, nullable=True)
    status = Column(String(20), default=QuizStatus.DRAFT.value, nullable=False, index=True)
    timeLimitMinutes = Column(Integer, nullable=True)
    totalQuestions = Column(Integer, default=0)
    passingScore = Column(Integer, nullable=True)
    maxAttempts = Column(Integer, nullable=True, default=1, server_default='1')  # None = unlimited
    shuffleQuestions = Column(Boolean, nullable=False, default=False, server_default='false')
    createdBy = Column(UUID(as_uuid=True), ForeignKey('users.id', ondelete='SET NULL'), nullable=True)
    publishedAt = Column(DateTime, nullable=True)
    createdAt = Column(DateTime, server_default=func.now())
    updatedAt = Column(DateTime, server_default=func.now(), onupdate=func.now())

    course = orm_relationship("Course")
    creator = orm_relationship("User")
    questions = orm_relationship("QuizQuestion", back_populates="quiz", cascade="all, delete-orphan", order_by="QuizQuestion.order")
    submissions = orm_relationship("QuizSubmission", back_populates="quiz", cascade="all, delete-orphan")

    __table_args__ = (
        Index('ix_quizzes_courseId_status', 'courseId', 'status'),
        {'extend_existing': True}
    )


class QuizQuestion(Base):
    __tablename__ = 'quiz_questions'

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    quizId = Column(UUID(as_uuid=True), ForeignKey('quizzes.id', ondelete='CASCADE'), nullable=False, index=True)
    questionText = Column(Text, nullable=False)
    options = Column(JSONB, nullable=False)
    correctAnswer = Column(String, nullable=False)
    explanation = Column(Text, nullable=True)
    order = Column(Integer, nullable=False, default=0)
    points = Column(Integer, default=1)
    createdAt = Column(DateTime, server_default=func.now())
    updatedAt = Column(DateTime, server_default=func.now(), onupdate=func.now())

    quiz = orm_relationship("Quiz", back_populates="questions")

    __table_args__ = (
        Index('ix_quiz_questions_quizId_order', 'quizId', 'order'),
        {'extend_existing': True}
    )


class QuizSubmission(Base):
    __tablename__ = 'quiz_submissions'

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    quizId = Column(UUID(as_uuid=True), ForeignKey('quizzes.id', ondelete='CASCADE'), nullable=False, index=True)
    studentId = Column(UUID(as_uuid=True), ForeignKey('users.id', ondelete='CASCADE'), nullable=False, index=True)
    score = Column(Numeric(5, 2), nullable=False)
    totalCorrect = Column(Integer, nullable=False)
    totalQuestions = Column(Integer, nullable=False)
    answers = Column(JSONB, nullable=False)
    attemptNumber = Column(Integer, nullable=False, default=1, server_default='1')
    startedAt = Column(DateTime, nullable=True)
    submittedAt = Column(DateTime, server_default=func.now())

    quiz = orm_relationship("Quiz", back_populates="submissions")
    student = orm_relationship("User")

    __table_args__ = (
        UniqueConstraint('quizId', 'studentId', 'attemptNumber', name='uq_quiz_submissions_attempt'),
        Index('ix_quiz_submissions_quizId_studentId', 'quizId', 'studentId'),
        {'extend_existing': True}
    )


class QuizAttempt(Base):
    """A started quiz. Closed by a QuizSubmission with the same number."""
    __tablename__ = 'quiz_attempts'

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    quizId = Column(UUID(as_uuid=True), ForeignKey('quizzes.id', ondelete='CASCADE'), nullable=False)
    studentId = Column(UUID(as_uuid=True), ForeignKey('users.id', ondelete='CASCADE'), nullable=False, index=True)
    number = Column(Integer, nullable=False)
    questionIds = Column(JSONB, nullable=False)  # the order this student sees
    answers = Column(JSONB, nullable=False, default=dict, server_default='{}')  # saved while working
    startedAt = Column(DateTime, nullable=False)
    expiresAt = Column(DateTime, nullable=True)
    submittedAt = Column(DateTime, nullable=True)

    __table_args__ = (
        UniqueConstraint('quizId', 'studentId', 'number', name='uq_quiz_attempts_number'),
    )


class CourseContent(Base):
    __tablename__ = 'course_contents'

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    title = Column(String(200), nullable=False)
    description = Column(Text, nullable=True)
    contentType = Column(pgEnum('video', 'document', 'text', 'quiz', 'assignment', name='course_contents_contenttype_enum', create_type=False), default=ContentType.VIDEO)
    order = Column(Integer, nullable=False)
    isPreview = Column(Boolean, default=False)
    isRequired = Column(Boolean, default=False)
    estimatedMinutes = Column(Integer, nullable=True)
    videoId = Column(UUID(as_uuid=True), ForeignKey('videos.id', ondelete='SET NULL'), nullable=True)
    documentId = Column(UUID(as_uuid=True), ForeignKey('documents.id', ondelete='SET NULL'), nullable=True)
    quizId = Column(UUID(as_uuid=True), ForeignKey('quizzes.id', ondelete='SET NULL'), nullable=True)
    textContent = Column(Text, nullable=True)
    sectionId = Column(UUID(as_uuid=True), ForeignKey('course_sections.id', ondelete='CASCADE'), nullable=False, index=True)
    courseId = Column(UUID(as_uuid=True), ForeignKey('courses.id', ondelete='CASCADE'), nullable=False, index=True)
    createdAt = Column(DateTime, server_default=func.now())
    updatedAt = Column(DateTime, server_default=func.now(), onupdate=func.now())

    section = orm_relationship("CourseSection", back_populates="contents")
    video = orm_relationship("Video")
    document = orm_relationship("Document")
    quiz = orm_relationship("Quiz")
    course = orm_relationship("Course")

    __table_args__ = (
        Index('ix_course_contents_sectionId_order', 'sectionId', 'order'),
        Index('ix_course_contents_quizId', 'quizId'),
        {'extend_existing': True}
    )


class CourseEnrollment(Base):
    __tablename__ = 'course_enrollments'

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    courseId = Column(UUID(as_uuid=True), ForeignKey('courses.id', ondelete='CASCADE'), nullable=False, index=True)
    studentId = Column(UUID(as_uuid=True), ForeignKey('users.id', ondelete='CASCADE'), nullable=False, index=True)
    status = Column(pgEnum('active', 'completed', 'dropped', 'expired', name='course_enrollments_status_enum', create_type=False), default=EnrollmentStatus.ACTIVE)
    progress = Column(Numeric(5, 2), default=0.0)
    lastAccessedAt = Column(DateTime, nullable=True)
    completedAt = Column(DateTime, nullable=True)
    certificateId = Column(String, nullable=True)
    enrolledAt = Column(DateTime, server_default=func.now())
    updatedAt = Column(DateTime, server_default=func.now(), onupdate=func.now())

    course = orm_relationship("Course")
    student = orm_relationship("User")

    __table_args__ = (
        UniqueConstraint('courseId', 'studentId', name='uq_course_enrollment_course_student'),
        Index('ix_course_enrollments_courseId_status', 'courseId', 'status'),
        Index('ix_course_enrollments_studentId_status', 'studentId', 'status'),
        {'extend_existing': True}
    )


class ContentProgress(Base):
    """How far one student got in one lesson. Quizzes are tracked by QuizSubmission instead."""
    __tablename__ = 'content_progress'

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    studentId = Column(UUID(as_uuid=True), ForeignKey('users.id', ondelete='CASCADE'), nullable=False)
    courseId = Column(UUID(as_uuid=True), ForeignKey('courses.id', ondelete='CASCADE'), nullable=False)
    contentId = Column(UUID(as_uuid=True), ForeignKey('course_contents.id', ondelete='CASCADE'), nullable=False)
    positionSeconds = Column(Integer, nullable=False, default=0, server_default='0')
    learnedSeconds = Column(Integer, nullable=False, default=0, server_default='0')
    lastViewedAt = Column(DateTime, nullable=True)
    completedAt = Column(DateTime, nullable=True)
    createdAt = Column(DateTime, server_default=func.now())

    __table_args__ = (
        UniqueConstraint('studentId', 'contentId', name='uq_content_progress_student_content'),
        Index('ix_content_progress_studentId_courseId', 'studentId', 'courseId'),
        Index('ix_content_progress_contentId', 'contentId'),
    )


class LearningActivity(Base):
    """Learning time per student, course and day. Feeds the activity chart, streak and faculty stats."""
    __tablename__ = 'learning_activity'

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    studentId = Column(UUID(as_uuid=True), ForeignKey('users.id', ondelete='CASCADE'), nullable=False)
    courseId = Column(UUID(as_uuid=True), ForeignKey('courses.id', ondelete='CASCADE'), nullable=False)
    day = Column(Date, nullable=False)
    seconds = Column(Integer, nullable=False, default=0, server_default='0')
    itemsCompleted = Column(Integer, nullable=False, default=0, server_default='0')

    __table_args__ = (
        UniqueConstraint('studentId', 'courseId', 'day', name='uq_learning_activity_student_course_day'),
        Index('ix_learning_activity_courseId_day', 'courseId', 'day'),
    )


class Certificate(Base):
    """Names are copied, so a certificate still reads as issued after a rename or a deleted course."""
    __tablename__ = 'certificates'

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    code = Column(String(20), unique=True, nullable=False)
    studentId = Column(UUID(as_uuid=True), ForeignKey('users.id', ondelete='CASCADE'), nullable=False)
    courseId = Column(UUID(as_uuid=True), ForeignKey('courses.id', ondelete='SET NULL'), nullable=True)
    studentName = Column(String, nullable=False)
    courseTitle = Column(String, nullable=False)
    instructorName = Column(String, nullable=False)
    issuedAt = Column(DateTime, nullable=False)
    revokedAt = Column(DateTime, nullable=True)

    __table_args__ = (
        UniqueConstraint('studentId', 'courseId', name='uq_certificates_student_course'),
    )


class CourseReview(Base):
    __tablename__ = 'course_reviews'

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    courseId = Column(UUID(as_uuid=True), ForeignKey('courses.id', ondelete='CASCADE'), nullable=False)
    studentId = Column(UUID(as_uuid=True), ForeignKey('users.id', ondelete='CASCADE'), nullable=False)
    rating = Column(Integer, nullable=False)
    comment = Column(Text, nullable=True)
    createdAt = Column(DateTime, nullable=False)
    updatedAt = Column(DateTime, nullable=False)

    student = orm_relationship("User")

    __table_args__ = (
        UniqueConstraint('courseId', 'studentId', name='uq_course_reviews_course_student'),
        CheckConstraint('rating BETWEEN 1 AND 5', name='ck_course_reviews_rating'),
        Index('ix_course_reviews_courseId_updatedAt', 'courseId', 'updatedAt'),
    )


class Assignment(Base):
    """Homework for a course. Students see it once publishedAt is set."""
    __tablename__ = 'assignments'

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    courseId = Column(UUID(as_uuid=True), ForeignKey('courses.id', ondelete='CASCADE'), nullable=False)
    title = Column(String(200), nullable=False)
    instructions = Column(Text, nullable=True)
    dueAt = Column(DateTime, nullable=True)
    allowLate = Column(Boolean, nullable=False, default=True, server_default='true')
    maxPoints = Column(Integer, nullable=False, default=100, server_default='100')
    publishedAt = Column(DateTime, nullable=True)
    createdAt = Column(DateTime, nullable=False)

    __table_args__ = (Index('ix_assignments_courseId', 'courseId'),)


class AssignmentSubmission(Base):
    """One per student, replaced when they hand in again. 'returned' means the teacher asked for changes."""
    __tablename__ = 'assignment_submissions'

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    assignmentId = Column(UUID(as_uuid=True), ForeignKey('assignments.id', ondelete='CASCADE'), nullable=False)
    studentId = Column(UUID(as_uuid=True), ForeignKey('users.id', ondelete='CASCADE'), nullable=False)
    text = Column(Text, nullable=True)
    status = Column(String(20), nullable=False)
    submittedAt = Column(DateTime, nullable=False)
    isLate = Column(Boolean, nullable=False)
    points = Column(Numeric(6, 2), nullable=True)
    feedback = Column(Text, nullable=True)
    reviewedAt = Column(DateTime, nullable=True)

    student = orm_relationship("User")

    __table_args__ = (
        UniqueConstraint('assignmentId', 'studentId', name='uq_assignment_submissions_student'),
        CheckConstraint("status IN ('submitted', 'returned', 'graded')", name='ck_assignment_submissions_status'),
        Index('ix_assignment_submissions_studentId', 'studentId'),
    )


class AssignmentFile(Base):
    """A file the teacher attached, or, with a submissionId, one a student handed in."""
    __tablename__ = 'assignment_files'

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    assignmentId = Column(UUID(as_uuid=True), ForeignKey('assignments.id', ondelete='CASCADE'), nullable=False)
    submissionId = Column(UUID(as_uuid=True), ForeignKey('assignment_submissions.id', ondelete='CASCADE'), nullable=True)
    name = Column(String(255), nullable=False)
    path = Column(String, nullable=False)
    size = Column(Integer, nullable=False)
    createdAt = Column(DateTime, nullable=False)

    __table_args__ = (
        Index('ix_assignment_files_assignmentId', 'assignmentId'),
        Index('ix_assignment_files_submissionId', 'submissionId'),
    )


class LessonPost(Base):
    """A question under a lesson, or, with a parentId, a reply to one."""
    __tablename__ = 'lesson_posts'

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    courseId = Column(UUID(as_uuid=True), ForeignKey('courses.id', ondelete='CASCADE'), nullable=False)
    contentId = Column(UUID(as_uuid=True), ForeignKey('course_contents.id', ondelete='CASCADE'), nullable=False)
    authorId = Column(UUID(as_uuid=True), ForeignKey('users.id', ondelete='CASCADE'), nullable=False)
    parentId = Column(UUID(as_uuid=True), ForeignKey('lesson_posts.id', ondelete='CASCADE'), nullable=True)
    body = Column(Text, nullable=True)  # empty once deletedAt is set
    createdAt = Column(DateTime, nullable=False)
    editedAt = Column(DateTime, nullable=True)
    deletedAt = Column(DateTime, nullable=True)

    author = orm_relationship("User")

    __table_args__ = (
        Index('ix_lesson_posts_contentId_createdAt', 'contentId', 'createdAt'),
        Index('ix_lesson_posts_courseId_createdAt', 'courseId', 'createdAt'),
        Index('ix_lesson_posts_parentId', 'parentId'),
    )


class BackgroundJob(Base):
    """Work for the background worker (app/jobs). At most one job per kind and key is waiting or running."""
    __tablename__ = 'background_jobs'

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    kind = Column(String(40), nullable=False)
    key = Column(String(80), nullable=False)  # what the job is about, such as a lesson id
    payload = Column(JSONB, nullable=False, default=dict, server_default='{}')  # also keeps finished steps
    status = Column(String(10), nullable=False)
    progress = Column(Integer, nullable=False, default=0, server_default='0')
    attempts = Column(Integer, nullable=False, default=0, server_default='0')
    message = Column(Text, nullable=True)  # why it waits or failed, in words for the teacher
    userId = Column(UUID(as_uuid=True), ForeignKey('users.id', ondelete='SET NULL'), nullable=True)
    runAt = Column(DateTime, nullable=False)
    claimedBy = Column(UUID(as_uuid=True), nullable=True)
    heartbeatAt = Column(DateTime, nullable=True)
    createdAt = Column(DateTime, nullable=False)
    finishedAt = Column(DateTime, nullable=True)

    __table_args__ = (
        CheckConstraint("status IN ('queued', 'running', 'done', 'failed')", name='ck_background_jobs_status'),
        Index('uq_background_jobs_active', 'kind', 'key', unique=True,
              postgresql_where=text("status IN ('queued', 'running')")),
        Index('ix_background_jobs_runAt', 'runAt', postgresql_where=text("status IN ('queued', 'running')")),
        Index('ix_background_jobs_key', 'key', 'kind', 'createdAt'),
    )


class VideoTranscript(Base):
    """Filled part by part; complete once completedAt is set."""
    __tablename__ = 'video_transcripts'

    videoId = Column(UUID(as_uuid=True), ForeignKey('videos.id', ondelete='CASCADE'), primary_key=True)
    language = Column(String(40), nullable=True)
    segments = Column(JSONB, nullable=False, default=list, server_default='[]')  # [{start, end, text}]
    transcribedUntil = Column(Integer, nullable=False, default=0, server_default='0')  # seconds
    completedAt = Column(DateTime, nullable=True)
    createdAt = Column(DateTime, nullable=False)


class LessonSummary(Base):
    """A lesson's summary and flashcards. Students see them once publishedAt is set."""
    __tablename__ = 'lesson_summaries'

    contentId = Column(UUID(as_uuid=True), ForeignKey('course_contents.id', ondelete='CASCADE'), primary_key=True)
    courseId = Column(UUID(as_uuid=True), ForeignKey('courses.id', ondelete='CASCADE'), nullable=False)
    summary = Column(Text, nullable=False)
    points = Column(JSONB, nullable=False, default=list, server_default='[]')  # [{text, startSeconds}]
    publishedAt = Column(DateTime, nullable=True)
    createdAt = Column(DateTime, nullable=False)

    cards = orm_relationship("Flashcard", order_by="Flashcard.order", cascade="all, delete-orphan", passive_deletes=True)

    __table_args__ = (Index('ix_lesson_summaries_courseId', 'courseId'),)


class Flashcard(Base):
    __tablename__ = 'flashcards'

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    contentId = Column(UUID(as_uuid=True), ForeignKey('lesson_summaries.contentId', ondelete='CASCADE'), nullable=False)
    front = Column(Text, nullable=False)
    back = Column(Text, nullable=False)
    order = Column(Integer, nullable=False)

    __table_args__ = (Index('ix_flashcards_contentId', 'contentId', 'order'),)


class FlashcardReview(Base):
    """When a student should see a card again. A higher box means a longer wait."""
    __tablename__ = 'flashcard_reviews'

    studentId = Column(UUID(as_uuid=True), ForeignKey('users.id', ondelete='CASCADE'), primary_key=True)
    cardId = Column(UUID(as_uuid=True), ForeignKey('flashcards.id', ondelete='CASCADE'), primary_key=True)
    box = Column(Integer, nullable=False)
    reviewedAt = Column(DateTime, nullable=False)
    dueAt = Column(DateTime, nullable=False)

    __table_args__ = (Index('ix_flashcard_reviews_cardId', 'cardId'),)


class PracticeSet(Base):
    """Practice questions made for one student. They do not count towards the course."""
    __tablename__ = 'practice_sets'

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    studentId = Column(UUID(as_uuid=True), ForeignKey('users.id', ondelete='CASCADE'), nullable=False)
    courseId = Column(UUID(as_uuid=True), ForeignKey('courses.id', ondelete='CASCADE'), nullable=False)
    questions = Column(JSONB, nullable=False)
    answers = Column(JSONB, nullable=False, default=dict, server_default='{}')
    createdAt = Column(DateTime, nullable=False)
    completedAt = Column(DateTime, nullable=True)

    __table_args__ = (Index('ix_practice_sets_studentId_courseId', 'studentId', 'courseId', 'createdAt'),)


class ParentLink(Base):
    """A parent who may see a student's progress. Both are users."""
    __tablename__ = 'parent_links'

    parentId = Column(UUID(as_uuid=True), ForeignKey('users.id', ondelete='CASCADE'), primary_key=True)
    studentId = Column(UUID(as_uuid=True), ForeignKey('users.id', ondelete='CASCADE'), primary_key=True)
    createdAt = Column(DateTime, nullable=False)

    __table_args__ = (Index('ix_parent_links_studentId', 'studentId'),)


class ParentInvite(Base):
    """The code a student gave to a parent. Deleted once it is used."""
    __tablename__ = 'parent_invites'

    studentId = Column(UUID(as_uuid=True), ForeignKey('users.id', ondelete='CASCADE'), primary_key=True)
    code = Column(String(20), unique=True, nullable=False)
    expiresAt = Column(DateTime, nullable=False)


class LiveClass(Base):
    __tablename__ = 'live_classes'

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    courseId = Column(UUID(as_uuid=True), ForeignKey('courses.id', ondelete='CASCADE'), nullable=False)
    seriesId = Column(UUID(as_uuid=True), nullable=True)  # shared by classes that were planned together
    title = Column(String(200), nullable=False)
    description = Column(Text, nullable=True)
    startsAt = Column(DateTime, nullable=False)
    endsAt = Column(DateTime, nullable=False)
    joinUrl = Column(String(1000), nullable=False)
    recordingUrl = Column(String(1000), nullable=True)
    cancelledAt = Column(DateTime, nullable=True)
    createdAt = Column(DateTime, nullable=False)

    __table_args__ = (
        CheckConstraint('"endsAt" > "startsAt"', name='ck_live_classes_times'),
        Index('ix_live_classes_courseId_startsAt', 'courseId', 'startsAt'),
        Index('ix_live_classes_seriesId', 'seriesId'),
    )


class ClassAttendance(Base):
    """A student opened the meeting from the platform while the class was on."""
    __tablename__ = 'class_attendance'

    classId = Column(UUID(as_uuid=True), ForeignKey('live_classes.id', ondelete='CASCADE'), primary_key=True)
    studentId = Column(UUID(as_uuid=True), ForeignKey('users.id', ondelete='CASCADE'), primary_key=True)
    joinedAt = Column(DateTime, nullable=False)

    __table_args__ = (Index('ix_class_attendance_studentId', 'studentId'),)


class CalendarFeed(Base):
    """The secret address under which a calendar app reads a user's calendar."""
    __tablename__ = 'calendar_feeds'

    userId = Column(UUID(as_uuid=True), ForeignKey('users.id', ondelete='CASCADE'), primary_key=True)
    token = Column(String(64), unique=True, nullable=False)


class Notification(Base):
    __tablename__ = 'notifications'

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    userId = Column(UUID(as_uuid=True), ForeignKey('users.id', ondelete='CASCADE'), nullable=False, index=True)
    type = Column(pgEnum('course_published', 'course_updated', 'content_added', 'enrollment_success', 'new_enrollment', 'video_uploaded', 'video_processed', 'document_uploaded', 'system_announcement', 'reminder', 'assignment', 'discussion', 'live_class', 'family', name='notifications_type_enum', create_type=False), nullable=False)
    title = Column(String, nullable=False)
    message = Column(Text, nullable=False)
    isRead = Column(Boolean, default=False)
    readAt = Column(DateTime, nullable=True)
    referenceType = Column(pgEnum('course', 'video', 'document', 'user', 'enrollment', name='notifications_referencetype_enum', create_type=False), nullable=True)
    referenceId = Column(String, nullable=True)
    metadata_json = Column("metadata", JSONB, nullable=True)
    createdAt = Column(DateTime, server_default=func.now())
    updatedAt = Column(DateTime, server_default=func.now(), onupdate=func.now())

    user = orm_relationship("User")

    __table_args__ = (
        Index('ix_notifications_userId_isRead', 'userId', 'isRead'),
        Index('ix_notifications_userId_createdAt', 'userId', 'createdAt'),
        {'extend_existing': True}
    )


class NotificationPreference(Base):
    __tablename__ = 'notification_preferences'
    __table_args__ = {'extend_existing': True}

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    userId = Column(UUID(as_uuid=True), ForeignKey('users.id', ondelete='CASCADE'), unique=True, nullable=False, index=True)
    emailNotifications = Column(Boolean, default=True)
    pushNotifications = Column(Boolean, default=True)
    inAppNotifications = Column(Boolean, default=True)
    courseUpdates = Column(Boolean, default=True)
    enrollmentAlerts = Column(Boolean, default=True)
    newContentAlerts = Column(Boolean, default=True)
    systemAnnouncements = Column(Boolean, default=True)
    reminderNotifications = Column(Boolean, default=True)
    assignmentAlerts = Column(Boolean, nullable=False, default=True, server_default='true')
    discussionAlerts = Column(Boolean, nullable=False, default=True, server_default='true')
    createdAt = Column(DateTime, server_default=func.now())
    updatedAt = Column(DateTime, server_default=func.now(), onupdate=func.now())

    user = orm_relationship("User")


class LLMUsageLog(Base):
    __tablename__ = 'llm_usage_logs'
    __table_args__ = {'extend_existing': True}

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    userId = Column(UUID(as_uuid=True), ForeignKey('users.id', ondelete='CASCADE'), nullable=False, index=True)
    feature = Column(String(50), nullable=False)     # 'rag_chat', 'quiz_generation', 'chat_summary'
    model = Column(String(100), nullable=True)        # 'qwen/qwen3.8-27b'
    promptTokens = Column(Integer, default=0)
    completionTokens = Column(Integer, default=0)
    totalTokens = Column(Integer, default=0)
    createdAt = Column(DateTime, server_default=func.now(), index=True)

    user = orm_relationship("User")


class AuditLog(Base):
    __tablename__ = 'audit_logs'
    __table_args__ = {'extend_existing': True}

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    actorId = Column(UUID(as_uuid=True), ForeignKey('users.id', ondelete='SET NULL'), nullable=True, index=True)
    action = Column(String(50), nullable=False, index=True)
    targetType = Column(String(50), nullable=True)   # 'user', 'course', 'quiz', 'system'
    targetId = Column(String, nullable=True)
    details = Column(JSONB, nullable=True)            # { before: {...}, after: {...} }
    ipAddress = Column(String, nullable=True)
    createdAt = Column(DateTime, server_default=func.now(), index=True)

    actor = orm_relationship("User")


class SystemSetting(Base):
    __tablename__ = 'system_settings'
    __table_args__ = {'extend_existing': True}

    key = Column(String(100), primary_key=True)
    value = Column(JSONB, nullable=False)
    description = Column(Text, nullable=True)
    updatedBy = Column(UUID(as_uuid=True), ForeignKey('users.id', ondelete='SET NULL'), nullable=True)
    updatedAt = Column(DateTime, server_default=func.now(), onupdate=func.now())

