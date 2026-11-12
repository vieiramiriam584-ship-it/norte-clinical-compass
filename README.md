# Norte Clinical Compass

@secret:LOGO_DEV_PUBLISHABLE_KEY # NORTE CLINICAL SYNC — RECONSTRUÇÃO INTEGRAL, MIGRAÇÃO E EVOLUÇÃO DA PLATAFORMA

## MISSÃO

Você está recebendo um arquivo ZIP exportado de um projeto Base44 que contém a implementação do Norte Clinical Sync.

Sua missão é reconstruir, modernizar, completar e aprimorar integralmente essa plataforma no Lovable, utilizando o arquivo enviado como referência principal da implementação existente.

Não quero uma landing page, protótipo, redesign superficial ou demonstração de funcionalidades.

Quero um sistema full-stack funcional, integrado, persistente, inteligente, expansível e com todos os módulos conectados entre si.

**Considere esta tarefa uma migração de plataforma acompanhada de uma reconstrução arquitetural e funcional.**

O projeto deve manter a identidade e os recursos existentes, mas corrigir limitações, implementar sistemas ausentes e ampliar significativamente suas capacidades.

Você tem liberdade para melhorar a arquitetura, organização visual, banco de dados, componentes, algoritmos, experiência de usuário e estrutura interna.

Não perca funcionalidades existentes. Não substitua recursos reais por dados fictícios.

---

# 1. PRIMEIRA ETAPA: INSPECIONAR COMPLETAMENTE O ZIP

Antes de implementar:

1. Extraia e examine integralmente o arquivo ZIP.
2. Identifique o framework, componentes, páginas, rotas, estilos, entidades, funções, integrações e recursos.
3. Identifique o que está funcional, parcialmente funcional, incompleto ou quebrado.
4. Identifique todas as dependências do Base44.
5. Localize os modelos de dados, relacionamentos, regras de acesso e componentes de interface.
6. Identifique os módulos de farmacologia, psicofarmacologia, curvas, interações, diário e sinais vitais.
7. Identifique os recursos existentes que precisam ser preservados.
8. Prepare uma estratégia de migração compatível com a nova arquitetura Lovable.

Não remova funcionalidades simplesmente porque dependem do Base44. Reimplemente-as usando a infraestrutura disponível no novo projeto.

Não deixe chamadas ao Base44 sem tratamento. Substitua integrações antigas por serviços equivalentes no novo backend.

Mantenha o código organizado em módulos, serviços, componentes reutilizáveis e tipos compartilhados.

## Regra de compatibilidade

A migração deve preservar a lógica de negócio, os campos, os dados, os relacionamentos e os comportamentos importantes do aplicativo original.

Não faça uma reconstrução simplificada.

Não descarte telas ou campos que pareçam redundantes antes de compreender sua função.

---

# 2. PRESERVAÇÃO E MIGRAÇÃO DOS DADOS — PRIORIDADE MÁXIMA

Existem registros reais na base original que precisam ser preservados.

O inventário conhecido das entidades principais é:

| Entidade | Registros encontrados |
|---|---:|
| Substance | 8 |
| DoseEntry | 16 |
| VitalSign | 2 |
| InteractionRule | 7 |
| ClinicalProfile | 1 |
| ToleranceRecord | 0 |
| JournalEntry | 0 |
| EvidenceSource | 0 |

Existem registros associados a dois proprietários diferentes.

Não misture esses registros entre usuários.

Não remova o vínculo de propriedade e não transforme dados privados em dados públicos.

## Entidades originais a preservar ou adaptar

### Substance

Campos importantes:

- name
- generic
- synonyms
- brands
- drug_class
- subclasses
- mechanism
- targets
- indications
- forms
- routes
- presentation
- release
- profile_notes
- source_links
- source_status
- tags
- notes
- contraindications
- warnings
- emergency_signs
- archived
- demo
- pk_events
- curve_profiles
- benefits
- adverse
- safety
- interactions
- evidence
- advanced

### DoseEntry

Preservar:

- substance_id
- substance_name
- amount
- unit
- formulation
- route
- at
- context
- notes
- effects
- tolerance_context
- is_dose_estimate
- is_unknown_dose
- hidden_in_timeline
- session_id
- source_label
- external_source_id
- tags
- volume_ml
- alcohol_beverage_name
- alcohol_abv_percent
- alcohol_consumed_volume_ml
- alcohol_ethanol_grams

