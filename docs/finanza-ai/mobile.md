# Mobile Expo/Android

## Stack e configuração

- Expo SDK 54.
- React Native 0.81.
- Expo Router 6.
- NativeWind 4.
- Android package: `com.selmo.financa`.
- Configuração: `mobile/app.json`.
- Perfis EAS: `mobile/eas.json`.
- `version`: `1.12.14`.
- `versionCode`: `144`.

## Navegação

- `mobile/app/index.tsx`: entrada/login.
- `mobile/app/signup.tsx`: cadastro.
- `mobile/app/(tabs)/`: dashboard, transações, contas, orçamentos, metas, recorrências, notificações e relatórios.
- `mobile/app/modal.tsx`: fluxos modais.

## Serviços importantes

- `services/api.ts`: comunicação com API.
- `services/appConfig.ts`: URL configurável.
- `services/secureLocalData.ts`: armazenamento local protegido.
- `services/localDb.ts`: SQLite.
- `services/*Queue.ts`: filas offline.
- `services/sslPinning.ts`: pinning TLS.
- `services/biometricLock.ts`: bloqueio biométrico.
- `services/updateChecker.ts`: checagem de atualização.
- `services/safeLog.ts`: logs seguros.

## Offline-first

A UI pode operar com dados/cache local e enfileirar mutações. A sincronização deve ser idempotente, preservar a ordem necessária e mostrar estado de pendência ao usuário. Não trate uma ação apenas gravada na fila como persistida no servidor.

Ao alterar o schema SQLite:

1. Atualize a inicialização/migração.
2. Faça backfill dos registros existentes.
3. Verifique índices e constraints.
4. Teste offline, reconexão, duplicidade e falha parcial.

## TLS pinning

Verifique pins antes de release:

```bash
cd mobile
npm run verify:ssl-pins
```

A origem atual verificada pelo script é `api.finanzaai.tech`. Se o certificado for trocado, atualize pins e execute o workflow de monitoramento antes de publicar.

## Build local

```bash
cd mobile
npx tsc --noEmit
npx expo-doctor
npx expo start
```

Build nativo Android:

```bash
cd mobile/android
./gradlew assembleRelease
```

Não assine novamente um APK que o Gradle já assinou. No CI, o keystore de produção vem de Secrets.

## Release

A versão precisa estar sincronizada em `mobile/package.json`, `mobile/app.json` e `mobile/android/app/build.gradle`. O workflow de release valida versão e `versionCode` antes de construir.

Perfis EAS:

- `development`: development client interno.
- `preview`: APK interno.
- `production`: Android App Bundle para loja.

## Testes críticos

- Login/logout e refresh.
- API indisponível e reconexão.
- Criação/edição offline e sincronização.
- Atualização de versão.
- Importação de comprovante.
- Biometria e limpeza de sessão.
- Certificado/pinning TLS.
