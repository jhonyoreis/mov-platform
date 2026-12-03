const app = document.querySelector("#app");
let user,
  groups = [],
  gid,
  board,
  view = "Início",
  player,
  current,
  epoch = 0,
  timer,
  onlyPending = false;
let invite = new URLSearchParams(location.hash.slice(1)).get("convite");
if (invite) history.replaceState(null, "", location.pathname);
const $ = (s) => document.querySelector(s);
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const formData = (f) => Object.fromEntries(new FormData(f));
const brand =
  '<div class="brand" aria-label="Mov"><i class="mark" aria-hidden="true"></i>mov</div>';
const time = (s) =>
  new Date(s).toLocaleString("pt-BR", {
    dateStyle: "medium",
    timeStyle: "short",
  });
const stamp = (s) =>
  [Math.floor(s / 3600), Math.floor(s / 60) % 60, Math.floor(s) % 60]
    .map((v, i) => (i ? String(v).padStart(2, "0") : v))
    .join(":");
const button = (label, action, n = "", cls = "") =>
  `<button type="button" class="${cls}" data-action="${action}" data-id="${n}">${esc(label)}</button>`;
const field = (name, title, type = "text", value = "", extra = "required") =>
  `<label>${title}<input type="${type}" name="${name}" value="${esc(value)}" ${extra}></label>`;
const area = (name, title, value = "", extra = 'required maxlength="3000"') =>
  `<label>${title}<textarea name="${name}" ${extra}>${esc(value)}</textarea></label>`;
const submit = (label) => `<button class="primary">${label}</button>`;
const card = (title, body) =>
  `<section class="card"><h2>${esc(title)}</h2>${body}</section>`;