### VitalSign

Preservar:

- sys
- dia
- hr
- at
- position
- notes

### InteractionRule

Preservar:

- participants
- with_label
- type
- mechanism
- severity
- evidence
- caution
- source
- reviewed_at
- domain
- evidence_quality
- dose_relation
- time_relation
- route_formulation_relation
- possible_benefits
- possible_harms
- cardiovascular_effects
- other_effects
- evidence_summary
- limitations
- references

### Outras entidades

Também manter:

- ToleranceRecord
- JournalEntry
- EvidenceSource
- ClinicalProfile

Os modelos devem ser adaptados, quando necessário, mas suas informações originais devem continuar disponíveis.

## Regra essencial sobre o ZIP

Não presuma que o ZIP contenha todos os registros do banco de dados.

Se os registros não estiverem no arquivo, crie um importador próprio para JSON ou CSV exportados da plataforma original.

Não invente registros faltantes.

Não preencha automaticamente entidades vazias com dados fictícios.

## Migração segura

Criar:

- Importação com pré-visualização.
- Mapeamento de entidades antigas para novas.
- Preservação de IDs de origem em campos de referência.
- Preservação dos proprietários.
- Detecção de duplicatas.
- Importação idempotente.
- Relatório de registros importados, ignorados e com erros.
- Conferência de integridade.
- Exportação de backup.
- Possibilidade de repetir a importação sem duplicar dados.

Manter campos `legacy_id`, `legacy_owner_id`, `source_system` e `import_batch_id`, quando necessário.

Nunca sobrescrever registros mais recentes com registros antigos durante uma nova importação.

**Não excluir nem modificar o banco original do Base44.**

---

# 3. NOVA ARQUITETURA FULL-STACK

Utilize a arquitetura nativa e compatível com o projeto Lovable.

Priorize:

- React.
- TypeScript.
- Tailwind CSS.
- shadcn/ui.
- Supabase PostgreSQL.
- Supabase Auth.
- Row Level Security.
- React Query.
- Recharts ou biblioteca apropriada para gráficos.
- Serviços de backend para cálculos e análises.

Antes de recriar qualquer coisa, examine as dependências e configurações do ZIP.

Não introduza uma segunda infraestrutura desnecessária.

## Backend

Implementar serviços independentes para:

1. Substâncias.
2. Parâmetros farmacocinéticos.
3. Alvos farmacodinâmicos.
4. Efeitos.
5. Exposições e doses.
6. Curvas.
7. Interações.
8. Tolerância.
9. Sinais vitais.
10. Diário.
11. Fontes.
12. Histórico clínico.
13. Interpretação de linguagem natural.
14. Auditoria.

## Banco de dados

Criar ou adaptar modelos:

- substances
- substance_aliases
- pharmacokinetic_parameters
- pharmacodynamic_targets
- substance_effects
- substance_formulations
- dose_entries
- exposure_events
- @secret:LOGO_DEV_PUBLISHABLE_KEY
- pd_effect_profiles
- interaction_rules
- interaction_assessments
- interaction_participants
- vital_signs
- orthostatic_measurements
- symptom_records
- tolerance_records
- journal_entries
- clinical_profiles
- evidence_sources
- clinical_timeline
- audit_logs
- import_batches

Evite duplicar dados desnecessariamente.

Criar índices, chaves estrangeiras e restrições de integridade.

Todas as entidades clínicas devem possuir isolamento por usuário e permissões corretas.

Criar migrations versionadas.

---

# 4. BASE FARMACOLÓGICA E PSICOFARMACOLÓGICA COMPLETA

Este é um dos módulos mais importantes.

Quero uma verdadeira base de farmacologia, não apenas fichas com nome, classe e descrição.

Inspirar-se conceitualmente na organização de PsychonautWiki, Drugs-Community, Psylog e plataformas clínicas, mas construir uma estrutura original, editável, científica e rastreável.

## 4.1 Cadastro de substâncias

Cada ficha precisa conter:

### Perfil

- Nome.
- Nome genérico.
- Sinônimos.
- Nomes comerciais.
- Referências.
- Classe.
- Subclasse.
- Mecanismo.
- Alvos.
- Receptores.
- Transportadores.
- Enzimas.
- Formulações.
- Vias.
- Tipo de liberação.
- Apresentações.
- Indicações documentadas.
- Observações.

