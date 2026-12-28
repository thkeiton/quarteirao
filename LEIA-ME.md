# Quarteirão: FPS em blocos nas cidades do Brasil (web + Android)

## O que mudou nesta versão (as funções do jogo são as mesmas)
1. **4G/5G:** se a ligação direta entre os celulares falhar, o jogo usa sozinho uma rota reserva
   (servidores MQTT públicos, mensagens cifradas). Não precisa contratar servidor.
2. **Anfitrião com o app minimizado:** a partida continua contando.
3. **Granada:** todos veem. Também corrigidos os tiros dos bots, que os convidados não viam nem ouviam.
4. **Código:** o multiplayer agora faz parte do código-fonte (`src/online.js` e `src/net/`).
5. **Sem download de biblioteca na hora:** o PeerJS vai embutido.
6. **Celular:** tela deitada e cheia, tela sempre ligada, botão voltar, som pausa ao minimizar, aviso para deitar.
7. **Menu:** o botão JOGAR aparece sem rolar; opções e multiplayer abrem com um toque.

## Anúncios (Google AdMob)
Só no app Android: um anúncio de tela cheia quando a partida termina, com pelo menos 1 minuto entre dois.
Sair no meio da partida ou abrir o app não mostra anúncio. O site continua sem anúncios.
Seus códigos ficam em `admob.json`.

- **Mensagem de consentimento (obrigatória):** no AdMob, **Privacidade e mensagens > Regulamentações europeias >
  Criar**, escolha o app, informe `https://thkeiton.github.io/quarteirao/privacidade.html` e **publique**.
  Sem ela, o app da loja não pede anúncios.
- **APK de teste** mostra anúncios de teste. O `.aab` mostra anúncios de verdade: **não clique nos seus**, e
  cadastre os celulares da equipe em **AdMob > Configurações > Dispositivos de teste**. Clique próprio pode
  bloquear a conta.
- **Depois de publicar na loja:** vincule o app no AdMob à ficha da Play Store e aguarde a análise. Até lá
  os anúncios podem ser limitados.
- **app-ads.txt:** crie o repositório público `thkeiton.github.io` com o arquivo `app-ads.txt` contendo a linha
  `google.com, pub-2265296181060939, DIRECT, f08c47fec0942fa0`, ligue o Pages nele e informe
  `https://thkeiton.github.io` como site do desenvolvedor na Play Console.

## Publicar (use um computador para enviar os arquivos)

### 1. Colocar no GitHub
1. Crie uma conta em github.com e um repositório novo, **público** (ex.: `quarteirao`).
2. Descompacte o `quarteirao-android.zip`. No repositório: **Add file > Upload files**, arraste **o conteúdo**
   da pasta (não o .zip) e confirme em **Commit changes**.
3. Confira se existe o arquivo `.github/workflows/build.yml`. Se não subiu, use **Add file > Create new file**,
   digite esse nome completo e cole o conteúdo do arquivo.

### 2. Cadastrar a chave de assinatura
Siga o `LEIA-ANTES.txt` do arquivo `quarteirao-chave.zip`. **Nunca envie a chave para o repositório.**

### 3. Colocar seu e-mail e ligar o site
1. Edite `docs/contato.txt` e escreva o e-mail de contato (ele aparece na política de privacidade).
2. **Settings > Pages > Deploy from a branch**, ramo `main`, pasta `/docs`. O jogo também fica jogável nesse endereço.

### 4. Gerar o app
1. Aba **Actions > Gerar app Android > Run workflow**. Espere ficar verde.
2. Abra a execução e baixe o arquivo em **Artifacts**. Dentro dele:
   - `quarteirao-playstore.aab`: é o que vai para a Play Store;
   - `quarteirao-teste.apk`: para testar no celular. Se o Android bloquear a instalação, use o teste interno
     da Play Console. Desinstale o de teste antes de instalar a versão da loja.

Se a execução ficar vermelha, abra o passo com o X, copie as últimas linhas e me envie.

### 5. Play Console (play.google.com/console)
1. Crie a conta (US$ 25, uma vez) e verifique a identidade.
   - **Organização** (recomendado se a TeR tiver CNPJ): pede o número D-U-N-S, que é gratuito.
   - **Pessoal:** antes de publicar, exige teste fechado com pelo menos 12 pessoas por 14 dias seguidos.
2. Crie o app "Quarteirão" (jogo, grátis) e preencha a página com `store/FICHA-DA-LOJA.md`.
3. Em **Teste interno**, envie o `.aab` e teste em celulares de verdade (lista abaixo).
4. Depois, teste fechado (se a conta for pessoal) e produção.

**Atualizações:** mude os arquivos no GitHub; cada execução gera um número de versão maior.

## O que testar em celulares de verdade antes de publicar
- [ ] Escolher uma cidade e carregar o mapa
- [ ] Sala com um celular no Wi-Fi e outro no 4G/5G
- [ ] Anfitrião recebe uma ligação ou troca de app e volta
- [ ] Botão voltar, minimizar, bloquear a tela
- [ ] 15 minutos de jogo: travamentos e aquecimento

## Limitações
- Nada foi testado em celular real, com o servidor de mapas real nem com os servidores públicos de
  multiplayer: o ambiente de desenvolvimento não os alcança. Os testes usaram celulares simulados,
  servidores locais e mapas fictícios.
- A compilação no GitHub ainda não foi executada; o projeto Android foi gerado e conferido, mas não compilado.
- Os servidores gratuitos (mapas, PeerJS, MQTT) não garantem disponibilidade. A rota reserva tem mais atraso.
- Se o Android encerrar o app do anfitrião por ficar muito tempo minimizado, a sala cai.

## Para quem for programar
`npm ci && node build.mjs` gera `dist/quarteirao.html`, `www/` (conteúdo do app) e `docs/` (site).
Android local: Node 24, Java 21 e Android Studio; `npx cap add android && node scripts/android-setup.mjs`.
Testes (Python com Playwright e Chrome): `run.py`, `v2.py`, `edge.py`, `mp.py`, `mobile.py`, `ads.py` em `test/`.
Arte da loja: `scripts/make-art.py` e `scripts/make-banner.py`.

Créditos dos mapas: © contribuidores do OpenStreetMap · © OpenMapTiles · OpenFreeMap.
Nome, arte e sons próprios; não use "CS", "Counter-Strike" ou "Minecraft" na página da loja.
