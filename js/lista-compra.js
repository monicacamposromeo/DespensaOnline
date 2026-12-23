/* ==========================================================================
   DespensaOnline - Lista de la Compra (generación y render)
   Ver DOCUMENTACIÓN-TECNICA.md §5 para la explicación del algoritmo.
   ========================================================================== */

// Genera la lista con TODO el menú planificado de hoy en adelante, repartida por compras
// (ver getFechaCompraDeComida(), js/state.js): ya no hace falta elegir semana.
async function handleGenerarListaClick() {
    const { fallos, primerError } = await generarListaCompra();
    renderListaCompra();
    if (fallos > 0) {
        showToast(`La lista no se ha generado bien: ${fallos} cambio${fallos === 1 ? '' : 's'} sin guardar (${primerError}). Vuelve a intentarlo.`, 'error');
        return;
    }
    showToast('Lista de la compra generada a partir del menú planificado', 'success');
}

// Calcula qué hay que comprar y en qué compra, simulando el menú comida a comida desde hoy:
// cada ingrediente consume primero el stock que caduca antes (FEFO) y solo cuentan los lotes
// que siguen vigentes el día de esa comida (un lote que caduca antes no sirve para ella). Lo
// que no cubre el stock se apunta a la compra que corresponde a esa comida
// (getFechaCompraDeComida()) o, si el producto es de "compra aparte" (productos.compra_aparte),
// al propio día en que se necesita. Los días ya pasados no generan necesidad retroactiva.
// Devuelve Map "productoId|fecha_compra" -> { productoId, fechaCompra, cantidad }.
function calcularNecesidadesCompra() {
    const hoy = todayISO();
    const necesidades = new Map();

    const lotesPorProducto = new Map();
    const getLotes = (productoId) => {
        const key = String(productoId);
        if (!lotesPorProducto.has(key)) {
            lotesPorProducto.set(key, state.despensa
                .filter(l => l.activa && String(l.productoId) === key)
                .map(l => ({ resto: parseFloat(l.cantidad) || 0, caducidad: l.fecha_caducidad || null }))
                .sort((a, b) => (a.caducidad || '9999-99-99').localeCompare(b.caducidad || '9999-99-99')));
        }
        return lotesPorProducto.get(key);
    };

    state.menuSemanal
        .filter(e => e.activa && e.fecha >= hoy)
        .sort((a, b) => a.fecha.localeCompare(b.fecha) || TIPOS_COMIDA.indexOf(a.tipo_comida) - TIPOS_COMIDA.indexOf(b.tipo_comida))
        .forEach(entrada => {
            const receta = getRecetaDeEntrada(entrada);
            if (!receta) return;
            const factor = (parseFloat(entrada.comensales) || 1) / (parseFloat(receta.comensales_base) || 1);
            getIngredientesEfectivos(receta).forEach(ing => {
                if (esProductoTupper(ing.productoId)) return; // un tupper se hace en casa, no se compra
                let falta = (parseFloat(ing.cantidad) || 0) * factor;
                for (const lote of getLotes(ing.productoId)) {
                    if (falta <= 0) break;
                    if (lote.caducidad && lote.caducidad < entrada.fecha) continue; // ya caducado ese día
                    const toma = Math.min(lote.resto, falta);
                    lote.resto -= toma;
                    falta -= toma;
                }
                falta = round2(falta);
                if (falta <= 0) return;

                const aparte = !!getProducto(ing.productoId)?.compra_aparte;
                // Si la compra que lo cubría ya pasó (fecha anterior a hoy), es un faltante: se
                // guarda con esa fecha pasada y la lista lo muestra en su sección propia.
                const fechaCompra = aparte ? entrada.fecha : getCompraQueCubre(entrada.fecha, entrada.tipo_comida);
                const key = `${ing.productoId}|${fechaCompra}`;
                const previo = necesidades.get(key);
                necesidades.set(key, { productoId: ing.productoId, fechaCompra, cantidad: (previo ? previo.cantidad : 0) + falta });
            });
        });
    return necesidades;
}

