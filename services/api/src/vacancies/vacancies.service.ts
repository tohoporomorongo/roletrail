import {
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { getVacancy, invalidateVacancy } from "./cache.js";
import { toCard } from "./catalog.js";
import * as jobs from "./repository.js";
import type { SearchFilters } from "./search.js";
import type { VacancyInput, VacancyUpdate } from "./types.js";

const missing = () => new NotFoundException("Vacancy not found");

@Injectable()
export class VacanciesService {
  async cards(filters: SearchFilters) {
    return (await jobs.listVacancies(filters)).map(toCard);
  }

  list(filters: SearchFilters) {
    return jobs.listVacancies(filters);
  }

  get(id: number) {
    return getVacancy(id);
  }

  create(input: VacancyInput) {
    return jobs.createVacancy(input);
  }

  async update(id: number, input: VacancyUpdate) {
    const updated = await jobs.replaceVacancy(id, input);
    if (!updated) {
      if (!(await jobs.findVacancy(id))) throw missing();
      throw new ConflictException("Vacancy changed. Reload it before saving.");
    }
    await invalidateVacancy(id);
    return updated;
  }

  async remove(id: number) {
    if (!(await jobs.deleteVacancy(id))) throw missing();
    await invalidateVacancy(id);
  }
}