### Tipos de liberação

Permitir:

- IR.
- XR.
- ER.
- SR.
- CR.
- DR.
- OROS.
- Depot.
- Transdérmica.
- Sublingual.
- Entérica.
- Prolongada.
- Controlada.
- Outras personalizadas.

Uma mesma molécula deve permitir várias apresentações e formulações.

Não tratar o perfil de uma formulação como universal para todas as demais.

## 4.2 Farmacocinética

Implementar campos completos:

- Absorção.
- Biodisponibilidade.
- Tmax.
- Cmax.
- Meia-vida de absorção.
- Meia-vida de eliminação.
- Volume de distribuição.
- Ligação proteica.
- Distribuição.
- Metabolismo.
- Enzimas.
- Metabólitos ativos.
- Metabólitos inativos.
- Clearance.
- Eliminação.
- Excreção.
- Influência alimentar.
- Influência hepática.
- Influência renal.
- Variabilidade individual.
- Acúmulo.
- Estado de equilíbrio.
- Interferências farmacocinéticas.

Cada parâmetro deve permitir:

- Valor.
- Unidade.
- Intervalo mínimo/máximo.
- Formulação.
- Via.
- População estudada.
- Referência.
- Confiança.
- Limitações.
- Natureza dos dados.

Não inventar parâmetros quando não existirem.

## 4.3 Farmacodinâmica

Implementar:

- Mecanismo molecular.
- Receptores.
- Transportadores.
- Enzimas.
- Afinidade.
- Ki.
- IC50.
- EC50.
- Potência.
- Eficácia.
- Agonismo.
- Antagonismo.
- Agonismo parcial.
- Modulação alostérica.
- Seletividade.
- Inibição.
- Alvos primários e secundários.
- Neuroadaptação.
- Tolerância.
- Sensibilização.
- Taquifilaxia.
- Dependência.
- Abstinência.
- Reações paradoxais.

Separar afinidade, potência e eficácia.

Não converter métricas experimentais em intensidade subjetiva sem justificativa.

## 4.4 Segurança

Campos:

- Contraindicações.
- Advertências.
- Precauções.
- Reações adversas comuns.
- Reações adversas graves.
- Toxicidade.
- Síndrome de descontinuação.
- Populações especiais.
- Gestação.
- Lactação.
- Insuficiência renal.
- Insuficiência hepática.
- Monitoramento.
- Sinais de emergência.
- Risco cardiovascular.
- Risco respiratório.
- Risco neurológico.
- Dependência e tolerância.

---

# 5. SISTEMA DE EFEITOS 0–100 — UMA DAS FUNCIONALIDADES CENTRAIS

Quero uma interface visual de cadastro de efeitos com barras deslizantes, no estilo de acompanhamento de efeitos de aplicativos especializados.

**Cada efeito deve ter seu próprio slider de 0 a 100.**

Não quero campos numéricos escondidos.

Exibir visualmente:

- Nome do efeito.
- Categoria.
- Slider.
- Valor atual.
- Classificação.
- Direção do efeito.
- Fonte.
- Confiança.
- Observações.

## Categorias de efeitos

### Neurológicos

- Sedação.
- Sonolência.
- Alerta.
- Estimulação.
- Relaxamento.
- Ansiólise.
- Euforia.
- Disforia.
- Dissociação.
- Confusão.
- Amnésia.
- Analgesia.
- Alteração perceptiva.
- Alteração cognitiva.
- Lentificação psicomotora.

### Sono

- Início do sono.
- Manutenção do sono.
- Latência do sono.
- Sonolência diurna.
- Qualidade subjetiva do sono.
- Alteração circadiana.

### Emocionais

- Ansiedade.
- Irritabilidade.
- Humor.
- Motivação.
- Anedonia.
- Estabilidade emocional.
- Impulsividade.
- Desinibição.
- Interesse.
- Ruminação.

### Autonômicos e cardiovasculares

- Tendência à bradicardia.
- Tendência à taquicardia.
- Hipotensão.
- Hipertensão.
- Vasoconstrição.
- Vasodilatação.
- Sudorese.
- Tremor.
- Alteração térmica.

### Sexuais