// Sincroniza las filas lista_compra con origen='menu' pendientes con lo que pide el menú:
// una fila por producto y compra. Las ya compradas no se tocan. Devuelve cuántas escrituras
// han fallado y el primer error, para avisar en vez de dar la lista por buena.
async function generarListaCompra() {
    const necesidades = calcularNecesidadesCompra();
    let fallos = 0;
    let primerError = '';
    const escribir = async (action, method, data) => {
        const res = await apiRequest(action, method, data);
        if (!res || !res.success) {
            fallos++;
            if (!primerError) primerError = res?.error || 'error desconocido';
        }
    };

    const existentes = new Map();
    state.listaCompra.filter(li => li.origen === 'menu' && !li.comprado).forEach(li => {
        const key = `${li.productoId}|${li.fecha_compra || ''}`;
        if (!existentes.has(key)) existentes.set(key, []);
        existentes.get(key).push(li);
    });

    for (const [key, necesidad] of necesidades) {
        const cantidad = round2(necesidad.cantidad);
        const filas = existentes.get(key) || [];
        existentes.delete(key);
        if (filas.length === 0) {
            await escribir('lista_compra_item', 'POST', {
                productoId: necesidad.productoId, cantidad, origen: 'menu', fecha_compra: necesidad.fechaCompra
            });
            continue;
        }
        const [primera, ...sobrantes] = filas;
        if (round2(parseFloat(primera.cantidad) || 0) !== cantidad) {
            await escribir('editar_lista_compra_item', 'PATCH', { id: primera.id, cantidad });
        }
        for (const fila of sobrantes) await escribir('eliminar_lista_compra_item', 'DELETE', { id: fila.id });
    }

    // Lo que ya no hace falta (o está en otra compra / sin fecha, de listas anteriores).
    for (const filas of existentes.values()) {
        for (const fila of filas) await escribir('eliminar_lista_compra_item', 'DELETE', { id: fila.id });
    }
    return { fallos, primerError };
}

// Reposición automática: productos con productos.stock_minimo configurado cuyo stock
// actual (getStockDisponible()) ha caído por debajo. Independiente del menú semanal —
// se recalcula cada vez que cambia la despensa o el catálogo de productos (ver los
// puntos donde se llama: renderDespensa(), altas/ediciones de producto en js/config.js).
// Mismo patrón de upsert por Set que generarListaCompra(), con origen='minimo'.
async function actualizarListaReposicion() {
    const productoIdsRelevantes = new Set([
        ...state.productos.filter(p => p.activa && parseFloat(p.stock_minimo) > 0).map(p => String(p.id)),
        ...state.listaCompra.filter(li => li.origen === 'minimo' && !li.comprado).map(li => String(li.productoId))
    ]);

    for (const productoId of productoIdsRelevantes) {
        const producto = getProducto(productoId);
        const minimo = producto ? (parseFloat(producto.stock_minimo) || 0) : 0;
        const disponible = getStockDisponible(productoId);
        const faltante = round2(Math.max(0, minimo - disponible));
        const existente = state.listaCompra.find(li => li.origen === 'minimo' && !li.comprado && String(li.productoId) === String(productoId));

        if (faltante > 0) {
            if (existente) {
                if (existente.cantidad !== faltante) await apiRequest('editar_lista_compra_item', 'PATCH', { id: existente.id, cantidad: faltante });
            } else {
                await apiRequest('lista_compra_item', 'POST', { productoId, cantidad: faltante, origen: 'minimo' });
            }
        } else if (existente) {
            await apiRequest('eliminar_lista_compra_item', 'DELETE', { id: existente.id });
        }
    }
}

