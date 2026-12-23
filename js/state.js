/* ==========================================================================
   DespensaOnline - State & Data Indexing Module
   ========================================================================== */

const TIPOS_COMIDA = ['desayuno', 'comida', 'cena'];
const TIPO_COMIDA_LABELS = { desayuno: 'Desayuno', comida: 'Comida', cena: 'Cena' };
const CATEGORIA_RECETA_LABELS = { desayuno: 'Desayuno', comida: 'Comida', cena: 'Cena', postre: 'Postre', snack: 'Snack' };
const DIAS_SEMANA_LABELS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const DIAS_ALERTA_CADUCIDAD = 3;
const DIAS_PROXIMAS_ALERTAS = 7;

// App State
const state = {
    supabaseApiUrl: localStorage.getItem('despensa_supabase_api_url') || '',
    supabaseKey: localStorage.getItem('despensa_supabase_key') || '',
    get apiUrl() {
        return this.supabaseApiUrl;
    },

    isDemoMode: false,
    isLocalMode: false,
    supabaseChannel: null,

    productos: [],
    ubicaciones: [],
    despensa: [],
    recetas: [],
    recetaIngredientes: [],
    menuSemanal: [],
    listaCompra: [],
    // Notas por día del menú [{ fecha, texto }] (tabla `notas_menu` en Supabase). Ver getNotaDia().
    notasMenu: [],
    // Notas por comida concreta [{ fecha, tipo_comida, texto }] (tabla `notas_comida`). Ver getNotaComida().
    notasComida: [],
    // Ajustes de la app compartidos entre dispositivos (tabla `ajustes` en Supabase, o dentro
    // del archivo de datos en modo Local): { clave: valor }. Ver llevoTupper().
    ajustes: {},

    editingLoteId: null,
    editingRecetaId: null,
    editingMenuEntry: null,
    editingNotaFecha: null,
    editingNotaTipo: null, // null = nota del día; 'desayuno'/'comida'/'cena' = nota de esa comida
    editingProductoId: null,
    editingLoteGrupoPrefill: null,

    despensaFiltro: { search: '', ubicacion: 'todas', anadido: 'todo', anadidoDesde: '' },
    recetasFiltro: { categoria: 'todas', search: '' },
    productosFiltro: { search: '', sort: 'nombre-asc' },
    compraFiltro: { supermercado: 'todos' },

    loadedScreens: { despensa: false, recetas: false, menu: false, compra: false, configuracion: false }
};

