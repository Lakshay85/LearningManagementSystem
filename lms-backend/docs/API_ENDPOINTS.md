# LMS API Endpoints

## Base URL

```
http://localhost:3000
```

---

## Authentication

### Student Signup
```
POST /auth/student/signup
```
**Body:**
```json
{
  "email": "student@example.com",
  "password": "password123",
  "firstName": "John",
  "lastName": "Doe"
}
```

---

### Faculty Signup
```
POST /auth/faculty/signup
```
**Body:**
```json
{
  "email": "faculty@example.com",
  "password": "password123",
  "firstName": "Jane",
  "lastName": "Smith",
  "department": "Computer Science",
  "specialization": "Machine Learning",
  "qualification": "Ph.D."
}
```

Passwords need at least 8 characters. Signing up sends an email to confirm the address.

New faculty accounts wait for admin approval by default (admin setting `requireFacultyApproval`). The response is then
`{"message": "...", "pendingApproval": true}` with no session, and login returns `403` until an admin activates the account.

---

### Login (Unified)
```
POST /auth/login
```
**Body:**
```json
{
  "email": "user@example.com",
  "password": "password123"
}
```

---

### Logout
```
POST /auth/logout
```
**Headers:**
`Authorization: Bearer <accessToken>`

---

### Get Current User (Me)
```
GET /auth/me
```
**Headers:**
`Authorization: Bearer <accessToken>`

---

### Refresh Token
```
POST /auth/refresh
```
**Body:**
```json
{
  "refreshToken": "token"
}
```

---

### Update Password
```
PUT /auth/update-password
```
**Headers:**
`Authorization: Bearer <accessToken>`
**Body:**
```json
{
  "oldPassword": "password123",
  "newPassword": "newpassword456"
}
```

---

### Update Profile
```
PUT /auth/update-profile
```
**Headers:**
`Authorization: Bearer <accessToken>`
**Body:**
```json
{
  "firstName": "John",
  "lastName": "Doe"
}
```

---

### Delete Account
```
DELETE /auth/delete-account
```
**Headers:**
`Authorization: Bearer <accessToken>`

---

## Videos

### Upload Video (Faculty Only)
```
POST /videos/upload
```
**Headers:**
`Authorization: Bearer <accessToken>`
`Content-Type: multipart/form-data`
**Body (form-data):** `video` (file), `title`, `description`, `category`, `visibility`

---

### Get Public Videos (Student)
```
GET /videos/public
```
**Query Params:** `page`, `limit`, `search`, `category`

---

### Get My Videos (Faculty)
```
GET /videos/my-videos
```
**Headers:**
`Authorization: Bearer <accessToken>`
**Query Params:** `page`, `limit`, `search`

---

### Get Faculty Video Stats
```
GET /videos/my-stats
```
**Headers:**
`Authorization: Bearer <accessToken>`

---

### Get Video Analytics
```
GET /videos/analytics/details
```
**Headers:**
`Authorization: Bearer <accessToken>`

---

## Courses

### Get Published Courses
```
GET /courses/published
```
**Query Params:** `page`, `limit`, `search`, `category`, `level`

---

### Create Course (Faculty)
```
POST /courses
```
**Headers:**
`Authorization: Bearer <accessToken>`
**Body:**
```json
{
  "title": "Title",
  "description": "Desc",
  "category": "Cat",
  "level": "beginner",
  "price": 0
}
```

---

### Enroll in Course (Student)
```
POST /courses/:courseId/enroll
```
**Headers:**
`Authorization: Bearer <accessToken>`

---

### Report Lesson Progress (Student)
```
PUT /courses/content/:contentId/progress
```
Send it when a lesson opens (empty body), about every 15 seconds while it is being watched or read, and when it is
marked as done. The server decides what counts as finished and limits the time it credits.

**Headers:**
`Authorization: Bearer <accessToken>`
**Body (all optional):** `{"positionSeconds": 95, "durationSeconds": 300, "learnedSeconds": 15, "completed": false}`

**Response:** the course progress, same as below.

### Get Course Progress (Student)
```
GET /courses/:courseId/progress
```
Returns `progress` (percent), `status`, `completedItems`, `totalItems`, `lessons`, `completedQuizIds` and `lastContentId`.

