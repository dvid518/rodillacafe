# Graph Report - rodilla-main  (2026-12-03)

## Corpus Check
- 158 files · ~162,642 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 48 file(s) not represented in the graph (top: (none) 16, .css 13, .log 7)

## Summary
- 968 nodes · 2657 edges · 49 communities (35 shown, 14 thin omitted)
- Extraction: 89% EXTRACTED · 11% INFERRED · 0% AMBIGUOUS · INFERRED: 304 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `e240e724`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- ventasController
- authService.js
- escaparHTML
- categoryService.js
- icon
- messageService.js
- carrito.js
- Modal
- build_rodilla_doc.py
- tableService.js
- OrderAdapter.js
- verificar-prompt4b.mjs
- CajaAdapter.js
- reservationService.js
- usuariosController
- userService.js
- clientService.js
- VentaAdapter.js
- notifyError
- supabaseClient.js
- dashboard.js
- EmpresaAdapter.js
- InventarioAdapter.js
- Footer
- vercel.json
- package.json
- pedidosController
- guard.js
- crear-cuentas-prueba.mjs
- createDocumentHandler
- realtimeManager.js
- Notification
- iniciar
- reporteService.js
- reservasController
- ProductAdapter.js
- home.js
- panel.js
- empresasController
- SidebarLanding
- landing.js
- Sidebar.js
- categoriasController
- menu.js
- sw.js
- { subscribe, onInsert, onUpdate, onDelete, getConnectionState, onConnectionChange, disconnectAll: disconnectAllManager, reconnect }

## God Nodes (most connected - your core abstractions)
1. `notifyError()` - 99 edges
2. `escaparHTML()` - 92 edges
3. `notifySuccess()` - 79 edges
4. `notifyWarning()` - 69 edges
5. `ventasController()` - 52 edges
6. `icono()` - 47 edges
7. `formatearPrecio()` - 43 edges
8. `pedidosController()` - 43 edges
9. `abrirModal()` - 35 edges
10. `usuariosController()` - 35 edges

## Surprising Connections (you probably didn't know these)
- `pintarTopbar()` --indirect_call--> `instalarPWA()`  [INFERRED]
  js/controllers/dashboard.js → js/components/Sidebar.js
- `abrirCierre()` --calls--> `formatearPrecio()`  [EXTRACTED]
  js/views/dashboard/caja.js → js/utils/format.js
- `cargarCatalogo()` --calls--> `escaparHTML()`  [EXTRACTED]
  js/views/dashboard/clientes.js → js/utils/format.js
- `abrirAjustar()` --calls--> `escaparHTML()`  [EXTRACTED]
  js/views/dashboard/inventario.js → js/utils/format.js
- `exportarExcel()` --calls--> `notifyError()`  [EXTRACTED]
  js/views/dashboard/reportes.js → js/utils/notify.js

## Import Cycles
- 2-file cycle: `js/services/authService.js -> js/session/guard.js -> js/services/authService.js`

## Communities (49 total, 14 thin omitted)

### Community 0 - "ventasController"
Cohesion: 0.07
Nodes (64): calcularIGVyTotal(), formatearPrecio(), unwrapEmbed(), altoTicket(), dividirTexto(), generarTicketTermico(), clientesController(), abrirEdicion() (+56 more)

### Community 1 - "authService.js"
Cohesion: 0.06
Nodes (20): Loading, Sidebar, iniciar(), RUTAS, aplicarTemaGuardado(), iniciar(), cargarScript(), enviarPageView() (+12 more)

### Community 2 - "escaparHTML"
Cohesion: 0.17
Nodes (33): messageService, orderService, productService, realtimeManager, reservationService, userService, escaparHTML(), formatearFecha() (+25 more)

### Community 4 - "icon"
Cohesion: 0.31
Nodes (5): aplicar(), icon(), LINKS, LINKS_ADMIN, Navbar

### Community 5 - "messageService.js"
Cohesion: 0.13
Nodes (4): crear(), listarMisMensajes(), MessageAdapter, resolverCliente()

### Community 6 - "carrito.js"
Cohesion: 0.14
Nodes (24): abrirCarrito(), actualizarCarrito(), agregarProducto(), cambiarCantidad(), carrito, cerrarCarrito(), configurarEventosCarrito(), crearCarritoHTML() (+16 more)

### Community 7 - "Modal"
Cohesion: 0.16
Nodes (12): Modal, notifyConfirm(), cartaController(), abrirModal(), actualizarPrevisualizacion(), areaDe(), cerrarModal(), eliminarProducto() (+4 more)