- Libido.
- Excitação.
- Orgasmo.
- Função erétil.
- Sensibilidade.

### Gastrointestinais

- Apetite.
- Náusea.
- Vômito.
- Boca seca.
- Constipação.
- Diarreia.

Permitir categorias e efeitos personalizados.

## Semântica dos valores

O valor 0–100 significa intensidade relativa do efeito documentado, não benefício, segurança ou probabilidade.

Exemplo meramente ilustrativo:

- Sedação: 85.
- Sonolência: 90.
- Relaxamento: 70.
- Ansiólise: 65.
- Estimulação: 10.

Todos os efeitos devem ser editáveis.

Separar:

1. Perfil farmacológico de referência.
2. Resposta individual observada.
3. Efeito relatado pelo usuário.
4. Intensidade estimada pelo modelo.

Não misturar esses quatro tipos de informação.

## Efeitos adversos

Criar painel separado, também com escala 0–100.

Exemplo:

- Náusea.
- Ansiedade.
- Hipotensão.
- Bradicardia.
- Taquicardia.
- Sedação excessiva.
- Comprometimento cognitivo.
- Tremor.
- Insônia.

Permitir que um efeito seja considerado terapêutico em um contexto e adverso em outro, sem classificação universal.

---

# 6. CADASTRO DE DOSES E EXPOSIÇÕES

O módulo de doses precisa funcionar como um diário farmacológico longitudinal.

Registrar:

- Substância.
- Dose digitada.
- Unidade.
- Formulação.
- Via.
- Data.
- Horário.
- Contexto.
- Origem da informação.
- Quantidade desconhecida, quando aplicável.
- Estimativa, quando aplicável.
- Sintomas.
- Efeitos observados.
- Notas.
- Tolerância informada.

Não pré-preencher a quantidade nem sugerir doses.

Permitir:

- Adicionar.
- Editar.
- Corrigir.
- Arquivar.
- Excluir com confirmação.
- Ver histórico.
- Filtrar.
- Comparar registros.
- Agrupar por sessões.
- Visualizar na linha do tempo.

Registrar alterações em auditoria.

---

# 7. MOTOR DE CURVAS PK/PD — REFAZER E INTEGRAR

O sistema de curvas precisa ser reconstruído e corrigido.

Quero gráficos profissionais, dinâmicos, interativos e conectados aos registros reais.

## 7.1 Curva PK

Representar exposição ou concentração estimada ao longo do tempo.

Considerar dados disponíveis:

- Dose.
- Formulação.
- Via.
- Biodisponibilidade.
- Absorção.
- Tmax.
- Cmax.
- Meia-vida.
- Volume de distribuição.
- Clearance.
- Metabólitos.
- Administração repetida.
- Acúmulo.
- Estado de equilíbrio.
- Variabilidade.

Não criar concentração plasmática individual fictícia.

Quando houver apenas dados temporais, exibir um perfil temporal qualitativo ou relativo, identificando-o corretamente.

## 7.2 Curva PD

Representar a evolução dos efeitos ao longo do tempo.

Criar uma curva para cada efeito:

- Sedação.
- Sono.
- Ansiólise.
- Estimulação.
- Euforia.
- Ansiedade.
- Atenção.
- Comprometimento psicomotor.
- Bradicardia.
- Taquicardia.
- Hipotensão.
- Hipertensão.

Os efeitos não precisam acompanhar proporcionalmente a concentração plasmática.

Considerar atraso farmacodinâmico, metabólitos, tolerância e diferenças entre efeitos.

## 7.3 Fases temporais

Mostrar separadamente:

- Onset.
- Come-up.
- Pico plasmático.
- Pico subjetivo.
- Platô.
- Offset.
- After-effects.
- Duração subjetiva.
- Cauda residual.

Não confundir pico plasmático com pico subjetivo.

## 7.4 Múltiplas administrações

A linha do tempo deve permitir sobrepor exposições.

Representar cada administração como um evento independente.

O sistema pode estimar sobreposição conforme modelo validado ou claramente identificado como simplificado.

Não somar automaticamente concentrações de substâncias diferentes.

Não atribuir precisão individual inexistente.

## 7.5 Interface

Implementar:

