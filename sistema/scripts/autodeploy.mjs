import { readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

const repository = "ludimarcosta-netizen/Contas";
const ref = "refs/heads/main";
const token = process.env.CONTAS_DEPLOY_WEBHOOK_TOKEN;
if (!token || !process.env.DATA_FILE) throw new Error("Autodeploy do Contas não configurado.");

const response = await fetch(`https://api.github.com/repos/${repository}/commits/main`, {
  headers: { Accept: "application/vnd.github.sha", "User-Agent": "Contas-Dokploy" },
  signal: AbortSignal.timeout(10_000),
});
if (!response.ok) throw new Error(`Consulta ao GitHub retornou HTTP ${response.status}.`);
const sha = (await response.text()).trim();
if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error("GitHub retornou uma revisão inválida.");

const marker = join(dirname(process.env.DATA_FILE), "autodeploy-main.sha");
const previous = await readFile(marker, "utf8").catch(error => {
  if (error.code === "ENOENT") return "";
  throw error;
});

if (sha !== previous.trim()) {
  const url = `http://dokploy:3000/api/deploy/compose/${encodeURIComponent(token)}`;
  const deploy = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-GitHub-Event": "push" },
    signal: AbortSignal.timeout(10_000),
    redirect: "error",
    body: JSON.stringify({
      ref, after: sha,
      repository: { full_name: repository, clone_url: `https://github.com/${repository}.git` },
    }),
  }).catch(() => { throw new Error("Webhook interno do Dokploy indisponível."); });
  if (!deploy.ok) throw new Error(`Webhook interno retornou HTTP ${deploy.status}.`);
  const temporary = `${marker}.${process.pid}.tmp`;
  await writeFile(temporary, sha + "\n", { mode: 0o600 });
  await rename(temporary, marker);
  console.log(`Deploy solicitado para ${sha.slice(0, 12)}.`);
} else {
  console.log(`Main sem atualização desde o deploy solicitado de ${sha.slice(0, 12)}.`);
}
