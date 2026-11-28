# Finanza AI — documentação técnica

**Versão documentada:** `1.12.14`
**Repositório:** `SelmoCastro/financa_new`
**Última auditoria desta documentação:** 2026-09-27

Esta é a documentação operacional e técnica do Finanza AI. Ela foi escrita a partir do código presente no repositório, não de uma descrição idealizada do produto.

## Comece aqui

| Objetivo | Documento |
|---|---|
| Entender o sistema | [Arquitetura](architecture.md) |
| Rodar localmente | [Desenvolvimento local](setup-development.md) |
| Conhecer a API | [API](api.md) e [inventário de endpoints](api-endpoints.md) |
| Entender o banco | [Modelo de dados](database.md) |
| Trabalhar no backend | [Backend NestJS](backend.md) |
| Trabalhar no web app | [Frontend React](frontend.md) |
| Trabalhar no Android | [Mobile Expo](mobile.md) |
| Publicar versão | [Deploy e releases](deployment.md) |
| Tratar segurança | [Segurança e privacidade](security.md) |
| Testar | [Testes e qualidade](testing.md) |
| Operar e diagnosticar | [Operação e troubleshooting](operations.md) |
| Entender os fluxos do produto | [Fluxos de negócio](product-flows.md) |
| Saber o que foi verificado | [Matriz de documentação](documentation-status.md) |

## Fontes de verdade

1. Código executável e testes.
2. `backend/prisma/schema.prisma` para o modelo persistido.
3. Controllers e DTOs do backend para contrato da API.
4. `AGENTS.md` para comandos e regras de manutenção.
5. Workflows em `.github/workflows/` para CI/CD.
6. Esta pasta para explicação humana e operação.

Quando este material divergir do código, o código vence e a divergência deve ser registrada em [documentation-status.md](documentation-status.md).

## Regra de manutenção

Toda mudança que alterar comportamento, endpoint, modelo, variável de ambiente, fluxo de deploy, segurança ou versão deve atualizar a documentação correspondente no mesmo pull request.

## Escopo documentado

- Backend NestJS 11 + Prisma 5 + PostgreSQL.
- Frontend React 19 + Vite + Tailwind.
- Mobile Expo SDK 54 + React Native.
- Autenticação, assinaturas, Mercado Pago, IA, importação, offline mobile, revendedores, auditoria e segurança.
- CI, release por tag, deploy no VPS e rollback.

## Fora do escopo

Credenciais, valores reais de produção, dados de usuários, tokens, chaves privadas e segredos nunca devem ser gravados nesta documentação.