// Comprados al final; el resto ordenado por categoría del producto (productos.categoria,
// alfabética y "sin categoría" al final) y, dentro de cada categoría, por nombre. No se
// pintan encabezados de categoría (ocupaban mucho al usar la lista en la tienda): la
// categoría va como detalle de cada fila (compraItemMetaHtml()), y el orden basta para
// que lo de la misma sección del súper quede junto.
function compararItemsCompra(a, b) {
    if (a.comprado !== b.comprado) return a.comprado ? 1 : -1;
    // En "Aparte" (fechaAparte vacío en el resto) primero lo que se necesita antes.
    if (a.fechaAparte !== b.fechaAparte) return a.fechaAparte.localeCompare(b.fechaAparte);
    return compararProductosPorCategoria(getProducto(a.productoId), getProducto(b.productoId));
}

// ¿Hace falta comprarlo ya? 'hoy' / 'manana' si el menú de hoy o de mañana necesita más de
// lo que hay (mismo cálculo que la alerta "Compra X para hoy" y su simulación de mañana en
// Próximas alertas: getNecesidadesDelDia() + getStockProyectado(), js/alertas.js). Vale
// para cualquier fila, venga del menú, de la reposición o añadida a mano: lo urgente es
// el producto, no el motivo por el que está en la lista.
function getUrgenciaCompra(productoId) {
    const hoy = todayISO();
    for (const [fecha, urgencia] of [[hoy, 'hoy'], [addDaysToISO(hoy, 1), 'manana']]) {
        const necesaria = getNecesidadesDelDia(fecha)[productoId] || 0;
        if (round2(necesaria - getStockProyectado(productoId, fecha)) > 0) return urgencia;
    }
    return null;
}

function compraUrgenciaHtml(item) {
    if (item.comprado) return '';
    const urgencia = getUrgenciaCompra(String(item.productoId));
    if (urgencia === 'hoy') return '<span class="status-pill danger" title="Lo necesitas para el menú de hoy">Hoy</span>';
    if (urgencia === 'manana') return '<span class="status-pill warn" title="Lo necesitas para el menú de mañana">Mañana</span>';
    return '';
}

// Filtro por supermercado (productos.supermercado): 'todos', 'sin' (productos sin súper
// asignado) o el nombre de un supermercado.
const SUPERMERCADO_FILTRO_SIN = '__sin__';

function pasaFiltroSupermercado(item) {
    const filtro = state.compraFiltro.supermercado;
    if (filtro === 'todos') return true;
    const supermercado = getProducto(item.productoId)?.supermercado || '';
    return filtro === SUPERMERCADO_FILTRO_SIN ? !supermercado : supermercado === filtro;
}

// Chips Todos / cada supermercado / Sin supermercado. Solo se muestran si algún producto
// tiene supermercado asignado; si el filtro activo ya no existe, vuelve a "Todos".
function renderCompraChipsSupermercado() {
    const supermercados = getSupermercadosUnicos();
    DOM.compraChipsSupermercado.classList.toggle('hidden', supermercados.length === 0);
    const valores = ['todos', ...supermercados, SUPERMERCADO_FILTRO_SIN];
    if (!valores.includes(state.compraFiltro.supermercado)) state.compraFiltro.supermercado = 'todos';

    const etiqueta = v => v === 'todos' ? 'Todos' : v === SUPERMERCADO_FILTRO_SIN ? 'Sin supermercado' : v;
    DOM.compraChipsSupermercado.innerHTML = valores.map(v =>
        `<button type="button" class="chip ${v === state.compraFiltro.supermercado ? 'active' : ''}" data-value="${escapeHtml(v)}">${escapeHtml(etiqueta(v))}</button>`
    ).join('');
}

