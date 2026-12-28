import { request } from "../../shared/http";

export interface Card {
  id: number;
  title: string;
  company: string;
  salary: string;
  city: string;
  format: string;
}
export interface Analysis {
  skills: string[];
  match: { score: number; strengths: string[]; gaps: string[] };
}

export async function compare(text: string): Promise<Analysis> {
  return (await request("/vacancies/analyze", { text })).json();
}
