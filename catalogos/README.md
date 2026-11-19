# Pacote farmacológico do Norte Clinical Sync (Base44)

**Origem:** app Base44 `6af26544e0677affa5af1032` — extração em 19/11/2026.

## Conteúdo
- 5 monografias originais: metadona, clonidina, clonazepam, venlafaxina XR e metilfenidato.
- 39 registros de efeitos associados às cinco fichas.
- 5 perfis farmacocinéticos, 5 referências e 4 regras de interação.
- Identificadores antigos e textos integrais mantidos. Campos técnicos de proprietário (created_by_id) e flags internas foram retirados.
- 11 efeitos ligados a cocaína, sem monografia própria no app original, não integram o pacote de cinco substâncias. A regra cocaína + clonazepam foi retida e requer revisão de vínculo.

## Situação
**Arquivo de backup de referência, ainda não importado para o Supabase.** Não inserir diretamente nas tabelas ou carregar no botão de importação Norte v1: o formato `norte_base44_pharmacology_export_v1` exige adaptador dedicado para preservar estrutura, vínculo e conflitos.

A importação deve oferecer prévia, preservar alterações locais, criar associações somente após revisão explícita e ser idempotente. Os dados não são automaticamente validados clinicamente por terem sido exportados.


CID-10 instalada: categorias e subcategorias da edição brasileira DATASUS 2008, distribuída por @br-health-kit/cid10 1.0.0. Fonte original: http://www2.datasus.gov.br/cid10/V2008/downloads/CID10CSV.zip. Os nomes seguem a edição de origem.
