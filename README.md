# Mov

Plataforma de mentoria em desenvolvimento humano com quatro áreas para o aluno — Início, Aulas, Agenda e Comunidade — e um painel de gestão para o coach. Cada turma tem seu próprio catálogo, encontros e conversa.

## Rodar localmente

Instale o Node.js 24 LTS com npm. Na raiz do repositório, execute no PowerShell:

```powershell
Copy-Item .env.example .env
npm run coach
npm start
```

No macOS ou Linux, use `cp .env.example .env` no primeiro passo. Se o PowerShell bloquear scripts npm, use `npm.cmd`. A aplicação usa módulos nativos do Node e inicia sem instalar pacotes.

O comando de cadastro pede nome, e-mail e senha em um terminal interativo. Use pelo menos 12 caracteres. Abra [o Mov local](http://127.0.0.1:3000) e entre com essa conta. O banco é criado automaticamente no primeiro cadastro ou na inicialização. Para cadastrar outro coach, repita o comando. Cada coach administra as próprias turmas.

### Experimentar com o celular

No arquivo privado `.env`, use `HOST=0.0.0.0` e reinicie o servidor. Conecte o telefone e o computador à mesma rede privada e, no navegador, abra `http://IP-LOCAL-DO-COMPUTADOR:3000`. No Windows, `ipconfig` mostra o IPv4 da interface Wi-Fi. O firewall precisa permitir a porta escolhida nessa rede. Acesse também o painel pelo endereço da rede ao gerar convites: o link usa a origem aberta pelo coach. Use dados fictícios para ensaios em HTTP. Para uso com alunos, sirva a aplicação por HTTPS.

## Primeiro percurso

1. No **Painel**, crie uma turma. Em **Acesso à turma**, informe o e-mail do aluno, gere o convite e compartilhe o link pelo canal de sua escolha. O link vale sete dias e é consumido na ativação. Uma nova emissão substitui o convite anterior daquele e-mail na mesma turma.
2. Use **Criar aula** para salvar título, módulo, descrição e capítulos. Cada linha de capítulo tem o formato `1:05:30 Nome do capítulo`. Abra o rascunho para adicionar arquivos de até 5 MiB, enviar a gravação e publicar. A aula pode ser publicada só com materiais. O coach pode editar os detalhes ou voltar ao rascunho.
3. Em **Agendar encontro**, informe a data e a hora locais e o link HTTPS da sala. Depois, em **Agenda → Editar**, selecione a aula com a gravação. O aluno só recebe o vínculo quando a aula estiver publicada.
4. Abra o convite em outro perfil de navegador, informe o e-mail convidado e cadastre a senha. Quem já tem conta de aluno usa a senha existente para ingressar em outra turma. A turma ativa pode ser alterada no seletor superior.
5. Em **Aulas**, pesquise por título ou módulo, abra a gravação e selecione um capítulo. O Mov salva a posição na conta durante a reprodução e ao sair da aula. O cartão **Continuar assistindo** abre a última aula assistida a partir dessa posição.
6. Envie uma mensagem pela **Comunidade** ou uma pergunta na aula. Ao marcar o tempo, o link na publicação reabre a aula naquele ponto. O coach pode responder pelo painel ou filtrar as pendências na comunidade.
7. Para encerrar o acesso, remova o aluno da turma no painel. A próxima consulta ao servidor já exige uma matrícula válida. Arquivos baixados continuam no dispositivo e um ticket de vídeo já emitido tem validade curta.

## Stack e armazenamento

**Node.js + SQLite + HTML, CSS e JavaScript nativos.** Essa escolha permite manter um único serviço e um banco em arquivo. A interface usa fontes do sistema e carrega o SDK do player apenas ao abrir uma aula com gravação. O envio do vídeo segue direto ao provedor. Os materiais menores ficam no SQLite e passam pela mesma autorização da aula em cada download.

- `server.mjs` serve a interface, a API e os materiais. As operações verificam sessão, turma, publicação e propriedade no servidor.
- `db.mjs` cria as tabelas e fornece transações. As senhas usam scrypt com salt individual. Convites e sessões usam tokens aleatórios, guardados como hashes no banco. A sessão expira em 14 dias e o cookie usa HttpOnly e SameSite.
- `coach.mjs` cadastra o coach localmente. `public/app.js` implementa os dois perfis.
- `video.mjs` e `public/video.js` cuidam da API do Bunny Stream, autorização limitada por vídeo, envio retomável e controle do player.

### Ambiente e dados privados

| Variável | Uso |
| --- | --- |
| `HOST`, `PORT` | Endereço e porta. O padrão é `127.0.0.1:3000`. |
| `MOV_DB` | Caminho persistente do banco. Padrão: `data/mov.sqlite`. |
| `COOKIE_SECURE` | Use `1` ao servir por HTTPS. Para teste HTTP local, deixe desativado. |
| `BUNNY_LIBRARY_ID`, `BUNNY_API_KEY`, `BUNNY_EMBED_KEY` | Biblioteca de vídeo e chaves privadas descritas no guia de vídeo. |

O servidor precisa de um processo Node persistente e armazenamento local gravável. Para rodar para uma turma, configure HTTPS por proxy reverso, preserve o cabeçalho Host e coloque o banco em um volume privado persistente, fora de pastas sincronizadas. Para fazer uma cópia simples, pare o processo e copie o diretório completo do banco, incluindo os arquivos auxiliares que existirem. Os vídeos ficam na biblioteca Bunny.

O Git ignora `.env`, bancos SQLite, dados locais e saídas de teste. Mantenha senhas, cópias do banco, URLs assinadas, convites ativos e arquivos de alunos fora dos commits.

## Gravações de até seis horas

Siga o [guia de configuração e validação do Bunny Stream](VIDEO.md) para habilitar reprodução adaptativa, proteger os arquivos distribuídos e enviar o primeiro vídeo. Sem credenciais, contas, turmas, aulas, capítulos, materiais, encontros, comunidade e gestão funcionam localmente. O envio informa que é preciso configurar a biblioteca.

## Testes

```sh
npm test
```

A suíte cria um banco temporário, inicia o servidor em uma porta local livre e testa convites, sessões, rascunhos, publicações, materiais, agenda, progresso em duas sessões, respostas e revogação. Usa duas turmas com coaches e alunos distintos para validar as restrições. Os testes de vídeo usam respostas simuladas do Bunny e verificam assinatura, processamento e retomada após interrupção.

Para repetir o teste de interface com Playwright e Chromium:

```sh
npm install --no-save --package-lock=false playwright
npx playwright install chromium
node tests/browser.mjs
```

O teste de navegador usa dados descartáveis e um player simulado. Exercita os dois perfis, navegação por toque, capítulos, perguntas com tempo e larguras entre 320 e 1440 pixels. Para usar um Chromium ou Edge instalado, defina `MOV_BROWSER` com o caminho do executável.

A execução de entrega usou Edge em computador com emulação de viewport móvel. Safari em iPhone físico e Chrome em Android físico ainda precisam de validação. Transferência integral de uma gravação real de seis horas, transcodificação, qualidade adaptativa e proteção da CDN configurada dependem de uma biblioteca Bunny ativa.
