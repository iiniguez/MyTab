# Seguimiento de consumo

Aplicación móvil en **React Native con Expo (TypeScript)** para dar seguimiento al consumo de cada persona en un establecimiento: se abre una cuenta con el nombre del establecimiento (la fecha se agrega automáticamente), se agregan personas y se registra en cada ocasión el producto, su precio por unidad y la cantidad con botones −/+. Los totales se consultan en tiempo real.

Funciones principales:

- Apertura de cuenta por establecimiento, editable si hay un error.
- Lista de personas ordenada de mayor a menor consumo, con total y barra proporcional.
- Historial por persona: agregar, editar y borrar consumos; ajustar cantidades con −/+; cambiar el nombre; liquidar su cuenta o eliminarla.
- **Catálogo de productos**: conforme se agregan productos a una cuenta, los nuevos se registran en un historial persistente (sin duplicados por mayúsculas o espacios) que sobrevive al reseteo y al cierre de cuenta. Al agregar o editar un consumo, el campo de producto tiene **autocompletado** con las coincidencias del catálogo; al seleccionar un producto existente, su precio anterior se precarga como sugerencia editable —el último usado en ese establecimiento, o el último general si ahí no se ha registrado—, porque cada establecimiento maneja sus propios precios. Desde **Catálogo de productos** se puede buscar y editar el nombre de un producto; el cambio se propaga a los consumos registrados y, si el nuevo nombre ya existe, ambos se fusionan conservando el precio sugerido más reciente.
- Al solicitar el reporte (resumen, exportación por correo o reseteo) un **popup pregunta si se quiere agregar propina**: si es sí, se elige el porcentaje con opciones rápidas de **5%, 10% y 15%** o un campo para otro porcentaje personalizado; si es no, el reporte se genera sin propina. La elección se recuerda durante la sesión.
- **Resumen por persona** sin resetear: desglose por producto, proporción (%) sobre el total, propina proporcional según el porcentaje elegido y total con propina, con opción de copiarlo.
- **Corte**: propina sugerida según el porcentaje elegido sobre el total, total con propina y división entre el número de personas en partes iguales, con y sin propina.
- **Exportar por correo**: abre la app de correo del dispositivo con el reporte completo ya escrito (destinatario opcional, varios separados por coma).
- **Resetear cuentas** con confirmación, con opción de reiniciar también a las personas y cerrar la cuenta.
- Todo se guarda localmente en el dispositivo (AsyncStorage), sin backend. Montos en pesos mexicanos (MXN) y fechas en español (es-MX).

## Requisitos

- [Node.js](https://nodejs.org/) 20 o superior (incluye npm).
- Para probar en el teléfono: la app **Expo Go** (iOS/Android), o un emulador de Android / simulador de iOS (este último requiere macOS con Xcode).

## Instalación y desarrollo

```bash
npm install
npx expo start
```

Escanea el código QR con Expo Go, o presiona `a` para Android y `i` para iOS en la terminal. Otros comandos útiles:

```bash
npm run typecheck   # verificación de tipos de TypeScript
npx expo-doctor     # diagnóstico de dependencias y configuración
```

## Subirlo a GitHub

1. Crea un repositorio vacío en GitHub (sin README ni .gitignore, para evitar conflictos).
2. En esta carpeta, inicializa git y sube el primer commit:

```bash
git init
git add .
git commit -m "Seguimiento de consumo: proyecto inicial en Expo"
git branch -M main
git remote add origin https://github.com/TU-USUARIO/TU-REPOSITORIO.git
git push -u origin main
```

El `.gitignore` ya excluye `node_modules/`, `.expo/` y las carpetas nativas generadas (`ios/`, `android/`), así que el repositorio queda limpio.

## Compilar para iOS y Android (EAS Build)

La compilación se hace en la nube con [EAS Build](https://docs.expo.dev/build/introduction/), sin necesidad de Xcode ni Android Studio. Necesitas una cuenta gratuita de [Expo](https://expo.dev/).

```bash
npx eas-cli@latest login
npx eas-cli@latest build --platform android
npx eas-cli@latest build --platform ios
```

La primera vez, EAS te pedirá vincular el proyecto a tu cuenta de Expo y generará las credenciales de firma. El archivo `eas.json` incluido define perfiles `development`, `preview` y `production`.

> **Publicar en tiendas** es un paso aparte: requiere una cuenta de **Apple Developer** (para App Store) y una de **Google Play Console** (para Google Play), cada una con su costo y proceso de revisión. Compilar y probar en tus dispositivos no requiere publicar.

## Cambiar el identificador de la app

En `app.json` cambia estos valores de ejemplo por los tuyos antes de compilar para tiendas (deben ser únicos y, una vez publicados, no se pueden cambiar):

- `expo.ios.bundleIdentifier`: actualmente `com.example.seguimientodeconsumo`
- `expo.android.package`: actualmente `com.example.seguimientodeconsumo`

Usa el formato de dominio invertido, por ejemplo `com.tuempresa.seguimientodeconsumo`.

## Estructura del código

```
App.tsx          Pantallas y flujo principal
index.ts         Punto de entrada de Expo
src/types.ts     Tipos y estado de la app
src/storage.ts   Persistencia local con AsyncStorage
src/format.ts    Formato de moneda (MXN), fechas (es-MX) y precios
src/report.ts    Cálculos puros del resumen/corte y texto del reporte
src/catalog.ts   Lógica pura del catálogo de productos y precios sugeridos
app.json         Configuración de Expo (nombre, slug, identificadores)
eas.json         Perfiles de compilación de EAS Build
```
