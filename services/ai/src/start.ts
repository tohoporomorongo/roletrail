import { HOST, PORT } from "./config.js";
import { createAiApp } from "./server.js";

const app = await createAiApp();

app.enableShutdownHooks();
await app.listen(PORT, HOST);
console.log(`Roletrail AI · http://${HOST}:${PORT}`);