- Zoom.
- Pan.
- Tooltip.
- Legendas.
- Seleção de curvas.
- Eixos identificados.
- Unidades.
- Marcadores de administração.
- Marcadores de sinais vitais.
- Marcadores de sintomas.
- Intervalos de incerteza.
- Comparação de sessões.
- Filtros por substância.
- Alternância PK/PD.

Se faltarem dados, mostrar claramente o motivo.

---

# 8. MOTOR DE INTERAÇÕES INTELIGENTE E CONTEXTUAL

Não quero apenas uma tabela estática de interações.

Quero um mecanismo real de avaliação farmacológica e clínica.

O motor deve analisar:

- Substância A.
- Substância B.
- Substância C.
- Mais substâncias.
- Dose.
- Unidade.
- Via.
- Formulação.
- Horários.
- Intervalos.
- Exposição residual.
- Tmax.
- Meia-vida.
- Metabólitos.
- Curvas PK.
- Curvas PD.
- Efeitos 0–100.
- Tolerância.
- Uso crônico.
- Acúmulo.
- Estado de equilíbrio.
- Função renal.
- Função hepática.
- Perfil clínico.
- Sinais vitais.
- Sintomas.
- Outras coexposições.

## 8.1 Tipos de interação

- Farmacocinética.
- Farmacodinâmica.
- Mista.
- Metabólica.
- Receptorial.
- Transportadores.
- Cardiovascular.
- Hemodinâmica.
- Respiratória.
- Neurológica.
- Serotoninérgica.
- Dopaminérgica.
- Noradrenérgica.
- Sedativa.
- Autonômica.

## 8.2 Classificação

Permitir:

- Informativa.
- Atenção.
- Moderada.
- Grave.
- Potencialmente crítica.
- Evidência insuficiente.

A gravidade não deve ser definida apenas pela existência de um mecanismo teórico.

Mostrar separadamente risco potencial e achados observados.

## 8.3 Múltiplas substâncias

Analisar duas, três ou mais substâncias.

Mas não inventar uma interação tripla somando automaticamente três pares.

Diferenciar:

- Evidência específica para A+B.
- Evidência específica para A+C.
- Evidência específica para B+C.
- Evidência específica para A+B+C.
- Inferência mecanística sem confirmação.
- Informações insuficientes.

## 8.4 Interações dinâmicas

Exibir uma linha do tempo da combinação.

Identificar:

- Sobreposição de absorção.
- Pico.
- Efeito residual.
- Acúmulo.
- Tolerância.
- Possíveis efeitos aditivos.
- Possíveis efeitos opostos.
- Efeitos não neutralizados.

Não interpretar redução de um sinal como proteção contra todos os demais riscos.

Exemplo importante: clonidina e cocaína.

A clonidina pode reduzir componentes da atividade simpática e modificar pressão arterial e frequência cardíaca, mas não neutraliza toda a toxicidade da cocaína.

Uma frequência cardíaca menor não exclui vasoconstrição, isquemia, arritmias ou outras complicações.

Exemplo: clonidina e clonazepam.

Pode haver maior sedação, tontura, hipotensão e prejuízo psicomotor. A magnitude depende do contexto e das demais substâncias.

Esses exemplos devem ser usados como casos de teste para a lógica, não como conclusões universais.

## 8.5 Ficha editável de interação

Cada regra deve possuir:

- Participantes.
- Tipo.
- Mecanismo.
- Gravidade.
- Evidência.
- Relação com dose.
- Relação com tempo.
- Relação com formulação.
- Possíveis efeitos.
- Possíveis danos.
- Efeitos cardiovasculares.
- Efeitos respiratórios.
- Efeitos neurológicos.
- Relevância clínica.
- Fatores modificadores.
- Conduta de avaliação.
- Fontes.
- Limitações.
- Status de revisão.

---

# 9. SINAIS VITAIS — MÓDULO CLÍNICO COMPLETO

Este módulo deve ser reconstruído.

Quero registrar sinais vitais em qualquer horário e relacioná-los temporalmente às exposições.

## Campos

- Data.
- Horário exato.
- Pressão sistólica.
- Pressão diastólica.
- Frequência cardíaca.
- Frequência respiratória.
- Saturação.
- Temperatura.
- Glicemia opcional.
- Posição corporal.
- Sintomas.
- Observações.

## Posição corporal

Opções:

- Deitado.
- Sentado.
- Em pé.
- Não informado.

