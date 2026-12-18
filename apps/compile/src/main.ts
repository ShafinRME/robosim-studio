// Entry point: `pnpm --filter @robosim/compile start` (inside the Docker image: `node src/main.ts`).

import { readConfig } from "./config.ts";
import { createArduinoCompiler } from "./runner.ts";
import { createService } from "./server.ts";

const config = readConfig();
const server = createService({ config, compiler: createArduinoCompiler(config), warmUp: true });

server.listen(config.port, config.host, () => {
  process.stdout.write(
    JSON.stringify({
      event: "listening",
      port: config.port,
      toolchain: config.toolchain,
      origins: config.allowedOrigins,
    }) + "\n",
  );
});

// Render stops an instance with SIGTERM: finish the running request, then leave.
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.once(signal, () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 10_000).unref();
  });
}
