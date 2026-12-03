const { chromium } = await import(process.env.MOV_PLAYWRIGHT || "playwright");
const { mkdtemp, rm } = await import("node:fs/promises");
const { tmpdir } = await import("node:os");
const { join } = await import("node:path");
const { randomUUID } = await import("node:crypto");
const { spawn } = await import("node:child_process");
const { once } = await import("node:events");
const dir = await mkdtemp(join(tmpdir(), "mov-browser-"));
process.env.MOV_DB = join(dir, "browser.sqlite");
const { db, run, one, hashPassword } = await import("../db.mjs");
const password = randomUUID();
run(
  "INSERT INTO users(name,email,password,role) VALUES(?,?,?,?)",
  "Coach Teste",
  "coach@example.invalid",
  await hashPassword(password),
  "coach",
);
const server = spawn(process.execPath, ["server.mjs"], {
  env: {
    ...process.env,
    PORT: "0",
    HOST: "127.0.0.1",
    BUNNY_LIBRARY_ID: "1",
    BUNNY_EMBED_KEY: randomUUID(),
    BUNNY_API_KEY: randomUUID(),
  },
  stdio: ["ignore", "pipe", "inherit"],
});
let browser;
try {
  const base = (await once(server.stdout, "data"))[0]
    .toString()
    .trim()
    .split(" ")
    .at(-1);
  browser = await chromium.launch({
    executablePath: process.env.MOV_BROWSER,
    headless: true,
  });
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  p.setDefaultTimeout(6000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  async function fits(page) {
    if (
      !(await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ))
    )
      throw Error("Overflow horizontal");
  }
  await p.goto(base);
  await p.getByLabel("E-mail", { exact: true }).fill("coach@example.invalid");
  await p.screenshot({ path: join(dir, "login.png") });
  await p.getByLabel("Senha", { exact: true }).fill(password);
  await p.getByRole("button", { name: "Entrar", exact: true }).click();
  await p.getByLabel("Nome da turma").fill("Mentoria de desenvolvimento");
  await p.getByRole("button", { name: "Criar turma" }).click();
  await p.getByRole("button", { name: "Criar aula" }).click();
  await p.getByLabel("Título", { exact: true }).fill("Escuta e presença");
  await p.getByLabel("Módulo", { exact: true }).fill("Autoconhecimento");
  await p
    .getByLabel("Capítulos, um por linha")
    .fill("0:00:00 Abertura\n1:40:00 Exercício");
  await p.getByRole("button", { name: "Salvar rascunho" }).click();
  await p.getByRole("button", { name: "Publicar para a turma" }).click();
  await p.getByRole("button", { name: "Voltar ao rascunho" }).waitFor();
  await p.getByRole("button", { name: "Painel", exact: true }).click();
  await p.getByRole("button", { name: "Agendar encontro" }).click();
  await p.getByLabel("Nome do encontro").fill("Prática de escuta");
  await p.getByLabel("Data e hora local").fill("2027-12-16T18:00");
  await p.getByLabel("Link da sala").fill("https://example.org/sala");
  await p
    .getByLabel("Gravação vinculada")
    .selectOption({ label: "Escuta e presença" });
  await p.getByRole("button", { name: "Salvar encontro" }).click();
  await p.getByText("Prática de escuta", { exact: true }).waitFor();
  await p.getByRole("button", { name: "Painel", exact: true }).click();
  await p.getByLabel("E-mail do aluno").fill("aluna@example.invalid");
  await p.getByRole("button", { name: "Gerar convite" }).click();
  const url = await p.getByLabel("Link de convite").inputValue();
  await fits(p);
  await p.screenshot({ path: join(dir, "coach.png") });
  // An in-memory SDK double drives the normal chapter and progress callbacks.
  run(
    "UPDATE lessons SET video=? WHERE title=?",
    randomUUID(),
    "Escuta e presença",
  );
  const m = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  m.on("pageerror", (e) => errors.push(e.message));
  m.setDefaultTimeout(6000);
  await m.route("**/api/status", (route) =>
    route.fulfill({ json: { ready: true, state: "Pronto", progress: 100 } }),
  );
  await m.route("https://player.mediadelivery.net/**", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: "<title>Player simulado</title>",
    }),
  );
  await m.route("https://assets.mediadelivery.net/**", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `
window.playerjs={Player:class{
  on(event,cb){if(event==='ready')queueMicrotask(cb);else this.update=cb;}
  setCurrentTime(seconds){this.update?.({seconds,duration:21600});}
  off(){}
}};
`,
    }),
  );
  await m.goto(url);
  await m.getByLabel("Seu nome").fill("Aluna de teste");
  await m.getByLabel("E-mail", { exact: true }).fill("aluna@example.invalid");
  await m.getByLabel("Senha", { exact: true }).fill(password);
  await m.getByRole("button", { name: "Entrar na turma" }).click();
  await m.getByRole("heading", { name: "Início", exact: true }).waitFor();
  await fits(m);
  await m.screenshot({ path: join(dir, "aluno.png") });
  await m.getByRole("button", { name: "Aulas", exact: true }).click();
  await m.getByLabel("Buscar aulas").fill("autoconhecimento");
  await m.getByRole("button", { name: "Abrir aula" }).click();
  await m.getByText("Consultando processamento…").waitFor({ state: "hidden" });
  await m.locator("#vstatus:empty").waitFor({ state: "attached" });
  await m.getByRole("button", { name: "1:40:00 · Exercício" }).click();
  await m.locator("#at").getByText("1:40:00").waitFor();
  await m.getByLabel("Sua pergunta").fill("Como praticar a escuta?");
  await m.getByRole("checkbox").check();
  await m.getByRole("button", { name: "Enviar pergunta" }).click();
  await m.getByText("Pergunta enviada à comunidade da turma.").waitFor();
  await fits(m);
  await p.getByRole("button", { name: "Painel", exact: true }).click();
  await p.getByText("Responder", { exact: true }).click();
  await p.getByLabel("Sua resposta").fill("Reserve um minuto para ouvir.");
  await p.getByRole("button", { name: "Salvar resposta" }).click();
  await p.getByText("Todas as perguntas estão em dia.").waitFor();
  await m.bringToFront();
  await m.evaluate(() => window.scrollTo(0, 0));
  await m.getByRole("button", { name: "Comunidade", exact: true }).tap();
  await m.getByText("Reserve um minuto para ouvir.").waitFor();
  await m
    .getByRole("button", { name: "Escuta e presença · 1:40:00" })
    .waitFor();
  if (one("SELECT seconds FROM progress")?.seconds !== 6000)
    throw Error("Progresso não persistiu");
  for (const width of [320, 375, 412, 768, 1440]) {
    await m.setViewportSize({ width, height: 860 });
    await fits(m);
  }
  if (errors.length) throw Error(errors.join("\n"));
  console.log(
    "OK · navegador: dois perfis, convite, aula, capítulos, publicação, agenda, busca, pergunta e resposta; layout de 320 a 1440 px.",
  );
} finally {
  await browser?.close();
  const closed = once(server, "exit");
  server.kill();
  await closed;
  db.close();
  await rm(dir, { recursive: true, force: true });
}
