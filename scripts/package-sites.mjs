import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const dist = path.join(root, "dist");
const server = path.join(dist, "server");
const metadata = path.join(dist, ".openai");

fs.mkdirSync(server, { recursive: true });
fs.mkdirSync(metadata, { recursive: true });
fs.copyFileSync(path.join(root, ".openai", "hosting.json"), path.join(metadata, "hosting.json"));

const worker = `export default {
  async fetch(request, env) {
    const response = await env.ASSETS.fetch(request);
    if (response.status !== 404) return response;
    const url = new URL(request.url);
    if (request.method === "GET" && !url.pathname.includes(".")) {
      return env.ASSETS.fetch(new Request(new URL("/", url), request));
    }
    return response;
  }
};
`;

fs.writeFileSync(path.join(server, "index.js"), worker);
