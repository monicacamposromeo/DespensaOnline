/* ==========================================================================
   DespensaOnline - Wiring de eventos e inicialización de la UI
   ========================================================================== */

function showAppInterface() {
    document.body.classList.remove('landing-active');
    DOM.appInterface.classList.remove('hidden');
}

function initTheme() {
    const saved = localStorage.getItem('theme');
    const isDark = saved ? saved === 'dark' : true;
    document.body.classList.toggle('dark-mode', isDark);
    updateThemeToggleUI(isDark);

    DOM.btnThemeToggle.addEventListener('click', () => {
        const nowDark = !document.body.classList.contains('dark-mode');
        document.body.classList.toggle('dark-mode', nowDark);
        localStorage.setItem('theme', nowDark ? 'dark' : 'light');
        updateThemeToggleUI(nowDark);
    });
}

function updateThemeToggleUI(isDark) {
    DOM.themeText.textContent = isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro';
}

function initNavExitApp() {
    DOM.navExitApp.addEventListener('click', (e) => {
        e.preventDefault();
        if (confirm('¿Volver a la pantalla de inicio? Si estás en Modo Demo perderás los datos no guardados.')) {
            location.reload();
        }
    });
}

function initAlertasActions() {
    DOM.btnAlertas.addEventListener('click', openAlertasModal);
    DOM.btnCloseModalAlertas.addEventListener('click', closeAlertasModal);
    DOM.btnVerProximasAlertas.addEventListener('click', goToProximasAlertas);
    wireAccionesAlertas(DOM.alertasList);
    wireAccionesAlertas(DOM.proximasAlertasList);
}

// Clic en el fondo oscuro = cerrar. Los modales con data-sin-cierre-fuera (p. ej. el selector,
// donde se pierde lo marcado) solo se cierran con su botón "X".
function initModalBackdropClose() {
    document.querySelectorAll('.modal-backdrop:not([data-sin-cierre-fuera])').forEach(backdrop => {
        backdrop.addEventListener('click', (e) => {
            if (e.target === backdrop) backdrop.classList.add('hidden');
        });
    });
}

function initLandingActions() {
    DOM.btnLandingDemo.addEventListener('click', () => {
        state.isDemoMode = true;
        state.isLocalMode = false;
        loadDemoData();
        showAppInterface();
        updateLocalModeUI();
    });

    DOM.btnLandingLocalNew.addEventListener('click', createNewLocalDB);
    DOM.btnLandingLocalLoad.addEventListener('click', () => DOM.inputLocalFile.click());
    DOM.inputLocalFile.addEventListener('change', (e) => handleLocalFileSelected(e.target.files[0]));
    DOM.btnLandingConnect.addEventListener('click', () => openSupabaseModal());
}

function initSupabaseActions() {
    DOM.btnConfigSupabaseConnect.addEventListener('click', () => openSupabaseModal());
    DOM.btnConfigSupabaseDisconnect.addEventListener('click', () => {
        if (confirm('¿Desconectar de Supabase? Volverás a la pantalla de inicio.')) disconnectSupabase();
    });
    DOM.btnCloseModalSupabase.addEventListener('click', closeSupabaseModal);
    DOM.btnCancelSupabase.addEventListener('click', closeSupabaseModal);
    DOM.formSupabaseConnect.addEventListener('submit', handleSupabaseConnectSubmit);
}

function openSupabaseModal() {
    DOM.inSupabaseUrl.value = state.apiUrl || '';
    DOM.inSupabaseKey.value = state.supabaseKey || '';
    DOM.modalSupabase.classList.remove('hidden');
}

function closeSupabaseModal() {
    DOM.modalSupabase.classList.add('hidden');
}

async function handleSupabaseConnectSubmit(e) {
    e.preventDefault();
    const url = DOM.inSupabaseUrl.value.trim().replace(/\/+$/, '');
    const key = DOM.inSupabaseKey.value.trim();
    if (!url || !key) return;
    const ok = await connectSupabase(url, key);
    if (ok) closeSupabaseModal();
}