### Community 8 - "build_rodilla_doc.py"
Cohesion: 0.08
Nodes (6): SPAHandler, RodillaHandler, ruta_shell(), add_body(), add_heading(), add_paragraph()

### Community 9 - "tableService.js"
Cohesion: 0.11
Nodes (18): actualizarMesa(), actualizarZona(), cambiarEstado(), conAuditoria(), eliminarMesa(), TableAdapter, actualizarMesa(), actualizarZona() (+10 more)

### Community 10 - "OrderAdapter.js"
Cohesion: 0.12
Nodes (9): crearManual(), crearPedido(), deshacerPedido(), esErrorUnique(), generarNumeroPedido(), listarMisPedidos(), OrderAdapter, resolverSesion() (+1 more)

### Community 11 - "verificar-prompt4b.mjs"
Cohesion: 0.06
Nodes (20): files, ignored, publicSources, root, ARCHIVOS, bloque, cat, catAd (+12 more)

### Community 12 - "CajaAdapter.js"
Cohesion: 0.23
Nodes (6): aperturarCaja(), CajaAdapter, cerrarCaja(), registrarMovimiento(), resolverSesion(), usuarioAuditoria()

### Community 13 - "reservationService.js"
Cohesion: 0.13
Nodes (4): crear(), listarMisReservas(), ReservationAdapter, resolverCliente()

### Community 14 - "usuariosController"
Cohesion: 0.12
Nodes (33): cajaController(), abrirCierre(), aperturar(), cargar(), cerrar(), poblarSelects(), recargar(), registrarMovimiento() (+25 more)

### Community 15 - "userService.js"
Cohesion: 0.05
Nodes (39): AuthAdapter, buscarPersonaPorDNI(), buscarUsuarioPorDNI(), crearUsuarioManual(), promoverAdmin(), promoverAdminDirecto(), promoverCajero(), promoverMozo() (+31 more)

### Community 16 - "clientService.js"
Cohesion: 0.12
Nodes (5): ClientAdapter, crearClienteJuridico(), crearClienteNatural(), digitos(), texto()

### Community 18 - "notifyError"
Cohesion: 0.17
Nodes (33): contenedor(), notificar(), notifyError(), notifySuccess(), notifyWarning(), guardarMensaje(), guardarPedido(), guardarReserva() (+25 more)

### Community 19 - "supabaseClient.js"
Cohesion: 0.19
Nodes (11): SUPABASE_ANON_KEY, SUPABASE_URL, configInvalida, crearCliente(), marcarSesionPestana(), obtenerCliente(), obtenerClienteInterno(), resetearCliente() (+3 more)

### Community 20 - "dashboard.js"
Cohesion: 0.12
Nodes (26): escapar(), icono(), MAPA_REICON, nombreValido(), resolver(), RUTAS, TITULOS, authService (+18 more)

### Community 24 - "vercel.json"
Cohesion: 0.25
Nodes (7): buildCommand, cleanUrls, framework, headers, installCommand, rewrites, trailingSlash

### Community 27 - "pedidosController"
Cohesion: 0.11
Nodes (36): clienteController(), abrirMensaje(), abrirPedido(), abrirReserva(), aLocalInput(), cambiarCantidad(), cargarProductos(), pintarProductosPedido() (+28 more)

### Community 28 - "guard.js"
Cohesion: 0.20
Nodes (23): comprobarBackend(), limpiarSesion(), limpiarSesionPestana(), sesionPestanaValida(), alHaberActividad(), cerrarSesionPorInactividad(), destinoActual(), detenerVigilanciaInactividad() (+15 more)

### Community 29 - "crear-cuentas-prueba.mjs"
Cohesion: 0.13
Nodes (17): cargarEnv(), fetchSupabase(), headers, main(), cargarEnv(), crearCuenta(), CUENTAS_POR_ROL, fetchAuthAdmin() (+9 more)

### Community 30 - "createDocumentHandler"
Cohesion: 0.18
Nodes (14): Code, createDocumentHandler(), attempt(), bounded(), role(), supabase(), DOCUMENTS, ERRORS (+6 more)

### Community 31 - "realtimeManager.js"
Cohesion: 0.17
Nodes (11): asegurarCanalSistema(), calcularBackoff(), canales, crearClave(), emitirCambioEstado(), listenersConexion, obtenerCanal(), programarReconexion() (+3 more)