// La lista se reparte en secciones: una por cada compra (día de compra, ver
// getFechaCompraDeComida()) y una final "Aparte" con los productos marcados como compra
// aparte (cada uno con el día en que se necesita). Las filas sin fecha de compra (a mano,
// reposición) van a la primera compra; si no hay ninguna, a una sección "A comprar".
// Dentro de cada sección:
// La lista muestra UNA fila por producto aunque esté por varios motivos (menú,
// reposición, a mano): las filas de lista_compra del mismo producto se agrupan
// (agruparListaCompra()). La fila enseña todas las etiquetas de origen y la MAYOR de sus
// cantidades (no la suma: cada motivo ya cuenta con lo que hay en la despensa, así que
// comprar la mayor cubre a todos); al tocarla, la ventana detalla cada motivo con su
// cantidad. Lo ya comprado se agrupa aparte, para no mezclar una fila tachada con una
// pendiente del mismo producto.
let compraGruposActuales = new Map();

// Orden de los motivos dentro de un grupo y del color del borde de la fila (el primero manda).
const ORDEN_ORIGEN_COMPRA = ['menu', 'minimo', 'manual'];

const SECCION_APARTE = 'aparte';
const SECCION_SIN_FECHA = 'sin-fecha';
// Lo que tocaba comprar en una compra que ya pasó y sigue pendiente (se olvidó o faltó).
const SECCION_FALTANTE = 'faltante';
const seccionCompra = fecha => `compra:${fecha}`;

// Fecha de la primera compra futura (hoy incluido) de la lista: las filas sin fecha caen en ella.
function getPrimeraCompraLista() {
    const hoy = todayISO();
    let primera = null;
    state.listaCompra.forEach(li => {
        if (!li.fecha_compra || li.fecha_compra < hoy || getProducto(li.productoId)?.compra_aparte) return;
        if (!primera || li.fecha_compra < primera) primera = li.fecha_compra;
    });
    return primera;
}

// Sección de la lista a la que pertenece una fila.
function getSeccionItemCompra(item, primeraCompra) {
    if (getProducto(item.productoId)?.compra_aparte) return SECCION_APARTE;
    if (item.fecha_compra) return item.fecha_compra < todayISO() ? SECCION_FALTANTE : seccionCompra(item.fecha_compra);
    return primeraCompra ? seccionCompra(primeraCompra) : SECCION_SIN_FECHA;
}

function agruparListaCompra(items) {
    const primeraCompra = getPrimeraCompraLista();
    const grupos = new Map();
    items.forEach(item => {
        const seccion = getSeccionItemCompra(item, primeraCompra);
        // En "Aparte" cada día en que se necesita es una fila distinta.
        const fechaAparte = seccion === SECCION_APARTE ? (item.fecha_compra || '') : '';
        const key = `${item.productoId}|${item.comprado ? 1 : 0}|${seccion}|${fechaAparte}`;
        if (!grupos.has(key)) grupos.set(key, { key, productoId: item.productoId, comprado: !!item.comprado, seccion, fechaAparte, filas: [] });
        grupos.get(key).filas.push(item);
    });
    grupos.forEach(g => {
        g.filas.sort((a, b) => ORDEN_ORIGEN_COMPRA.indexOf(a.origen) - ORDEN_ORIGEN_COMPRA.indexOf(b.origen));
        g.cantidad = Math.max(...g.filas.map(f => parseFloat(f.cantidad) || 0));
    });
    return [...grupos.values()];
}

function tituloSeccionCompra(seccion) {
    if (seccion === SECCION_APARTE) return 'Aparte';
    if (seccion === SECCION_SIN_FECHA) return 'A comprar';
    if (seccion === SECCION_FALTANTE) return 'Faltante de la compra anterior';
    const fecha = seccion.slice('compra:'.length);
    const dia = `${nombreDiaSemana(fecha)} ${formatDate(fecha).slice(0, 5)}`;
    return fecha === todayISO() ? `Hoy · ${dia}` : `Compra del ${dia.charAt(0).toLowerCase()}${dia.slice(1)}`;
}

// Secciones abiertas/cerradas por el usuario (la primera va abierta si no ha tocado nada).
const compraSeccionesAbiertas = new Map();

