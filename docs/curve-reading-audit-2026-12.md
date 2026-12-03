# Leitura temporal e revisão de parâmetros — dezembro de 2026

## Diagnóstico
O cartão agrupado antes associava visualmente o máximo/soma/envelope de várias administrações ao horário da última tomada. Essas grandezas têm denominadores e escopos distintos. A fase PK também podia ser recuperada de uma administração anterior quando faltava perfil para a última.

## Contrato
- A hora consultada é um instante absoluto. O tempo transcorrido é calculado a partir do timestamp da administração exata, não da janela visível. Horários apresentados em America/Sao_Paulo.
- O cartão PK identifica explicitamente o operador (soma, maior traço ou índice individual) e o denominador (pico do perfil/referência fixa ou máximo na janela).
- As alturas de cronologias de efeito são pontos gráficos, não porcentagens de resposta clínica. Sem evidência de magnitude, não se mostra intensidade individual calculada. A ausência de modelo não equivale a zero.
- A última tomada tem bloco separado com fase, intervalo, origem temporal e revisão. As tomadas sem modelo continuam visíveis; uma administração anterior não empresta sua fase à última.
- Soma PK exploratória é opt-in, sem promover hipótese a evidência. Comparação histórica usa o mesmo operador fixo; não compara índices de efeitos como magnitudes clínicas.
- O editor existente permite corrigir a administração, parâmetros PK/cronologia e PD por apresentação, sem reescrever o snapshot histórico do produto. O gráfico individual e o cartão diário passam a reutilizar as mesmas ações.
- Nenhuma mudança nos dados clínicos, esquema, fontes farmacológicas, parâmetros de substâncias, vias ou concentrações. Não há recomendações de dose nem inferência de risco com base em altura de curva.

## Verificação
Testes unitários sintéticos e testes de interface incluem cursor anterior à primeira tomada, redoses, lacunas de modelo, comparação sem soma, seleção de editor da administração correta e ativação explícita da hipótese linear.
