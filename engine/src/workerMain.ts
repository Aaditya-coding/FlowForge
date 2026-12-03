import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { startExecutionWorker } from "./worker/executionWorker";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Load local engine .env, root .env, or backend/.env without overriding explicit environment variables
dotenv.config({ path: path.resolve(__dirname, "../.env") });
dotenv.config({ path: path.resolve(__dirname, "../../.env") });
dotenv.config({ path: path.resolve(__dirname, "../../backend/.env") });

const worker = startExecutionWorker();
console.log("[engine] BullMQ worker listening on queue 'flowforge-workflow-executions'");

async function shutdown(signal: string) {
  console.log(`[engine] Received ${signal}, closing worker...`);
  await worker.close();
  process.exit(0);
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
