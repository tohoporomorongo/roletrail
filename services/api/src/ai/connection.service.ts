import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
} from "@nestjs/common";
import { z } from "zod";
import type { User } from "../auth/types.js";
import { AiClient, type ActiveConnection } from "./client.js";
import { canStoreKeys, decryptKey, encryptKey } from "./keys.js";
import {
  deleteConnection,
  findConnection,
  saveConnection,
  type StoredConnection,
} from "./repository.js";

export const connectionInput = z.strictObject({
  provider: z.string().max(40),
  model: z.string().max(100),
  key: z
    .string()
    .trim()
    .regex(/^[\x21-\x7e]{20,512}$/, "This does not look like an API key")
    .optional(),
});

type Input = z.infer<typeof connectionInput>;

// The server's own keys belong to whoever runs it. Nobody else may spend them.
const ownsServerKeys = (user: User) =>
  !!process.env.AI_OWNER_EMAIL &&
  user.email === process.env.AI_OWNER_EMAIL.trim().toLowerCase();

// Providers whose terms were checked for keys entered by users.
const acceptsUserKeys = (provider: string) =>
  canStoreKeys() &&
  (process.env.AI_USER_KEY_PROVIDERS || "Anthropic")
    .split(",")
    .some((name) => name.trim() === provider);

const describe = (value: StoredConnection | null) =>
  value && {
    provider: value.provider,
    model: value.model,
    keyHint: value.keyHint,
  };

@Injectable()
export class ConnectionService {
  constructor(@Inject(AiClient) private readonly ai: AiClient) {}

  async providers(user: User) {
    if (process.env.ROLETRAIL_MAIL_DEMO === "true") return [];

    return (await this.ai.models()).map(({ provider, models, configured }) => ({
      provider,
      models,
      serverKey: configured && ownsServerKeys(user),
      userKey: acceptsUserKeys(provider),
    }));
  }

  // A disabled connection can still be removed without opening the credential.
  private usable<T extends StoredConnection>(user: User, value: T | null) {
    if (!value) return null;

    const allowed = value.keyCipher
      ? acceptsUserKeys(value.provider)
      : ownsServerKeys(user);

    return allowed ? value : null;
  }

  async read(user: User) {
    const stored = await findConnection(user.id);

    if (stored && !this.usable(user, stored))
      return { ...describe(stored)!, unavailable: true };

    return describe(stored);
  }

  async save(user: User, input: Input) {
    const stored = await findConnection(user.id);
    const provider = (await this.providers(user)).find(
      (p) => p.provider === input.provider,
    );

    if (!provider?.models.some((m) => m.id === input.model))
      throw new BadRequestException("This model is not available");

    const { provider: name } = provider;
    const current = this.usable(user, stored);
    let value: StoredConnection = {
      provider: name,
      model: input.model,
      keyCipher: null,
      keyHint: null,
    };

    if (input.key) {
      if (!provider.userKey)
        throw new ForbiddenException(`${name} does not accept personal keys`);

      await this.ai.verify({ ...value, key: input.key });
      value = {
        ...value,
        keyCipher: encryptKey(user.id, name, input.key),
        keyHint: input.key.slice(-4),
      };
    } else if (current?.keyCipher && current.provider === name) {
      // A new model with the saved key.
      value = { ...current, model: input.model };
      await this.ai.verify(this.open(user, value));
    } else if (!provider.serverKey) {
      throw new BadRequestException("Enter your API key");
    }

    if (!(await saveConnection(user.id, value, stored?.revision)))
      throw new ConflictException(
        "AI settings changed. Reload before saving again.",
      );

    return describe(value);
  }

  remove(user: User) {
    return deleteConnection(user.id);
  }

  private open(user: User, value: StoredConnection): ActiveConnection {
    const { provider, model, keyCipher } = value;

    if (!keyCipher) return { provider, model, key: null };

    const key = decryptKey(user.id, provider, keyCipher);

    if (!key)
      throw new BadRequestException(
        "The saved API key can no longer be read. Enter it again in Settings",
      );

    return { provider, model, key };
  }

  async active(user: User) {
    const value = this.usable(user, await findConnection(user.id));

    if (!value) throw new BadRequestException("Connect AI in Settings first");

    return { ...this.open(user, value), revision: value.revision };
  }
}
