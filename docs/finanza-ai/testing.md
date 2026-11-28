# Testes e qualidade

## Backend

```bash
cd backend
npm test -- --runInBand
npm run test:cov
npx jest --config jest.integration.config.js --runInBand
npx tsc --noEmit
npm run build
```

O script padrão exclui arquivos `*.integration.spec.ts`; execute a configuração de integração separadamente.

## Frontend

O pacote frontend não possui script Jest configurado. A validação disponível é:

```bash
cd frontend
npx tsc --noEmit
npm run build
```

Fluxos de UI devem ser validados manualmente ou com E2E externo quando configurado.

## Mobile

```bash
cd mobile
npx tsc --noEmit
npx expo-doctor
npm run verify:ssl-pins
```

O projeto contém um teste básico de componente, mas não possui uma suíte mobile ampla equivalente aos testes do backend.

## Contrato mínimo para novo recurso

- Teste unitário da regra principal.
- Teste de autorização: sem token, usuário errado e perfil sem permissão.
- Teste de DTO: campo obrigatório, tipo inválido e campo extra.
- Teste de integração para escrita financeira ou pagamento.
- Build dos três pacotes.
- Atualização de documentação.

## Checklist de smoke test

1. API inicia com ambiente válido.
2. API recusa `JWT_SECRET` curto/fraco.
3. Cadastro e login funcionam.
4. Refresh e logout invalidam sessão corretamente.
5. CRUD financeiro respeita ownership.
6. Saldo muda junto com transação.
7. Importação não duplica FITID.
8. Fatura e parcela seguem o estado esperado.
9. Webhook Mercado Pago é idempotente e autenticado.
10. IA degrada sem credencial sem expor stack trace.
11. Mobile offline sincroniza depois da reconexão.
12. Health check retorna a versão liberada.

## Qualidade de dados

Ao testar financeiro, use valores extremos e formatos locais:

- `3,50` → R$ 3,50.
- `3,500` → R$ 3.500,00.
- valor zero, negativo quando inválido, milhares e centavos.
- datas no fechamento do mês.
- parcela 1/N e N/N.
- duplicidade OFX e transação transferida.

## Evidência

Toda validação de release deve guardar o commit/tag, comandos executados, resultado dos testes, health check, versão retornada e artefato publicado. Não guardar segredos junto com a evidência.
