/* ==========================================================================
   DespensaOnline - Compartir el menú (texto para WhatsApp e imagen)
   Botón "Compartir" de la pantalla Menú: pregunta si compartir solo la semana que se ve
   o todas las semanas con contenido desde la actual, y luego copia el texto o genera una
   imagen PNG (compartir del sistema en móvil; descarga en escritorio).
   ========================================================================== */

const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const EMOJI_COMIDA = { desayuno: '☕', comida: '☀️', cena: '🌙' };

function formatDiaMes(fecha) {
    const [, m, d] = fecha.split('-');
    return `${parseInt(d, 10)} ${MESES_CORTOS[parseInt(m, 10) - 1]}`;
}

// Datos de una semana listos para pintar: por día, nota del día y por comida platos + nota.
function getSemanaParaCompartir(weekStart) {
    const dias = getWeekDates(weekStart).map((fecha, i) => {
        const comidas = {};
        TIPOS_COMIDA.forEach(tipo => {
            const platos = state.menuSemanal
                .filter(m => m.activa && m.fecha === fecha && m.tipo_comida === tipo)
                .map(entrada => {
                    const receta = getReceta(entrada.recetaId);
                    const sufijo = precocinadoSufijo(entrada, receta).replace(/^ · (.*)$/, ' ($1)');
                    return (receta ? receta.nombre : 'Receta eliminada') + sufijo;
                });
            comidas[tipo] = { platos, nota: getNotaComida(fecha, tipo) };
        });
        const notaDia = getNotaDia(fecha);
        const tieneNotaComida = TIPOS_COMIDA.some(t => comidas[t].nota);
        return {
            fecha, comidas, notaDia,
            titulo: `${DIAS_SEMANA_LABELS[i]} ${parseInt(fecha.split('-')[2], 10)}`,
            conNota: !!notaDia || tieneNotaComida,
            tieneContenido: !!notaDia || TIPOS_COMIDA.some(t => comidas[t].platos.length > 0 || comidas[t].nota)
        };
    });
    return { inicio: weekStart, fin: addDaysToISO(weekStart, 6), dias, tieneContenido: dias.some(d => d.tieneContenido) };
}

// Lunes de las semanas con algún plato, desde la semana actual en adelante.
function getSemanasConContenidoDesdeHoy() {
    const lunesActual = getMonday(new Date());
    const lunes = new Set();
    const anotar = fecha => {
        const lunesFecha = getMonday(new Date(fecha + 'T00:00:00'));
        if (lunesFecha >= lunesActual) lunes.add(lunesFecha);
    };
    // Solo cuentan los platos: una semana con solo notas (apuntadas a futuro) no se ofrece.
    state.menuSemanal.filter(m => m.activa).forEach(m => anotar(m.fecha));
    return [...lunes].sort();
}

/* ---------- Texto (formato WhatsApp: *negrita*, _cursiva_) ---------- */
function textoSemana(semana) {
    const lineas = [`🍽️ *MENÚ ${formatDiaMes(semana.inicio)} – ${formatDiaMes(semana.fin)}*`];
    semana.dias.forEach(dia => {
        lineas.push('');
        lineas.push(`*${dia.titulo}*${dia.notaDia ? ` – _${dia.notaDia}_` : ''}`);
        TIPOS_COMIDA.forEach(tipo => {
            const { platos, nota } = dia.comidas[tipo];
            const hayAlgo = platos.length > 0 || nota;
            if (tipo === 'desayuno' && !hayAlgo) return;
            let valor = '–';
            if (hayAlgo) {
                const notaTxt = nota ? `_${nota}_` : '';
                const platosTxt = platos.join(' / ');
                valor = notaTxt && platosTxt ? `${notaTxt} – ${platosTxt}` : (notaTxt || platosTxt);
            }
            lineas.push(`${EMOJI_COMIDA[tipo]} ${TIPO_COMIDA_LABELS[tipo]}: ${valor}`);
        });
    });
    return lineas.join('\n');
}

function textoMenu(semanas) {
    return semanas.map(textoSemana).join('\n\n');
}