### Course Reviews
```
GET    /courses/:courseId/reviews?page=1&limit=10
PUT    /courses/:courseId/reviews/mine
DELETE /courses/:courseId/reviews/mine
```
**Body (PUT):** `{"rating": 5, "comment": "optional"}`. Only enrolled students can review. PUT also changes an existing review.

### Free Previews
```
PATCH /courses/content/:contentId           (Faculty)  {"title": "...", "isPreview": true}
GET   /courses/content/:contentId/preview   (any signed-in user)
```

### Certificates
```
GET /certificates/:code
```
Public, no sign-in. The code is `certificateCode` in the course progress. `valid` is `false` after a refund.

### Taking a Quiz (Student)
```
GET  /quizzes/:quizId/take       rules, past attempts, and the running attempt if there is one
POST /quizzes/:quizId/start      starts the clock, or returns the running attempt
PUT  /quizzes/:quizId/answers    saves answers without handing in
POST /quizzes/:quizId/submit     hands in
```
**Body (answers, submit):** `{"answers": [{"questionId": "...", "selectedAnswer": "..."}]}`

Answers that arrive after the deadline are ignored. An attempt left open is handed in with its saved answers.
Teachers set `timeLimitMinutes`, `maxAttempts` (`null` for unlimited) and `shuffleQuestions` with `PATCH /quizzes/:quizId`.

### Student Dashboard
```
GET /students/dashboard
```

### Student Engagement (Faculty)
```
GET /faculty/engagement
```
Active students and learning time in your courses for the last 30 days and the 30 days before.

---

### Accounts and Email
```
POST /auth/forgot-password       {"email": "..."}                       same answer whether the account exists or not
POST /auth/reset-password        {"token": "...", "newPassword": "..."}
POST /auth/verify-email          {"token": "..."}
POST /auth/resend-verification   (signed in)
GET  /notifications/preferences
PATCH /notifications/preferences {"emailNotifications": false}
GET  /admin/email                whether email is set up
POST /admin/email/test           sends a test email to the administrator
```
Too many attempts are answered with `429` and a `Retry-After` header.

### Assignments
```
GET    /assignments/course/:courseId            teachers also see drafts and counts; students see their own work
GET    /assignments/:id
POST   /assignments                             (Faculty)
PATCH  /assignments/:id                         (Faculty)
DELETE /assignments/:id                         (Faculty) also deletes what students handed in
POST   /assignments/:id/publish                 (Faculty)
POST   /assignments/:id/files                   (Faculty) form field `files`
GET    /assignments/:id/submissions             (Faculty) submissions, and who has not handed in
PUT    /assignments/submissions/:id/grade       (Faculty) {"points": 17.5, "feedback": "..."}
PUT    /assignments/submissions/:id/return      (Faculty) {"feedback": "..."}
PUT    /assignments/:id/submission              (Student) form fields `text`, `files`, and `keep` (ids of earlier files)
GET    /assignments/files/:fileId               download
DELETE /assignments/files/:fileId               (Faculty) a file of the assignment itself
```
**Body (POST):** `{"courseId": "...", "title": "...", "instructions": "...", "dueAt": "2026-12-27T11:30:00Z", "allowLate": true, "maxPoints": 20}`

A submission is `submitted`, `returned` or `graded`. Up to 5 files of 20 MB each.

### Questions under Lessons
```
GET    /courses/content/:contentId/posts?page=1
POST   /courses/content/:contentId/posts        {"body": "...", "parentId": null}   parentId makes it a reply
PATCH  /posts/:postId                           {"body": "..."}
DELETE /posts/:postId
GET    /faculty/questions?unanswered=true&page=1    questions in all courses of the teacher
```

### AI Study Tools
```
GET  /courses/:courseId/ai-lessons                    (Faculty) what the AI has read and written, and running work
POST /courses/content/:contentId/read                 (Faculty) {"again": false}   transcript, or reading a document
POST /courses/content/:contentId/study-material       (Faculty) writes a draft in the background
PUT  /courses/content/:contentId/study-material       (Faculty) {"summary": "...", "points": [...], "cards": [...]}
PUT  /courses/content/:contentId/study-material/published  (Faculty) {"published": true}
GET  /courses/content/:contentId/study-material       null until it is published; teachers also get drafts
GET  /courses/content/:contentId/transcript           null until it is complete
GET  /courses/:courseId/flashcards                    (Student) cards and due cards per lesson
GET  /courses/:courseId/flashcards/session?contentId= (Student) the cards to study now, 20 at most
PUT  /flashcards/:cardId/review                       (Student) {"knew": true}
GET  /courses/:courseId/practice                      (Student) missed questions, and a round that is not finished
POST /courses/:courseId/practice                      (Student) {"focus": "missed"} or {"focus": "course"}
PUT  /practice/:setId/answers                         (Student) {"answers": {"questionId": "option"}}
```
A running job is `queued`, `waiting` (until `resumesAt`), `running` or `failed`, with `progress` and a `message`.

