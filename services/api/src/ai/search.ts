import { zodResponsesFunction } from "openai/helpers/zod";
import { searchArgs } from "./schemas.js";
import { searchFilters } from "../vacancies/search.js";
import type { VacanciesService } from "../vacancies/vacancies.service.js";

export const searchTool = zodResponsesFunction({
  name: "search_vacancies",
  description:
    "Search the job catalog. Combine filters with AND. Use null for unspecified filters. Salary bounds require currency and period. No currency conversion.",
  parameters: searchArgs,
});

export async function searchVacancies(args: string, jobs: VacanciesService) {
  let input;
  try {
    input = searchArgs.parse(JSON.parse(args));
  } catch {
    return { error: "Invalid search arguments." };
  }
  if (
    (input.salary_min !== null || input.salary_max !== null) &&
    (!input.currency || !input.period)
  ) {
    return { error: "Ask the user for the missing currency or pay period." };
  }
  const query = Object.fromEntries(
    Object.entries(input)
      .filter(([, v]) => v !== null)
      .map(([k, v]) => [k, String(v)]),
  );
  const parsed = searchFilters.safeParse(query);
  if (!parsed.success)
    return { error: "Invalid vacancy filters. Check the salary range." };
  try {
    const cards = await jobs.cards(parsed.data);
    return { count: cards.length, jobs: cards };
  } catch {
    return { error: "The vacancy catalog is unavailable." };
  }
}