async function copiarTexto(texto) {
    try {
        await navigator.clipboard.writeText(texto);
        return true;
    } catch (e) {
        const ta = document.createElement('textarea');
        ta.value = texto;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        ta.remove();
        return ok;
    }
}

/* ---------- Imagen (canvas -> PNG) ---------- */
const IMG = {
    escala: 2, anchoEtiqueta: 110, anchoDia: 130, alturaCabecera: 32, alturaMinFila: 54, lineaH: 17,
    pad: 8, margen: 12,
    gris: '#5f6b7a', naranja: '#f4a261', borde: '#d5d9de', texto: '#222', notaTexto: '#8a8f96',
    fuente: '"Segoe UI", Roboto, Arial, sans-serif'
};

// Parte el texto en líneas que quepan en maxAncho (el contexto ya tiene la fuente puesta).
function partirEnLineas(ctx, texto, maxAncho) {
    const lineas = [];
    let actual = '';
    texto.split(/\s+/).filter(Boolean).forEach(palabra => {
        const prueba = actual ? `${actual} ${palabra}` : palabra;
        if (actual && ctx.measureText(prueba).width > maxAncho) {
            lineas.push(actual);
            actual = palabra;
        } else {
            actual = prueba;
        }
    });
    if (actual) lineas.push(actual);
    return lineas;
}

// Contenido de una celda como lista de {texto, nota}; la nota de comida va en gris y cursiva.
function parrafosCelda(comida) {
    const p = [];
    if (comida.nota) p.push({ texto: comida.nota, nota: true });
    comida.platos.forEach(texto => p.push({ texto, nota: false }));
    return p;
}

function lineasCelda(ctx, comida, ancho) {
    const lineas = [];
    parrafosCelda(comida).forEach(par => {
        ctx.font = `${par.nota ? 'italic ' : ''}${par.nota ? '' : '600 '}13px ${IMG.fuente}`;
        partirEnLineas(ctx, par.texto, ancho - IMG.pad * 2).forEach(texto => lineas.push({ texto, nota: par.nota }));
    });
    return lineas;
}

