# Auditoria — Formulações, Doses e PK/PD

## Inspeção anterior à edição — 20/11/2026
- `DosesTab.tsx` → `dose-profiles.ts` → `substances.advanced.doseProfiles`: documento por indicação/via/população; não alimenta `doseAmplitude`. Edição substitui o JSON advanced sem proteção concorrente; atualização do cache pode apagar um rascunho aberto.
- `substancias.$id.tsx`: Formulações usa ChildTable genérico; `ProfileTab.tsx` repete liberação na molécula. Migração core contém metadados textuais sem força estruturada, base química ou snapshot.
- `DoseDialog.tsx` → RPC autenticada `record_patient_dose` → `dose_entries` + vínculo do paciente. RPC real foi lida; whitelist inclui refeição, não inclui campos novos. Inserts precisam de trigger para snapshot/conversão também na RPC e importadores.
- `adapter.ts` perde ID de formulação nas administrações; seleção de curva usa texto. `curve-engine.ts` normaliza amplitude 1; proporcionalidade só com faixa publicada e referência. `engine/curves.ts` mantém administrações e agrega só primeira ordem linear documentada. Tmax e meia-vida não identificam Ka, F, V ou clearance.
- `dose-selection.ts`, `patients/treatment-inputs.ts`, MedicationOrderEditor e inventário consomem rótulo/via. `mapping.ts` importa formulações legadas textuais; `clone.ts` e export/backup mantêm linhas completas. Não converter texto livre automaticamente em parâmetros científicos.
- Catálogo: `catalog-seeds.ts` e `curated-index.ts`, biblioteca `service.ts`; SELECT real encontrou 184 referências com payload e 14 fichas pessoais. Payload presente NÃO significa ficha científica completa. Nenhuma ficha pessoal será reescrita.
- Migrações existentes `drizzle/migrations/0000..0008`; esquema real contém `meal_context` e `regimen` adicionais. Não modificar migrações anteriores, rotas ou permissões.
- Erros atuais: interseções `Row & { JSON tipado }` produzem spreads inválidos em DoseDialog/MedicationOrderEditor e incompatibilidade em workspace/inventário. Corrigir com Omit + conversão explícita preservando JSON bruto no banco.
- Defaults legados: quantidade não sugerida; unidade mg e via oral no formulário; proxy temporal e lag zero herdados no motor. Novos modelos devem exigir parâmetros explícitos; modelos legados permanecem identificados como relativos, não concentração.

## Limites
Não aprovar fontes automaticamente, não usar XR genérico como IR/OROS; não instalar parâmetros de metadona, Concerta, venlafaxina/ODV ou lisdexanfetamina sem estudo específico e revisão. Casos matemáticos sintéticos não constituem validação clínica. Cadastros reais somente consultados.

## Constatação em registro persistido

A inspeção da ficha selecionada encontrou faixa mínima/usual/máxima persistida, indicador de bula e população preenchida, sem indicação ou referência textual. O perfil PK separado usava `shape_only` com faixa de proporcionalidade e dose de referência nulas. A apresentação tinha teor em texto. Esses achados explicam a interface observada. O autor e a fonte bibliográfica dos números antigos permanecem indeterminados.

## Caminhos após a revisão

- `FormulationsTab` grava especificação versionada em `substance_formulations.product_spec`. Metadados desconhecidos permanecem preservados. Teor e massa molar precisam de fonte e conferência explícita para conversão.
- `DosesTab` filtra por indicação/população/via. Os campos novos indicam proveniência e contexto. Campos antigos permanecem no mesmo JSON, exibidos como legado, sem reinterpretar mínimo como dose inicial.
- `DoseDialog` usa a força do produto na conversão dimensional. A RPC autenticada cria a exposição. Um trigger captura a versão do produto e calcula a dose efetiva quando aplicável. A revisão posterior da apresentação não altera o snapshot. A migração complementar impede que uma simples edição atribua a um registro legado a apresentação de hoje.
- `adapter` transporta identificadores estáveis para o seletor de perfis PK usado pelas interações. A visualização relativa histórica permanece separada da concentração em mg/L.
- `ProductExposure` usa apenas o produto capturado, dose exata, mesma via e espécie. Mostra motivos de indisponibilidade, equações parametrizadas, fontes, resolução numérica, contribuições e soma linear restrita à mesma versão. A farmacodinâmica parametrizada permanece identificada por endpoint e unidade própria.
- `mechanistic-pk` aceita entrada de primeira ordem, segmentos finitos, pulsos e entrada mista. Os parâmetros da apresentação e disposição devem ter unidades e referências. Dados de literatura exibidos na ficha não viram constantes do integrador.
- A suíte contém comparação com Bateman, caso Ka=Ke, lag, liberação finita, conversões, restrições não lineares e cadastro pela interface. O fluxo SQL exercita migrações em banco isolado com registros sintéticos e rollback.

## Limites

O máximo relatado é o maior valor observado na janela numérica solicitada. Séries PK relativas, formas clínicas ilustrativas e ensaios sintéticos não demonstram validade preditiva individual. A associação nos pares segue as regras de interação específicas cadastradas. Sem parâmetros publicados de indução ou ocupação, não se infere magnitude ou tempo de recuperação. Acesso em modo autenticado no navegador do usuário não integra os testes automatizados.

No teste independente de 24 h em passo de 0,01 h, o maior erro absoluto frente a Bateman foi 1,94 × 10⁻¹¹ mg/L ou menor em 2.401 pontos (dados sintéticos). O motor exige domínio experimental documentado para o registro real. A tabela 6 da [bula do Concerta](https://www.accessdata.fda.gov/drugsatfda_docs/label/2025/021121s053lbl.pdf) fornece um comparador populacional; essas médias não identificam todos os parâmetros do modelo. A ocupação opcional requer fração livre, partição livre no sítio, Kd compatível e hipótese explícita. A revisão de banco inclui teste de força em µg por mL e persistência após releitura.
