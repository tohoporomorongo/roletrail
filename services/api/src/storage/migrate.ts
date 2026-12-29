import { pool } from "../database.js";
import { transferPdfs } from "./transfer.js";

try {
  console.log(`Moved ${await transferPdfs()} PDFs to object storage.`);
} finally {
  await pool.end();
}