### Community 32 - "Notification"
Cohesion: 0.27
Nodes (3): Notification, TIPOS, vivas

### Community 33 - "iniciar"
Cohesion: 0.26
Nodes (8): estaPWAInstalada(), Topbar, pintarTopbar(), iniciar(), alternarSidebar(), alternarTema(), cerrarSidebarConBackdrop(), pintarShell()

### Community 35 - "reservasController"
Cohesion: 0.27
Nodes (12): aLocalInput(), formatearHora(), reservasController(), abrirEdicion(), abrirNuevo(), eliminar(), guardar(), iconoBoton() (+4 more)

### Community 37 - "home.js"
Cohesion: 0.31
Nodes (6): Card, carritoRodilla, aProducto(), confirmarAgregado(), homeController(), seccionDe()

### Community 38 - "panel.js"
Cohesion: 0.33
Nodes (9): NOMBRES, badge(), formatearHora(), hidratarIconos(), LABEL_ESTADO, nombreCliente(), panelController(), cargarGraficoVentas() (+1 more)

### Community 40 - "empresasController"
Cohesion: 0.40
Nodes (10): empresasController(), abrirEdicion(), abrirNuevo(), cancelarConsulta(), cerrarModal(), eliminarEmpresa(), guardar(), pintarTabla() (+2 more)

### Community 42 - "landing.js"
Cohesion: 0.28
Nodes (3): TopbarLanding, RUTAS, sesionTieneLimiteInactividad()

### Community 44 - "Sidebar.js"
Cohesion: 0.39
Nodes (7): actualizarBotonPWA(), instalarPWA(), instruccionesInstalacion(), MENU_ADMIN, MENU_CLIENTE, MENU_OPERATIVO, notifyInfo()

### Community 45 - "categoriasController"
Cohesion: 0.46
Nodes (7): categoriasController(), cerrarModal(), eliminarCategoria(), guardar(), pintarTabla(), productosDe(), recargar()

### Community 46 - "menu.js"
Cohesion: 0.38
Nodes (6): aProducto(), confirmarAgregado(), FILTROS, menuController(), render(), SECCIONES

## Knowledge Gaps
- **1 isolated node(s):** `{ subscribe, onInsert, onUpdate, onDelete, getConnectionState, onConnectionChange, disconnectAll: disconnectAllManager, reconnect }`
  These have ≤1 connection - possible missing edges. (Counts symbols only; 316 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **14 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `notifyError()` connect `notifyError` to `ventasController`, `escaparHTML`, `reservasController`, `carrito.js`, `Modal`, `empresasController`, `categoriasController`, `usuariosController`, `dashboard.js`, `pedidosController`?**
  _High betweenness centrality (0.065) - this node is a cross-community bridge._
- **Are the 9 inferred relationships involving `ventasController()` (e.g. with `dashboard.js` and `aplicarCambioPedidoVentas()`) actually correct?**
  _`ventasController()` has 9 INFERRED edges - model-reasoned connections that need verification._
- **What connects `{ subscribe, onInsert, onUpdate, onDelete, getConnectionState, onConnectionChange, disconnectAll: disconnectAllManager, reconnect }` to the rest of the system?**
  _1 weakly-connected nodes found - possible missing edges._
- **Should `ventasController` be split into smaller, more focused modules?**
  _Cohesion score 0.07355769230769231 - nodes in this community are weakly interconnected._
- **Why does `escaparHTML()` connect `escaparHTML` to `ventasController`, `reservasController`, `carrito.js`, `Modal`, `empresasController`, `panel.js`, `categoriasController`, `usuariosController`, `notifyError`, `dashboard.js`, `pedidosController`?**
  _High betweenness centrality (0.061) - this node is a cross-community bridge._
- **Should `authService.js` be split into smaller, more focused modules?**
  _Cohesion score 0.05764411027568922 - nodes in this community are weakly interconnected._
- **Why does `supabase` connect `userService.js` to `reporteService.js`, `categoryService.js`, `ProductAdapter.js`, `messageService.js`, `tableService.js`, `OrderAdapter.js`, `CajaAdapter.js`, `reservationService.js`, `clientService.js`, `VentaAdapter.js`, `supabaseClient.js`, `dashboard.js`, `EmpresaAdapter.js`, `InventarioAdapter.js`, `realtimeManager.js`?**
  _High betweenness centrality (0.051) - this node is a cross-community bridge._