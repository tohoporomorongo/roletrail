import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { ApplicationsService } from "../applications/applications.service.js";
import {
  findByName,
  findByPosting,
  listEvents,
} from "../applications/repository.js";
import {
  applicationInput,
  fields,
  type ApplicationCard,
  type Changes,
} from "../applications/types.js";
import { normalizeUrl } from "../applications/url.js";
import type { User } from "../auth/types.js";
import { requireAccess } from "../billing/access.js";
import { DuplicateException } from "../http/errors.js";
import { listResumes } from "../resumes/repository.js";
import { AiClient, type ActiveConnection, type Intent } from "./client.js";
import { dayIn, dayToInstant } from "./dates.js";
import {
  findConnection,
  claimMessage,
  releaseMessage,
  saveReply,
} from "./repository.js";

const draftInput = applicationInput.partial({ company: true, role: true });

type TurnConnection = ActiveConnection & { revision: string };
type Change = { changes: Changes; occurredAt: string };
type Choice = Pick<
  ApplicationCard,
  "id" | "company" | "role" | "stage" | "version"
>;

export type Reply = {
  kind: "changed" | "created" | "undone" | "choose" | "message";
  text: string;
  application?: Choice;
  eventId?: string | null;
  // Two or more matches. The user picks one and the client sends a manual change.
  choices?: (Choice & { appliedDay: string; resumeName: string | null })[];
  change?: Change;
  draft?: ReturnType<typeof draftInput.parse>;
};

export type AssistantMessage = {
  requestId: string;
  text: string;
  selectedId: string | null;
  resumeVersionId: string | null;
};

const summary = ({ id, company, role, stage, version }: Choice): Choice => ({
  id,
  company,
  role,
  stage,
  version,
});
const message = (text: string): Reply => ({ kind: "message", text });

@Injectable()
export class AssistantService {
  constructor(
    @Inject(ApplicationsService)
    private readonly applications: ApplicationsService,
    @Inject(AiClient) private readonly ai: AiClient,
  ) {}

  async handle(
    user: User,
    connection: TurnConnection,
    input: AssistantMessage,
  ) {
    const earlier = await claimMessage(
      user.id,
      input.requestId,
      input.text,
      connection.provider,
    );

    if (earlier) {
      if (earlier.reply) return earlier.reply as Reply;

      throw new ConflictException("This message is still being processed");
    }

    try {
      const reply = await this.run(user, connection, input);

      await saveReply(user.id, input.requestId, reply);

      return reply;
    } catch (error) {
      await releaseMessage(user.id, input.requestId);
      throw error;
    }
  }

