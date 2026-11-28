# Matriz de documentação e limites

**Estado:** documentação técnica inicial completa criada a partir do código existente.
**Auditoria:** 2026-09-27.

## Cobertura

| Área | Fonte auditada | Documento | Estado |
|---|---|---|---|
| Estrutura do monorepo | diretórios e `package.json` | architecture | Coberto |
| Bootstrap/API global | `main.ts`, `setup.ts` | backend, api | Coberto |
| Endpoints | controllers e decorators | api-endpoints | Coberto por inventário lógico |
| DTOs detalhados | `backend/src/**/dto` | api | Referenciados, não duplicados campo a campo |
| Modelo Prisma | `schema.prisma` | database | Coberto por entidades e regras |
| Web | `frontend/` e packages | frontend | Coberto |
| Mobile | `mobile/`, `app.json`, `eas.json` | mobile | Coberto |
| Offline mobile | services/queues/localDb | mobile, product-flows | Coberto conceitualmente; casos de conflito devem ter testes |
| CI/CD | `.github/workflows/` | deployment, testing | Coberto |
| Segurança | `setup.ts`, auth, payments, mobile pins | security | Coberto |
| Operação | scripts e workflows disponíveis | operations | Coberto para o que está versionado |
| Produto | controllers/services/views | product-flows | Coberto por fluxo |

## Fatos corrigidos nesta documentação

- IA ativa: OpenRouter, com modelos configuráveis; não Gemini hardcoded como documentos antigos indicavam.
- Banco atual possui `Budget.categoryId` relacionado a `Category`; não usar a descrição antiga de categoria string como fonte atual.
- Versão dos três pacotes está em `1.12.14` nos manifests lidos.
- Swagger existe em desenvolvimento e é desabilitado quando `NODE_ENV=production`.
- O mobile possui relatórios e recursos offline no estado atual do repositório lido.

## Limites honestos

Esta documentação não inventa detalhes que não estão no repositório:

- Valores reais de produção e configuração ativa do Nginx não estão versionados aqui.
- Campos completos de cada endpoint continuam definidos nos DTOs e podem ser gerados pelo Swagger em desenvolvimento.
- Não foi afirmado que todos os fluxos têm E2E; a cobertura real depende dos testes existentes e do CI.
- Não foi afirmado que a documentação garante funcionamento em produção sem executar deploy/health check.

## Dívida documental restante

1. Gerar OpenAPI versionado automaticamente no CI.
2. Adicionar exemplos de request/response aos DTOs e Swagger.
3. Documentar as rotas públicas e as regras específicas do Nginx da VPS.
4. Criar E2E browser/mobile para os fluxos críticos.
5. Manter esta matriz no mesmo PR de cada mudança funcional.

## Regra para declarar documentação completa

A documentação só pode ser chamada de completa para uma release se:

- todos os endpoints novos aparecem no inventário;
- modelo/migração e regras de dados estão atualizados;
- variáveis novas estão descritas sem valores secretos;
- CI/CD e rollback refletem o workflow real;
- testes e limitações estão declarados;
- links Markdown passam na validação;
- a versão documentada bate com os manifests.