function dibujarMenuEnCanvas(semanas) {
    const medida = document.createElement('canvas').getContext('2d');
    const anchoTotal = IMG.margen * 2 + IMG.anchoEtiqueta + IMG.anchoDia * 7;

    // Primer pase: alturas de cada bloque (cabecera, fila de nota del día y una fila por comida).
    const bloques = semanas.map(semana => {
        const hayNotaDia = semana.dias.some(d => d.notaDia);
        const tipos = TIPOS_COMIDA.filter(t => t !== 'desayuno' || semana.dias.some(d => d.comidas[t].platos.length || d.comidas[t].nota));
        const filas = tipos.map(tipo => {
            const celdas = semana.dias.map(d => lineasCelda(medida, d.comidas[tipo], IMG.anchoDia));
            const alto = Math.max(IMG.alturaMinFila, ...celdas.map(l => l.length * IMG.lineaH + IMG.pad * 2));
            return { tipo, celdas, alto };
        });
        const altoNota = hayNotaDia
            ? Math.max(28, ...semana.dias.map(d => {
                medida.font = `italic 12px ${IMG.fuente}`;
                return d.notaDia ? partirEnLineas(medida, d.notaDia, IMG.anchoDia - IMG.pad * 2).length * 15 + 12 : 0;
            }))
            : 0;
        const alto = IMG.alturaCabecera + altoNota + filas.reduce((s, f) => s + f.alto, 0);
        return { semana, filas, altoNota, alto };
    });

    const separacion = 14;
    const altoTotal = IMG.margen * 2 + bloques.reduce((s, b) => s + b.alto, 0) + separacion * (bloques.length - 1);
    const canvas = document.createElement('canvas');
    canvas.width = anchoTotal * IMG.escala;
    canvas.height = altoTotal * IMG.escala;
    const ctx = canvas.getContext('2d');
    ctx.scale(IMG.escala, IMG.escala);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, anchoTotal, altoTotal);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const rect = (x, y, w, h, fondo) => {
        ctx.fillStyle = fondo;
        ctx.fillRect(x, y, w, h);
        ctx.strokeStyle = IMG.borde;
        ctx.lineWidth = 1;
        ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    };

    let y = IMG.margen;
    bloques.forEach(({ semana, filas, altoNota }) => {
        const x0 = IMG.margen + IMG.anchoEtiqueta;
        // Cabecera: naranja los días con alguna nota.
        rect(IMG.margen, y, IMG.anchoEtiqueta, IMG.alturaCabecera, IMG.gris);
        ctx.fillStyle = '#ffffff';
        ctx.font = `700 12px ${IMG.fuente}`;
        ctx.fillText(`${formatDiaMes(semana.inicio)} – ${formatDiaMes(semana.fin)}`, IMG.margen + IMG.anchoEtiqueta / 2, y + IMG.alturaCabecera / 2);
        semana.dias.forEach((dia, i) => {
            const x = x0 + i * IMG.anchoDia;
            rect(x, y, IMG.anchoDia, IMG.alturaCabecera, IMG.gris);
            ctx.fillStyle = dia.conNota ? IMG.naranja : '#ffffff';
            ctx.font = `700 14px ${IMG.fuente}`;
            ctx.fillText(dia.titulo, x + IMG.anchoDia / 2, y + IMG.alturaCabecera / 2);
        });
        y += IMG.alturaCabecera;

        if (altoNota > 0) {
            rect(IMG.margen, y, IMG.anchoEtiqueta, altoNota, IMG.gris);
            ctx.fillStyle = '#ffffff';
            ctx.font = `700 12px ${IMG.fuente}`;
            ctx.fillText('Nota', IMG.margen + IMG.anchoEtiqueta / 2, y + altoNota / 2);
            semana.dias.forEach((dia, i) => {
                const x = x0 + i * IMG.anchoDia;
                rect(x, y, IMG.anchoDia, altoNota, '#ffffff');
                if (!dia.notaDia) return;
                ctx.fillStyle = '#d9731a';
                ctx.font = `italic 12px ${IMG.fuente}`;
                const l = partirEnLineas(ctx, dia.notaDia, IMG.anchoDia - IMG.pad * 2);
                l.forEach((t, k) => ctx.fillText(t, x + IMG.anchoDia / 2, y + altoNota / 2 + (k - (l.length - 1) / 2) * 15));
            });
            y += altoNota;
        }

        filas.forEach(fila => {
            rect(IMG.margen, y, IMG.anchoEtiqueta, fila.alto, IMG.gris);
            ctx.fillStyle = '#ffffff';
            ctx.font = `700 16px ${IMG.fuente}`;
            ctx.fillText(TIPO_COMIDA_LABELS[fila.tipo], IMG.margen + IMG.anchoEtiqueta / 2, y + fila.alto / 2);
            fila.celdas.forEach((lineas, i) => {
                const x = x0 + i * IMG.anchoDia;
                rect(x, y, IMG.anchoDia, fila.alto, '#ffffff');
                lineas.forEach((l, k) => {
                    ctx.fillStyle = l.nota ? IMG.notaTexto : IMG.texto;
                    ctx.font = `${l.nota ? 'italic ' : '600 '}13px ${IMG.fuente}`;
                    ctx.fillText(l.texto, x + IMG.anchoDia / 2, y + fila.alto / 2 + (k - (lineas.length - 1) / 2) * IMG.lineaH);
                });
            });
            y += fila.alto;
        });
        y += separacion;
    });
    return canvas;
}

async function compartirImagenMenu(semanas) {
    const canvas = dibujarMenuEnCanvas(semanas);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!blob) {
        showToast('No se pudo generar la imagen', 'error');
        return;
    }
    const nombre = `menu-${semanas[0].inicio}.png`;
    const archivo = new File([blob], nombre, { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [archivo] })) {
        try {
            await navigator.share({ files: [archivo], title: 'Menú' });
            return;
        } catch (e) {
            if (e.name === 'AbortError') return; // el usuario cerró el menú de compartir
        }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = nombre;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Imagen descargada', 'success');
}

