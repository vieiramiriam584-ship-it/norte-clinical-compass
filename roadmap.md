# Norte Clinical Sync — reconstrução

## Formulações, doses e PK/PD — 20/11/2026
- [x] Auditoria de catálogo, esquema real, defaults e consumidores (registro em docs).
- [ ] Editor de produtos e doses documentais com proveniência, concorrência e legado preservado.
- [ ] Migração aditiva, snapshot de administração e conversões condicionais.
- [ ] Motor independente parametrizado, integração progressiva e inspeção da curva.
- [ ] Testes numéricos/integridade, verificação da interface e relatório; sem publicação.

## Paciente único por conta — solicitação atual
- [ ] Perfil persistente em Configurações, escolha legada e exclusão não destrutiva confirmada.
- [ ] Navegação e escopo único em diário/importação, gráficos, interações e interpretação.
- [ ] Persistência de interações, gráficos com registros e testes fictícios sem alterar dados reais.
- [ ] Verificação e commit; sem publicação.

## PharmaCore — solicitação atual
- [ ] Diagnóstico e comparação de integridade dos registros existentes (sem migração ou alteração clínica automática).
- [ ] Enquadramento Auto, navegação temporal e administrações independentes no prontuário e gráfico compartilhado.
- [ ] Elegibilidade PK conservadora, fases documentais separadas e resumo canônico de redoses.
- [ ] Editor temporal integrado, unidades na mesma linha, validação local e manutenção dos campos avançados.
- [ ] Testes de regressão, verificação autenticada desktop/celular e preservação após recarga.
- [ ] Modelos multicompartimentais/metabólitos e revisão científica integral: somente com parâmetros e evidências adequados.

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