function note(msg) {
  $("#notice").textContent = msg;
  clearTimeout(note.timer);
  note.timer = setTimeout(() => ($("#notice").textContent = ""), 6500);
}
async function api(a, b = {}, keepalive = false) {
  const r = await fetch("/api/" + a, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ gid, ...b }),
    keepalive,
  });
  const d = await r.json();
  if (!r.ok) {
    if (r.status === 401 && user && a !== "login") {
      user = null;
      gate();
    }
    throw Error(d.error);
  }
  return d;
}
function art() {
  const canvas = $("canvas");
  if (!canvas) return;
  const draw = () => {
    const w = canvas.clientWidth,
      h = canvas.clientHeight,
      scale = Math.min(devicePixelRatio, 2);
    canvas.width = w * scale;
    canvas.height = h * scale;
    const c = canvas.getContext("2d");
    c.scale(scale, scale);
    for (let j = 0; j < 84; j++) {
      c.beginPath();
      c.strokeStyle = `rgba(205,219,193,${0.14 + (0.27 * j) / 84})`;
      for (let i = 0; i <= 170; i++) {
        const x = i / 170,
          y =
            h *
            (0.68 +
              j * 0.008 -
              0.47 *
                Math.exp(-((x - 0.78) ** 2) / 0.045) *
                Math.cos(j * 0.019 + x * 2 - 1.6) -
              0.26 * Math.sin(4.8 * x + j * 0.023));
        if (i) c.lineTo(x * w, y);
        else c.moveTo(x * w, y);
      }
      c.stroke();
    }
  };
  draw();
  const obs = new ResizeObserver(() => {
    if (!canvas.isConnected) {
      obs.disconnect();
      return;
    }
    draw();
  });
  obs.observe(canvas);
}
function gate() {
  clearPlayer();
  user = null;
  app.innerHTML = `<div class="gate"><section class="scene">${brand}<canvas aria-hidden="true"></canvas><div><p class="eyebrow">Mentoria Mov</p><h2>Desenvolvimento humano.</h2></div></section><section class="auth"><div><h1>${invite ? "Ativar convite" : "Entrar no Mov"}</h1><p class="muted">${invite ? "Use o e-mail que recebeu o convite. Se já participa de outra turma, informe sua senha atual." : "Acesse sua turma, suas aulas e seus encontros."}</p><form id="auth">${invite ? field("name", "Seu nome") : ""}${field("email", "E-mail", "email", "", 'required autocomplete="email"')}${field("password", "Senha", "password", "", `required maxlength="256" autocomplete="${invite ? "new-password" : "current-password"}"`)}${invite ? "<small>Para uma conta nova, use pelo menos 12 caracteres.</small>" : ""}${submit(invite ? "Entrar na turma" : "Entrar")}</form><p class="muted">${invite ? "" : "Primeiro acesso? Abra o link de convite do seu coach."}</p></div></section></div>`;
  art();
}
const icons = {
  Início: "M3 10l9-7 9 7v10h-6v-7H9v7H3z",
  Aulas: "M3 5h7l2 2 2-2h7v14h-7l-2 2-2-2H3z",
  Agenda: "M3 6h18v15H3z M7 3v6m10-6v6M3 11h18",
  Comunidade: "M3 4h18v13H9l-6 4z",
  Painel: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
};
function shell(title, body) {
  app.innerHTML = `<div class="shell"><aside>${brand}<nav aria-label="Áreas">${Object.entries(
    icons,
  )
    .filter(([k]) => k !== "Painel" || user.role === "coach")
    .map(
      ([k, path]) =>
        `<button data-nav="${k}" class="${view === k || (view === "Aula" && k === "Aulas") ? "active" : ""}"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="${path}"/></svg>${k}</button>`,
    )
    .join(
      "",
    )}</nav><div class="account"><strong>${esc(user.name)}</strong><small>${user.role === "coach" ? "Coach" : "Aluno"}</small>${button("Sair", "logout")}</div></aside><div class="space"><header class="top"><span class="eyebrow">${user.role === "coach" ? "Área do coach" : "Área do aluno"}</span>${groups.length ? `<select id="group" aria-label="Turma ativa">${groups.map((g) => `<option value="${g.id}" ${gid === g.id ? "selected" : ""}>${esc(g.name)}</option>`).join("")}</select>` : ""}</header><div class="wrap"><header class="heading"><p class="eyebrow">${esc(groups.find((g) => g.id === gid)?.name || "Mov Mentoria")}</p><h1>${esc(title)}</h1></header>${body}</div></div></div>`;
  art();
}
async function loadMe(prefer) {
  const data = await api("me");
  user = data.user;
  groups = data.groups;
  gid = groups.find((g) => g.id === (prefer || gid))?.id || groups[0]?.id;
  await show(user.role === "coach" ? "Painel" : "Início");
}
function clearPlayer() {
  clearInterval(timer);
  const saved = current?.dirty ? saveTime(current) : undefined;
  current = null;
  if (player) {
    player.destroy();
    player = null;
  }
  return saved;
}
function saveTime(c) {
  c.dirty = false;
  return api(
    "progress",
    { gid: c.gid, lesson: c.id, seconds: c.pos },
    true,
  ).catch((e) => {
    c.dirty = true;
    note(e.message);
  });
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden && current?.dirty) saveTime(current);
});
window.addEventListener("pagehide", () => {
  if (current?.dirty) saveTime(current);
});
function lessonRow(l) {
  return `<article class="row spread rowitem"><div><small>${esc(l.module)}${l.published ? "" : " · Rascunho"}</small><h3>${esc(l.title)}</h3></div>${button("Abrir aula", "lesson", l.id)}</article>`;
}
function eventRow(e) {
  return `<article class="stack rowitem"><div><time>${esc(time(e.starts))}</time><h3>${esc(e.title)}</h3></div><div class="actions"><a class="btn" target="_blank" rel="noopener noreferrer" href="${esc(e.url)}">Entrar no encontro</a>${e.lesson ? button("Ver gravação", "lesson", e.lesson) : ""}${user.role === "coach" ? button("Editar", "editEvent", e.id) : ""}</div></article>`;
}
function home() {
  const last = board.lessons.find((l) => l.published && l.hasVideo),
    next = board.events.find((e) => e.starts >= Date.now()),
    resume = board.lessons
      .filter((l) => l.updated && l.published)
      .sort((a, b) => b.updated - a.updated)[0];
  shell(
    "Início",
    `<section class="hero scene"><canvas aria-hidden="true"></canvas><p class="eyebrow">Última gravação</p><div class="stack"><h2>${esc(last?.title || "As gravações da sua turma aparecerão aqui.")}</h2>${last ? `<div>${button("Assistir à aula", "lesson", last.id, "accent")}</div>` : ""}</div></section><div class="cols">${card("Continuar assistindo", resume ? `<p>${esc(resume.title)} · ${stamp(resume.seconds)}</p><div>${button("Retomar aula", "lesson", resume.id)}</div>` : '<p class="muted">Seu progresso aparece aqui quando você assiste a uma aula.</p>')}${card("Próximo encontro", next ? eventRow(next) : '<p class="muted">Nenhum encontro agendado.</p>')}</div>`,
  );
}
function catalog() {
  shell(
    "Aulas",
    `<label class="search">Buscar aulas<input type="search" id="search" placeholder="Título ou módulo"></label><div class="card" id="catalog"></div>`,
  );
  filter();
}
function filter() {
  const q = $("#search").value.toLocaleLowerCase("pt-BR");
  const rows = board.lessons.filter((l) =>
    (l.title + " " + l.module).toLocaleLowerCase("pt-BR").includes(q),
  );
  $("#catalog").innerHTML =
    rows.map(lessonRow).join("") || "<p>Nenhuma aula encontrada.</p>";
}
async function show(v) {
  const serial = ++epoch;
  await clearPlayer();
  if (serial !== epoch) return;
  view = v;
  if (!gid) {
    shell(
      v,
      user.role === "coach"
        ? groupForm()
        : "<p>Você ainda não tem acesso a uma turma. Abra um convite do seu coach.</p>",
    );
    return;
  }
  const data = await api("board");
  if (serial !== epoch) return;
  board = data;
  if (v === "Início") home();
  if (v === "Aulas") catalog();
  if (v === "Agenda")
    shell(
      "Agenda",
      card(
        "Encontros da turma",
        data.events.map(eventRow).join("") ||
          "<p>Nenhum encontro agendado.</p>",
      ),
    );
  if (v === "Comunidade") {
    const p = await api("posts", { pending: onlyPending });
    if (serial === epoch) community(p);
  }
  if (v === "Painel") {
    const [r, p] = await Promise.all([
      api("roster"),
      api("posts", { pending: true }),
    ]);
    if (serial === epoch) panel(r, p);
  }
  window.scrollTo(0, 0);
}
function postRow(p) {
  return `<article class="stack rowitem"><div class="row spread"><strong>${esc(p.name)}</strong><time>${esc(time(p.created))}</time></div>${p.lesson ? `<div>${button(p.title + (p.seconds != null ? " · " + stamp(p.seconds) : ""), "questionLesson", p.id)} <span class="pill">${p.answer ? "Respondida" : "Pendente"}</span></div>` : ""}<p class="copy">${esc(p.body)}</p>${p.answer ? `<div class="reply"><strong>Resposta do coach</strong><p class="copy">${esc(p.answer)}</p></div>` : ""}${user.role === "coach" && p.lesson ? `<details><summary>${p.answer ? "Editar resposta" : "Responder"}</summary><form class="replyForm" data-post="${p.id}">${area("answer", "Sua resposta", p.answer)}${submit("Salvar resposta")}</form></details>` : ""}</article>`;
}
let shownPosts = [];
function community(p) {
  shownPosts = p;
  shell(
    "Comunidade",
    card(
      "Conversa da turma",
      `<form id="post">${area("body", "Mensagem")}${submit("Enviar mensagem")}</form>`,
    ) +
      card(
        "Publicações",
        `<div>${button(onlyPending ? "Mostrar todas" : "Ver perguntas pendentes", "pending")}</div><div class="stack" id="feed">${p.map(postRow).join("") || "<p>Nenhuma publicação por aqui.</p>"}</div>${p.length === 50 ? button("Carregar anteriores", "more") : ""}`,
      ),
  );
}
function groupForm() {
  return card(
    "Criar turma",
    `<form id="newGroup">${field("name", "Nome da turma")}${submit("Criar turma")}</form>`,
  );
}
function panel(r, p) {
  shownPosts = p;
  shell(
    "Painel do coach",
    `<div class="cols">${card("Conteúdo", `<p class="muted">${board.lessons.length} aula(s) nesta turma</p><div class="actions">${button("Criar aula", "newLesson", "", "primary")}${button("Ver aulas", "catalog")}</div>`)}${card("Agenda", `<p class="muted">${board.events.length} encontro(s) nesta turma</p><div class="actions">${button("Agendar encontro", "newEvent", "", "primary")}${button("Ver agenda", "agenda")}</div>`)}</div>${card("Perguntas pendentes", p.map(postRow).join("") || '<p class="muted">Todas as perguntas estão em dia.</p>')}${card("Acesso à turma", `<form id="invite">${field("email", "E-mail do aluno", "email")}${submit("Gerar convite")}</form><div id="invlink"></div>${r.invites.map((i, n) => `<div class="row spread rowitem"><span>${esc(i.email)} · convite aberto</span><button data-revoke="${esc(i.email)}">Cancelar convite</button></div>`).join("")}${r.members.map((m) => `<div class="row spread rowitem"><span><strong>${esc(m.name)}</strong><br>${esc(m.email)}</span>${button("Remover acesso", "remove", m.id)}</div>`).join("")}`)}${groupForm()}`,
  );
}

