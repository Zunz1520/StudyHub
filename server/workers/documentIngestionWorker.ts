import dotenv from "dotenv";
import { createSupabaseAdminClient } from "../lib/supabaseAdmin";
import { runDocumentIngestionWorker } from "../documents/ingestionWorker";

const shutdownController = new AbortController();
const requestShutdown = () => shutdownController.abort();

process.once("SIGINT", requestShutdown);
process.once("SIGTERM", requestShutdown);

async function main(): Promise<void> {
  dotenv.config();
  const supabase = createSupabaseAdminClient();
  await runDocumentIngestionWorker(supabase, { signal: shutdownController.signal });
}

main().catch(() => {
  console.error("Document ingestion worker stopped after an unrecoverable error.");
  process.exitCode = 1;
});
