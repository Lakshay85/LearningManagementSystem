# Development plan (`dev` branch)

`dev` starts from `razorpay-payments`. `main` and `razorpay-payments` are left as they are.
Each phase ends with passing tests and a working app before the next one starts.

| Phase | What | Status |
|---|---|---|
| 1 | Security and bug fixes | Done |
| 2 | Progress tracking and real dashboards | Done |
| 3 | Reviews, previews, quiz upgrades | Done |
| 4 | Accounts and email | Done |
| 5 | Assignments and discussions | Done |
| 6 | AI for videos and study tools | Done |
| 7 | Parent portal, live classes, calendar | Done |
| 8 | Coupons and faculty earnings | Done |
| 9 | One interface for all roles | Done |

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
- [x] Alembic migrations, applied automatically when the app starts
- [x] Per-lesson progress for videos, documents and text; quizzes count when submitted
- [x] Resume a video where it stopped; "Continue learning" opens the right lesson
- [x] Course percentage worked out by the server; the browser can no longer set it
- [x] Student dashboard: learning time, streak, lessons, quiz average, course progress
- [x] Faculty dashboard: active students and learning time, last 30 days
- [x] Videos stream instead of downloading completely before they play
- [x] AI search model (over 1 GB) loads on first use instead of blocking startup

How completion works: a course is its lessons plus its published quizzes. A video is done at 90%, other lessons
when marked, a quiz when submitted. A finished course stays finished if lessons are added later.

## Phase 3: reviews, previews, quiz upgrades
- [x] Dates: everything is stored in UTC and shown in the viewer's own time
- [x] Quiz time limits kept by the server, answers saved while working, automatic hand-in at zero
- [x] Retakes until a quiz is passed or the attempts run out; the best score counts
- [x] Shuffled questions and options
- [x] Ratings and reviews from enrolled students
- [x] Free lesson previews, switched on per lesson by the teacher
- [x] Changed lesson titles are now saved when a course is edited

Rules: the correct answers appear only when no retake is possible. Certificates were part of this phase and were
removed later (migration 0010).

## Phase 4: accounts and email
- [x] Email over SMTP (Gmail, Brevo, Resend and others); saved to a local folder until it is set up
- [x] Password reset by email; changing a password signs out every other device
- [x] Email verification, with a reminder until the address is confirmed
- [x] Notification settings for students and teachers, in the app and by email
- [x] Students hear about new lessons, in one message when several are added together
- [x] Limits on sign-in attempts, sign-ups and reset emails
- [x] Teachers get an email when their account is approved
- [x] Google buttons removed, because they did nothing
- [x] Removing a lesson in the course editor deletes it, after asking
- [x] Password form no longer loses focus while typing

Notification emails only go to confirmed addresses. Sign-in limits are counted in memory by each server process.

## Phase 5: assignments and discussions
- [x] Assignments with instructions, files, points and a due date; late work can be accepted or refused
- [x] Students hand in text and up to 5 files, and can send a new version until it is graded
- [x] Teachers grade with feedback, or return work for changes
- [x] Homework files are private: only the student, the course's teacher and admins can download them
- [x] Assignments count towards course progress, and the dashboard lists what is still to hand in
- [x] Questions and answers under each lesson, with an inbox of open questions for teachers
- [x] Notifications for both, each with its own setting
- [x] Admins can search and remove questions, replies and reviews; removals are in the audit log

An assignment that closed before a student joined does not count for them. A student who misses the date while
enrolled can finish the course only after the teacher moves the date or accepts late work.

## Phase 6: AI for videos and study tools
- [x] Background worker with its queue in PostgreSQL: uploads no longer wait for the AI, and a restart loses nothing
- [x] Video transcripts through Groq, made part by part; at Groq's limit they pause and go on by themselves
- [x] Transcript next to the video with search, captions, and a click to jump to any sentence
- [x] The AI tutor also knows videos and text lessons, and links its answers to the lesson and the moment
- [x] The AI tutor remembers the chat: it understands "explain the second one more simply", also in long chats
- [x] Summaries and flashcards written by AI, checked and published by the teacher
- [x] Flashcards come back after growing pauses; the dashboard shows what is due
- [x] Practice questions about what a student got wrong; the AI solves each one again before it is shown
- [x] A page for teachers with the state of every lesson, and admin switches for transcripts and study tools

Practice uses only quizzes that a student cannot take again, so that it never gives away answers.
Transcripts of languages other than English work, but the search model of the tutor (`EMBEDDING_MODEL`) is made for
English and finds less in them.

## Phase 7: parent portal, live classes, calendar
- [x] Parent accounts, linked with a one-time code that the student creates; both sides can end the link
- [x] Parents see courses, progress, learning time, results with feedback, attendance and the calendar, and nothing the
  student writes to others
- [x] Live classes with a pasted Zoom, Google Meet or Teams link, once or every week, and a link to the recording
- [x] Attendance: students who opened the meeting from the platform while the class was on
- [x] One calendar for classes and due dates, for students, teachers and parents, also as a feed for calendar apps
- [x] Reminders 30 minutes before a class and a day before an assignment is due

Messages never contain a time of day, because the server does not know the reader's time zone; the calendar does.

## Phase 8: coupons and faculty earnings
- [x] Coupons with a percentage or an amount off, a limit of uses and an end date; every student can use a code once
- [x] The server checks the code and works out the price; a full discount enrolls without a payment
- [x] The platform's share is set by an administrator and stored with every sale, so a change applies to new sales only
- [x] Earnings for teachers: per month, course and sale, and as a spreadsheet
- [x] Finance page for administrators: sales, what every teacher is owed, and a record of payouts
- [x] A sale can be paid out after a few days, which leaves time for refunds; a refund after a payout settles with later sales
- [x] Records of sales stay when a course or an account is deleted

The app moves no money to teachers. An administrator sends it, for example by bank transfer, and writes it down.
Fees of the payment provider are carried by the platform. Bank details of teachers are not stored.

## Phase 9: one interface for all roles
- [x] One set of colours, type, corners and spacing, and shared parts for buttons, cards, tables, dialogs and messages
- [x] The same frame for students, teachers, parents and administrators, with a menu that also works on phones
- [x] Search with Ctrl K that jumps to any page or course
- [x] Light, dark, or like the device; it replaces the eleven colour themes that only teachers had
- [x] A page for every course in the catalogue instead of a pop-up, and drawn covers for courses without a picture
- [x] One library for all files of a teacher; it replaces four pages, and videos can be edited there
- [x] The public pages describe only what the platform does
- [x] Certificates removed, with their table (migration 0010) and the platform name setting, which only they used

## Decisions needed later
- Email: an SMTP account, before real users can reset their password (see `lms-backend/.env.example`)
- Google sign-in, if wanted: a client ID from the Google Cloud console
- The platform's share (now 20%) and the days until a payout (now 7), under System Settings, Sales
- Live payments: the app accepts only Razorpay test keys so far
