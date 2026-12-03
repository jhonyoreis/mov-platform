import http from "node:http";
import { readFile } from "node:fs/promises";
import {
  one,
  all,
  run,
  transaction,
  token,
  digest,
  hashPassword,
  matches,
} from "./db.mjs";
import * as video from "./video.mjs";

const DAY = 86400000;
const fail = (status, message) => {
  throw Object.assign(Error(message), { status });
};
function str(v, max = 240, min = 1) {
  if (typeof v !== "string" || v.trim().length < min || v.trim().length > max)
    fail(400, "Confira os campos informados.");
  return v.trim();
}
function email(v) {
  v = str(v, 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) fail(400, "E-mail inválido.");
  return v;
}
function password(v, min) {
  if (typeof v !== "string" || v.length < min || v.length > 256)
    fail(400, "Confira o tamanho da senha.");
  return v;
}
function seconds(v) {
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > 259200)
    fail(400, "Tempo inválido.");
  return v;
}
function id(v) {
  if (!Number.isSafeInteger(v) || v < 1) fail(400, "Identificador inválido.");
  return v;
}
function access(u, g) {
  const group = one("SELECT * FROM groups WHERE id=?", id(g));
  if (
    !group ||
    !(
      group.owner === u.id ||
      one("SELECT 1 FROM members WHERE gid=? AND user=?", g, u.id)
    )
  )
    fail(404, "Turma indisponível.");
  return group;
}
function lesson(u, l) {
  const row = one("SELECT * FROM lessons WHERE id=?", id(l));
  if (!row) fail(404, "Aula indisponível.");
  const g = access(u, row.gid);
  if (!row.published && g.owner !== u.id) fail(404, "Aula indisponível.");
  return row;
}
const attempts = new Map();
function limit(key) {
  const now = Date.now();
  if (attempts.size > 10000)
    for (const [k, v] of attempts) if (v.until < now) attempts.delete(k);
  let entry = attempts.get(key);
  if (!entry || entry.until < now)
    attempts.set(key, (entry = { n: 0, until: now + 600000 }));
  if (++entry.n > 40)
    fail(429, "Aguarde alguns minutos antes de tentar novamente.");
}
function session(res, user) {
  const value = token();
  run("DELETE FROM sessions WHERE expires<=?", Date.now());
  run(
    "INSERT INTO sessions VALUES(?,?,?)",
    digest(value),
    user,
    Date.now() + 14 * DAY,
  );
  cookie(res, value, 14 * 86400);
}
function cookie(res, value, age) {
  res.setHeader(
    "Set-Cookie",
    `mov=${value}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${age}${process.env.COOKIE_SECURE === "1" ? "; Secure" : ""}`,
  );
}
const uploads = new Map();
const attemptsKey = (req) => req.socket.remoteAddress;
async function action(a, b, u, req, res, key) {
  if (a === "login" || a === "accept") {
    limit(attemptsKey(req));
    const mail = email(b.email);
    const user = one("SELECT * FROM users WHERE email=?", mail);
    const pass = password(b.password, a === "accept" && !user ? 12 : 1);
    if (a === "login") {
      if (!user || !(await matches(pass, user.password)))
        fail(401, "E-mail ou senha incorretos.");
      session(res, user.id);
      return {};
    }
    const code = digest(str(b.token, 128));
    const invite = () =>
      one(
        "SELECT * FROM invites WHERE token=? AND email=? AND expires>?",
        code,
        mail,
        Date.now(),
      );
    if (!invite()) fail(400, "Convite inválido ou expirado para este e-mail.");
    if (
      user &&
      (user.role !== "student" || !(await matches(pass, user.password)))
    )
      fail(403, "Use a senha da conta de aluno existente.");
    const hash = user ? null : await hashPassword(pass);
    return transaction(() => {
      const i = invite();
      if (!i) fail(400, "Convite já utilizado.");
      const uid =
        user?.id ||
        Number(
          run(
            "INSERT INTO users(name,email,password,role) VALUES(?,?,?,?)",
            str(b.name, 120),
            mail,
            hash,
            "student",
          ).lastInsertRowid,
        );
      run("INSERT OR IGNORE INTO members VALUES(?,?)", i.gid, uid);
      run("DELETE FROM invites WHERE token=?", code);
      session(res, uid);
      return {};
    });
  }
  if (!u) fail(401, "Entre para continuar.");
  if (a === "logout") {
    run("DELETE FROM sessions WHERE token=?", key);
    cookie(res, "", 0);
    return {};
  }
  if (a === "me")
    return {
      user: u,
      groups: all(
        "SELECT id,name FROM groups WHERE owner=? OR id IN (SELECT gid FROM members WHERE user=?) ORDER BY name",
        u.id,
        u.id,
      ),
    };
  if (a === "createGroup") {
    if (u.role !== "coach") fail(403, "Acesso do coach.");
    return {
      id: Number(
        run(
          "INSERT INTO groups(name,owner) VALUES(?,?)",
          str(b.name, 100),
          u.id,
        ).lastInsertRowid,
      ),
    };
  }
  const g = access(u, b.gid);
  const own = g.owner === u.id;
  const checkLesson = (l) => {
    const row = lesson(u, l);
    if (row.gid !== g.id) fail(404, "Aula indisponível.");
    return row;
  };
  if (a === "board") {
    const lessons = all(
      `SELECT l.id,l.title,l.module,l.published,l.publishedAt,(l.video IS NOT NULL) AS hasVideo,p.seconds,p.updated FROM lessons l LEFT JOIN progress p ON p.lesson=l.id AND p.user=? WHERE l.gid=? AND (l.published=1 OR ?) ORDER BY l.publishedAt DESC,l.id DESC`,
      u.id,
      g.id,
      Number(own),
    );
    const events = all(
      `SELECT e.id,e.title,e.starts,e.url,l.id AS lesson FROM events e LEFT JOIN lessons l ON l.id=e.lesson AND (l.published=1 OR ?) WHERE e.gid=? ORDER BY e.starts`,
      Number(own),
      g.id,
    );
    return { lessons, events };
  }
  if (a === "posts")
    return all(
      `SELECT p.*,u.name,l.title FROM posts p JOIN users u ON u.id=p.user LEFT JOIN lessons l ON l.id=p.lesson WHERE p.gid=? AND (p.lesson IS NULL OR l.published=1 OR ?) AND (? IS NULL OR p.id<?) AND (?=0 OR (p.lesson IS NOT NULL AND p.answer IS NULL)) ORDER BY p.id DESC LIMIT 50`,
      g.id,
      Number(own),
      b.before ?? null,
      b.before ?? null,
      Number(!!b.pending),
    );
  if (a === "post") {
    const l = b.lesson ? checkLesson(b.lesson) : null;
    run(
      "INSERT INTO posts(gid,user,body,created,lesson,seconds) VALUES(?,?,?,?,?,?)",
      g.id,
      u.id,
      str(b.body, 3000),
      Date.now(),
      l?.id ?? null,
      l && b.seconds != null ? seconds(b.seconds) : null,
    );
    return {};
  }
  if (a === "detail") {
    const l = checkLesson(b.lesson);
    return {
      ...l,
      video: !!l.video,
      chapters: JSON.parse(l.chapters),
      files: all("SELECT id,name FROM files WHERE lesson=?", l.id),
      seconds:
        one(
          "SELECT seconds FROM progress WHERE user=? AND lesson=?",
          u.id,
          l.id,
        )?.seconds || 0,
    };
  }
  if (["progress", "play", "status"].includes(a)) {
    const l = checkLesson(b.lesson);
    if (a === "progress") {
      run(
        "INSERT OR REPLACE INTO progress VALUES(?,?,?,?)",
        u.id,
        l.id,
        seconds(b.seconds),
        Date.now(),
      );
      return {};
    }
    if (!l.video) fail(409, "Esta aula ainda não tem vídeo.");
    return a === "status"
      ? video.videoStatus(l.video)
      : video.playbackTicket(l.video);
  }
  if (!own) fail(403, "Acesso do coach.");
  if (a === "roster")
    return {
      members: all(
        "SELECT u.id,u.name,u.email FROM users u JOIN members m ON m.user=u.id WHERE m.gid=?",
        g.id,
      ),
      invites: all(
        "SELECT email,expires FROM invites WHERE gid=? AND expires>?",
        g.id,
        Date.now(),
      ),
    };
  if (a === "invite") {
    const mail = email(b.email),
      code = token();
    transaction(() => {
      run("DELETE FROM invites WHERE gid=? AND email=?", g.id, mail);
      run(
        "INSERT INTO invites VALUES(?,?,?,?)",
        digest(code),
        g.id,
        mail,
        Date.now() + 7 * DAY,
      );
    });
    return { code };
  }
  if (a === "revoke") {
    run("DELETE FROM invites WHERE gid=? AND email=?", g.id, email(b.email));
    return {};
  }
  if (a === "remove") {
    transaction(() => {
      run(
        "DELETE FROM invites WHERE gid=? AND email=(SELECT email FROM users WHERE id=?)",
        g.id,
        id(b.user),
      );
      run("DELETE FROM members WHERE gid=? AND user=?", g.id, b.user);
    });
    return {};
  }
  if (a === "saveLesson") {
    const chapters = b.chapters;
    if (!Array.isArray(chapters) || chapters.length > 300)
      fail(400, "Capítulos inválidos.");
    const list = chapters
      .map((c) => ({ title: str(c.title), seconds: seconds(c.seconds) }))
      .sort((a, b) => a.seconds - b.seconds);
    const fields = [
      str(b.title),
      str(b.module),
      str(b.description, 6000, 0),
      JSON.stringify(list),
    ];
    if (b.lesson) {
      checkLesson(b.lesson);
      run(
        "UPDATE lessons SET title=?,module=?,description=?,chapters=? WHERE id=?",
        ...fields,
        b.lesson,
      );
      return { id: b.lesson };
    }
    return {
      id: Number(
        run(
          "INSERT INTO lessons(title,module,description,chapters,gid) VALUES(?,?,?,?,?)",
          ...fields,
          g.id,
        ).lastInsertRowid,
      ),
    };
  }
  if (a === "publish") {
    checkLesson(b.lesson);
    run(
      "UPDATE lessons SET published=?,publishedAt=CASE WHEN published=0 AND ?=1 THEN ? ELSE publishedAt END WHERE id=?",
      Number(!!b.publish),
      Number(!!b.publish),
      Date.now(),
      b.lesson,
    );
    return {};
  }
  if (a === "attach") {
    checkLesson(b.lesson);
    const bytes = Buffer.from(str(b.data, 7 * 1024 * 1024), "base64");
    if (!bytes.length || bytes.length > 5 * 1024 * 1024)
      fail(400, "Limite de 5 MB por material.");
    run(
      "INSERT INTO files(lesson,name,bytes) VALUES(?,?,?)",
      b.lesson,
      str(b.name),
      bytes,
    );
    return {};
  }
  if (a === "upload") {
    const l = checkLesson(b.lesson);
    let vid = l.video;
    if (!vid) {
      if (!uploads.has(l.id)) {
        const create = video
          .createUpload(l.title)
          .then(({ id }) => {
            run(
              "UPDATE lessons SET video=? WHERE id=? AND video IS NULL",
              id,
              l.id,
            );
            return checkLesson(l.id).video;
          })
          .finally(() => uploads.delete(l.id));
        uploads.set(l.id, create);
      }
      vid = await uploads.get(l.id);
    }
    return video.uploadTicket(vid);
  }
  if (a === "event") {
    let url;
    try {
      url = new URL(b.url);
    } catch {
      fail(400, "Link de encontro inválido.");
    }
    if (
      url.protocol !== "https:" ||
      !Number.isSafeInteger(b.starts) ||
      !Number.isFinite(new Date(b.starts).getTime())
    )
      fail(400, "Informe link HTTPS e data válida.");
    const l = b.lesson ? checkLesson(b.lesson).id : null;
    if (b.event) {
      if (
        !run(
          "UPDATE events SET title=?,starts=?,url=?,lesson=? WHERE id=? AND gid=?",
          str(b.title),
          b.starts,
          url.href,
          l,
          id(b.event),
          g.id,
        ).changes
      )
        fail(404, "Encontro indisponível.");
    } else
      run(
        "INSERT INTO events(gid,title,starts,url,lesson) VALUES(?,?,?,?,?)",
        g.id,
        str(b.title),
        b.starts,
        url.href,
        l,
      );
    return {};
  }
  if (a === "answer") {
    if (
      !run(
        "UPDATE posts SET answer=? WHERE gid=? AND id=? AND lesson IS NOT NULL",
        str(b.answer, 3000),
        g.id,
        id(b.post),
      ).changes
    )
      fail(404, "Pergunta indisponível.");
    return {};
  }
  fail(404, "Operação desconhecida.");
}
const assets = {
  "/": ["./index.html", "text/html"],
  "/app.js": ["./public/app.js", "text/javascript"],
  "/style.css": ["./public/style.css", "text/css"],
  "/video.js": ["./public/video.js", "text/javascript"],
};
export const server = http.createServer(async (req, res) => {
  try {
    const path = req.url.split("?")[0];
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; script-src 'self' https://assets.mediadelivery.net; frame-src https://player.mediadelivery.net https://iframe.mediadelivery.net; connect-src 'self' https://video.bunnycdn.com; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    );
    const key = digest(
      req.headers.cookie?.match(/(?:^|;\s*)mov=([a-f0-9]{64})(?:;|$)/)?.[1] ||
        "",
    );
    const u = one(
      "SELECT u.id,u.name,u.email,u.role FROM users u JOIN sessions s ON s.user=u.id WHERE s.token=? AND s.expires>?",
      key,
      Date.now(),
    );
    if (req.method === "GET" && Object.hasOwn(assets, path)) {
      const [file, mime] = assets[path];
      res.setHeader("Content-Type", mime + "; charset=utf-8");
      res.end(await readFile(new URL(file, import.meta.url)));
      return;
    }
    if (req.method === "GET" && /^\/file\/\d+$/.test(path)) {
      if (!u) fail(401, "Entre para continuar.");
      const f = one(
        "SELECT id,lesson,name FROM files WHERE id=?",
        Number(path.slice(6)),
      );
      if (!f) fail(404, "Arquivo indisponível.");
      lesson(u, f.lesson);
      res.setHeader(
        "Content-Disposition",
        "attachment; filename*=UTF-8''" + encodeURIComponent(f.name),
      );
      res.setHeader("Content-Type", "application/octet-stream");
      res.end(
        Buffer.from(one("SELECT bytes FROM files WHERE id=?", f.id).bytes),
      );
      return;
    }
    if (req.method !== "POST" || !path.startsWith("/api/"))
      fail(404, "Página indisponível.");
    if (
      req.headers["content-type"]?.split(";")[0] !== "application/json" ||
      (req.headers.origin &&
        new URL(req.headers.origin).host !== req.headers.host)
    )
      fail(403, "Origem inválida.");
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > (path === "/api/attach" ? 8 * 1024 * 1024 : 128 * 1024))
        fail(413, "Conteúdo muito grande.");
      chunks.push(chunk);
    }
    let body;
    try {
      body = JSON.parse(Buffer.concat(chunks));
    } catch {
      fail(400, "JSON inválido.");
    }
    if (!body || typeof body !== "object" || Array.isArray(body))
      fail(400, "Formato inválido.");
    const result = await action(path.slice(5), body, u, req, res, key);
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify(result));
  } catch (err) {
    const status = err.status || 500;
    res.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
    });
    res.end(
      JSON.stringify({
        error:
          status === 500 ? "Falha ao processar a solicitação." : err.message,
      }),
    );
  }
});
server.listen(
  Number(process.env.PORT ?? 3000),
  process.env.HOST || "127.0.0.1",
  () =>
    console.log(
      "Mov em http://" + server.address().address + ":" + server.address().port,
    ),
);