function lessonForm(l = {}) {
  view = "Painel";
  shell(
    l.id ? "Editar aula" : "Criar aula",
    card(
      "Detalhes da aula",
      `<form id="lessonForm" data-id="${l.id || ""}">${field("title", "Título", "text", l.title)}${field("module", "Módulo", "text", l.module)}${area("description", "Descrição", l.description, 'maxlength="6000"')}${area("chapters", "Capítulos, um por linha", l.chapters?.map((c) => stamp(c.seconds) + " " + c.title).join("\n"), 'placeholder="0:00:00 Abertura&#10;0:05:30 Exercício"')}<small>Informe hora:minuto:segundo e o título de cada capítulo.</small>${submit(l.id ? "Salvar alterações" : "Salvar rascunho")}</form>`,
    ),
  );
}
function eventForm(e = {}) {
  const dt = e.starts ? new Date(e.starts) : null;
  const local = dt
    ? new Date(dt.getTime() - dt.getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 16)
    : "";
  shell(
    e.id ? "Editar encontro" : "Agendar encontro",
    card(
      "Detalhes do encontro",
      `<form id="eventForm" data-id="${e.id || ""}">${field("title", "Nome do encontro", "text", e.title)}${field("starts", "Data e hora local", "datetime-local", local)}${field("url", "Link da sala (HTTPS)", "url", e.url)}<label>Gravação vinculada<select name="lesson"><option value="">Sem gravação</option>${board.lessons.map((l) => `<option value="${l.id}" ${e.lesson === l.id ? "selected" : ""}>${esc(l.title)}</option>`).join("")}</select></label>${submit("Salvar encontro")}</form>`,
    ),
  );
}
let activeLesson;
async function openLesson(id, start = null) {
  const serial = ++epoch;
  await clearPlayer();
  if (serial !== epoch) return;
  view = "Aula";
  const l = await api("detail", { lesson: id });
  if (serial !== epoch) return;
  activeLesson = l;
  const coach = user.role === "coach";
  shell(
    l.title,
    `<div class="row"><span class="pill">${esc(l.module)}</span>${coach ? `<small>${l.published ? "Publicada" : "Rascunho"}</small>` : ""}</div>${card("Gravação", `<div class="player" id="player"></div><p id="vstatus" class="muted">${l.video ? "Consultando processamento…" : "Gravação ainda não disponível."}</p>${l.description ? `<p class="copy">${esc(l.description)}</p>` : ""}`)}<div class="cols">${card("Capítulos", l.chapters.map((c) => button(stamp(c.seconds) + " · " + c.title, "seek", c.seconds)).join("") || '<p class="muted">Sem capítulos cadastrados.</p>')}${card("Materiais", l.files.map((f) => `<a class="btn" href="/file/${f.id}" download>${esc(f.name)}</a>`).join("") || '<p class="muted">Sem materiais anexados.</p>')}</div>${card("Perguntar ao coach", `<form id="question">${area("body", "Sua pergunta")}<label class="check"><input name="marked" type="checkbox"> Marcar o tempo do vídeo <span id="at">${stamp(start ?? l.seconds)}</span></label>${submit("Enviar pergunta")}</form>`)}${coach ? card("Gerenciar aula", `<div class="actions">${button("Editar detalhes", "editLesson")}${button(l.published ? "Voltar ao rascunho" : "Publicar para a turma", "publish", "", "primary")}</div><form id="attachment">${field("file", "Adicionar material (até 5 MB)", "file")}${submit("Anexar material")}</form><form id="upload">${field("file", "Gravação", "file", "", 'required accept="video/*"')}<progress max="100" value="0" aria-label="Envio da gravação"></progress><span id="percent"></span>${submit("Enviar ou retomar vídeo")}</form>`) : ""}`,
  );
  current = { id, gid, pos: start ?? l.seconds, dirty: false };
  const c = current;
  if (l.video) {
    async function prepare() {
      const status = await api("status", { lesson: id, gid: c.gid });
      if (serial !== epoch) return;
      $("#vstatus").textContent = status.state + " · " + status.progress + "%";
      if (!status.ready) {
        if (!status.state.includes("Falha"))
          timer = setTimeout(
            () => prepare().catch((e) => note(e.message)),
            15000,
          );
        return;
      }
      const [{ mountPlayer }, ticket] = await Promise.all([
        import("/video.js"),
        api("play", { lesson: id, gid: c.gid }),
      ]);
      if (serial !== epoch) return;
      let saved = Date.now();
      const handle = await mountPlayer($("#player"), ticket, {
        start: c.pos,
        onTime(s) {
          if (current !== c || !Number.isFinite(s)) return;
          c.pos = s;
          c.dirty = true;
          $("#at").textContent = stamp(s);
          if (Date.now() - saved >= 8000) {
            saved = Date.now();
            saveTime(c);
          }
        },
      });
      if (serial !== epoch) {
        handle.destroy();
        return;
      }
      player = handle;
      $("#vstatus").textContent = "";
    }
    prepare().catch((e) => {
      if (serial === epoch) $("#vstatus").textContent = e.message;
    });
  }
  window.scrollTo(0, 0);
}
function parseChapters(text) {
  return text
    .split("\n")
    .filter((s) => s.trim())
    .map((line) => {
      const m = line.trim().match(/^(\d{1,2}):([0-5]\d):([0-5]\d)\s+(.+)$/);
      if (!m) throw Error("Use o formato 0:05:30 Título para os capítulos.");
      return { seconds: (+m[1] * 60 + +m[2]) * 60 + +m[3], title: m[4] };
    });
}
async function click(el) {
  if (el.dataset.nav) {
    await show(el.dataset.nav);
    return;
  }
  if (el.hasAttribute("data-revoke")) {
    await api("revoke", { email: el.dataset.revoke });
    await show("Painel");
    return;
  }
  const n = Number(el.dataset.id);
  switch (el.dataset.action) {
    case "logout":
      await clearPlayer();
      await api("logout");
      gate();
      break;
    case "newLesson":
      lessonForm();
      break;
    case "editLesson":
      clearPlayer();
      ++epoch;
      lessonForm(activeLesson);
      break;
    case "catalog":
      await show("Aulas");
      break;
    case "agenda":
      await show("Agenda");
      break;
    case "newEvent":
      eventForm();
      break;
    case "editEvent":
      eventForm(board.events.find((e) => e.id === n));
      break;
    case "lesson":
      await openLesson(n);
      break;
    case "seek":
      if (player) player.seek(n);
      else note("Aguarde a disponibilidade do vídeo.");
      break;
    case "questionLesson": {
      const p = shownPosts.find((p) => p.id === n);
      await openLesson(p.lesson, p.seconds);
      break;
    }
    case "pending":
      onlyPending = !onlyPending;
      await show("Comunidade");
      break;
    case "more": {
      const p = await api("posts", {
        before: shownPosts.at(-1).id,
        pending: onlyPending,
      });
      shownPosts.push(...p);
      $("#feed").insertAdjacentHTML("beforeend", p.map(postRow).join(""));
      if (p.length < 50) el.remove();
      break;
    }
    case "remove":
      if (confirm("Remover o acesso deste aluno à turma?")) {
        await api("remove", { user: n });
        await show("Painel");
      }
      break;
    case "publish":
      await api("publish", {
        lesson: activeLesson.id,
        publish: !activeLesson.published,
      });
      await openLesson(activeLesson.id);
      break;
  }
}
async function submitForm(f) {
  const d = formData(f);
  if (f.classList.contains("replyForm")) {
    await api("answer", { post: +f.dataset.post, answer: d.answer });
    await show(view);
    return;
  }
  switch (f.id) {
    case "auth":
      await api(invite ? "accept" : "login", { ...d, token: invite });
      invite = null;
      await loadMe();
      break;
    case "newGroup": {
      const g = await api("createGroup", d);
      await loadMe(g.id);
      break;
    }
    case "invite": {
      const r = await api("invite", d);
      await show("Painel");
      $("#invlink").innerHTML =
        `<label>Link de convite · válido por 7 dias<input readonly value="${esc(location.origin + "/#convite=" + r.code)}"></label><small>Compartilhe este link com o aluno convidado.</small>`;
      $("#invlink input").select();
      break;
    }
    case "lessonForm": {
      const r = await api("saveLesson", {
        ...d,
        lesson: +f.dataset.id,
        chapters: parseChapters(d.chapters),
      });
      await openLesson(r.id);
      break;
    }
    case "eventForm":
      await api("event", {
        ...d,
        starts: new Date(d.starts).getTime(),
        event: +f.dataset.id,
        lesson: +d.lesson,
      });
      await show("Agenda");
      break;
    case "post":
      await api("post", d);
      onlyPending = false;
      await show("Comunidade");
      break;
    case "question":
      await api("post", {
        body: d.body,
        lesson: activeLesson.id,
        seconds: d.marked ? Math.floor(current.pos) : null,
      });
      f.reset();
      note("Pergunta enviada à comunidade da turma.");
      break;
    case "attachment": {
      if (!d.file.size || d.file.size > 5 * 1024 * 1024)
        throw Error("Selecione um arquivo de até 5 MB.");
      const data = await new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(r.result.split(",")[1]);
        r.onerror = () => reject(Error("Falha ao ler material."));
        r.readAsDataURL(d.file);
      });
      await api("attach", { lesson: activeLesson.id, name: d.file.name, data });
      await openLesson(activeLesson.id);
      break;
    }
    case "upload": {
      const lesson = activeLesson.id;
      const serial = epoch;
      const ticket = await api("upload", { lesson });
      const { uploadVideo } = await import("/video.js");
      await uploadVideo(d.file, ticket, (p) => {
        f.querySelector("progress").value = p;
        f.querySelector("#percent").textContent = p + "% enviado";
      });
      if (serial === epoch) await openLesson(lesson);
      break;
    }
  }
}
app.addEventListener("submit", async (e) => {
  e.preventDefault();
  const b = e.submitter;
  if (b) b.disabled = true;
  try {
    await submitForm(e.target);
  } catch (e) {
    note(e.message);
  } finally {
    if (b) b.disabled = false;
  }
});
app.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-action],[data-nav],[data-revoke]");
  if (!b) return;
  b.disabled = true;
  try {
    await click(b);
  } catch (e) {
    note(e.message);
  } finally {
    b.disabled = false;
  }
});
app.addEventListener("input", (e) => {
  if (e.target.id === "search") filter();
});
app.addEventListener("change", (e) => {
  if (e.target.id === "group") {
    gid = +e.target.value;
    show(user.role === "coach" ? "Painel" : "Início").catch((e) =>
      note(e.message),
    );
  }
});
if (invite) gate();
else
  loadMe().catch((e) => {
    gate();
    if (e.message !== "Entre para continuar.") note(e.message);
  });