function initConfigActions() {
    DOM.btnConfigDownloadLocal.addEventListener('click', downloadLocalDB);
    DOM.btnDownloadLocal.addEventListener('click', downloadLocalDB);
    DOM.btnConfigLoadLocal.addEventListener('click', () => DOM.inputLocalFile.click());
    DOM.btnConfigDeleteLocal.addEventListener('click', deleteLocalDB);
    DOM.formNuevoProducto.addEventListener('submit', handleNuevoProductoSubmit);
    DOM.btnCancelEditProducto.addEventListener('click', cancelarEdicionProducto);
    DOM.formNuevaUbicacion.addEventListener('submit', handleNuevaUbicacionSubmit);
    DOM.inAjusteLlevoTupper.addEventListener('change', handleLlevoTupperChange);
    DOM.inAjusteDiaCompra.addEventListener('change', handleDiaCompraChange);
    wireCategoriaSelect(DOM.inProductoCategoria, DOM.inProductoCategoriaNueva);
    wireSelectConNuevo(DOM.inProductoSupermercado, DOM.inProductoSupermercadoNuevo, SUPERMERCADO_NUEVO_VALUE);
    DOM.productosSearch.addEventListener('input', (e) => { state.productosFiltro.search = e.target.value; renderProductosConfig(); });
    DOM.productosSort.addEventListener('change', (e) => { state.productosFiltro.sort = e.target.value; renderProductosConfig(); });
}

function initDespensaActions() {
    initSelector();
    DOM.btnAddLote.addEventListener('click', abrirSelectorDespensa);
    DOM.btnCloseModalLote.addEventListener('click', closeLoteModal);
    DOM.btnCancelLote.addEventListener('click', closeLoteModal);
    DOM.formLote.addEventListener('submit', handleLoteFormSubmit);
    DOM.btnDeleteLote.addEventListener('click', handleDeleteLote);
    DOM.btnDuplicateLote.addEventListener('click', handleDuplicateLote);
    DOM.inLoteProducto.addEventListener('change', updateLoteNuevoProductoVisibility);
    wireCategoriaSelect(DOM.inLoteNuevoProductoCategoria, DOM.inLoteNuevoProductoCategoriaNueva);
    DOM.inLoteUbicacion.addEventListener('change', () => {
        populateDetalleUbicacionSelector(DOM.inLoteUbicacion.value);
        updateNoDescongelarVisibility();
    });
    wireSelectConNuevo(DOM.inLoteDetalleUbicacion, DOM.inLoteDetalleUbicacionNueva, DETALLE_NUEVO_VALUE);
    DOM.btnCloseModalLoteGrupo.addEventListener('click', closeLoteGrupoModal);
    DOM.btnAddLoteAlGrupo.addEventListener('click', handleAddLoteAlGrupo);
    DOM.despensaSearch.addEventListener('input', (e) => { state.despensaFiltro.search = e.target.value; renderDespensa(); });
    DOM.despensaChipsUbicacion.addEventListener('click', (e) => {
        const chip = e.target.closest('.chip');
        if (!chip) return;
        state.despensaFiltro.ubicacion = chip.dataset.value;
        setActiveChip(DOM.despensaChipsUbicacion, chip);
        renderDespensa();
    });
    DOM.despensaChipsAnadido.addEventListener('click', (e) => {
        const chip = e.target.closest('.chip');
        if (!chip) return;
        state.despensaFiltro.anadido = chip.dataset.value;
        setActiveChip(DOM.despensaChipsAnadido, chip);
        DOM.despensaAnadidoDesde.classList.toggle('hidden', chip.dataset.value !== 'fecha');
        renderDespensa();
    });
    DOM.despensaAnadidoDesde.addEventListener('input', (e) => {
        state.despensaFiltro.anadidoDesde = e.target.value;
        renderDespensa();
    });
}

function initRecetasActions() {
    DOM.btnAddReceta.addEventListener('click', () => openRecetaModal());
    DOM.btnCloseModalReceta.addEventListener('click', closeRecetaModal);
    DOM.btnCancelReceta.addEventListener('click', closeRecetaModal);
    DOM.formReceta.addEventListener('submit', handleRecetaFormSubmit);
    DOM.btnDeleteReceta.addEventListener('click', handleDeleteReceta);
    DOM.btnDuplicateReceta.addEventListener('click', handleDuplicateReceta);
    DOM.btnAddIngredienteRow.addEventListener('click', abrirSelectorIngredientes);
    DOM.inRecetaTipoPrecocinado.addEventListener('change', actualizarCampoTupperReceta);
    DOM.btnRecetaTupper.addEventListener('click', abrirSelectorProductoTupper);
    DOM.btnRecetaTupperQuitar.addEventListener('click', () => {
        DOM.inRecetaTupperProducto.value = '';
        actualizarCampoTupperReceta();
    });
    DOM.recetasSearch.addEventListener('input', (e) => { state.recetasFiltro.search = e.target.value; renderRecetas(); });
    DOM.recetasChipsCategoria.addEventListener('click', (e) => {
        const chip = e.target.closest('.chip');
        if (!chip) return;
        state.recetasFiltro.categoria = chip.dataset.value;
        setActiveChip(DOM.recetasChipsCategoria, chip);
        renderRecetas();
    });
}