function renderListaCompra() {
    renderCompraChipsSupermercado();
    const filtrando = state.compraFiltro.supermercado !== 'todos';
    // Una fila por producto dentro de cada compra, ordenada por categoría y nombre
    // (compararItemsCompra()), con lo comprado al final.
    const grupos = agruparListaCompra(state.listaCompra.filter(pasaFiltroSupermercado)).sort(compararItemsCompra);
    compraGruposActuales = new Map(grupos.map(g => [g.key, g]));

    // Primero el faltante de la compra anterior, luego las compras por fecha y "Aparte" al final.
    const porSeccion = new Map();
    grupos.forEach(g => {
        if (!porSeccion.has(g.seccion)) porSeccion.set(g.seccion, []);
        porSeccion.get(g.seccion).push(g);
    });
    const rango = s => s === SECCION_FALTANTE ? 0 : s === SECCION_APARTE ? 2 : 1;
    const secciones = [...porSeccion.keys()].sort((a, b) => rango(a) - rango(b) || a.localeCompare(b));
    // Abiertas por defecto: el faltante y la primera compra normal.
    const primeraNormal = secciones.find(s => s !== SECCION_FALTANTE);

    DOM.compraEmpty.classList.toggle('hidden', state.listaCompra.length > 0);
    DOM.compraList.innerHTML = grupos.length > 0
        ? secciones.map(seccion => {
            const abierta = compraSeccionesAbiertas.has(seccion)
                ? compraSeccionesAbiertas.get(seccion)
                : seccion === SECCION_FALTANTE || seccion === primeraNormal;
            const pendientes = porSeccion.get(seccion).filter(g => !g.comprado).length;
            return `<details class="compra-seccion" data-compra-seccion="${seccion}" ${abierta ? 'open' : ''}>
                <summary><span class="compra-seccion-titulo">${escapeHtml(tituloSeccionCompra(seccion))}</span><span class="compra-seccion-cuenta">${pendientes} por comprar</span></summary>
                <div class="compra-seccion-items">${porSeccion.get(seccion).map(compraGrupoHtml).join('')}</div>
            </details>`;
        }).join('')
        : filtrando && state.listaCompra.length > 0
            ? '<p class="empty-state-inline">Nada de este supermercado en la lista.</p>'
            : '';

    DOM.compraList.querySelectorAll('[data-compra-seccion]').forEach(det => {
        det.addEventListener('toggle', () => compraSeccionesAbiertas.set(det.dataset.compraSeccion, det.open));
    });
    DOM.compraList.querySelectorAll('[data-compra-checkbox]').forEach(cb => {
        cb.addEventListener('change', () => toggleCompradoCompra(cb.dataset.compraCheckbox, cb.checked));
    });
    DOM.compraList.querySelectorAll('[data-compra-delete]').forEach(btn => {
        btn.addEventListener('click', () => deleteCompraGrupo(btn.dataset.compraDelete));
    });
    DOM.compraList.querySelectorAll('[data-compra-info]').forEach(btn => {
        btn.addEventListener('click', () => {
            const grupo = compraGruposActuales.get(btn.dataset.compraInfo);
            if (grupo) openCompraInfoModal(grupo);
        });
    });
}

// Etiqueta y clase de color de cada origen de una fila de la lista de la compra.
const ORIGEN_COMPRA = {
    menu: { etiqueta: 'Menú', clase: 'origen-menu' },
    minimo: { etiqueta: 'Reposición', clase: 'origen-minimo' },
    manual: { etiqueta: 'A mano', clase: 'origen-manual' }
};

function getOrigenCompra(item) {
    return ORIGEN_COMPRA[item.origen] || ORIGEN_COMPRA.manual;
}

function tagOrigenHtml(item) {
    const origen = getOrigenCompra(item);
    return `<span class="tag-origen ${origen.clase}">${origen.etiqueta}</span>`;
}

