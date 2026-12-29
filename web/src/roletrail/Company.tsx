import { Orbit, Layers, Hexagon, Box, Aperture } from "lucide-react";
import type { Job } from "./data";

export function Company({ job }: { job: Job }) {
  const Logo = [Layers, Orbit, Hexagon, Box, Aperture][job.id % 5];

  return (
    <span className="company">
      <i className={"logo logo" + (job.id % 5)}>
        <Logo size={19} />
      </i>
      <span>
        {job.name}
        <small>{job.role}</small>
      </span>
    </span>
  );
}
