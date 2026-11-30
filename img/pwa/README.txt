Iconos de la PWA (ya presentes en este directorio):
- icon-192.png   (192 × 192 px, purpose: any)
- icon-512.png   (512 × 512 px, purpose: any)
- icon-maskable-512.png (512 × 512 px, purpose: maskable)

manifest.webmanifest ya incluye el array "icons" y display: "standalone".
index.html, dashboard.html y auth.html ya incluyen
<link rel="apple-touch-icon" href="/img/pwa/icon-192.png>.

La distribución de Rodilla es una PWA (progresiva web app), no un APK nativo.
No existe un archivo .apk alojado en el repositorio ni una ruta de descarga
de APK confirmada. Para instalar la aplicación en Android:
  - Abre la web en Chrome/Edge.
  - Menú del navegador → "Instalar aplicación" o "Añadir a pantalla de inicio".
  - También está disponible el botón "Instalar aplicación" en el header
    de la landing y del panel de gestión.

No generar imágenes ni sustituir por recursos improvisados.