## Medição ortostática

Criar um módulo específico para avaliação postural.

Permitir registrar séries de medições e comparar valores.

Mostrar a diferença entre as medições, os horários e os sintomas relatados.

Não atribuir diagnóstico automaticamente.

## Gráficos

- PA sistólica.
- PA diastólica.
- FC.
- FR.
- SpO₂.
- Temperatura.

Permitir filtros por data, substância, exposição e sintomas.

## Integração com o restante

Os sinais vitais devem aparecer na mesma linha do tempo das exposições.

Permitir visualizar, por exemplo:

- Administração.
- Pressão arterial após o evento.
- Frequência cardíaca.
- Sintomas.
- Alterações de estado clínico.

A análise deve apontar associação temporal, sem afirmar causalidade apenas pela coincidência de horários.

---

# 10. LINHA DO TEMPO CLÍNICA UNIFICADA

Criar uma linha do tempo central.

Ela precisa unir:

- Doses.
- Substâncias.
- Medicamentos.
- Sinais vitais.
- Sintomas.
- Efeitos.
- Diário.
- Exames.
- Observações.
- Interações avaliadas.

Cada evento deve ser clicável e abrir seus detalhes.

Permitir editar e corrigir os registros.

Usar horários exatos e respeitar o fuso horário.

Criar filtros por categoria e período.

---

# 11. INTERPRETAÇÃO INTELIGENTE DE TEXTO LIVRE

Quero que o sistema compreenda o que é digitado pelo usuário.

Exemplo:

"Hoje às 08:00 foi registrado medicamento A. Às 10:00 houve exposição a medicamento B. Às 11:00 PA 100/65, FC 58 e sonolência."

Extrair:

- Substâncias.
- Quantidades mencionadas.
- Unidades.
- Horários.
- Datas.
- Formulações.
- Vias.
- Sintomas.
- Sinais vitais.
- Posição corporal.
- Negativas.
- Incertezas.
- Relações temporais.

A interpretação deve consultar as fichas farmacológicas e os dados já registrados.

Criar uma prévia estruturada antes de salvar.

Não inventar quantidades, horários ou sintomas.

Não transformar hipóteses em fatos.

Classificar cada dado:

- Relatado.
- Observado.
- Medido.
- Calculado.
- Estimado.
- Inferido.
- Não confirmado.

Permitir confirmação e edição antes da integração ao prontuário ou diário.

---

# 12. PERFIL CLÍNICO INDIVIDUAL

Criar perfil para contextualizar análises.

Campos opcionais e controlados:

- Idade.
- Peso.
- Condições cardiovasculares.
- Condições respiratórias.
- Função renal.
- Função hepática.
- Histórico neurológico.
- Histórico psiquiátrico.
- Alergias.
- Condições metabólicas.
- Gestação/lactação, quando relevante.
- Medicamentos concomitantes.
- Sensibilidade individual.
- Tolerância documentada.
- Outras observações.

O sistema só deve considerar dados realmente informados.

Não inferir informações pessoais ausentes.

---

# 13. BANCO EXPANSÍVEL DE SUBSTÂNCIAS

Criar pesquisa global.

Permitir pesquisar por:

- Nome.
- Genérico.
- Sinônimo.
- Classe.
- Subclasse.
- Receptor.
- Transportador.
- Mecanismo.
- Efeito.
- Via.
- Formulação.

Permitir:

- Criar.
- Editar.
- Duplicar.
- Arquivar.
- Reativar.
- Comparar.
- Exportar.
- Importar.
- Adicionar fontes.
- Adicionar novas categorias.

Criar categorias:

- Antidepressivos.
- Ansiolíticos.
- Benzodiazepínicos.
- Antipsicóticos.
- Estabilizadores de humor.
- Estimulantes.
- Agonistas alfa-2.
- Betabloqueadores.
- Anti-hipertensivos.
- Hipnóticos.
- Analgésicos.
- Opioides.
- Anticonvulsivantes.
- Anti-histamínicos.
- Anticolinérgicos.
- Substâncias serotoninérgicas.
- Dopaminérgicas.
- Noradrenérgicas.
- Psicodélicos.
- Dissociativos.
- Canabinoides.
- Álcool.
- Outras substâncias.

Não limitar a lista a essas categorias.

