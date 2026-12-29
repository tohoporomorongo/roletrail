import {
  ArrowUpRight,
  BriefcaseBusiness,
  MessagesSquare,
  Route,
} from "lucide-react";
import { Flight } from "./Flight";

const prompts = [
  {
    title: "Find jobs",
    text: "Search by role and salary",
    icon: BriefcaseBusiness,
    prompt:
      "Find remote Node.js roles with a starting salary of at least A$130,000 per year.",
  },
  {
    title: "Plan my career",
    text: "Map out my next career step",
    icon: Route,
    prompt:
      "What should I highlight when moving from backend development into AI engineering?",
  },
  {
    title: "Interview prep",
    text: "Practice with a mock interview",
    icon: MessagesSquare,
    prompt:
      "Ask me a technical interview question about RAG, then give feedback on my answer.",
  },
];

export function Welcome({ onPick }: { onPick: (text: string) => void }) {
  return (
    <div className="intro">
      <Flight />
      <h2>What’s your next move?</h2>
      <p>Explore jobs, sharpen your resume, or prepare for an interview.</p>
      <div className="prompts">
        {prompts.map(({ title, text, icon: Icon, prompt }) => (
          <button className="prompt" key={title} onClick={() => onPick(prompt)}>
            <span>
              <Icon size={20} />
            </span>
            <ArrowUpRight className="corner" size={17} />
            <strong>{title}</strong>
            <small>{text}</small>
          </button>
        ))}
      </div>
    </div>
  );
}
