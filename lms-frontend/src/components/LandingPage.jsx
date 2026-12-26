import { Link } from "react-router-dom";
import { ArrowRight, Captions, Check, CirclePlay, FileText, Layers, ListChecks, NotebookPen, Timer, Video } from "lucide-react";
import CourseCover from "./common/CourseCover";
import LmsLogo from "./common/LmsLogo";
import TutorScene from "./TutorScene";
import { Avatar, Badge, Progress } from "./ui";

const LESSONS = [
  ["Welcome to the course", "4 min", "done"],
  ["Friction and motion", "11 min", "now"],
  ["Newton's three laws", "14 min"],
  ["Worked examples", "18 min"],
  ["Quiz: forces", "10 min"],
];

/** A course as students see it: lessons, video and tutor side by side. Example content. */
const ProductWindow = () => (
  <div aria-hidden="true" className="grid grid-cols-1 md:grid-cols-[15rem_minmax(0,1fr)] xl:grid-cols-[15rem_minmax(0,1fr)_23rem] rounded-2xl overflow-hidden border border-line bg-surface shadow-xl text-left">
    <div className="hidden md:block border-r border-line p-4">
      <p className="font-semibold leading-5">Physics: Motion and Forces</p>
      <div className="flex items-center gap-2.5 mt-3 text-xs text-slate-500 tnum"><Progress value={38} className="flex-1" /> 38%</div>
      <ul className="mt-4 space-y-0.5 text-sm">
        {LESSONS.map(([title, length, state]) => (
          <li key={title} className={`flex items-center gap-2.5 px-2.5 py-2 rounded-lg ${state === "now" ? "bg-brand-50 text-brand-700 font-medium" : "text-slate-600"}`}>
            {state === "done" ? <Check className="w-4 h-4 text-emerald-600" /> : state === "now" ? <CirclePlay className="w-4 h-4" /> : <span className="w-4 grid place-items-center"><span className="w-1.5 h-1.5 rounded-full bg-slate-300" /></span>}
            <span className="flex-1 truncate">{title}</span>
            <span className="text-xs text-slate-500 font-normal tnum">{length}</span>
          </li>
        ))}
      </ul>
    </div>
    <div className="p-4 sm:p-5">
      <div className="relative rounded-xl overflow-hidden">
        <CourseCover course={{ id: "b", category: "academics" }} className="block w-full aspect-video" />
        <span className="absolute inset-x-5 bottom-10 mx-auto w-fit px-3 py-1 rounded-md bg-[#0b111d]/80 text-white text-sm">Static friction keeps things at rest.</span>
        <span className="absolute inset-x-4 bottom-4 h-1 rounded-full bg-white/30"><span className="block w-2/5 h-full rounded-full bg-white" /></span>
      </div>
      <p className="mt-4 text-lg font-semibold">Friction and motion</p>
      <p className="mt-1 text-sm text-slate-500">Three kinds of friction, and why the first push is the hardest.</p>
    </div>
    <div className="hidden xl:block bg-ink p-6"><TutorScene className="text-sm" /></div>
  </div>
);

const Section = ({ id, title, text, link, linkLabel, reverse = false, children }) => (
  <section id={id} className="scroll-mt-20 py-16 sm:py-24">
    <div className={`mx-auto max-w-[76rem] px-5 sm:px-8 grid gap-10 lg:gap-20 items-center ${reverse ? "lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]" : "lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]"}`}>
      <div className={reverse ? "lg:order-2" : ""}>
        <h2 className="text-3xl sm:text-[2.375rem] leading-tight font-bold tracking-tight">{title}</h2>
        <p className="mt-4 text-lg leading-relaxed text-slate-600 text-pretty">{text}</p>
        <Link to={link} className="link inline-flex items-center gap-1.5 mt-6">{linkLabel} <ArrowRight className="w-4 h-4" aria-hidden="true" /></Link>
      </div>
      <div aria-hidden="true" className={reverse ? "lg:order-1" : ""}>{children}</div>
    </div>
  </section>
);

