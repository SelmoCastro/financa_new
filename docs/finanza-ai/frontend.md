# Frontend web

## Stack

React 19, Vite 6, TypeScript, Tailwind CSS 3, React Router, Axios, Recharts, Framer Motion e Lucide.

## Entrypoints

- `frontend/index.tsx`: entrada Vite.
- `frontend/App.tsx`: composição principal e navegação.
- `frontend/Main.tsx`: montagem dos providers.
- `frontend/services/api.ts`: cliente HTTP.
- `frontend/types.ts`: tipos compartilhados.
- `frontend/views/`: telas de negócio.
- `frontend/components/`: componentes reutilizáveis.
- `frontend/context/`: estado global.

## Views

- Landing/login/reset/verify.
- Dashboard e resumo 50/30/20.
- Histórico e timeline.
- Contas e cartões.
- Faturas e parcelamentos.
- Orçamentos.
- Metas.
- Recorrências.
- Administração.
- Configurações.
- Feedback.

## Providers

A ordem dos providers importa. O estado de autenticação e dados deve ser inicializado antes das views protegidas; contexto de moeda/mês e toast são consumidos pelos componentes filhos.

## Integração API

Use o cliente existente em `services/api.ts`. Não crie chamadas Axios paralelas sem motivo: isso causa divergência de base URL, cookies, envelope, tratamento de erro e refresh.

Ao adicionar recurso:

1. Adicione tipos.
2. Adicione função no service apropriado.
3. Adicione estado/loading/error.
4. Atualize a view e a navegação.
5. Trate HTTP 401/403/409.
6. Teste com backend real.

## Valores e datas

- Use `frontend/utils/currency.ts` e `currencyInput.ts`.
- Para valores do usuário, `3,500` significa R$ 3.500,00 e `3,50` significa R$ 3,50.
- Não combine `parseFloat` com `replace` de forma ad-hoc.
- Use utilitários de data existentes para evitar deslocamento de timezone.

## Importação

A importação é dividida em upload, validação/revisão e confirmação. `components/import/` concentra o fluxo visual e `utils/ofxParser.ts` trata o parsing local.

## Build

```bash
cd frontend
npx tsc --noEmit
npm run build
npm run preview
```

A saída é `frontend/dist`. O `index.html` deve ser revalidado em produção para não manter bundle antigo.

## Armadilhas

- Não hardcode API de produção em componentes.
- Não confunda views com rotas: parte do dashboard é state-based.
- Não reimplemente formatação monetária.
- Não exiba erro técnico, token ou payload sensível ao usuário.
- Ao mudar contrato da API, sincronize web e mobile antes do deploy.
