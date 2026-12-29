import { createTransport } from "nodemailer";

export const mailEnabled = () => !!process.env.SMTP_URL;

function smtp() {
  if (!process.env.SMTP_URL) throw new Error("SMTP_URL is missing");

  return createTransport(process.env.SMTP_URL, {
    from: process.env.MAIL_FROM ?? "Roletrail <no-reply@localhost>",
  });
}

export async function verifyMail() {
  const transport = smtp();

  try {
    await transport.verify();
  } finally {
    transport.close();
  }
}

export async function sendMail(to: string, subject: string, text: string) {
  const transport = smtp();

  try {
    await transport.sendMail({ to, subject, text });
  } finally {
    transport.close();
  }
}
