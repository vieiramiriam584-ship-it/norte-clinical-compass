# PharmCore — MVP modular (Base44)
Snapshot de desenvolvimento de 18/11/2026.
**Aplicativo primário:** Norte Clinical Core (interface PharmCore), ID Base44 `6afdf175de22182e7a22d1c6`.
**Branch:** pharmcore-mvp-2026-11-18. Este diretório contém código e dados de referência, não prontuários.
**Situação:** o Base44 não permite a integração automática GitHub na modalidade atual (exige plano Builder+). Os arquivos desta branch são uma cópia manual versionada; alterações no GitHub NÃO atualizam automaticamente a aplicação.
## Módulos
- Biblioteca farmacológica por substância, formulação e via;
- Explorador visual de PK de referência (curvas proxy, não dosimetria real);
- Motor de interações por pares (regras revisáveis, não evidência de segurança quando ausentes);
- Cadastro de pacientes e tratamentos isolados por titular;
- Estoque por lotes e movimentos explícitos, com limitação conhecida de controle de concorrência;
- Registro de exposições e gráficos longitudinais.
## Cautelas científicas e de proteção de dados
Não preencher PK quantitativa para via com dados ausentes (p.ex., formulações intranasais não aprovadas ou IV não médica). Não interpretar altura de curva como efeito subjetivo, segurança, dose ou concentração observada. Fontes e status de revisão acompanham cada ficha.
Não foram exportados pacientes, sessões, tratamentos, lotes, doses, notas ou perfis pessoais. Apenas dados de catálogo e código.
## Escopo desta cópia
Snapshots dos módulos personalizados em `src/`; teste em `tests/`; dados de referência em `data/`. O projeto Base44 contém dependências, autenticação e componentes-base de infraestrutura que não estão nesta pasta. Esta é uma referência controlada, não um repositório executável isoladamente.
