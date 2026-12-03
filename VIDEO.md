# Vídeo no Mov

O Bunny Stream recebe o arquivo diretamente do navegador do coach, gera as versões para reprodução adaptativa e as entrega pelo player incorporado. O servidor do Mov guarda o identificador associado à aula. Uma gravação de seis horas cabe no limite documentado de 72 horas, desde que o arquivo também respeite o máximo de 230 GB. [Especificações de vídeo](https://bunny.net/docs/stream/video-specification)

## Configurar uma biblioteca

1. Crie uma Video Library no Bunny Stream. Habilite H.264 e múltiplas resoluções, por exemplo 360p, 480p, 720p e 1080p. O player escolhe a qualidade de acordo com a conexão e as versões disponíveis.
2. Em **Security**, habilite **Embed View Token Authentication** para exigir assinatura no iframe e **CDN Token Authentication** para proteger o acesso direto aos arquivos da distribuição. Configure **Allowed Domains** com o host do Mov, habilite **Block Direct URL File Access** e desabilite download de originais e MP4 fallback para esta biblioteca. Para ensaios, use um host de teste autorizado na biblioteca. [Configuração de segurança](https://bunny.net/docs/stream/security-options)
3. Na raiz do Mov, acrescente ao arquivo privado `.env` os campos abaixo. O ID numérico e a chave da API estão em **API** na biblioteca. A chave de assinatura do iframe fica em **Security → Token authentication key**. Reinicie o servidor depois de preencher as três variáveis. [Assinatura de reprodução](https://bunny.net/docs/stream/token-authentication)

```dotenv
BUNNY_LIBRARY_ID=
BUNNY_API_KEY=
BUNNY_EMBED_KEY=
```

## Enviar e assistir

Selecione a gravação na aula do painel do coach. O navegador envia blocos de até 8 MiB via TUS e mostra a porcentagem confirmada. Se fechar a aba ou perder a conexão, volte à mesma aula no mesmo navegador e selecione o mesmo arquivo. O navegador guarda o endereço de retomada e confere a posição no serviço antes de prosseguir. A nova autorização de envio continua associada ao identificador da aula. O processamento é acompanhado consultando o estado no provedor. [Envio retomável](https://bunny.net/docs/stream/tus-resumable-uploads)

Ao abrir uma aula, o servidor verifica o acesso e emite uma URL assinada com dez minutos para abrir o iframe. Ao reabrir a aula, o Mov gera outra assinatura. URLs emitidas são credenciais temporárias e continuam válidas até o vencimento. O SDK do player carrega sob demanda e comunica o tempo em segundos para capítulos, perguntas e histórico. [Controle de reprodução](https://bunny.net/docs/stream/playback-api)

## Validação

`node --test tests/video.test.mjs` exercita geração de tickets, leitura do estado de processamento e retomada de envio a partir de um bloco confirmado com respostas simuladas.

A validação de ponta a ponta depende de uma biblioteca Bunny ativa e das três credenciais. Com a biblioteca configurada, envie uma gravação de seis horas, interrompa após o primeiro bloco, retome e aguarde a codificação. Confira a reprodução e a troca de qualidade em conexão limitada, a retomada em outro aparelho e os capítulos próximos ao fim. Em janela privada, verifique a recusa do iframe sem assinatura e do manifesto HLS direto. Confirme também que um aluno de outra turma não consegue obter um novo ticket da aula.