Criar sistema de qualidade da ficha:

- Completa.
- Parcial.
- Não verificada.
- Precisa revisão.
- Atualizada.

---

# 14. FONTES CIENTÍFICAS E VERIFICAÇÃO

Cada parâmetro deve ter fonte rastreável.

Priorizar:

- ANVISA.
- FDA.
- EMA.
- DailyMed.
- PubMed.
- NCBI.
- Revisões sistemáticas.
- Diretrizes clínicas.
- Estudos PK/PD.

Utilizar PsychonautWiki e Drugs-Community como referências secundárias e comparativas, não como autoridade regulatória.

Criar gerenciamento de referências:

- Título.
- Autor.
- Organização.
- URL.
- DOI.
- PMID.
- Ano.
- Tipo de estudo.
- População.
- Formulação.
- Via.
- Evidência.
- Limitações.
- Data de acesso.

Não inventar referências.

Não preencher valores numéricos sem fonte.

Diferenciar dados de bula, estudos controlados, observações clínicas, relatos comunitários e estimativas.

---

# 15. COMPARADOR FARMACOLÓGICO

Criar ferramenta para selecionar duas ou mais substâncias e comparar:

- Classe.
- Mecanismo.
- Receptores.
- Transportadores.
- Afinidade.
- Potência.
- PK.
- PD.
- Efeitos.
- Sedação.
- Estimulação.
- Ansiólise.
- Sono.
- Cognição.
- Perfil cardiovascular.
- Dependência.
- Tolerância.
- Segurança.
- Interações.
- Evidência.

Apresentar diferenças e semelhanças de forma estruturada.

Não estabelecer superioridade terapêutica sem dados clínicos comparativos.

---

# 16. AUDITORIA, BACKUP E HISTÓRICO

Criar:

- Histórico das alterações nas substâncias.
- Histórico de doses.
- Histórico de sinais vitais.
- Histórico de interações.
- Registro do autor da mudança.
- Data e hora.
- Valor anterior.
- Valor posterior.
- Motivo da mudança, quando informado.

Criar backup e exportação.

Permitir exportar JSON e CSV por entidade.

Criar sistema de restauração segura.

---

# 17. DESIGN E EXPERIÊNCIA DE USUÁRIO

Quero uma interface profissional, moderna e de qualidade.

Não quero aparência de dashboard genérico.

Criar identidade visual clínica e farmacológica consistente.

## Navegação

- Visão geral.
- Substâncias.
- Diário.
- Exposições.
- Curvas PK/PD.
- Interações.
- Sinais vitais.
- Linha do tempo.
- Inteligência clínica.
- Comparador.
- Fontes.
- Configurações.

## Dashboard

Mostrar:

- Registros recentes.
- Substâncias cadastradas.
- Últimas exposições.
- Últimos sinais vitais.
- Interações em revisão.
- Fichas incompletas.
- Alertas.
- Atividades recentes.

## Formulários

- Organização por abas.
- Campos editáveis.
- Slider visual 0–100.
- Validação.
- Autosave seguro ou confirmação.
- Mensagens claras de sucesso e erro.
- Pesquisa.
- Filtros.
- Tags.
- Campos dinâmicos.

## Responsividade

Desktop, tablet e celular.

Gráficos devem funcionar também em telas menores.

Não remover recursos para simplificar a versão móvel.

---

# 18. TESTES AUTOMATIZADOS E VALIDAÇÃO

Implementar testes reais.

## Teste 1 — Importação

- Importar arquivo de dados.
- Verificar preservação de IDs.
- Verificar proprietários.
- Verificar relacionamentos.
- Verificar duplicatas.
- Conferir totais.

## Teste 2 — Substâncias

- Criar ficha.
- Editar.
- Adicionar PK.
- Adicionar PD.
- Adicionar efeitos 0–100.
- Reabrir e conferir persistência.

## Teste 3 — Curvas

- Renderizar curva PK.
- Renderizar curva PD.
- Adicionar exposição.
- Atualizar timeline.
- Conferir separação de escalas e unidades.
- Conferir incerteza do modelo.

## Teste 4 — Interações

- Clonidina + clonazepam.
- Clonidina + cocaína.
- Cocaína + clonazepam.
- Combinações com três substâncias.
- Verificar dependência temporal.
- Verificar dependência de dose.
- Verificar não neutralização de toxicidade.
- Não produzir interações triplas fictícias.

