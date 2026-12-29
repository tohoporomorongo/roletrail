import "../config.js";
import { mailEnabled, verifyMail } from "./mail.js";

if (!mailEnabled()) {
  console.error("Set SMTP_URL before checking the mail server.");
  process.exitCode = 1;
} else {
  try {
    await verifyMail();
    console.log("SMTP connection verified. No message was sent.");
  } catch {
    console.error(
      "SMTP verification failed. Check the host, port, TLS and credentials.",
    );
    process.exitCode = 1;
  }
}