// DOM Elements
const DOM = {
    appInterface: document.getElementById('app-interface'),

    // Landing
    btnLandingDemo: document.getElementById('btn-landing-demo'),
    btnLandingLocalNew: document.getElementById('btn-landing-local-new'),
    btnLandingLocalLoad: document.getElementById('btn-landing-local-load'),
    btnLandingConnect: document.getElementById('btn-landing-connect'),
    modalSupabase: document.getElementById('modal-supabase'),
    btnCloseModalSupabase: document.getElementById('btn-close-modal-supabase'),
    btnCancelSupabase: document.getElementById('btn-cancel-supabase'),
    formSupabaseConnect: document.getElementById('form-supabase-connect'),
    inSupabaseUrl: document.getElementById('in-supabase-url'),
    inSupabaseKey: document.getElementById('in-supabase-key'),
    configSupabaseInfo: document.getElementById('config-supabase-info'),
    btnConfigSupabaseConnect: document.getElementById('btn-config-supabase-connect'),
    btnConfigSupabaseDisconnect: document.getElementById('btn-config-supabase-disconnect'),
    inputLocalFile: document.getElementById('input-local-file'),

    // App shell / navigation
    btnThemeToggle: document.getElementById('btn-theme-toggle'),
    inAjusteLlevoTupper: document.getElementById('in-ajuste-llevo-tupper'),
    inAjusteDiaCompra: document.getElementById('in-ajuste-dia-compra'),
    themeText: document.querySelector('.theme-text'),
    navExitApp: document.getElementById('nav-exit-app'),
    screens: document.querySelectorAll('.app-screen'),
    navItems: document.querySelectorAll('.nav-item'),
    barTitle: document.getElementById('bar-title'),
    demoModeBadge: document.getElementById('demo-mode-badge'),
    apiStatus: document.getElementById('api-status'),
    apiStatusText: document.querySelector('#api-status .status-text'),
    loadingSpinner: document.getElementById('loading-spinner'),
    btnDownloadLocal: document.getElementById('btn-download-local'),

    // Alertas
    btnAlertas: document.getElementById('btn-alertas'),
    alertasBadge: document.getElementById('alertas-badge'),
    modalAlertas: document.getElementById('modal-alertas'),
    btnCloseModalAlertas: document.getElementById('btn-close-modal-alertas'),
    alertasList: document.getElementById('alertas-list'),

    // Modal: "Ya descongelado" (js/descongelar.js)
    modalDescongelar: document.getElementById('modal-descongelar'),
    btnCloseModalDescongelar: document.getElementById('btn-close-modal-descongelar'),
    btnCancelDescongelar: document.getElementById('btn-cancel-descongelar'),
    btnConfirmDescongelar: document.getElementById('btn-confirm-descongelar'),
    descongelarResumen: document.getElementById('descongelar-resumen'),
    descongelarAvisoNevera: document.getElementById('descongelar-aviso-nevera'),
    descongelarList: document.getElementById('descongelar-list'),
    btnVerProximasAlertas: document.getElementById('btn-ver-proximas-alertas'),
    screenProximasAlertas: document.getElementById('screen-proximas-alertas'),
    proximasAlertasList: document.getElementById('proximas-alertas-list'),

    // Despensa screen
    despensaSearch: document.getElementById('despensa-search'),
    despensaChipsUbicacion: document.getElementById('despensa-chips-ubicacion'),
    despensaChipsAnadido: document.getElementById('despensa-chips-anadido'),
    despensaAnadidoDesde: document.getElementById('despensa-anadido-desde'),
    btnAddLote: document.getElementById('btn-add-lote'),
    despensaAlertas: document.getElementById('despensa-alertas'),
    despensaList: document.getElementById('despensa-list'),
    despensaEmpty: document.getElementById('despensa-empty'),

    // Recetas screen
    recetasChipsCategoria: document.getElementById('recetas-chips-categoria'),
    recetasSearch: document.getElementById('recetas-search'),
    btnAddReceta: document.getElementById('btn-add-receta'),
    recetasList: document.getElementById('recetas-list'),
    recetasEmpty: document.getElementById('recetas-empty'),

    // Menú semanal screen
    btnWeekPrev: document.getElementById('btn-week-prev'),
    btnWeekNext: document.getElementById('btn-week-next'),
    btnWeekToday: document.getElementById('btn-week-today'),
    weekRangeLabel: document.getElementById('week-range-label'),
    btnDiaCompra: document.getElementById('btn-dia-compra'),
    diaCompraLabel: document.getElementById('dia-compra-label'),
    modalDiaCompra: document.getElementById('modal-dia-compra'),
    btnCloseModalDiaCompra: document.getElementById('btn-close-modal-dia-compra'),
    formDiaCompra: document.getElementById('form-dia-compra'),
    inDiaCompraFecha: document.getElementById('in-dia-compra-fecha'),
    diaCompraHint: document.getElementById('dia-compra-hint'),
    btnRestablecerDiaCompra: document.getElementById('btn-restablecer-dia-compra'),
    btnCancelDiaCompra: document.getElementById('btn-cancel-dia-compra'),
    btnGenerarLista: document.getElementById('btn-generar-lista'),
    menuGrid: document.getElementById('menu-grid'),
    menuDaystrip: document.getElementById('menu-daystrip'),
    menuAgenda: document.getElementById('menu-agenda'),

    // Lista de la compra screen
    formAddManualCompra: document.getElementById('form-add-manual-compra'),
    compraChipsSupermercado: document.getElementById('compra-chips-supermercado'),
    inCompraProducto: document.getElementById('in-compra-producto'),
    inCompraCantidad: document.getElementById('in-compra-cantidad'),
    btnLimpiarComprados: document.getElementById('btn-limpiar-comprados'),
    compraList: document.getElementById('compra-list'),
    compraEmpty: document.getElementById('compra-empty'),

    // Modal: en qué recetas se necesita un producto de la lista de la compra
    modalCompraInfo: document.getElementById('modal-compra-info'),
    modalCompraInfoTitle: document.getElementById('modal-compra-info-title'),
    btnCloseModalCompraInfo: document.getElementById('btn-close-modal-compra-info'),
    compraInfoResumen: document.getElementById('compra-info-resumen'),
    compraInfoOrigenes: document.getElementById('compra-info-origenes'),
    compraInfoList: document.getElementById('compra-info-list'),

    // Configuración screen
    configModoActual: document.getElementById('config-modo-actual'),
    cardConfigLocal: document.getElementById('card-config-local'),
    btnConfigDownloadLocal: document.getElementById('btn-config-download-local'),
    btnConfigLoadLocal: document.getElementById('btn-config-load-local'),
    btnConfigDeleteLocal: document.getElementById('btn-config-delete-local'),
    formNuevoProducto: document.getElementById('form-nuevo-producto'),
    inProductoNombre: document.getElementById('in-producto-nombre'),
    inProductoCategoria: document.getElementById('in-producto-categoria'),
    inProductoCategoriaNueva: document.getElementById('in-producto-categoria-nueva'),
    inProductoUnidad: document.getElementById('in-producto-unidad'),
    inProductoStockMinimo: document.getElementById('in-producto-stock-minimo'),
    inProductoSupermercado: document.getElementById('in-producto-supermercado'),
    inProductoSupermercadoNuevo: document.getElementById('in-producto-supermercado-nuevo'),
    inProductoCompraAparte: document.getElementById('in-producto-compra-aparte'),
    inProductoIcono: document.getElementById('in-producto-icono'),
    btnSubmitProducto: document.getElementById('btn-submit-producto'),
    btnCancelEditProducto: document.getElementById('btn-cancel-edit-producto'),
    productosSearch: document.getElementById('productos-search'),
    productosSort: document.getElementById('productos-sort'),
    productosList: document.getElementById('productos-list'),
    formNuevaUbicacion: document.getElementById('form-nueva-ubicacion'),
    inUbicacionNombre: document.getElementById('in-ubicacion-nombre'),
    inUbicacionIcono: document.getElementById('in-ubicacion-icono'),
    ubicacionesList: document.getElementById('ubicaciones-list'),

    // Modal: tuppers de un guiso (js/tuppers.js)
    modalTuppers: document.getElementById('modal-tuppers'),
    btnCloseModalTuppers: document.getElementById('btn-close-modal-tuppers'),
    tuppersResumen: document.getElementById('tuppers-resumen'),
    tuppersProducto: document.getElementById('tuppers-producto'),
    inTuppersNevera: document.getElementById('in-tuppers-nevera'),
    inTuppersNeveraLabel: document.getElementById('in-tuppers-nevera-label'),
    inTuppersCongelador: document.getElementById('in-tuppers-congelador'),
    inTuppersCongeladorLabel: document.getElementById('in-tuppers-congelador-label'),
    inTuppersDetalle: document.getElementById('in-tuppers-detalle'),
    tuppersDetallesList: document.getElementById('tuppers-detalles-list'),
    inTuppersCaducidad: document.getElementById('in-tuppers-caducidad'),
    btnCancelTuppers: document.getElementById('btn-cancel-tuppers'),
    btnConfirmTuppers: document.getElementById('btn-confirm-tuppers'),

    // Modal: selector de elementos (js/selector.js)
    modalSelector: document.getElementById('modal-selector'),
    selectorTitle: document.getElementById('selector-title'),
    btnCloseModalSelector: document.getElementById('btn-close-modal-selector'),
    selectorSearch: document.getElementById('selector-search'),
    selectorChips: document.getElementById('selector-chips'),
    selectorAcciones: document.getElementById('selector-acciones'),
    selectorList: document.getElementById('selector-list'),
    selectorFooter: document.getElementById('selector-footer'),
    btnSelectorCrear: document.getElementById('btn-selector-crear'),
    btnSelectorConfirm: document.getElementById('btn-selector-confirm'),

    // Modal: lote de despensa
    modalLote: document.getElementById('modal-lote'),
    modalLoteTitle: document.getElementById('modal-lote-title'),
    btnCloseModalLote: document.getElementById('btn-close-modal-lote'),
    formLote: document.getElementById('form-lote'),
    inLoteId: document.getElementById('in-lote-id'),
    inLoteProducto: document.getElementById('in-lote-producto'),
    inLoteCantidad: document.getElementById('in-lote-cantidad'),
    lotePaquetesField: document.getElementById('lote-paquetes-field'),
    inLotePaquetes: document.getElementById('in-lote-paquetes'),
    inLoteUbicacion: document.getElementById('in-lote-ubicacion'),
    loteNuevoProductoFields: document.getElementById('lote-nuevo-producto-fields'),
    inLoteNuevoProductoNombre: document.getElementById('in-lote-nuevo-producto-nombre'),
    inLoteNuevoProductoCategoria: document.getElementById('in-lote-nuevo-producto-categoria'),
    inLoteNuevoProductoCategoriaNueva: document.getElementById('in-lote-nuevo-producto-categoria-nueva'),
    inLoteNuevoProductoUnidad: document.getElementById('in-lote-nuevo-producto-unidad'),
    inLoteDetalleUbicacion: document.getElementById('in-lote-detalle-ubicacion'),
    inLoteDetalleUbicacionNueva: document.getElementById('in-lote-detalle-ubicacion-nueva'),
    inLoteFechaEntrada: document.getElementById('in-lote-fecha-entrada'),
    inLoteFechaCaducidad: document.getElementById('in-lote-fecha-caducidad'),
    loteNoDescongelarField: document.getElementById('lote-no-descongelar-field'),
    inLoteNoDescongelar: document.getElementById('in-lote-no-descongelar'),
    btnDeleteLote: document.getElementById('btn-delete-lote'),
    btnDuplicateLote: document.getElementById('btn-duplicate-lote'),
    btnCancelLote: document.getElementById('btn-cancel-lote'),

    // Modal: grupo de lotes fusionados (mismo producto+ubicación+detalle)
    modalLoteGrupo: document.getElementById('modal-lote-grupo'),
    modalLoteGrupoTitle: document.getElementById('modal-lote-grupo-title'),
    btnCloseModalLoteGrupo: document.getElementById('btn-close-modal-lote-grupo'),
    loteGrupoList: document.getElementById('lote-grupo-list'),
    btnAddLoteAlGrupo: document.getElementById('btn-add-lote-al-grupo'),

    // Modal: receta
    modalReceta: document.getElementById('modal-receta'),
    modalRecetaTitle: document.getElementById('modal-receta-title'),
    btnCloseModalReceta: document.getElementById('btn-close-modal-receta'),
    formReceta: document.getElementById('form-receta'),
    inRecetaId: document.getElementById('in-receta-id'),
    inRecetaNombre: document.getElementById('in-receta-nombre'),
    inRecetaCategoria: document.getElementById('in-receta-categoria'),
    inRecetaTiempo: document.getElementById('in-receta-tiempo'),
    inRecetaComensales: document.getElementById('in-receta-comensales'),
    inRecetaTipoPrecocinado: document.getElementById('in-receta-tipo-precocinado'),
    recetaTupperField: document.getElementById('receta-tupper-field'),
    inRecetaTupperProducto: document.getElementById('in-receta-tupper-producto'),
    btnRecetaTupper: document.getElementById('btn-receta-tupper'),
    btnRecetaTupperQuitar: document.getElementById('btn-receta-tupper-quitar'),
    recetaTupperNombre: document.getElementById('receta-tupper-nombre'),
    recetaTupperMeta: document.getElementById('receta-tupper-meta'),
    inRecetaInstrucciones: document.getElementById('in-receta-instrucciones'),
    btnAddIngredienteRow: document.getElementById('btn-add-ingrediente-row'),
    ingredientesRows: document.getElementById('ingredientes-rows'),
    btnDeleteReceta: document.getElementById('btn-delete-receta'),
    btnDuplicateReceta: document.getElementById('btn-duplicate-receta'),
    btnCancelReceta: document.getElementById('btn-cancel-receta'),

    // Modal: hueco de menú semanal
    modalMenuEntry: document.getElementById('modal-menu-entry'),
    modalMenuEntryTitle: document.getElementById('modal-menu-entry-title'),
    btnCloseModalMenuEntry: document.getElementById('btn-close-modal-menu-entry'),
    formMenuEntry: document.getElementById('form-menu-entry'),
    inMenuEntryId: document.getElementById('in-menu-entry-id'),
    inMenuEntryFecha: document.getElementById('in-menu-entry-fecha'),
    inMenuEntryTipo: document.getElementById('in-menu-entry-tipo'),
    inMenuEntryReceta: document.getElementById('in-menu-entry-receta'),
    btnMenuEntryReceta: document.getElementById('btn-menu-entry-receta'),
    menuEntryRecetaNombre: document.getElementById('menu-entry-receta-nombre'),
    menuEntryRecetaMeta: document.getElementById('menu-entry-receta-meta'),
    inMenuEntryComensales: document.getElementById('in-menu-entry-comensales'),
    menuEntryTupperField: document.getElementById('menu-entry-tupper-field'),
    inMenuEntryUsaTupper: document.getElementById('in-menu-entry-usa-tupper'),
    menuEntryTupperHint: document.getElementById('menu-entry-tupper-hint'),
    menuEntryPrecocinadoField: document.getElementById('menu-entry-precocinado-field'),
    inMenuEntryPrecocinado: document.getElementById('in-menu-entry-precocinado'),
    menuEntryDescongeladosField: document.getElementById('menu-entry-descongelados-field'),
    menuEntryDescongeladosList: document.getElementById('menu-entry-descongelados-list'),
    btnDeleteMenuEntry: document.getElementById('btn-delete-menu-entry'),
    btnCancelMenuEntry: document.getElementById('btn-cancel-menu-entry'),

    modalNotaDia: document.getElementById('modal-nota-dia'),
    modalNotaDiaTitle: document.getElementById('modal-nota-dia-title'),
    btnCloseModalNotaDia: document.getElementById('btn-close-modal-nota-dia'),
    formNotaDia: document.getElementById('form-nota-dia'),
    inNotaDia: document.getElementById('in-nota-dia'),
    labelNotaDia: document.getElementById('label-nota-dia'),
    btnDeleteNotaDia: document.getElementById('btn-delete-nota-dia'),
    btnCancelNotaDia: document.getElementById('btn-cancel-nota-dia')
};

