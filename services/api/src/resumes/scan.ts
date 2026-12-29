import { createConnection } from "node:net";
import {
  BadRequestException,
  ServiceUnavailableException,
} from "@nestjs/common";

const unavailable = () =>
  new ServiceUnavailableException(
    "PDF scanner unavailable. Try uploading again later.",
  );

// Private clamd endpoint. Never send a path, account ID or original filename.
export async function scanPdf(content: Buffer) {
  const host = process.env.CLAMD_HOST;
  const port = Number(process.env.CLAMD_PORT || 3310);

  if (!host && process.env.ROLETRAIL_ONLY !== "true") return;

  if (!host || !Number.isInteger(port) || port < 1 || port > 65535)
    throw unavailable();

  const socket = createConnection({ host, port });
  const deadline = setTimeout(
    () => socket.destroy(new Error("Scan timeout")),
    15000,
  );

  try {
    const length = Buffer.alloc(4);

    length.writeUInt32BE(content.length);
    socket.write("zINSTREAM\0");
    socket.write(length);
    socket.write(content);
    socket.write(Buffer.alloc(4));

    let response = "";

    for await (const part of socket) {
      response += part.toString("utf8");

      if (response.length > 4096) break;

      if (!response.includes("\0")) continue;

      if (response === "stream: OK\0") return;

      if (response.endsWith(" FOUND\0"))
        throw new BadRequestException(
          "This PDF did not pass the security scan",
        );

      break;
    }
  } catch (error) {
    if (error instanceof BadRequestException) throw error;
  } finally {
    clearTimeout(deadline);
    socket.destroy();
  }

  throw unavailable();
}