  private async run(
    user: User,
    connection: TurnConnection,
    input: AssistantMessage,
  ): Promise<Reply> {
    const selected = input.selectedId
      ? await this.applications.get(user.id, input.selectedId)
      : null;
    const versions = (await listResumes(user.id))
      .filter((r) => !r.archived)
      .flatMap((r) =>
        r.versions.map((v) => ({ id: v.id, name: `${r.label} v${v.version}` })),
      );
    const attached = versions.find((v) => v.id === input.resumeVersionId);

    if (input.resumeVersionId && !attached)
      throw new NotFoundException("Resume not found");

    const today = dayIn(user.timeZone);
    // Only the selected row and CV names leave the API, never the whole list.
    const intent = await this.ai.parse(connection, {
      text: input.text,
      today,
      selected: selected && {
        company: selected.company,
        role: selected.role,
        stage: selected.stage,
        outcome: selected.outcome,
      },
      attached: attached?.name ?? null,
      resumes: versions.map((v) => v.name).slice(0, 100),
    });

    // The user may disconnect, change keys or lose write access while the model is working.
    const current = await findConnection(user.id);

    if (current?.revision !== connection.revision)
      throw new ConflictException(
        "AI connection changed. Review the message before sending again.",
      );

    await requireAccess(user.id);

    if (intent.action === "other") return message(intent.reply);

    if (
      intent.url &&
      (!fields.shape.url.safeParse(intent.url).success ||
        !input.text.includes(intent.url))
    )
      return message("Please paste the exact job link, including https://.");

    if (intent.date && intent.date > today)
      return message(
        "That date is in the future. Add it as a next step or send the date it happened.",
      );

    const matches = intent.resume
      ? versions.filter(
          (v) => v.name.toLowerCase() === intent.resume?.toLowerCase(),
        )
      : [];

    if (intent.resume && attached && !matches.some((v) => v.id === attached.id))
      return message(
        "The named resume differs from the attachment. Please confirm which PDF to use.",
      );

    if (!attached && matches.length > 1)
      return message(
        "Several resumes have this name and version. Attach the exact PDF or select it manually.",
      );

    const resume = attached ?? matches[0];

    if (intent.resume && !resume)
      return message(
        `I couldn’t find the resume “${intent.resume}”. Upload it under Resumes or use its exact name and version.`,
      );

    const occurredAt = dayToInstant(intent.date ?? today, user.timeZone);

    if (intent.action === "create")
      return this.create(user, input, intent, occurredAt, resume?.id ?? null);

    const matchesDetails = (row: ApplicationCard) =>
      (!intent.company ||
        row.company.toLowerCase() === intent.company.toLowerCase()) &&
      (!intent.role || row.role.toLowerCase() === intent.role.toLowerCase());

    // Keep the version read before inference. Never redirect a selected action.
    if (
      selected &&
      (!matchesDetails(selected) ||
        (intent.url &&
          (!selected.url ||
            normalizeUrl(selected.url) !== normalizeUrl(intent.url))))
    )
      return message(
        "The message doesn't match the open application. Check the company, role and link before continuing.",
      );

    const targets = selected
      ? [selected]
      : intent.url
        ? (await findByPosting(user.id, intent.url)).filter(matchesDetails)
        : intent.company
          ? await findByName(user.id, intent.company, intent.role)
          : [];

    if (intent.url && !targets.length)
      return message(
        "No application matches that link and job details. Check the application before continuing.",
      );

    if (!targets.length)
      return message(
        intent.company
          ? `I couldn’t find ${intent.company} in your applications.`
          : "Which application? Select one or name the company.",
      );

    const needsConfirmation =
      targets.length > 1 || !matchesDetails(targets[0]!);

    if (intent.action === "undo") {
      if (needsConfirmation)
        return message("Open the exact application and undo there.");

      return this.undo(user, targets[0]!);
    }

    const changes = fields.partial().safeParse({
      ...(intent.stage ? { stage: intent.stage } : {}),
      ...(intent.outcome ? { outcome: intent.outcome } : {}),
      ...(intent.nextAction ? { nextAction: intent.nextAction } : {}),
      ...(resume ? { resumeVersionId: resume.id } : {}),
    });

    if (!changes.success || !Object.keys(changes.data).length)
      return message(
        "What should I change? Tell me the stage, outcome or next step.",
      );

    const change = { changes: changes.data, occurredAt };

    // Never pick silently between several matches.
    if (needsConfirmation)
      return {
        kind: "choose",
        text:
          targets.length > 1
            ? "Several applications match. Which one do you mean?"
            : "Is this the application you mean?",
        choices: targets.map((row) => ({
          ...summary(row),
          appliedDay: dayIn(user.timeZone, row.appliedAt),
          resumeName: row.resume
            ? row.resume.label + " v" + row.resume.version
            : null,
        })),
        change,
      };

    const target = targets[0]!;
    const { application, eventId } = await this.applications.change(
      user.id,
      target.id,
      { version: target.version, commandId: input.requestId, ...change },
      "assistant",
    );

    return {
      kind: "changed",
      text: eventId
        ? `${application.company} · ${application.stage} · ${application.outcome}`
        : `${application.company} is already up to date.`,
      application: summary(application),
      eventId,
    };
  }

  private async create(
    user: User,
    input: AssistantMessage,
    intent: Intent,
    appliedAt: string,
    resumeVersionId: string | null,
  ): Promise<Reply> {
    const draft = {
      ...(intent.company ? { company: intent.company } : {}),
      ...(intent.role ? { role: intent.role } : {}),
      url: intent.url,
      appliedAt,
      resumeVersionId,
      stage: intent.stage ?? "Applied",
      outcome: intent.outcome ?? "Active",
      nextAction: intent.nextAction,
      commandId: input.requestId,
    };

    if (!intent.company || !intent.role) {
      const checked = draftInput.safeParse(draft);

      if (!checked.success)
        return message("Check the application details and try again.");

      return {
        kind: "message",
        text: "Complete the missing company or role to save this application. I haven't opened the link.",
        draft: checked.data,
      };
    }

    const parsed = applicationInput.safeParse(draft);

    if (!parsed.success)
      return message("Some details look wrong. Check the link and try again.");

    const same = (await findByName(user.id, intent.company, intent.role)).find(
      (a) =>
        a.company.toLowerCase() === intent.company?.toLowerCase() &&
        a.role.toLowerCase() === intent.role?.toLowerCase(),
    );
    const tracked = (application: Choice): Reply => ({
      kind: "message",
      text: "You already track this one. To record a separate application, use Add application.",
      application: summary(application),
    });

    if (same) return tracked(same);

    try {
      const { application, eventId } = await this.applications.create(
        user.id,
        parsed.data,
        "assistant",
      );

      return {
        kind: "created",
        text: `Added ${application.company} · ${application.role}.`,
        application: summary(application),
        eventId,
      };
    } catch (error) {
      if (error instanceof DuplicateException)
        return tracked(await this.applications.get(user.id, error.existingId));

      throw error;
    }
  }

  private async undo(user: User, target: Choice): Promise<Reply> {
    const last = (await listEvents(user.id, target.id)).find(
      (e) => e.type === "updated" && !e.corrected,
    );

    if (!last) return message(`Nothing to undo for ${target.company}.`);

    try {
      const { application } = await this.applications.undo(
        user.id,
        target.id,
        last.id,
        target.version,
      );

      return {
        kind: "undone",
        text: `Restored ${application.company} · ${application.stage} · ${application.outcome}.`,
        application: summary(application),
      };
    } catch (error) {
      if (
        error instanceof ConflictException ||
        error instanceof NotFoundException
      )
        return message(error.message + ".");

      throw error;
    }
  }
}
