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

## Implementação e validação
Preencher ao concluir com arquivos, migração aplicada, testes realmente executados e pendências objetivas.