// Una etiqueta por motivo distinto (si hay dos filas "A mano", una sola etiqueta).
function tagsOrigenGrupoHtml(grupo) {
    const vistos = new Set();
    return grupo.filas
        .filter(f => {
            if (vistos.has(f.origen)) return false;
            vistos.add(f.origen);
            return true;
        })
        .map(tagOrigenHtml)
        .join(' ');
}

// Para los motivos de "Reposición automática" (origen='minimo'): cuál es el mínimo
// configurado en productos.stock_minimo y cuánto hay ahora mismo en la despensa, para
// no tener que ir a Configuración a comprobar por qué ha saltado esta reposición.
function compraMinimoMetaHtml(productoId, producto) {
    const minimo = parseFloat(producto.stock_minimo) || 0;
    const disponible = getStockDisponible(productoId);
    return `Mínimo ${escapeHtml(formatCantidad(minimo, producto.unidad))} · Tienes ${escapeHtml(formatCantidad(disponible, producto.unidad))}`;
}

// Detalle bajo el nombre: las etiquetas de origen, el supermercado, la categoría del
// producto (sustituye a los encabezados de categoría) y, si uno de los motivos es la
// reposición automática, el mínimo y lo que tienes.
function compraItemMetaHtml(grupo, producto) {
    const partes = [tagsOrigenGrupoHtml(grupo)];
    if (producto.supermercado) partes.push(`<span class="tag-supermercado">${escapeHtml(producto.supermercado)}</span>`);
    if (producto.categoria) partes.push(escapeHtml(producto.categoria));
    if (grupo.fechaAparte) partes.push(`Para el ${escapeHtml(nombreDiaSemana(grupo.fechaAparte).toLowerCase())} ${escapeHtml(formatDate(grupo.fechaAparte).slice(0, 5))}`);
    if (grupo.filas.some(f => f.origen === 'minimo')) partes.push(compraMinimoMetaHtml(grupo.productoId, producto));
    return `<span class="item-meta">${partes.join(' · ')}</span>`;
}

function compraGrupoHtml(grupo) {
    const producto = getProducto(grupo.productoId);
    if (!producto) return '';
    // Solo el checkbox marca como comprado (todas las filas del producto a la vez). El
    // resto de la fila (botón) abre siempre la ventana con el detalle de cada motivo
    // (openCompraInfoModal()). El borde izquierdo toma el color del motivo principal.
    const nombreHtml = `<span class="item-main"><span class="item-name">${escapeHtml(producto.nombre)}</span>${compraItemMetaHtml(grupo, producto)}</span>`;
    const varios = grupo.filas.length > 1;
    return `
        <div class="compra-item ${getOrigenCompra(grupo.filas[0]).clase} ${grupo.comprado ? 'comprado' : ''}">
            <label class="compra-item-checkbox" title="Marcar como comprado">
                <input type="checkbox" data-compra-checkbox="${grupo.key}" ${grupo.comprado ? 'checked' : ''} aria-label="Comprado">
            </label>
            <button type="button" class="compra-item-info" data-compra-info="${grupo.key}">
                <span class="mono mono-sm">${escapeHtml(monogramLetter(producto.nombre))}</span>
                ${nombreHtml}
                ${compraUrgenciaHtml(grupo)}
                <span class="compra-item-cantidad"${varios ? ' title="La mayor de las cantidades de sus motivos; toca para ver el detalle"' : ''}>${formatCantidad(grupo.cantidad, producto.unidad)}</span>
            </button>
            <button type="button" class="row-delete" data-compra-delete="${grupo.key}" title="${varios ? 'Quitar (todos sus motivos)' : 'Quitar'}"><svg class="icon-sm"><use href="#ic-x"/></svg></button>
        </div>
    `;
}

