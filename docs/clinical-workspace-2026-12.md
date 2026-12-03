# Diário, curvas e acompanhamento clínico

Esta revisão integra a experiência diária de registro, a leitura de exposições e o acompanhamento profissional. Não importa exemplos, prontuários ou administrações de conversas para a base de produção.

## Percursos na interface

| Área | Percurso |
|---|---|
| Curvas | Linha do tempo conjunta; efeitos, exposição PK e observações; leitura de um instante; comparação com ontem; parâmetros e gráficos avançados preservados. |
| Diário do humor | Ao acordar, neste momento e após ajuste; estado qualitativo opcional; escalas, sono e contexto em expansões; histórico conjunto com relatos. |
| Diário do sono | Noite selecionada, rascunho por paciente/noite, descanso percebido e medidas informadas; recuperação explícita após conflito. |
| Inteligência clínica | Mesa clínica, momento/efeitos, tratamento/padrões, evolução e conhecimento/interações. |
| Paciente → Plano terapêutico | Hipóteses, decisões em discussão e apoio individualizado à adesão; anotações anteriores preservadas. |
| Substância → PD | Efeitos qualitativos com campos editáveis de domínio, direção, mecanismo, tempo, dose, via, evidência, limites e fontes. |

## Curvas: significado dos desenhos

A visualização diária reúne séries no mesmo eixo temporal. PK, PD e observações permanecem camadas distintas. O tracejado futuro projeta apenas contribuições de doses já registradas, sem criar futuras administrações.

O agrupamento PK usa substância, apresentação registrada, versão do produto e via efetiva. Quantidades desconhecidas/estimadas, unidades incompatíveis, liberação conflitante ou perfis ambíguos impedem a soma. Versões históricas do produto permanecem independentes da ficha atual.

Quando não existe superposição validada, a soma opcional fica identificada como **hipótese linear exploratória**. Esse índice visual não alimenta o motor de gravidade. A referência preferencial é a dose cadastrada no perfil; uma dose registrada também pode ser escolhida como denominador gráfico explícito. A referência permanece fixa durante a consulta. A soma pode ultrapassar 100% e o eixo não a recorta.

O modo “perfil da janela” divide pelo máximo do intervalo, sem subtrair o mínimo. Não serve para comparar amplitudes entre dias normalizados separadamente. A comparação com ontem usa o calendário de São Paulo e inclui os picos da série anterior no domínio vertical.

Para efeitos, somente fases completas sustentam curvas contínuas. O envelope entre redoses representa continuidade temporal, sem adição de intensidade clínica. Referências incompletas mostram fatos separados — início, horário do máximo, término conhecido ou avaliações do estudo — em vez de fabricar duração ou platô. A escolha de ilustrações é explícita.

## Conhecimento farmacológico

O pacote contém **6 monografias qualitativas, 73 efeitos, os 15 pares possíveis dessas seis substâncias, 2 trios explícitos e 21 fontes**. As substâncias são clonazepam, clonidina IR, cocaína, metadona, metilfenidato IR e venlafaxina XR.

O primeiro trio contempla metadona, clonazepam e clonidina, identificando a extrapolação mecanística e a ausência de quantificação específica da tríade. O segundo registra o pequeno estudo de venlafaxina/cocaína com subgrupo em manutenção com metadona. Os trios não são produzidos por soma das gravidades dos pares.

As referências aparecem imediatamente como conhecimento embutido. A aplicação às fichas pessoais é uma ação única, com prévia dos campos. O plano preserva textos e gravidades existentes; complementa somente campos vazios de uma regra inequivocamente identificada. Regras ambíguas, arquivadas e cópias já aplicadas não são substituídas. Listas pessoais explicitamente vazias são respeitadas.

Cada gravação usa sessão autenticada, RLS e revisão esperada. Regras novas ficam arquivadas até a gravação de todos os participantes. Em falha, a tentativa remove somente a revisão criada por ela, sem apagar edição concorrente. Uma aplicação parcial informa os resultados e pode ser retomada sem duplicar o que terminou.

As intensidades qualitativas permanecem `null`. Zero informado é um dado distinto. Referências orais não herdam automaticamente aplicabilidade intranasal. As fontes incluem população, via e limitações; o pacote não constitui revisão exaustiva de todas as substâncias da biblioteca nominal.

O registro completo das fontes está em `src/lib/pharma/curated-pharmacology.ts` e na aba Conhecimento. Exemplos centrais:

- [Bula de Ritalin IR, FDA 2025](https://www.accessdata.fda.gov/drugsatfda_docs/label/2025/010187s094lbl.pdf).
- [Clonazepam, DailyMed](https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=cfa0d79a-843c-4b88-95a1-e9511d649ca1).
- [Clonidina IR, DailyMed](https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=e446d576-3588-4c1f-90ad-45ccf2a40e47).
- [Foltin et al., venlafaxina/cocaína e manutenção com metadona, PMID 12755456](https://pubmed.ncbi.nlm.nih.gov/12755456/).
- [Clonidina e metilfenidato em TDAH, segurança cardiovascular, PMID 18182964](https://pubmed.ncbi.nlm.nih.gov/18182964/).
- [NICE CG76, apoio à adesão segundo necessidades e preferências](https://www.nice.org.uk/guidance/cg76/chapter/Recommendations).

## Acompanhamento e origem dos registros

Hipóteses mantêm observações favoráveis/contrárias, alternativas, previsões e próxima informação útil. Decisões mantêm objetivo funcional, alternativas, benefícios esperados, critérios de resposta e pendências. Nenhuma proposta atualiza a prescrição ou cria doses.

O apoio à adesão permite registrar barreiras, preferências, ação combinada, responsável e reavaliação. Escolher uma barreira apenas oferece ideias organizacionais; o usuário decide se entram no rascunho. Dias sem informação não são omissões comprovadas.

Fontes vinculadas preservam o texto e a revisão usados no raciocínio. Uma fonte corrigida posteriormente não é reescrita dentro da hipótese antiga. A data da fonte continua sendo validada ao alterar a data da avaliação.

Comparações usam períodos explícitos e medianas com número de observações. Basais, livres e noites dedicadas ficam separados. Mudança de pergunta/âncora suspende a diferença numérica. Estados qualitativos como “bem” são mantidos literalmente, sem conversão para escore.

O resumo para consulta contém tratamento cadastrado, administrações registradas, observações, hipóteses e decisões. O JSON preserva também administrações anteriores e parâmetros de referência para reconstrução de exposição residual. É uma fotografia das versões atuais; o histórico de auditoria não é reconstituído como se estivesse no arquivo. A edição do texto exportável não altera dados de origem.

## Registro em linguagem natural

Propostas, exemplos/simulações e correções de totais são classificados antes de salvar. “Foram 20 mg no total” não vira automaticamente outra dose de 20 mg. “Agora” usa o relógio recebido. Duplicações prováveis no histórico ou dentro da mesma prévia exigem conciliação; não há fusão ou exclusão automática de eventos.

## Verificação

Testes de motor e UI cobrem unidades, quantidades desconhecidas, versões de produto, referência fixa, valores acima de 100%, picos de ontem, fases incompletas, limites de via, preservação de dados, CAS, identidade do paciente, fontes históricas, aplicação parcial do pacote e exportação.

Os scripts `scripts/chart-browser/` e `scripts/journal-browser/` usam componentes reais, CSS de produção e dados sintéticos. Verificam gestos, navegação, escala, modais móveis e gravações mockadas. Eles não acessam a base clínica. O CI executa esses percursos além de TypeScript, build, testes e verificações SQL isoladas já existentes.