/* ==========================================================================
   Helpers de fecha (semana de lunes a domingo, en formato ISO YYYY-MM-DD)
   ========================================================================== */
function formatISODate(d) {
    const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

function getMonday(d) {
    const date = new Date(d);
    const day = date.getDay(); // 0 = domingo
    const diff = day === 0 ? -6 : 1 - day;
    date.setDate(date.getDate() + diff);
    date.setHours(0, 0, 0, 0);
    return formatISODate(date);
}

function addDaysToISO(dateStr, days) {
    const d = new Date(dateStr + 'T00:00:00');
    d.setDate(d.getDate() + days);
    return formatISODate(d);
}

// Semana actualmente visible en las pantallas Menú Semanal / Lista de la Compra.
state.selectedWeekStart = getMonday(new Date());
// Día seleccionado en la vista móvil (un día a la vez) del menú semanal.
state.selectedDayISO = formatISODate(new Date());

/* ==========================================================================
   Datos derivados del dominio
   ========================================================================== */
function getProducto(id) {
    return state.productos.find(p => String(p.id) === String(id));
}

function getUbicacion(id) {
    return state.ubicaciones.find(u => String(u.id) === String(id));
}

// Categorías realmente en uso en el catálogo de productos: no es una tabla propia,
// son valores derivados de productos.categoria, para ofrecerlas como desplegable.
function getCategoriasUnicas() {
    const set = new Set(state.productos.filter(p => p.activa && p.categoria).map(p => p.categoria));
    return [...set].sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' }));
}

// Supermercados en uso en el catálogo (productos.supermercado): igual que las categorías,
// no es una tabla propia sino valores derivados, para el desplegable y los chips de filtro.
function getSupermercadosUnicos() {
    const set = new Set(state.productos.filter(p => p.activa && p.supermercado).map(p => p.supermercado));
    return [...set].sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' }));
}

// Detalles de ubicación (p. ej. "Cajón 2") ya usados dentro de una ubicación concreta:
// tampoco es una tabla propia, son valores derivados de despensa.detalle_ubicacion,
// para ofrecerlos como desplegable que depende de la ubicación elegida.
function getDetallesUnicosPorUbicacion(ubicacionId) {
    const set = new Set(
        state.despensa
            .filter(l => l.activa && String(l.ubicacionId) === String(ubicacionId) && l.detalle_ubicacion)
            .map(l => l.detalle_ubicacion)
    );
    return [...set].sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' }));
}

// Orden común de productos en listados (despensa, lista de la compra): por categoría
// (alfabética, "sin categoría" al final) y, dentro de cada categoría, por nombre. Así lo
// del mismo tipo (frutas, lácteos…) queda junto.
function compararProductosPorCategoria(productoA, productoB) {
    const categoriaA = (productoA?.categoria || '').trim();
    const categoriaB = (productoB?.categoria || '').trim();
    if (categoriaA !== categoriaB) {
        if (!categoriaA) return 1;
        if (!categoriaB) return -1;
        const cmp = categoriaA.localeCompare(categoriaB, 'es', { sensitivity: 'base' });
        if (cmp !== 0) return cmp;
    }
    return (productoA?.nombre || '').localeCompare(productoB?.nombre || '', 'es', { sensitivity: 'base' });
}

function getReceta(id) {
    return state.recetas.find(r => String(r.id) === String(id));
}

function getIngredientesReceta(recetaId) {
    return state.recetaIngredientes.filter(ri => String(ri.recetaId) === String(recetaId));
}

// ¿Requiere esta receta algún trabajo de precocinado? Combina dos interruptores
// independientes (ver DOCUMENTACIÓN-TECNICA.md §3): el general de la receta, pensado
// para platos que se cocinan como un conjunto (guisos, arroces...; por defecto `true`),
// y el de cada ingrediente, pensado para recetas de montar donde solo una parte necesita
// cocinarse aparte (p. ej. el arroz de unas fajitas; por defecto `false`). Basta con que
// uno de los dos lo pida para considerar que la receta requiere precocinado.
function recetaRequierePrecocinado(receta) {
    if (!receta) return false;
    if (receta._tupperProductoId) return false; // entrada que usa un tupper ya hecho: nada que cocinar
    if (receta.requiere_cocinado !== false) return true;
    return getIngredientesReceta(receta.id).some(ing => ing.requiere_cocinado === true);
}

/* ==========================================================================
   Tupper congelado de una receta (guisos): una entrada del menú puede "usar tupper" en vez
   de cocinar la receta. Entonces no consume los ingredientes de la receta, sino 1 unidad del
   producto-tupper por comensal, y no hay precocinado. Se resuelve con una "receta efectiva"
   por entrada (getRecetaDeEntrada()): una copia de la receta sin precocinado y marcada con
   _tupperProductoId, que getIngredientesEfectivos() convierte en "un solo ingrediente". Así
   alertas, descongelado y lista de la compra lo respetan con el mismo código de siempre.
   Ver DOCUMENTACIÓN-TECNICA.md §3 (recetas.producto_tupper_id, menu_semanal.usa_tupper).
   ========================================================================== */

// Producto que hace de "tupper" de la receta: el enlazado (recetas.producto_tupper_id) o, si
// no lo hay, uno ya existente con su nombre + "congelado"/"tupper" (buscarProductoTupper(),
// js/tuppers.js). null si no tiene.
function getProductoTupper(receta) {
    if (!receta) return null;
    if (receta.producto_tupper_id) {
        const producto = getProducto(receta.producto_tupper_id);
        if (producto && producto.activa) return producto;
    }
    return buscarProductoTupper(receta);
}

// Receta "efectiva": con `usa` y un producto-tupper, la receta sin precocinado marcada con su
// producto; en cualquier otro caso, la propia receta.
function aplicarUsoTupper(receta, usa) {
    if (!receta || !usa) return receta;
    const producto = getProductoTupper(receta);
    if (!producto) return receta;
    return { ...receta, requiere_cocinado: false, tipo_precocinado: null, _tupperProductoId: producto.id };
}

// La receta de una entrada del menú tal y como hay que prepararla (con o sin tupper).
function getRecetaDeEntrada(entrada) {
    return aplicarUsoTupper(getReceta(entrada.recetaId), entrada.usa_tupper === true);
}

// Ingredientes que consume una receta efectiva, para `comensales_base` comensales: los suyos
// o, si usa tupper, una unidad del producto-tupper por comensal base.
function getIngredientesEfectivos(receta) {
    if (receta._tupperProductoId) {
        return [{ productoId: receta._tupperProductoId, cantidad: parseFloat(receta.comensales_base) || 1, requiere_cocinado: false }];
    }
    return getIngredientesReceta(receta.id);
}

// ¿Es este producto el tupper de alguna receta? Se hace en casa: no se compra (no sale en
// "Compra X" ni en la lista de la compra).
function esProductoTupper(productoId) {
    return state.recetas.some(r => r.activa && String(getProductoTupper(r)?.id) === String(productoId));
}

// Tipo de precocinado del plato completo (§3): null si no lleva (receta de montar),
// 'fin_de_semana' (guiso que se deja hecho el finde anterior) o 'dia_anterior' (tupper que
// se prepara la víspera). Las recetas guardadas antes de existir recetas.tipo_precocinado
// no lo tienen: si requieren precocinado, se tratan como de fin de semana, que era lo único
// que había.
function getTipoPrecocinado(receta) {
    if (!receta || receta.requiere_cocinado === false) return null;
    return receta.tipo_precocinado === 'dia_anterior' ? 'dia_anterior' : 'fin_de_semana';
}

// Ajuste "Me llevo tupper al trabajo" (Ajustes, state.ajustes.llevo_tupper; activo si nunca
// se ha tocado). Cuando está desactivado (p. ej. meses en que se come en casa), las recetas
// 'dia_anterior' se cocinan el mismo día: sin tarjeta "Prepara el tupper" la víspera, ver
// getTipoPrecocinadoEfectivo().
function llevoTupper() {
    return state.ajustes.llevo_tupper !== false;
}

/* ==========================================================================
   Días de compra. Cada semana tiene UN día de compra: el habitual (Configuración, ajuste
   `dia_compra`, 0 = lunes … 6 = domingo; por defecto lunes) o el que se haya elegido solo
   para esa semana desde el Menú (ajuste `compras_excepciones`: { lunesDeLaSemana: fecha }).
   Cada comida del menú se compra en la última compra anterior a ella; el día de compra, el
   desayuno y la comida entran en la compra anterior y la cena en la de ese día.
   ========================================================================== */
function getDiaCompraHabitual() {
    const dia = parseInt(state.ajustes.dia_compra, 10);
    return dia >= 0 && dia <= 6 ? dia : 0;
}

// Fecha de compra de la semana que empieza el lunes `lunesISO`.
function getFechaCompraSemana(lunesISO) {
    const excepcion = (state.ajustes.compras_excepciones || {})[lunesISO];
    return excepcion || addDaysToISO(lunesISO, getDiaCompraHabitual());
}

function tieneExcepcionCompra(lunesISO) {
    return !!(state.ajustes.compras_excepciones || {})[lunesISO];
}

// ¿Es `fecha` día de compra? (una compra movida puede caer fuera de su semana, por eso se
// miran también las semanas contiguas)
function esDiaDeCompra(fecha) {
    const lunes = getMonday(new Date(fecha + 'T00:00:00'));
    return [-7, 0, 7].some(desfase => getFechaCompraSemana(addDaysToISO(lunes, desfase)) === fecha);
}

// Una compra pendiente de un día pasado se hace "hoy".
function fechaCompraEfectiva(fecha) {
    const hoy = todayISO();
    return !fecha || fecha < hoy ? hoy : fecha;
}

// Compra (fecha) que cubre los ingredientes de la comida `tipo` del día `fecha`, tal cual:
// puede ser una compra ya pasada (si lo de esa comida no se compró entonces, es un faltante).
function getCompraQueCubre(fecha, tipo) {
    const lunes = getMonday(new Date(fecha + 'T00:00:00'));
    let mejor = null;
    [-7, 0, 7].forEach(desfase => {
        const compra = getFechaCompraSemana(addDaysToISO(lunes, desfase));
        const cubre = compra < fecha || (compra === fecha && tipo === 'cena');
        if (cubre && (!mejor || compra > mejor)) mejor = compra;
    });
    return mejor || addDaysToISO(lunes, -1);
}

// Igual, pero una compra ya pasada se hace "hoy".
function getFechaCompraDeComida(fecha, tipo) {
    return fechaCompraEfectiva(getCompraQueCubre(fecha, tipo));
}

// Tipo de precocinado que manda en las alertas: el de la receta, salvo un tupper cuando el
// ajuste está desactivado, que pasa a 'mismo_dia' (cocinar al momento: "Hoy toca cocinar"
// ese día y lo congelado se descongela la víspera, como cualquier otro plato).
function getTipoPrecocinadoEfectivo(receta) {
    const tipo = getTipoPrecocinado(receta);
    return tipo === 'dia_anterior' && !llevoTupper() ? 'mismo_dia' : tipo;
}

// Qué entradas del menú semanal (activas, de HOY en adelante — igual que generarListaCompra(),
// js/lista-compra.js, los días ya pasados no cuentan como necesidad) necesitan este producto
// como ingrediente ahora mismo, y cuánto (ya escalado por comensales/comensales_base). Se
// recalcula al vuelo, no se guarda nada al generar la lista de la compra: así el desglose
// siempre refleja el menú actual, aunque haya cambiado después.
function getUsosDeProductoEnMenu(productoId) {
    const hoy = todayISO();
    return state.menuSemanal
        .filter(e => e.activa && e.fecha >= hoy)
        .map(entrada => {
            const receta = getRecetaDeEntrada(entrada);
            if (!receta) return null;
            // Suma TODAS las filas de receta_ingredientes de esa receta que sean este producto
            // (no solo la primera con .find()): si el producto está repetido como ingrediente
            // dentro de la misma receta, generarListaCompra() (js/lista-compra.js) ya suma
            // todas esas filas al calcular la necesidad real, así que este desglose tiene que
            // hacer lo mismo para que los números cuadren.
            const cantidadIngrediente = getIngredientesEfectivos(receta)
                .filter(ing => String(ing.productoId) === String(productoId))
                .reduce((sum, ing) => sum + (parseFloat(ing.cantidad) || 0), 0);
            if (cantidadIngrediente <= 0) return null;
            const factor = (parseFloat(entrada.comensales) || 1) / (parseFloat(receta.comensales_base) || 1);
            return {
                entrada,
                receta,
                cantidadNecesaria: round2(cantidadIngrediente * factor)
            };
        })
        .filter(Boolean)
        .sort((a, b) => a.entrada.fecha.localeCompare(b.entrada.fecha));
}

// ¿Hay algún lote de despensa o ingrediente de receta que use este producto? Se usa para
// avisar antes de cambiarle la unidad, ya que las cantidades ya guardadas no se convierten.
function productoEstaEnUso(productoId) {
    const enDespensa = state.despensa.some(l => l.activa && String(l.productoId) === String(productoId));
    const enRecetas = state.recetaIngredientes.some(ri => String(ri.productoId) === String(productoId));
    const comoTupper = state.recetas.some(r => String(r.producto_tupper_id) === String(productoId));
    return enDespensa || enRecetas || comoTupper;
}

// Suma la cantidad de todos los lotes activos de un producto: el stock disponible real,
// independientemente de en qué ubicación (nevera/congelador/despensa) esté repartido.
// No cuenta lo caducado: un lote cuenta mientras no haya caducado en `fechaRef` (por defecto
// hoy); el día de su caducidad todavía sirve, igual que en generarListaCompra().
function getStockDisponible(productoId, fechaRef = todayISO()) {
    return state.despensa
        .filter(l => l.activa && String(l.productoId) === String(productoId) && (!l.fecha_caducidad || l.fecha_caducidad >= fechaRef))
        .reduce((sum, l) => sum + (parseFloat(l.cantidad) || 0), 0);
}

// Lotes activos caducados o a punto de caducar (umbral en días), con su estado clasificado.
// `fechaRefISO` permite calcularlo como si hoy fuera otro día (pantalla Próximas alertas).
function getLotesPorCaducar(diasAviso = DIAS_ALERTA_CADUCIDAD, fechaRefISO = null) {
    const hoy = fechaRefISO ? new Date(fechaRefISO + 'T00:00:00') : new Date();
    hoy.setHours(0, 0, 0, 0);
    const limite = new Date(hoy);
    limite.setDate(limite.getDate() + diasAviso);

    return state.despensa
        .filter(l => l.activa && l.fecha_caducidad)
        .map(l => {
            const fc = new Date(l.fecha_caducidad + 'T00:00:00');
            let estado = null;
            if (fc < hoy) estado = 'caducado';
            else if (fc <= limite) estado = 'proximo';
            return { lote: l, estado };
        })
        .filter(x => x.estado);
}