## Teste 5 — Sinais vitais

- Registrar PA.
- Registrar FC.
- Registrar posição.
- Registrar horário.
- Criar medições ortostáticas.
- Visualizar gráficos.
- Relacionar eventos à linha do tempo.

## Teste 6 — Linguagem natural

- Identificar substâncias.
- Identificar horários.
- Identificar sintomas.
- Identificar sinais vitais.
- Preservar negativas.
- Não inventar dados.
- Exigir confirmação antes de salvar.

## Teste 7 — Segurança

- Testar isolamento por usuário.
- Testar permissões.
- Testar RLS.
- Testar privacidade.
- Testar auditoria.

## Teste 8 — Persistência

- Atualizar a página.
- Sair.
- Entrar.
- Abrir em outro navegador.
- Conferir se os dados continuam disponíveis.

---

# 19. REGRAS DE EXECUÇÃO

Não pare depois de montar o layout.

Não responda apenas com um plano.

Implemente os módulos, backend, banco, integrações, gráficos e cálculos.

Não crie botões decorativos sem funcionamento.

Não crie gráficos com números aleatórios.

Não utilize dados fictícios para preencher fichas científicas.

Não substitua informações desconhecidas por valores arbitrários.

Não misture dados de usuários.

Não permita que um resultado vazio de consulta apague dados existentes.

Não transforme uma estimativa em concentração plasmática real.

Não use efeitos aparentemente opostos como prova de neutralização de toxicidade.

A plataforma deve ser uma ferramenta de documentação, pesquisa e apoio informativo, não um prescritor automático.

Alertas clínicos devem ter fontes, evidência e limitações.

Sinais de emergência devem receber destaque apropriado.

---

# 20. ORDEM DE IMPLEMENTAÇÃO

Execute a reconstrução nesta ordem, mantendo os módulos integrados:

FASE 1 — Inspeção do ZIP, arquitetura e inventário.

FASE 2 — Banco de dados, autenticação, RLS e preservação de dados.

FASE 3 — Migração de entidades e importador de JSON/CSV.

FASE 4 — Base farmacológica e psicofarmacológica.

FASE 5 — Cadastro de efeitos com sliders 0–100.

FASE 6 — Dose, exposição e linha do tempo.

FASE 7 — Motor de PK/PD e curvas.

FASE 8 — Motor contextual de interações.

FASE 9 — Sinais vitais e monitoramento ortostático.

FASE 10 — Inteligência clínica e interpretação de texto.

FASE 11 — Comparador, fontes, auditoria e backup.

FASE 12 — Testes, correções, validação e publicação.

Pode executar as fases em sequência dentro da mesma tarefa, sem aguardar novas instruções para cada módulo.

Priorize arquitetura e funcionamento antes do acabamento visual, mas mantenha uma interface bem construída desde o início.

---

# 21. ENTREGA FINAL

Ao concluir, apresente:

1. Resumo da arquitetura.
2. Telas implementadas.
3. Entidades e tabelas criadas.
4. Integrações realizadas.
5. Quantidade de registros importados por entidade.
6. Relatório de divergências.
7. Estado da autenticação e RLS.
8. Funcionamento das curvas PK/PD.
9. Funcionamento do motor de interações.
10. Funcionamento dos sinais vitais.
11. Resultado dos testes.
12. Pendências.
13. URL de preview.
14. Confirmação do que está efetivamente publicado.

Não declare que uma funcionalidade está pronta se apenas sua interface foi criada.

Não declare dados migrados se não foram realmente importados.

**RESULTADO ESPERADO:**

Uma reconstrução integral do Norte Clinical Sync, aproveitando tudo que existe no ZIP, preservando a base original, corrigindo os sistemas incompletos e implementando uma plataforma de farmacologia e psicofarmacologia avançada, com curvas PK/PD, interações contextuais, efeitos 0–100, monitoramento clínico e inteligência integrada.

Quero um sistema coeso. Todos os módulos precisam compartilhar os mesmos dados e trabalhar juntos.  o repositorio é https://github.com/vieiramiriam584-ship-it/norte-clinical-sync-reconstru-o.git

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://norte-clinical-compass.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/33cdc108-99ea-43e2-88b0-ffea37690430).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
