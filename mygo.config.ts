import { defineConfig } from "mygo-cli";

export default defineConfig({
  name: "Longform",
  slug: "longform",
  identifier: "net.tom6814.longform",
  version: "0.1.0",
  devUrl: "http://localhost:5173",
  devCommand: "cd web && npm run dev",
  buildCommand: "cd web && npm run build",
  frontendDist: "web/dist",
  bindings: "web/src/mygo.ts",
  out: "build",
});
