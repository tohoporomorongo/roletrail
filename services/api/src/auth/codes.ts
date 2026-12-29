import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import { pool } from "../database.js";
import { sendMail } from "../mail/mail.js";

type Purpose = "verify" | "reset";

const minutes = 15;
const attempts = 5;
const digest = (code: string) => createHash("sha256").update(code).digest();
const texts = {
  verify: {
    subject: "Your Roletrail confirmation code",
    lead: "Enter this code to confirm your email:",
  },
  reset: {
    subject: "Your Roletrail password reset code",
    lead: "Enter this code to set a new password:",
  },
};

// Returns false if a code was sent less than a minute ago.
export async function sendCode(
  user: { id: string; email: string },
  purpose: Purpose,
) {
  const code = String(randomInt(100_000_000)).padStart(8, "0");
  const saved = await pool.query(
    `
    INSERT INTO email_codes (user_id, purpose, code_hash, expires_at)
    VALUES ($1, $2, $3, now() + make_interval(mins => $4))
    ON CONFLICT (user_id, purpose) DO UPDATE
    SET code_hash = excluded.code_hash, expires_at = excluded.expires_at,
        sent_at = now(), attempts = 0
    WHERE email_codes.sent_at < now() - interval '1 minute'`,
    [user.id, purpose, digest(code), minutes],
  );

  if (!saved.rowCount) return false;

  const { subject, lead } = texts[purpose];

  try {
    await sendMail(
      user.email,
      subject,
      `${lead}\n\n${code}\n\nIt works for ${minutes} minutes. If you did not ask for it, ignore this email.\n`,
    );
  } catch (error) {
    // Let the user ask again right away.
    await pool.query(
      "DELETE FROM email_codes WHERE user_id = $1 AND purpose = $2 AND code_hash = $3",
      [user.id, purpose, digest(code)],
    );
    throw error;
  }

  return true;
}

export async function useCode(userId: string, purpose: Purpose, code: string) {
  // Counting first means parallel guesses cannot exceed the limit.
  const { rows } = await pool.query<{ hash: Buffer }>(
    `
    UPDATE email_codes SET attempts = attempts + 1
    WHERE user_id = $1 AND purpose = $2 AND attempts < $3 AND expires_at > now()
    RETURNING code_hash AS hash`,
    [userId, purpose, attempts],
  );
  const hash = rows[0]?.hash;

  if (!hash || !timingSafeEqual(hash, digest(code))) return false;

  // Only one of two simultaneous correct requests wins.
  const used = await pool.query(
    `DELETE FROM email_codes
     WHERE user_id = $1 AND purpose = $2 AND code_hash = $3`,
    [userId, purpose, hash],
  );

  return used.rowCount === 1;
}
