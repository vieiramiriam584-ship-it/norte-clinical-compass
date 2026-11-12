# Norte Clinical Sync — reconstrução

- [x] Inspeção do ZIP e inventário
- [x] Banco, autenticação, RLS, auditoria
- [x] Importador (Base44 CSV/JSON, espaço Norte v1, Piru, backup v2) + testes
- [x] Motores: curvas PK/PD, interações, NLP, sinais vitais, linha do tempo + testes
- [x] Telas: substâncias, exposições, diário, linha do tempo, curvas, sinais vitais, interações, comparador, fontes, painel, inteligência, perfil, dados
- [x] Verificação ponta a ponta autenticada

## Fase 2 (master build prompt)
- [ ] Banco: biblioteca global (somente leitura), revisões por usuário, check-ins, chave canônica de interações
- [ ] Biblioteca de conhecimento farmacológico já populada (fontes regulatórias, dados ausentes marcados)
- [ ] Fluxo de revisão → aprovação → cópia pessoal → seletor de exposições; rascunhos pessoais
- [ ] Interações: chave canônica independente da ordem, sem autointeração, unificação de duplicatas preservando dados
- [ ] Exposições repetidas como série da mesma substância (não interação) + análise de padrão
- [ ] Gráficos e interações: todas as exposições residuais selecionadas, cursor temporal arrastável, painéis sincronizados, "O que acontece agora?", histórico de combinações
- [ ] Check-ins (rápido/completo/pós-exposição/programado), sliders 0–100, sintomas, sinais vitais, perfil individual observado (sem alterar referência)
- [ ] Polifarmácia, relatórios, auditoria, tema claro/escuro, busca global, navegação nova
- [ ] Testes (canônico, repetição, check-ins, biblioteca) e verificação ponta a ponta

## Aguardando o usuário
- [ ] Teste de isolamento com uma segunda conta real
- [ ] Importação dos registros reais do Base44 (aguarda exportações CSV/JSON)
- [ ] Publicação