/* ==========================================================================
   Modal: de dónde viene un producto de la lista (se abre al tocar cualquier
   fila). Un bloque por motivo, cada uno con su cantidad. Del menú: en qué
   recetas se necesita y cuánto. Reposición: mínimo y lo que tienes. A mano:
   cuándo se añadió.
   ========================================================================== */
function compraInfoRowHtml(uso, unidad) {
    return `
        <div class="item-row item-row-static">
            <span class="mono mono-qty" title="${escapeHtml(formatCantidad(uso.cantidadNecesaria, unidad))}">${escapeHtml(formatCantidadCompacta(uso.cantidadNecesaria, unidad))}</span>
            <span class="item-main">
                <span class="item-name">${escapeHtml(uso.receta.nombre)}</span>
                <span class="item-meta">${TIPO_COMIDA_LABELS[uso.entrada.tipo_comida] || uso.entrada.tipo_comida} · ${nombreDiaSemana(uso.entrada.fecha).toLowerCase()} ${formatDate(uso.entrada.fecha)}</span>
            </span>
        </div>
    `;
}

function compraMotivoHtml(item, producto) {
    const unidad = producto.unidad;
    const disponible = getStockDisponible(item.productoId);
    let explicacion;
    let detalle = '';

    if (item.origen === 'menu') {
        // Desglose por receta del menú (recalculado contra el menú actual).
        // Solo los platos de esta compra (o del día concreto, si es compra aparte).
        let usos = getUsosDeProductoEnMenu(item.productoId);
        if (item.fecha_compra) {
            usos = usos.filter(u => producto.compra_aparte
                ? u.entrada.fecha === item.fecha_compra
                : getCompraQueCubre(u.entrada.fecha, u.entrada.tipo_comida) === item.fecha_compra);
        }
        if (usos.length === 0) {
            explicacion = 'Ya no aparece en el menú actual (puede que el menú haya cambiado desde que se generó la lista).';
        } else {
            const necesario = round2(usos.reduce((sum, u) => sum + u.cantidadNecesaria, 0));
            explicacion = `Necesario en estos platos: ${formatCantidad(necesario, unidad)} · Ya tienes: ${formatCantidad(disponible, unidad)}`;
            detalle = usos.map(u => compraInfoRowHtml(u, unidad)).join('');
        }
    } else if (item.origen === 'minimo') {
        const minimo = parseFloat(producto.stock_minimo) || 0;
        explicacion = `Tienes ${formatCantidad(disponible, unidad)} y tu mínimo es ${formatCantidad(minimo, unidad)}. ` +
            'Se actualiza sola al cambiar la despensa; el mínimo se cambia en Ajustes → Catálogo de productos.';
    } else {
        const fecha = (item.fecha_creacion || '').slice(0, 10);
        explicacion = fecha ? `Lo añadiste a mano el ${nombreDiaSemana(fecha).toLowerCase()} ${formatDate(fecha)}.` : 'Lo añadiste a mano.';
    }

    return `
        <div class="compra-info-motivo">
            <p class="compra-info-motivo-cabecera">${tagOrigenHtml(item)} <strong>A comprar: ${escapeHtml(formatCantidad(item.cantidad, unidad))}</strong></p>
            <p class="config-hint">${escapeHtml(explicacion)}</p>
            ${detalle ? `<div class="lotes-list-modal">${detalle}</div>` : ''}
        </div>
    `;
}

function openCompraInfoModal(grupo) {
    const producto = getProducto(grupo.productoId);
    if (!producto) return;

    DOM.modalCompraInfoTitle.textContent = producto.nombre;
    DOM.compraInfoOrigenes.innerHTML = tagsOrigenGrupoHtml(grupo);
    DOM.compraInfoResumen.textContent = grupo.filas.length > 1
        ? `Está en la lista por ${grupo.filas.length} motivos. En la lista se muestra la mayor cantidad (${formatCantidad(grupo.cantidad, producto.unidad)}), que ya cubre a todos.`
        : '';
    DOM.compraInfoResumen.classList.toggle('hidden', grupo.filas.length <= 1);
    DOM.compraInfoList.innerHTML = grupo.filas.map(f => compraMotivoHtml(f, producto)).join('');
    DOM.modalCompraInfo.classList.remove('hidden');
}