const StudentScene = () => (
  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
    <div className="card p-5 sm:col-span-2 flex items-center gap-5">
      <CourseCover course={{ id: "k2", category: "programming" }} className="hidden sm:block w-36 rounded-lg" />
      <div className="flex-1 min-w-0">
        <p className="text-slate-500">Python for Everyone</p>
        <p className="text-base font-semibold">Next: Loops and lists</p>
        <Progress value={62} className="mt-3 max-w-56" />
      </div>
      <span className="btn btn-primary">Continue</span>
    </div>
    <div className="card p-5">
      <div className="flex items-center justify-between"><p className="font-semibold">Forces and friction</p><Badge icon={Timer} tone="warning">6:42 left</Badge></div>
      <p className="mt-3 text-slate-600">Which kind of friction is the weakest?</p>
      <div className="mt-3 space-y-2">
        <p className="px-3 py-2 rounded-lg border border-line">Sliding</p>
        <p className="px-3 py-2 rounded-lg border border-brand-500 bg-brand-50 text-brand-700 font-medium">Rolling</p>
      </div>
    </div>
    <div className="card p-5 flex flex-col">
      <div className="flex items-center justify-between"><p className="font-semibold">Flashcards</p><span className="text-slate-500 tnum">4 due today</span></div>
      <p className="flex-1 grid place-items-center my-4 p-5 rounded-lg bg-sunken border border-line text-center text-base">What does a lubricant do?</p>
      <div className="grid grid-cols-2 gap-2"><span className="btn btn-secondary btn-sm">Again</span><span className="btn btn-secondary btn-sm">I knew it</span></div>
    </div>
  </div>
);

const DRAFTS = [
  { icon: Captions, title: "Transcript and captions", detail: "Students can search every sentence" },
  { icon: FileText, title: "Summary with key points", detail: "Waiting for your review" },
  { icon: Layers, title: "12 flashcards", detail: "Waiting for your review" },
  { icon: ListChecks, title: "Quiz draft, 8 questions", detail: "Waiting for your review" },
];

const TeacherScene = () => (
  <div className="card overflow-hidden text-sm">
    <div className="flex items-center gap-4 p-5 border-b border-line">
      <span className="grid place-items-center w-11 h-11 rounded-lg bg-ink text-white"><Video className="w-5 h-5" /></span>
      <div className="flex-1 min-w-0"><p className="font-semibold">friction-and-motion.mp4</p><p className="text-slate-500">11 minutes, uploaded just now</p></div>
      <Badge tone="good" icon={Check}>Ready</Badge>
    </div>
    <ul className="divide-y divide-line">
      {DRAFTS.map(({ icon: Icon, title, detail }, index) => (
        <li key={title} className="flex items-center gap-4 px-5 py-3.5">
          {Icon && <Icon className="w-4.5 h-4.5 text-brand-600" />}
          <div className="flex-1 min-w-0"><p className="font-medium">{title}</p><p className="text-slate-500">{detail}</p></div>
          <span className={`btn btn-sm ${index ? "btn-secondary" : "btn-ghost"}`}>{index ? "Review" : "Open"}</span>
        </li>
      ))}
    </ul>
  </div>
);

const ParentScene = () => (
  <div className="card p-5 text-sm">
    <div className="flex items-center gap-3 pb-4 border-b border-line">
      <Avatar user={{ name: "Aisha Kulkarni" }} size={40} />
      <div className="flex-1"><p className="text-base font-semibold">Aisha Kulkarni</p><p className="text-slate-500">5 h 20 min in the last 7 days</p></div>
    </div>
    <ul className="divide-y divide-line">
      {[["Physics: Motion and Forces", 50], ["Interface Design Essentials", 100], ["Python for Everyone", 20]].map(([title, value]) => (
        <li key={title} className="grid grid-cols-[minmax(0,1fr)_7rem_2.5rem] items-center gap-4 py-3.5"><span className="truncate font-medium">{title}</span><Progress value={value} /><span className="text-right text-slate-500 tnum">{value}%</span></li>
      ))}
    </ul>
    <p className="flex items-center gap-2.5 mt-1 px-3.5 py-3 rounded-lg bg-sunken border border-line text-slate-600"><NotebookPen className="w-4 h-4" /> Problem set 1 was graded: 88 of 100</p>
  </div>
);

