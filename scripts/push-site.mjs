import fs from "node:fs";
import path from "node:path";
import git from "isomorphic-git";
import http from "isomorphic-git/http/node";

const dir = process.cwd();
const url = process.env.SITES_REMOTE_URL;
const token = process.env.SITES_PUSH_TOKEN;
const branch = process.env.SITES_BRANCH || "main";

if (!url || !token) throw new Error("Missing temporary Sites repository credentials.");

if (!fs.existsSync(path.join(dir, ".git"))) {
  await git.init({ fs, dir, defaultBranch: branch });
}

const matrix = await git.statusMatrix({ fs, dir });
for (const [filepath, head, workdir, stage] of matrix) {
  if (workdir === 0) await git.remove({ fs, dir, filepath });
  else if (head !== workdir || stage !== workdir) await git.add({ fs, dir, filepath });
}

await git.commit({
  fs,
  dir,
  message: "Build Ledger expense tracker",
  author: { name: "Codex", email: "codex@openai.com" },
});

try {
  await git.addRemote({ fs, dir, remote: "sites", url });
} catch {
  await git.setConfig({ fs, dir, path: "remote.sites.url", value: url });
}

await git.push({
  fs,
  http,
  dir,
  remote: "sites",
  ref: branch,
  remoteRef: branch,
  force: true,
  headers: { Authorization: `Bearer ${token}` },
  onAuth: () => ({ username: "token", password: token }),
});

process.stdout.write(await git.resolveRef({ fs, dir, ref: "HEAD" }));
