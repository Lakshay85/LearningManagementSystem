import { BookOpen, CirclePlay } from "lucide-react";

/** What a talk with the tutor looks like. Example content, used on the public pages. */
const Source = ({ icon: Icon, children }) => (
  <span className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md bg-white/8 text-[0.8125rem] text-[#c5d3f0]">
    {Icon && <Icon className="w-3.5 h-3.5 text-[#8fb0ff]" aria-hidden="true" />} {children}
  </span>
);

const Mark = ({ n }) => <span className="inline-grid place-items-center w-4.5 h-4.5 ml-1 rounded bg-[#224bd4] text-[0.6875rem] font-semibold text-white align-[1px]">{n}</span>;

const TutorScene = ({ className = "" }) => (
  <figure className={`text-[0.9375rem] leading-relaxed text-[#dfe6f5] ${className}`} aria-label="Example of a question to the AI tutor">
    <p className="ml-auto w-fit max-w-[85%] px-4 py-2.5 rounded-2xl rounded-br-md bg-[#224bd4] text-white">Why is it harder to start pushing a box than to keep it moving?</p>
    <div className="mt-5 max-w-[94%]">
      <p>
        Because two kinds of friction are at work. While the box rests, static friction holds it, and your push has to beat that first.
        <Mark n={1} /> Once it slides, only sliding friction is left, and that is weaker.
        <Mark n={2} />
      </p>
      <div className="flex flex-wrap gap-2 mt-3.5">
        <Source icon={CirclePlay}>Friction and motion, 4:12</Source>
        <Source icon={BookOpen}>Key terms</Source>
      </div>
    </div>
    <p className="mt-5 ml-auto w-fit max-w-[85%] px-4 py-2.5 rounded-2xl rounded-br-md bg-[#224bd4] text-white">explain the second one more simply</p>
    <p className="mt-5 max-w-[94%]">Sliding friction is the drag you feel while something is already moving, like a book gliding over a table.<Mark n={1} /></p>
  </figure>
);

export default TutorScene;