const LandingPage = () => (
  <div className="min-h-dvh bg-surface text-slate-900">
    <header className="sticky top-0 z-30 bg-surface border-b border-line">
      <div className="mx-auto max-w-[76rem] px-5 sm:px-8 h-16 flex items-center gap-8">
        <Link to="/" className="flex items-center gap-3 font-semibold"><LmsLogo size={30} /> LMS Enterprise</Link>
        <nav aria-label="Sections" className="hidden md:flex gap-6 text-sm text-slate-600">
          <a href="#students" className="hover:text-slate-900">Students</a>
          <a href="#teachers" className="hover:text-slate-900">Teachers</a>
          <a href="#parents" className="hover:text-slate-900">Parents</a>
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <Link to="/login" className="btn btn-ghost">Sign in</Link>
          <Link to="/signup" className="hidden sm:inline-flex btn btn-primary">Create account</Link>
        </div>
      </div>
    </header>

    <main>
      <section className="bg-canvas border-b border-line">
        <div className="mx-auto max-w-[76rem] px-5 sm:px-8 pt-14 sm:pt-20">
          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] gap-x-16 gap-y-6 items-end">
            <h1 className="text-[2.625rem] sm:text-6xl xl:text-[4.25rem] leading-[1.04] font-bold tracking-[-0.03em]">Courses you can ask questions</h1>
            <div>
              <p className="text-lg leading-relaxed text-slate-600 text-pretty">Lessons, live classes, quizzes and assignments in one place, with a tutor that answers from your own course and shows where it found the answer.</p>
              <div className="flex flex-wrap gap-3 mt-6">
                <Link to="/signup" className="btn btn-primary btn-lg">Start learning</Link>
                <Link to="/faculty/signup" className="btn btn-secondary btn-lg">Teach a course</Link>
              </div>
            </div>
          </div>
          <div className="mt-12 sm:mt-14 pb-14 sm:pb-20"><ProductWindow /></div>
        </div>
      </section>

      <Section id="students" title="You always know what comes next" text="Open the page and carry on where you stopped. Quizzes keep the time and save as you go. What you got wrong comes back as practice, and flashcards return just before you would forget them." link="/signup" linkLabel="Create a student account"><StudentScene /></Section>
      <div className="bg-canvas border-y border-line">
        <Section id="teachers" reverse title="Upload a video, get a whole lesson" text="Captions, a summary, flashcards and quiz questions are drafted from what you say. You check them before any student sees them. Live classes, assignments, questions and your earnings are in the same place." link="/faculty/signup" linkLabel="Create a teacher account"><TeacherScene /></Section>
      </div>
      <Section id="parents" title="Parents see progress, not private messages" text="A child links a parent with a one-time code. Parents then see courses, learning time, results and due dates. What a child writes to teachers and classmates stays theirs, and either side can end the link." link="/parent/signup" linkLabel="Create a parent account"><ParentScene /></Section>

      <section className="bg-ink text-white">
        <div className="mx-auto max-w-[76rem] px-5 sm:px-8 py-16 sm:py-20 flex flex-wrap items-center justify-between gap-8">
          <h2 className="text-3xl sm:text-[2.375rem] leading-tight font-bold tracking-tight max-w-xl">Pick a course and ask your first question</h2>
          <div className="flex flex-wrap gap-3">
            <Link to="/signup" className="btn btn-primary btn-lg">Create account</Link>
            <Link to="/login" className="btn btn-lg border-white/25 text-white hover:bg-white/8">Sign in</Link>
          </div>
        </div>
      </section>
    </main>

    <footer className="bg-ink text-[#a9b4c9] text-sm">
      <div className="mx-auto max-w-[76rem] px-5 sm:px-8 py-8 border-t border-white/12 flex flex-wrap items-center gap-x-8 gap-y-4">
        <span className="flex items-center gap-2.5"><LmsLogo size={22} /> LMS Enterprise, {new Date().getFullYear()}</span>
        <nav aria-label="Accounts" className="flex flex-wrap gap-6 sm:ml-auto">
          <Link to="/signup" className="hover:text-white">Students</Link>
          <Link to="/faculty/signup" className="hover:text-white">Teachers</Link>
          <Link to="/parent/signup" className="hover:text-white">Parents</Link>
        </nav>
      </div>
    </footer>
  </div>
);

export default LandingPage;
