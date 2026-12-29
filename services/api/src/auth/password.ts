import {
  randomBytes,
  scrypt,
  timingSafeEqual,
  type ScryptOptions,
} from "node:crypto";

const options: ScryptOptions = {
  N: 2 ** 15,
  r: 8,
  p: 3,
  maxmem: 64 * 1024 * 1024,
};

function derive(password: string, salt: Buffer) {
  return new Promise<Buffer>((resolve, reject) =>
    scrypt(password.normalize("NFKC"), salt, 32, options, (error, key) =>
      error ? reject(error) : resolve(key),
    ),
  );
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const key = await derive(password, salt);

  return salt.toString("base64") + "." + key.toString("base64");
}

// Unknown accounts take the same path, so timing does not reveal them.
const unknown =
  Buffer.alloc(16).toString("base64") +
  "." +
  Buffer.alloc(32).toString("base64");

export async function verifyPassword(password: string, stored = unknown) {
  const [salt = "", key = ""] = stored.split(".");
  const actual = await derive(password, Buffer.from(salt, "base64"));

  return timingSafeEqual(actual, Buffer.from(key, "base64"));
}