`POST /v1/rag/query/stream` sends a last event `{"type": "sources", "sources": [...]}` before `done`. The numbers in the
answer, such as `[2]`, are the `n` of a source, which has the lesson (`contentId`) and, for videos, `startSeconds`.

### Parents
```
POST   /auth/parent/signup        like the student sign-up
GET    /family/parents            (Student) linked parents, and the open code
POST   /family/invite             (Student) a new code, for one use within 7 days
POST   /family/children           (Parent) {"code": "ABCD-EFGH"}
GET    /family/children           (Parent)
GET    /family/children/:studentId    (Parent) progress, results and attendance
DELETE /family/links/:userId      (Student or parent) ends the link with the other one
```

### Live Classes and Calendar
```
GET   /courses/:courseId/live-classes    coming ones first, then past ones
POST  /courses/:courseId/live-classes    (Faculty) {"title": "...", "starts": ["2027-01-05T12:00:00Z"], "durationMinutes": 60, "joinUrl": "https://..."}
PATCH /live-classes/:id                  (Faculty) also "recordingUrl"
POST  /live-classes/:id/cancel           (Faculty) {"following": false}   true also cancels the later ones of the series
GET   /live-classes/:id/attendance       (Faculty)
POST  /live-classes/:id/join             (Student) counts as attending from 15 minutes before the start until the end
GET   /calendar?start=&end=              classes and due dates, up to 100 days
POST  /calendar/feed                     {"renew": false}   the path of the feed; true makes a new one
GET   /calendar/feed/:token.ics          for calendar apps, without signing in
```

### Coupons, Earnings and Payouts
Every amount is in paise.
```
POST   /payments/courses/:courseId/quote   {"couponCode": "SAVE20"}   the price with a coupon
POST   /payments/courses/:courseId/order   {"couponCode": "SAVE20"}   optional; {"status": "paid"} when nothing is left to pay
GET    /coupons                            (Faculty: own courses, admin: all)
POST   /coupons                            {"code": "SAVE20", "courseId": "...", "percentOff": 20, "maxUses": 50, "expiresAt": null}
PATCH  /coupons/:id                        {"isActive": false}, "maxUses", "expiresAt"
DELETE /coupons/:id
GET    /faculty/earnings                   totals, months, courses and payouts
GET    /faculty/earnings/sales?page=1
GET    /faculty/earnings/export            CSV
GET    /admin/earnings                     all teachers
GET    /admin/earnings/:teacherId          and /export
POST   /admin/payouts                      {"teacherId": "...", "amountPaise": 500000, "reference": "..."}   records a payout, moves no money
DELETE /admin/payouts/:id                  one that was recorded by mistake
```
Use `amountOffPaise` instead of `percentOff` for a fixed amount. Without a `courseId` a coupon is valid for all courses, which
only administrators can do.

### Moderation (Admin)
```
GET    /admin/moderation/posts?search=&page=1
GET    /admin/moderation/reviews?search=&page=1
DELETE /admin/moderation/posts/:id
DELETE /admin/moderation/reviews/:id
```

---

## Documents

### Get My Documents (Faculty)
```
GET /documents/my-documents
```
**Headers:**
`Authorization: Bearer <accessToken>`
**Query Params:** `visibility`

---

### Preview Document
```
GET /courses/documents/:documentId/preview
```
**Headers:**
`Authorization: Bearer <accessToken>`

---

## Health

### Main Health Check
```
GET /health
```

---

### Database Health Check
```
GET /health/db
```

---

## Enums

- **Roles**: `student`, `teacher`, `admin`
- **Visibility**: `public`, `private`, `unlisted`
- **Levels**: `beginner`, `intermediate`, `advanced`