/* ---------- Botón y ventana de elección ---------- */
function abrirCompartirMenu() {
    const visible = state.selectedWeekStart;
    const desdeHoy = getSemanasConContenidoDesdeHoy();
    const rango = lunes => `${formatDiaMes(lunes[0])} – ${formatDiaMes(addDaysToISO(lunes[lunes.length - 1], 6))}`;

    // Si solo hay una semana con contenido y es la que se ve, no hay nada que preguntar.
    if (desdeHoy.length <= 1 && (desdeHoy.length === 0 || desdeHoy[0] === visible)) {
        const semana = getSemanaParaCompartir(visible);
        if (!semana.tieneContenido) {
            showToast('Esta semana no tiene nada en el menú', 'info');
            return;
        }
        state.compartirMenuSemanas = [visible];
        mostrarModalCompartir(false);
        return;
    }

    DOM_COMPARTIR.optSolo.querySelector('.compartir-opt-detalle').textContent = rango([visible]);
    DOM_COMPARTIR.optDesdeHoy.querySelector('.compartir-opt-titulo').textContent = `Desde la semana actual · ${desdeHoy.length} semana${desdeHoy.length === 1 ? '' : 's'}`;
    DOM_COMPARTIR.optDesdeHoy.querySelector('.compartir-opt-detalle').textContent = desdeHoy.length ? rango(desdeHoy) : 'No hay nada planificado';
    DOM_COMPARTIR.optDesdeHoy.disabled = desdeHoy.length === 0;
    state.compartirMenuSemanas = [visible];
    state.compartirMenuDesdeHoy = desdeHoy;
    seleccionarAlcanceCompartir('solo');
    mostrarModalCompartir(true);
}

function seleccionarAlcanceCompartir(alcance) {
    state.compartirMenuAlcance = alcance;
    DOM_COMPARTIR.optSolo.classList.toggle('active', alcance === 'solo');
    DOM_COMPARTIR.optDesdeHoy.classList.toggle('active', alcance === 'desde-hoy');
}

function mostrarModalCompartir(conAlcance) {
    DOM_COMPARTIR.alcance.classList.toggle('hidden', !conAlcance);
    DOM_COMPARTIR.modal.classList.remove('hidden');
}

function cerrarModalCompartir() {
    DOM_COMPARTIR.modal.classList.add('hidden');
}

function semanasElegidasParaCompartir() {
    const lunes = state.compartirMenuAlcance === 'desde-hoy' && DOM_COMPARTIR.alcance.classList.contains('hidden') === false
        ? state.compartirMenuDesdeHoy
        : [state.selectedWeekStart];
    return lunes.map(getSemanaParaCompartir);
}

async function handleCompartirTexto() {
    const ok = await copiarTexto(textoMenu(semanasElegidasParaCompartir()));
    cerrarModalCompartir();
    showToast(ok ? 'Menú copiado: pégalo en WhatsApp' : 'No se pudo copiar el texto', ok ? 'success' : 'error');
}

async function handleCompartirImagen() {
    const semanas = semanasElegidasParaCompartir();
    cerrarModalCompartir();
    await compartirImagenMenu(semanas);
}

const DOM_COMPARTIR = {};
function initCompartirMenu() {
    DOM_COMPARTIR.modal = document.getElementById('modal-compartir-menu');
    DOM_COMPARTIR.alcance = document.getElementById('compartir-alcance');
    DOM_COMPARTIR.optSolo = document.getElementById('compartir-opt-solo');
    DOM_COMPARTIR.optDesdeHoy = document.getElementById('compartir-opt-desde-hoy');
    document.getElementById('btn-compartir-menu').addEventListener('click', abrirCompartirMenu);
    document.getElementById('btn-close-modal-compartir').addEventListener('click', cerrarModalCompartir);
    DOM_COMPARTIR.optSolo.addEventListener('click', () => seleccionarAlcanceCompartir('solo'));
    DOM_COMPARTIR.optDesdeHoy.addEventListener('click', () => seleccionarAlcanceCompartir('desde-hoy'));
    document.getElementById('btn-compartir-texto').addEventListener('click', handleCompartirTexto);
    document.getElementById('btn-compartir-imagen').addEventListener('click', handleCompartirImagen);
}
