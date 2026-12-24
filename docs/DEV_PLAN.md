# Development plan (`dev` branch)

`dev` starts from `razorpay-payments`. `main` and `razorpay-payments` are left as they are.
Each phase ends with passing tests and a working app before the next one starts.

| Phase | What | Status |
|---|---|---|
| 1 | Security and bug fixes | Done |
| 2 | Progress tracking and real dashboards | Planned |
| 3 | Certificates, reviews, previews, quiz upgrades | Planned |
| 4 | Accounts and email | Planned |
| 5 | Assignments and discussions | Planned |
| 6 | AI for videos and study tools | Planned |
| 7 | Parent portal, live classes, calendar | Planned |
| 8 | Coupons and faculty earnings | Planned |

## Phase 1: security and bug fixes

Security
- [x] Remove the open `/users` list, delete and delete-all routes (`/admin/users` already covers them)
- [x] Never send password hashes or session tokens inside course and video responses
- [x] Require sign-in and course ownership for AI document upload and delete
- [x] Remove batch ingestion, which accepts a server file path from the caller
- [x] Limit AI chat to courses the student is enrolled in
- [x] Only the course's own instructor (or an admin) can manage a quiz or see its answers
- [x] Check enrollment before opening course documents, videos, lesson text and quizzes
- [x] New faculty accounts wait for admin approval (admin setting, on by default)
- [x] Deactivated users lose access immediately
- [x] Refuse to start in production with the example JWT secrets

Bugs
- [x] App cannot start on a new, empty database
- [x] Finishing a course locks the student out of it
- [x] Admin settings are saved but have no effect
- [x] AI quiz generator ignores the documents the teacher selects
- [x] Deleted documents stay in the AI's knowledge
- [x] Word, PowerPoint and Excel files are fed to the AI as unreadable data
- [x] Quiz scores ignore question points
- [x] Video view counts go up on every seek
- [x] `/courses/my-stats` always fails
- [x] Sign-in is case-sensitive on email
- [x] Pricing form offers currencies that payments reject
- [x] Wrong package name in `requirements.txt`, mixed ports, lint errors, compiled files in git

## Phase 2: progress tracking and real dashboards
- Alembic migrations, so database changes from here on are versioned
- Per-lesson progress: videos (watched position), documents, text lessons, quizzes
- Resume where you left off; course percentage calculated by the server, not sent by the browser
- Student dashboard with real activity, streak and "continue learning"
- Faculty dashboard: active students and watch time (both say "Coming soon" today)

## Phase 3: certificates, reviews, previews, quiz upgrades
- PDF certificate on completion, with a public verification page
- Ratings and reviews from enrolled students
- Working free lesson previews
- Quiz timer enforced by the server, retakes, question shuffle

## Phase 4: accounts and email
- Email sending, password reset, email verification
- Notification emails that respect each user's preferences
- Sign-in rate limiting; Google sign-in or removal of its button

## Phase 5: assignments and discussions
- Assignments: due dates, file submission, grading, feedback
- Questions and answers under each lesson

## Phase 6: AI for videos and study tools
- Background worker, so uploads stop waiting for AI processing
- Load the search model (over 1 GB) on first use instead of blocking startup
- Video transcripts; the AI tutor answers from lectures and links to the timestamp
- Flashcards, lesson summaries, practice questions on weak topics

## Phase 7: parent portal, live classes, calendar
- Parent accounts linked to students, with a read-only progress view
- Live class scheduling (Zoom or Meet links), calendar, reminders

## Phase 8: coupons and faculty earnings
- Coupon codes checked by the server at checkout
- Earnings and payout reports for faculty and admins

## Decisions needed later
- Phase 4: which email service, and Google sign-in credentials
- Phase 6: transcription service (Groq's speech-to-text could reuse the existing key)
- Phase 8: platform commission rate and payout process