function closeCompraInfoModal() {
    DOM.modalCompraInfo.classList.add('hidden');
}

// Ubicación de la despensa donde caen los productos según se van marcando en la tienda.
// Se crea sola la primera vez; luego se llevan a su sitio desde la despensa.
const UBICACION_CARRO_NOMBRE = 'Carro de compra';

async function getUbicacionCarroId() {
    const existente = state.ubicaciones.find(u => u.activa && u.nombre.trim().toLowerCase() === UBICACION_CARRO_NOMBRE.toLowerCase());
    if (existente) return existente.id;
    const res = await apiRequest('ubicacion', 'POST', { nombre: UBICACION_CARRO_NOMBRE, icono: '🛒' });
    if (!res || !res.success) return null;
    populateUbicacionSelectors();
    return res.id;
}

// Marcar/desmarcar un producto afecta a todas sus filas (todos sus motivos). Al marcarlo
// se apunta en la despensa, en "Carro de compra"; al desmarcarlo se retira de allí (si
// sigue en el carro).
async function toggleCompradoCompra(grupoKey, comprado) {
    const grupo = compraGruposActuales.get(grupoKey);
    if (!grupo) return;
    for (const fila of grupo.filas) {
        await apiRequest('editar_lista_compra_item', 'PATCH', { id: fila.id, comprado });
    }

    let cambioDespensa = false;
    const ubicacionId = await getUbicacionCarroId();
    if (ubicacionId) {
        if (comprado) {
            const res = await apiRequest('despensa_lote', 'POST', {
                productoId: grupo.productoId,
                cantidad: grupo.cantidad,
                ubicacionId,
                fecha_entrada: todayISO()
            });
            if (res && res.success) cambioDespensa = true;
            else showToast(res?.error || 'No se pudo añadir al carro de compra', 'error');
        } else {
            const enCarro = state.despensa
                .filter(l => l.activa && String(l.productoId) === String(grupo.productoId) && String(l.ubicacionId) === String(ubicacionId))
                .sort((a, b) => b.id - a.id)[0];
            if (enCarro) {
                await apiRequest('eliminar_despensa_lote', 'DELETE', { id: enCarro.id });
                cambioDespensa = true;
            }
        }
    }
    if (cambioDespensa) renderDespensa();
    renderListaCompra();
}

// Quitar un producto quita todas sus filas. Lo del menú vuelve si se regenera la lista
// desde el menú, y lo de reposición vuelve solo mientras siga por debajo del mínimo.
async function deleteCompraGrupo(grupoKey) {
    const grupo = compraGruposActuales.get(grupoKey);
    if (!grupo) return;
    for (const fila of grupo.filas) {
        await apiRequest('eliminar_lista_compra_item', 'DELETE', { id: fila.id });
    }
    renderListaCompra();
}

async function handleAddManualCompra(e) {
    e.preventDefault();
    const productoId = DOM.inCompraProducto.value;
    const cantidad = DOM.inCompraCantidad.value;
    if (!productoId || !cantidad || parseFloat(cantidad) <= 0) return;

    const result = await apiRequest('lista_compra_item', 'POST', { productoId, cantidad, origen: 'manual' });
    if (result && result.success) {
        DOM.formAddManualCompra.reset();
        renderListaCompra();
    }
}

async function handleLimpiarComprados() {
    const comprados = state.listaCompra.filter(li => li.comprado);
    if (comprados.length === 0) return;
    for (const item of comprados) {
        await apiRequest('eliminar_lista_compra_item', 'DELETE', { id: item.id });
    }
    renderListaCompra();
    showToast('Productos comprados eliminados de la lista', 'success');
}
