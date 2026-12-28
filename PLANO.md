# Quarteirão — plano

## Etapas
1. Fonte de mapas e base de cidades
2. Arquitetura e regras
3. Mapa real -> mundo em blocos
4. Jogabilidade FPS
5. Testes no navegador e correções
6. Revisão e entrega

## Decisões
- Entrega: um único arquivo .html (three.js embutido). A página publicada no Claude bloqueia acesso a
  servidores externos, então o mapa real não carregaria lá.
- Servidor de mapas principal: OpenFreeMap (dados do OpenStreetMap, sem chave e sem limite anunciado).
- Reserva: Overpass API (exige Referer: falha ao abrir o arquivo direto, funciona se hospedado).
- Último recurso: cidade de treino fictícia, avisada como tal.
- Cidades: 5.571 municípios embutidos (kelvins/municipios-brasileiros, MIT). Sem geocodificação.
- Onde o OpenStreetMap não tem construções, o jogo gera casas ao longo das ruas reais (avisado na tela).
- Arte, sons, nome e armas originais (estilo blocos + tiro tático, sem material de outros jogos).
- Modo: rodadas, loja por teclas numéricas, bots aliados e adversários.

## Versão Android (27/12/2026)
- Multiplayer levado para o código-fonte: ligação direta (PeerJS) + reserva por MQTT público, cifrada (sem TURN pago).
- App com Capacitor 9; pasta android/ é gerada na nuvem (scripts/android-setup.mjs + GitHub Actions).
- appId br.com.quarteirao.fps. Chave de envio fora do repositório.
- Pendente: compilar no GitHub, testar em celulares reais, publicar.

## Anúncios (27/12/2026)
- AdMob, só no app Android: anúncio intersticial no fim da partida, depois de 1,5 s de placar, com os botões travados
  até fechar; intervalo mínimo de 60 s; nunca ao abrir o app, ao sair ou no meio da partida (`src/ads.js`).
- Consentimento pela plataforma do Google (UMP) e botão "Opções de anúncios" onde for exigido.
- APK de teste com anúncios de teste; pacote da loja com anúncios reais (sem mexer no fluxo do GitHub).
- Multiplayer: na tela final, a tolerância sem sinal sobe para 3 minutos, para ninguém cair durante o anúncio.
- Conferido com AdMob simulado (`test/ads.py`, 24 verificações). Falta compilar no GitHub e testar no celular.
