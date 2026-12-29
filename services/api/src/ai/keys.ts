import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const algorithm = "aes-256-gcm";

function secret() {
  const value = process.env.AI_KEYS_SECRET;

  if (!value) return;

  if (!/^[\da-f]{64}$/i.test(value))
    throw new Error("AI_KEYS_SECRET must be 64 hexadecimal characters");

  return Buffer.from(value, "hex");
}

export const canStoreKeys = () => !!secret();

// Bound to the owner and provider: a copied row does not decrypt elsewhere.
const context = (owner: string, provider: string) =>
  Buffer.from(owner + ":" + provider);

export function encryptKey(owner: string, provider: string, key: string) {
  const master = secret();

  if (!master) throw new Error("AI_KEYS_SECRET is not set");

  const nonce = randomBytes(12);
  const cipher = createCipheriv(algorithm, master, nonce);

  cipher.setAAD(context(owner, provider));

  const body = Buffer.concat([cipher.update(key, "utf8"), cipher.final()]);

  return Buffer.concat([nonce, cipher.getAuthTag(), body]);
}

// Returns nothing if the secret changed or the value was altered.
export function decryptKey(owner: string, provider: string, value: Buffer) {
  const master = secret();

  if (!master) return;

  try {
    const decipher = createDecipheriv(algorithm, master, value.subarray(0, 12));

    decipher.setAAD(context(owner, provider));
    decipher.setAuthTag(value.subarray(12, 28));

    return (
      decipher.update(value.subarray(28), undefined, "utf8") +
      decipher.final("utf8")
    );
  } catch {
    return;
  }
}
