const chunkSize = 8 * 1024 * 1024;
const origin = "https://video.bunnycdn.com";

function uploadUrl(value, base) {
  if (!value) throw new Error("O serviço não retornou o endereço de envio.");
  const url = new URL(value, base);
  if (url.origin !== origin || url.username || url.password) {
    throw new Error("Endereço de envio inválido.");
  }
  return url.href;
}

function check(response) {
  if (response.ok) return;
  const message = [400, 401, 403].includes(response.status)
    ? "O serviço recusou o envio. Selecione o arquivo novamente para renovar a autorização."
    : "Envio interrompido. Selecione o mesmo arquivo para retomar.";
  throw Object.assign(new Error(message), { status: response.status });
}

function offsetOf(response, length) {
  const offset = response.headers.get("Upload-Offset");
  if (!/^\d+$/.test(offset || "") || Number(offset) > length) {
    throw new Error("O serviço retornou uma posição de envio inválida.");
  }
  return Number(offset);
}

const metadata = (text) =>
  btoa(String.fromCharCode(...new TextEncoder().encode(text)));

// Re-selecting the same file resumes against the offset acknowledged by the server.
export async function uploadVideo(file, ticket, onProgress = () => {}) {
  if (!file?.size)
    throw new Error("Selecione um arquivo de vídeo com conteúdo.");
  const endpoint = uploadUrl(ticket.endpoint);
  const headers = { ...ticket.headers, "Tus-Resumable": "1.0.0" };
  const key = "mov:tus:" + headers.LibraryId + ":" + headers.VideoId;
  const fingerprint = JSON.stringify([file.name, file.size, file.lastModified]);
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem(key) || "null");
  } catch {
    throw new Error(
      "Habilite o armazenamento local do navegador para permitir a retomada.",
    );
  }
  if (saved && fingerprint !== saved.fingerprint) {
    throw new Error(
      "Já existe um envio para esta aula. Selecione o arquivo original para retomá-lo.",
    );
  }
  let resource = saved && uploadUrl(saved.url, endpoint);
  const request = (url, method, extra, body) =>
    fetch(url, {
      method,
      headers: { ...headers, ...extra },
      body,
      cache: "no-store",
      redirect: "error",
      credentials: "omit",
    });
  async function offsetFromServer() {
    const response = await request(resource, "HEAD");
    check(response);
    if (Number(response.headers.get("Upload-Length")) !== file.size) {
      throw new Error(
        "O tamanho do arquivo não corresponde ao envio iniciado.",
      );
    }
    return offsetOf(response, file.size);
  }
  let offset = 0;
  if (resource) {
    try {
      offset = await offsetFromServer();
    } catch (error) {
      if (![404, 410].includes(error.status)) throw error;
      localStorage.removeItem(key);
      resource = null;
    }
  }
  if (!resource) {
    const response = await request(endpoint, "POST", {
      "Upload-Length": String(file.size),
      "Upload-Metadata":
        "title " +
        metadata(file.name) +
        ",filetype " +
        metadata(file.type || "application/octet-stream"),
    });
    check(response);
    resource = uploadUrl(response.headers.get("Location"), endpoint);
    localStorage.setItem(key, JSON.stringify({ url: resource, fingerprint }));
  }
  const report = () => onProgress(Math.floor((100 * offset) / file.size));
  report();
  let retries = 0;
  while (offset < file.size) {
    try {
      const response = await request(
        resource,
        "PATCH",
        {
          "Content-Type": "application/offset+octet-stream",
          "Upload-Offset": String(offset),
        },
        file.slice(offset, offset + chunkSize),
      );
      check(response);
      const next = offsetOf(response, file.size);
      if (next <= offset)
        throw new Error("O serviço não confirmou o bloco enviado.");
      offset = next;
      retries = 0;
    } catch (error) {
      const transient =
        error instanceof TypeError ||
        [408, 409, 423, 429].includes(error.status) ||
        error.status >= 500;
      if (!transient || retries >= 3) throw error;
      await new Promise((resolve) =>
        setTimeout(resolve, 1000 * 2 ** retries++),
      );
      offset = await offsetFromServer();
    }
    report();
  }
  localStorage.removeItem(key);
}

let library;
function loadPlayer() {
  if (window.playerjs) return Promise.resolve(window.playerjs);
  if (!library) {
    library = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src =
        "https://assets.mediadelivery.net/playerjs/playerjs-latest.min.js";
      script.onload = () => resolve(window.playerjs);
      script.onerror = () => {
        library = null;
        script.remove();
        reject(new Error("Falha ao carregar o player. Abra a aula novamente."));
      };
      document.head.append(script);
    });
  }
  return library;
}

export async function mountPlayer(
  container,
  ticket,
  { start = 0, onTime = () => {} } = {},
) {
  const sdk = await loadPlayer();
  const frame = document.createElement("iframe");
  frame.title = "Gravação da aula";
  frame.allow = "autoplay; fullscreen; picture-in-picture; encrypted-media";
  frame.allowFullscreen = true;
  frame.referrerPolicy = "strict-origin-when-cross-origin";
  frame.className = "mov-player";
  frame.src = ticket.url;
  container.replaceChildren(frame);
  const player = new sdk.Player(frame);
  let ready = false;
  let position = start;
  player.on("ready", () => {
    ready = true;
    if (position > 0) player.setCurrentTime(position);
    player.on("timeupdate", ({ seconds, duration }) =>
      onTime(seconds, duration),
    );
  });
  return {
    seek(seconds) {
      position = seconds;
      if (ready) player.setCurrentTime(seconds);
    },
    destroy() {
      player.off("timeupdate");
      player.off("ready");
      frame.remove();
    },
  };
}
