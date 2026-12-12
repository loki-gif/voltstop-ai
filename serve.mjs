import { preview } from "vite";
for (const [i, name] of ["shell", "planner", "driver", "cafe"].entries()) {
  const server = await preview({
    configFile: "vite.config.ts",
    root: "apps/" + name,
    preview: { port: 5173 + i, strictPort: true },
  });
  server.printUrls();
}