function initMenuActions() {
    DOM.btnWeekPrev.addEventListener('click', () => goToPrevNext(-1));
    DOM.btnWeekNext.addEventListener('click', () => goToPrevNext(1));
    DOM.btnWeekToday.addEventListener('click', goToCurrentWeek);
    initCompartirMenu();
    DOM.btnGenerarLista.addEventListener('click', handleGenerarListaClick);
    DOM.btnDiaCompra.addEventListener('click', openDiaCompraModal);
    DOM.btnCloseModalDiaCompra.addEventListener('click', closeDiaCompraModal);
    DOM.btnCancelDiaCompra.addEventListener('click', closeDiaCompraModal);
    DOM.formDiaCompra.addEventListener('submit', handleDiaCompraSubmit);
    DOM.btnRestablecerDiaCompra.addEventListener('click', handleRestablecerDiaCompra);
    DOM.btnCloseModalMenuEntry.addEventListener('click', closeMenuEntryModal);
    DOM.btnCancelMenuEntry.addEventListener('click', closeMenuEntryModal);
    DOM.formMenuEntry.addEventListener('submit', handleMenuEntryFormSubmit);
    DOM.btnDeleteMenuEntry.addEventListener('click', handleDeleteMenuEntry);
    DOM.btnCloseModalNotaDia.addEventListener('click', closeNotaDiaModal);
    DOM.btnCancelNotaDia.addEventListener('click', closeNotaDiaModal);
    DOM.formNotaDia.addEventListener('submit', handleNotaDiaSubmit);
    DOM.btnDeleteNotaDia.addEventListener('click', handleDeleteNotaDia);
    DOM.btnMenuEntryReceta.addEventListener('click', handleCambiarRecetaMenuEntry);
    DOM.inMenuEntryUsaTupper.addEventListener('change', () => {
        actualizarTupperMenuEntry();
        updateMenuEntryPrecocinadoVisibility();
        renderMenuEntryDescongelados();
    });
    DOM.inMenuEntryComensales.addEventListener('input', actualizarTupperMenuEntry);
    DOM.inMenuEntryReceta.addEventListener('change', () => {
        actualizarRecetaElegidaMenuEntry();
        if (!state.editingMenuEntry) {
            const receta = getReceta(DOM.inMenuEntryReceta.value);
            if (receta) DOM.inMenuEntryComensales.value = receta.comensales_base;
        }
        // Al cambiar de receta, la marca de precocinado y la de tupper de la anterior ya no valen.
        const entrada = state.menuSemanal.find(m => m.id == state.editingMenuEntry);
        DOM.inMenuEntryUsaTupper.checked = !!(entrada && entrada.usa_tupper && String(entrada.recetaId) === DOM.inMenuEntryReceta.value);
        actualizarTupperMenuEntry();
        DOM.inMenuEntryPrecocinado.checked = !!(entrada && entrada.precocinado && String(entrada.recetaId) === DOM.inMenuEntryReceta.value);
        updateMenuEntryPrecocinadoVisibility();
        renderMenuEntryDescongelados();
    });
}

function initCompraActions() {
    DOM.formAddManualCompra.addEventListener('submit', handleAddManualCompra);
    DOM.btnLimpiarComprados.addEventListener('click', handleLimpiarComprados);
    DOM.btnCloseModalCompraInfo.addEventListener('click', closeCompraInfoModal);
    DOM.compraChipsSupermercado.addEventListener('click', (e) => {
        const chip = e.target.closest('.chip');
        if (!chip) return;
        state.compraFiltro.supermercado = chip.dataset.value;
        renderListaCompra();
    });
}
