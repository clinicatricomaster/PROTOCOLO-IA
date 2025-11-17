/*
 * TricoMaster Manager v5.6 - Sincronização de Preços
 * - NOVO (v5.6): Sincronização de preços do Catálogo -> Protocolos
 * - NOVO (v5.6): Sincronização de preços Procedimento -> Kit -> Protocolo
 * - NOVO (v5.6): Botão "Duplicar Protocolo"
 * - NOVO (v5.6): Campos de desconto "À Vista" e "Parcelado"
 * - (Mantém todas as correções e recursos da v5.5)
 */

// 'auth' e 'db' são definidos no index.html
// -----------------------------------------------------------------------------
// ESTADO GLOBAL
// -----------------------------------------------------------------------------

// appData armazena os dados vindos do Firebase
let appData = {
    config: { 
        nome: "TricoMaster Medicina Capilar", 
        logoUrl: "", 
        tel: "(11) 2091.7855", 
        wpp: "(11) 93073.1230", 
        end1: "Rua Emílio Mallet, 1166", 
        end2: "Rua Conselheiro Saraiva, 306 / Sala 115",
    },
    medicos: [],
    pacientes: [],
    procedimentos: [ // ATUALIZADO v4.0
        { id: 'default-1', nome: 'Laserterapia (LLLT)', desc: '20min local', valorAvulso: 150.00, valorProtocolo: 150.00, descontoPerc: 0 },
        { id: 'default-2', nome: 'Mesoterapia Capilar', desc: 'Injetável', valorAvulso: 350.00, valorProtocolo: 350.00, descontoPerc: 0 }
    ],
    kits: [],
    protocolos: [],
    orcamentos: [],
    textos: [], // v3.7
};

// uiState armazena o estado da interface (o que não é salvo no DB)
let uiState = {
    userId: null,
    userDocRef: null,
    viewAtiva: 'orcamentos',
    mostrarListaOrcamentos: true,
    orcamentosPage: 1,
    orcamentosRowsPerPage: 10,
    orcamentosSearchTerm: '',
    tabProcAtiva: 'simples',
    procSearchTerm: '',
    pacienteSearchTerm: '',
    
    // Estado para lista de protocolos (v3.5)
    protocoloSearchTerm: '',
    protocolosPage: 1,
    protocolosRowsPerPage: 10,

    // Estado para lista de Textos (v3.9)
    textoSearchTerm: '',
    textosPage: 1,
    textosRowsPerPage: 10,
    textoEditandoId: null,

    orcamentoFaseEditandoId: null, // v4.5 - Rastreia a fase em edição no orçamento

    kitEmEdicao: { itens: [] },
    procEditandoId: null,
    // ATUALIZADO v4.4: Adicionado 'categoria'
    protocoloEmEdicao: { id: null, nome: '', categoria: '', desc: '', indicacao: '', beneficios: '', consequencias: '', fases: [] },
    pacienteEditandoId: null,
    orcamentoEmEdicao: {
        id: null,
        pacienteId: null,
        medicoId: null,
        itens: [],
        // ▼▼▼ NOVO v5.6: Campos de desconto ▼▼▼
        descontoAVistaPerc: 0,
        descontoParceladoPerc: 0,
        numParcelas: 1
        // ▲▲▲ FIM DA MUDANÇA ▲▲▲
    },
};

// Objeto 'app' para organizar as funções
const app = {};

// -----------------------------------------------------------------------------
// INICIALIZAÇÃO E AUTENTICAÇÃO
// -----------------------------------------------------------------------------

app.init = () => {
    // Referências dos elementos principais da UI
    const loginView = document.getElementById('login-view');
    const loadingView = document.getElementById('loading-view');
    const appHeader = document.getElementById('app-header');
    const appMain = document.getElementById('app-main');
    const loginForm = document.getElementById('login-form');
    
    // Mostra ícones estáticos do login
    app.refreshIcons();

    // Monitora o estado de autenticação
    auth.onAuthStateChanged(async (user) => {
        if (user) {
            // ▼▼▼ USUÁRIO ESTÁ LOGADO ▼▼▼
            uiState.userId = user.uid;
            uiState.userDocRef = db.collection('clinicas').doc(user.uid);
            
            // Mostra o app, esconde o login
            appHeader.classList.remove('hidden');
            appMain.classList.remove('hidden');
            loginView.classList.add('hidden');
            
            // Carrega os dados do Firebase
            await app.loadDataFromFirebase();
            
            // Configura os listeners e renderiza a UI
            app.setupListeners();
            app.renderAll();
            app.navigate(uiState.viewAtiva);
            
            // Esconde o loading
            loadingView.classList.add('hidden');
            app.refreshIcons();

        } else {
            // ▼▼▼ USUÁRIO ESTÁ DESLOGADO ▼▼▼
            uiState.userId = null;
            uiState.userDocRef = null;
            
            // Mostra o login, esconde o app e o loading
            loginView.classList.remove('hidden');
            loadingView.classList.add('hidden');
            appHeader.classList.add('hidden');
            appMain.classList.add('hidden');
        }
    });

    // Listener do formulário de login
    loginForm.addEventListener('submit', app.handleLogin);
};

app.handleLogin = (e) => {
    e.preventDefault();
    const email = document.getElementById('login-email').value;
    const password = document.getElementById('login-password').value;
    const loginError = document.getElementById('login-error');
    const btnLogin = document.getElementById('btn-login');

    loginError.classList.add('hidden');
    btnLogin.disabled = true;
    btnLogin.innerHTML = '<i data-lucide="loader-2" class="w-5 h-5 animate-spin"></i> Entrando...';
    app.refreshIcons();

    auth.signInWithEmailAndPassword(email, password)
        .catch((error) => {
            console.error("Erro de login:", error.message);
            loginError.textContent = "Email ou senha inválidos.";
            loginError.classList.remove('hidden');
            btnLogin.disabled = false;
            btnLogin.innerHTML = 'Entrar';
        });
};

app.handleLogout = () => {
    if (confirm('Deseja realmente sair?')) {
        auth.signOut();
    }
};

// -----------------------------------------------------------------------------
// CARREGAMENTO E SALVAMENTO DE DADOS (FIREBASE)
// -----------------------------------------------------------------------------

/**
 * [FUNÇÃO ATUALIZADA v5.6]
 * - Adiciona lógica de migração para Kits (descontoPerc)
 */
app.loadDataFromFirebase = async () => {
    if (!uiState.userDocRef) return;

    try {
        const doc = await uiState.userDocRef.get();
        if (doc.exists) {
            // Se o usuário já tem dados, mescla com o estado padrão
            const data = doc.data();
            // Garante que todas as chaves existam
            appData = {
                ...appData,
                ...data,
                config: { ...appData.config, ...(data.config || {}) }
            };
            
            // ▼▼▼ LÓGICA DE MIGRAÇÃO ▼▼▼
            let needsUpdate = false; 

            // 1. Migra Procedimentos (valor -> valorAvulso/valorProtocolo)
            if (appData.procedimentos && appData.procedimentos.length > 0) {
                appData.procedimentos.forEach(p => {
                    if (p.valor !== undefined && p.valorAvulso === undefined) {
                        p.valorAvulso = p.valor;
                        p.valorProtocolo = p.valor;
                        p.descontoPerc = 0;
                        delete p.valor;
                        needsUpdate = true;
                    }
                });
            }

            // 2. Migra Kits (valorFinal -> valorProtocolo)
            if (appData.kits && appData.kits.length > 0) {
                appData.kits.forEach(k => {
                    if (k.valorFinal !== undefined && k.valorProtocolo === undefined) {
                        k.valorProtocolo = k.valorFinal;
                        delete k.valorFinal;
                        needsUpdate = true;
                    }
                    
                    // ▼▼▼ NOVO v5.6: Adiciona 'descontoPerc' aos kits antigos ▼▼▼
                    if (k.descontoPerc === undefined) {
                        if (k.valorOriginal > 0) {
                            k.descontoPerc = ((k.valorOriginal - k.valorProtocolo) / k.valorOriginal) * 100;
                        } else {
                            k.descontoPerc = 0;
                        }
                        needsUpdate = true;
                    }
                    // ▲▲▲ FIM DA MUDANÇA ▲▲▲
                });
            }
            
            // 3. Migra Itens de Orçamento (adiciona 'desligado')
            if (appData.orcamentos && appData.orcamentos.length > 0) {
                 appData.orcamentos.forEach(o => {
                    if (o.itens && o.itens.length > 0) {
                        o.itens.forEach(item => {
                            if (item.desligado === undefined) {
                                item.desligado = false; 
                                needsUpdate = true;
                            }
                        });
                    }
                    // ▼▼▼ NOVO v5.6: Migra campos de desconto do orçamento ▼▼▼
                    if (o.descontoFinalPerc !== undefined && o.descontoAVistaPerc === undefined) {
                        o.descontoAVistaPerc = o.descontoFinalPerc;
                        o.descontoParceladoPerc = 0;
                        o.numParcelas = 1;
                        o.valorFinalAVista = o.valorFinal;
                        o.valorFinalParcelado = o.totalNegociado; // Valor sem desconto parcelado
                        // Limpa campos antigos
                        delete o.descontoFinalPerc;
                        delete o.valorFinal;
                        needsUpdate = true;
                    }
                    // ▲▲▲ FIM DA MUDANÇA ▲▲▲
                 });
            }
            
            // 4. Migra Protocolos (adiciona 'categoria')
            if (appData.protocolos && appData.protocolos.length > 0) {
                 appData.protocolos.forEach(p => {
                    if (p.categoria === undefined) {
                        p.categoria = ''; 
                        needsUpdate = true;
                    }
                 });
            }


            // Se migramos algo, salva os dados atualizados de volta no Firebase
            if (needsUpdate) {
                console.warn("MIGRAÇÃO v5.6: Atualizando estrutura de dados no Firebase.");
                // Salva a estrutura de dados completa e atualizada
                await uiState.userDocRef.set(appData); 
            }
            // ▲▲▲ FIM DA MIGRAÇÃO ▲▲▲

        } else {
            // Primeiro login, salva os dados padrão no Firebase
            await uiState.userDocRef.set(appData);
        }
    } catch (error) {
        console.error("Erro ao carregar dados:", error);
        alert("Falha ao carregar dados do usuário.");
    }
};

/**
 * Salva uma coleção inteira (array) no documento do usuário no Firestore.
 * @param {string} collectionName - O nome da chave no documento (ex: 'pacientes', 'medicos').
 */
app.saveCollection = async (collectionName) => {
    if (!uiState.userDocRef) return;
    
    try {
        // Salva apenas a coleção especificada
        await uiState.userDocRef.update({
            [collectionName]: appData[collectionName]
        });
    } catch (error) {
        console.error(`Erro ao salvar ${collectionName}:`, error);
        alert(`Falha ao salvar ${collectionName}. Verifique sua conexão.`);
    }
};

/**
 * Salva o objeto de configuração no Firestore.
 */
app.saveConfigData = async () => {
    if (!uiState.userDocRef) return;
    
    try {
        await uiState.userDocRef.update({
            config: appData.config
        });
    } catch (error) {
        console.error("Erro ao salvar config:", error);
        alert("Falha ao salvar configurações. Verifique sua conexão.");
    }
};

/**
 * Gera um ID único do Firestore
 */
app.generateId = () => {
    return db.collection('temp').doc().id;
};

/**
 * Renderiza os ícones Lucide de forma assíncrona.
 */
app.refreshIcons = () => {
    // Usamos setTimeout para garantir que o DOM seja atualizado ANTES de rodar o Lucide
    setTimeout(() => {
        if (window.lucide && window.lucide.createIcons) {
            window.lucide.createIcons();
        }
    }, 0);
};


// -----------------------------------------------------------------------------
// LISTENERS GERAIS (ATUALIZADO v4.0)
// -----------------------------------------------------------------------------

app.setupListeners = () => {
    // Listener para campos de capitalização
    document.addEventListener('input', (event) => {
        if (event.target.classList.contains('capitalize-words')) {
            const start = event.target.selectionStart, end = event.target.selectionEnd;
            event.target.value = event.target.value.replace(/\b\w/g, (l) => l.toUpperCase());
            try { event.target.setSelectionRange(start, end); } catch(_) {}
        }
    });

    // ▼▼▼ LISTENERS ATUALIZADOS v4.0 (para Procedimentos e Kits) ▼▼▼

    // --- Listeners do formulário de KIT ---
    const kitValorProtocolo = document.getElementById('kit-valor-protocolo');
    if (kitValorProtocolo) {
        kitValorProtocolo.addEventListener('change', () => app.calcularKitDesconto());
    }
    const kitDescontoPerc = document.getElementById('kit-desconto-perc');
    if (kitDescontoPerc) {
        kitDescontoPerc.addEventListener('input', () => app.calcularKitTotal());
    }

    // --- Listeners do formulário de PROCEDIMENTO INDIVIDUAL ---
    const procValorAvulso = document.getElementById('proc-valor-avulso');
    if (procValorAvulso) {
        procValorAvulso.addEventListener('input', () => app.calcularProcTotal());
    }
    const procDescontoPerc = document.getElementById('proc-desconto-perc');
    if (procDescontoPerc) {
        procDescontoPerc.addEventListener('input', () => app.calcularProcTotal());
    }
    const procValorProtocolo = document.getElementById('proc-valor-protocolo');
    if (procValorProtocolo) {
        procValorProtocolo.addEventListener('change', () => app.calcularProcDesconto());
    }
    // ▲▲▲ FIM DA ATUALIZAÇÃO v4.0 ▲▲▲

    
    // Listeners dos inputs de Protocolo (corrigido v3.2)
    const protoNome = document.getElementById('proto-nome');
    if (protoNome) {
        protoNome.addEventListener('input', (e) => {
            uiState.protocoloEmEdicao.nome = e.target.value;
        });
    }
    // v4.4: Adicionado listener para categoria
    const protoCategoria = document.getElementById('proto-categoria');
    if (protoCategoria) {
        protoCategoria.addEventListener('input', (e) => {
            uiState.protocoloEmEdicao.categoria = e.target.value;
        });
    }
    const protoDesc = document.getElementById('proto-desc');
    if (protoDesc) {
        protoDesc.addEventListener('input', (e) => {
            uiState.protocoloEmEdicao.desc = e.target.value;
        });
    }

    // Listeners dos inputs de Protocolo (v3.6)
    ['proto-indicacao', 'proto-beneficios', 'proto-consequencias'].forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            el.addEventListener('input', (e) => {
                const key = id.replace('proto-', '');
                uiState.protocoloEmEdicao[key] = e.target.value;
            });
        }
    });

    // Listeners dos selects de Orçamento
    const selectPaciente = document.getElementById('orc-paciente-select');
    if (selectPaciente) {
        selectPaciente.addEventListener('change', (event) => {
            const valor = event.target.value;
            uiState.orcamentoEmEdicao.pacienteId = valor;
        });
    }
    const selectMedico = document.getElementById('orc-medico-select');
    if (selectMedico) {
        selectMedico.addEventListener('change', (event) => {
            const valor = event.target.value;
            uiState.orcamentoEmEdicao.medicoId = valor;
        });
    }
};

// -----------------------------------------------------------------------------
// NAVEGAÇÃO
// -----------------------------------------------------------------------------

app.navigate = (viewId) => {
    uiState.viewAtiva = viewId;
    
    // Esconde todas as seções
    document.querySelectorAll('main > section').forEach(section => {
        section.classList.add('hidden');
    });
    // Mostra a seção ativa
    const view = document.getElementById(`view-${viewId}`);
    if (view) {
        view.classList.remove('hidden');
    }

    // Atualiza os botões do menu
    document.querySelectorAll('.nav-item').forEach(item => {
        item.classList.remove('active');
    });
    const navItem = document.getElementById(`nav-${viewId}`);
    if (navItem) {
        navItem.classList.add('active');
    }

    // Ações específicas ao navegar
    if (viewId === 'orcamentos') {
        app.toggleOrcamentoList(uiState.mostrarListaOrcamentos);
        app.renderOrcamentosList();
    }
    if (viewId === 'protocolos') {
        app.renderProtocolList();
        // Garante que a lista seja mostrada ao navegar para a aba
        app.toggleProtocolList(true); 
    }
    if (viewId === 'textos') { // v3.7
        app.renderTextosList();
    }
    if (viewId === 'procedimentos') { // v4.0
        // Garante que o select de kits seja populado com os valores corretos
        app.atualizarSelectKit();
    }
    app.refreshIcons();
};

// -----------------------------------------------------------------------------
// RENDERIZAÇÃO GERAL
// -----------------------------------------------------------------------------

app.renderAll = () => {
    app.renderProcedimentos();
    app.renderKits();
    app.renderMedicos();
    app.renderPacientes();
    app.renderProtocolList();
    app.renderOrcamentosList();
    app.populateConfigInputs();
    app.renderTextosList(); // v3.7
    app.updateLogoPreview(appData.config.logoUrl);
};

// =============================================================================
// SEÇÃO DE ORÇAMENTOS (ATUALIZADA v5.6)
// =============================================================================

// -----------------------------------------------------------------------------
// ORÇAMENTOS: LISTA
// -----------------------------------------------------------------------------

app.toggleOrcamentoList = (mostrarLista) => {
    uiState.mostrarListaOrcamentos = (mostrarLista !== false);
    const listView = document.getElementById('orcamentos-list-view');
    const editorView = document.getElementById('orcamentos-editor-view');

    if (uiState.mostrarListaOrcamentos) {
        listView.classList.remove('hidden');
        editorView.classList.add('hidden');
    } else {
        listView.classList.add('hidden');
        editorView.classList.remove('hidden');
        app.initOrcamento(); // Prepara o editor
    }
    app.refreshIcons();
};

app.setOrcamentosSearch = (termo) => {
    uiState.orcamentosSearchTerm = (termo || '').toLowerCase();
    uiState.orcamentosPage = 1;
    app.renderOrcamentosList();
};

app.changeOrcamentosPage = (delta) => {
    const totalPages = Math.max(1, Math.ceil(app.getFilteredOrcamentos().length / uiState.orcamentosRowsPerPage));
    let proxima = uiState.orcamentosPage + delta;
    if (proxima < 1) proxima = 1;
    if (proxima > totalPages) proxima = totalPages;
    uiState.orcamentosPage = proxima;
    app.renderOrcamentosList();
};

app.getPacienteNomeById = (id) => {
    const p = appData.pacientes.find(x => x.id === id);
    return p ? p.nome : '-';
};

app.getMedicoNomeById = (id) => {
    const m = appData.medicos.find(x => x.id === id);
    return m ? m.nome : '-';
};

app.getFilteredOrcamentos = () => {
    const termo = uiState.orcamentosSearchTerm;
    // Ordena por data (mais recente primeiro)
    const lista = [...appData.orcamentos].sort((a, b) => new Date(b.data) - new Date(a.data));
    if (!termo) return lista;
    return lista.filter((o) => {
        const idStr = String(o.id).toLowerCase();
        const paciente = app.getPacienteNomeById(o.pacienteId).toLowerCase();
        const medico = app.getMedicoNomeById(o.medicoId).toLowerCase();
        return idStr.includes(termo) || paciente.includes(termo) || medico.includes(termo);
    });
};

/**
 * [FUNÇÃO ATUALIZADA v5.6]
 * - Adiciona botão "Visualizar" (ícone 'eye')
 * - Adiciona botão "Imprimir Resumo" (ícone 'printer')
 * - Exibe 'valorFinalAVista'
 */
app.renderOrcamentosList = () => {
    const corpoTabela = document.getElementById('lista-orcamentos');
    const vazio = document.getElementById('empty-orcamentos');
    const range = document.getElementById('orcamentos-range');
    const rotuloPagina = document.getElementById('orcamentos-page-label');
    if (!corpoTabela || !vazio || !range || !rotuloPagina) return;

    const filtrados = app.getFilteredOrcamentos();
    const total = filtrados.length;
    const porPagina = uiState.orcamentosRowsPerPage;
    if (uiState.orcamentosPage > Math.max(1, Math.ceil(total / porPagina))) {
        uiState.orcamentosPage = 1;
    }
    const pagina = uiState.orcamentosPage;
    
    const inicio = (pagina - 1) * porPagina;
    const fim = Math.min(inicio + porPagina, total);
    const itensPagina = filtrados.slice(inicio, fim);
    
    vazio.classList.toggle('hidden', itensPagina.length > 0);

    let html = '';
    itensPagina.forEach((o) => {
        const dataFmt = new Date(o.data).toLocaleDateString('pt-BR');
        
        const protocolosNoOrc = o.itens
            .filter(i => i.tipo === 'protocolo_header')
            .map(i => i.nome);
        const nomesProtocolos = [...new Set(protocolosNoOrc)].join(', ') || '-';
        
        // v5.6: Define qual valor final mostrar (novo ou antigo)
        const valorFinal = (o.valorFinalAVista !== undefined) ? o.valorFinalAVista : (o.valorFinal || 0);

        html += `
            <tr class="hover:bg-trico-primary/5 group">
                <td class="px-6 py-3">${o.id}</td>
                <td class="px-6 py-3">${dataFmt}</td>
                <td class="px-6 py-3">${app.getPacienteNomeById(o.pacienteId)}</td>
                <td class="px-6 py-3">${nomesProtocolos}</td>
                <td class="px-6 py-3">${app.getMedicoNomeById(o.medicoId)}</td>
                <td class="px-6 py-3 text-right font-semibold text-trico-primary">R$ ${valorFinal.toFixed(2)}</td>
                <td class="px-6 py-3 text-center">
                    <div class="flex justify-center gap-2">
                        <button type="button" class="btn-icon" title="Imprimir Resumo" onclick="app.abrirVisualizacao('${o.id}', true)"><i data-lucide="printer" class="w-4 h-4"></i></button>
                        <button type="button" class="btn-icon" title="Visualizar Completo" onclick="app.abrirVisualizacao('${o.id}', false)"><i data-lucide="eye" class="w-4 h-4"></i></button>
                        <button type="button" class="btn-icon" title="Editar" onclick="app.loadOrcamento('${o.id}')"><i data-lucide="pencil" class="w-4 h-4"></i></button>
                        <button type="button" class="btn-icon-danger" title="Excluir" onclick="app.deleteOrcamento('${o.id}')"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
                    </div>
                </td>
            </tr>
        `;
    });
    corpoTabela.innerHTML = html;

    range.textContent = total > 0 ? `Mostrando ${inicio + 1}-${fim} de ${total}` : 'Nenhum resultado';
    rotuloPagina.textContent = `Página ${pagina}`;

    app.refreshIcons();
};

app.novoOrcamento = () => {
    // ▼▼▼ CORREÇÃO v5.6: Reseta novos campos de desconto ▼▼▼
    uiState.orcamentoEmEdicao = { 
        id: null, 
        pacienteId: null, 
        medicoId: null, 
        itens: [], 
        descontoAVistaPerc: 0, 
        descontoParceladoPerc: 0, 
        numParcelas: 1 
    };
    // ▲▲▲ FIM DA CORREÇÃO ▲▲▲
    document.getElementById('orc-editor-title').textContent = 'Novo Orçamento';
    app.toggleOrcamentoList(false);
};

app.loadOrcamento = (id) => {
    const orcamento = appData.orcamentos.find(x => x.id === id);
    if (!orcamento) return;
    uiState.orcamentoEmEdicao = JSON.parse(JSON.stringify(orcamento));
    
    // ▼▼▼ NOVO v5.6: Garante compatibilidade com orçamentos antigos ▼▼▼
    if (uiState.orcamentoEmEdicao.descontoAVistaPerc === undefined) {
        uiState.orcamentoEmEdicao.descontoAVistaPerc = uiState.orcamentoEmEdicao.descontoFinalPerc || 0;
        uiState.orcamentoEmEdicao.descontoParceladoPerc = 0;
        uiState.orcamentoEmEdicao.numParcelas = 1;
    }
    // ▲▲▲ FIM DA MUDANÇA ▲▲▲

    document.getElementById('orc-editor-title').textContent = `Editando Orçamento #${id}`;
    app.toggleOrcamentoList(false);
};

app.deleteOrcamento = async (id) => {
    if (!confirm('Excluir orçamento?')) return;
    appData.orcamentos = appData.orcamentos.filter(o => o.id !== id);
    app.renderOrcamentosList(); 
    await app.saveCollection('orcamentos'); 
};

// -----------------------------------------------------------------------------
// ORÇAMENTO: EDITOR
// -----------------------------------------------------------------------------

app.initOrcamento = () => {
    // Carrega pacientes no select
    const selectPaciente = document.getElementById('orc-paciente-select');
    let pacientesHtml = '<option value="">Selecione um paciente...</option>';
    appData.pacientes.sort((a,b) => a.nome.localeCompare(b.nome))
        .forEach(p => { pacientesHtml += `<option value="${p.id}">${p.nome}</option>`; });
    selectPaciente.innerHTML = pacientesHtml;

    // Carrega médicos no select
    const selectMedico = document.getElementById('orc-medico-select');
    let medicosHtml = '<option value="">Selecione um médico...</option>';
    appData.medicos.sort((a,b) => a.nome.localeCompare(b.nome))
        .forEach(m => { medicosHtml += `<option value="${m.id}">${m.nome} (${m.crm})</option>`; });
    selectMedico.innerHTML = medicosHtml;

    // Seta os valores do orçamento em edição
    const orc = uiState.orcamentoEmEdicao;
    selectPaciente.value = orc.pacienteId || "";
    selectMedico.value = orc.medicoId || "";
    
    // ▼▼▼ NOVO v5.6: Seta os novos campos de desconto ▼▼▼
    document.getElementById('orc-desconto-final-perc').value = orc.descontoAVistaPerc || 0;
    document.getElementById('orc-desconto-parcelado-perc').value = orc.descontoParceladoPerc || 0;
    document.getElementById('orc-parcelas-select').value = orc.numParcelas || 1;
    // ▲▲▲ FIM DA MUDANÇA ▲▲▲

    app.renderOrcamentoCart(); // Renderiza o carrinho
    app.updateOrcamentoSummary(); // Calcula os totais
};

app.resetOrcamentoForm = () => {
    if(!confirm('Limpar todo o orçamento?')) return;
    // ▼▼▼ CORREÇÃO v5.6: Reseta novos campos de desconto ▼▼▼
    uiState.orcamentoEmEdicao = { 
        id: null, 
        pacienteId: null, 
        medicoId: null, 
        itens: [], 
        descontoAVistaPerc: 0, 
        descontoParceladoPerc: 0, 
        numParcelas: 1 
    };
    // ▲▲▲ FIM DA CORREÇÃO ▲▲▲
    app.initOrcamento(); // Reinicia o formulário
};

app.openAddItemModal = () => {
    const modal = document.getElementById('orc-add-item-modal');
    if (!modal) return;
    
    const listaProtocolos = document.getElementById('orc-modal-lista-protocolos');
    const listaKits = document.getElementById('orc-modal-lista-kits');
    const listaProcedimentos = document.getElementById('orc-modal-lista-procs');
    const emptyProtocolos = document.getElementById('empty-modal-protocolos');
    const emptyKits = document.getElementById('empty-modal-kits');
    const emptyProcs = document.getElementById('empty-modal-procs');

    let protocolosHtml = '', kitsHtml = '', procsHtml = '';

    appData.protocolos.sort((a,b) => a.nome.localeCompare(b.nome)).forEach(p => {
        protocolosHtml += `<div class="flex justify-between items-center p-2 hover:bg-gray-100 rounded"><span>${p.nome}</span><button class="btn-secondary !py-1 !px-2 text-xs" type="button" title="Adicionar" onclick="app.addItemToOrcamento('proto', '${p.id}')">+</button></div>`;
    });
    appData.kits.sort((a,b) => a.nome.localeCompare(b.nome)).forEach(k => {
        kitsHtml += `<div class="flex justify-between items-center p-2 hover:bg-gray-100 rounded"><span>${k.nome}</span><button class="btn-secondary !py-1 !px-2 text-xs" type="button" title="Adicionar" onclick="app.addItemToOrcamento('kit', '${k.id}')">+</button></div>`;
    });
    appData.procedimentos.sort((a,b) => a.nome.localeCompare(b.nome)).forEach(p => {
        procsHtml += `<div class="flex justify-between items-center p-2 hover:bg-gray-100 rounded"><span>${p.nome}</span><button class="btn-secondary !py-1 !px-2 text-xs" type="button" title="Adicionar" onclick="app.addItemToOrcamento('proc', '${p.id}')">+</button></div>`;
    });

    listaProtocolos.innerHTML = protocolosHtml;
    listaKits.innerHTML = kitsHtml;
    listaProcedimentos.innerHTML = procsHtml;

    emptyProtocolos.classList.toggle('hidden', appData.protocolos.length > 0);
    emptyKits.classList.toggle('hidden', appData.kits.length > 0);
    emptyProcs.classList.toggle('hidden', appData.procedimentos.length > 0);

    modal.classList.remove('hidden');
    app.refreshIcons();
};

app.closeAddItemModal = () => {
    document.getElementById('orc-add-item-modal').classList.add('hidden');
};

/**
 * [FUNÇÃO ATUALIZADA v4.4]
 * - 'desc' removida do header do protocolo
 */
app.addItemToOrcamento = (tipo, id) => {
    const itens = uiState.orcamentoEmEdicao.itens;
    // v4.2: descItemPerc: 0 é crucial para evitar NaN
    const itemBase = { id: app.generateId(), qtd: 1, descItemPerc: 0, desligado: false }; 

    if (tipo === 'proc') {
        const proc = appData.procedimentos.find(x => x.id === id);
        if (!proc) return; 
        itens.push({ 
            ...itemBase, 
            tipo: 'proc', 
            itemId: proc.id, 
            nome: proc.nome, 
            valorAvulso: proc.valorAvulso,
            valorProtocolo: proc.valorProtocolo, // Salva o valor base do protocolo
            valorNegociado: proc.valorProtocolo  // Inicia o valor negociado = valor protocolo
        });
    } else if (tipo === 'kit') {
        const kit = appData.kits.find(x => x.id === id);
        if (!kit) return;
        itens.push({ 
            ...itemBase, 
            tipo: 'kit', 
            itemId: kit.id, 
            nome: kit.nome, 
            valorAvulso: kit.valorOriginal,
            valorProtocolo: kit.valorProtocolo, // Salva o valor base do protocolo
            valorNegociado: kit.valorProtocolo, // Inicia o valor negociado = valor protocolo
            composicao: kit.itens
        });
    } else if (tipo === 'proto') {
        const protocolo = appData.protocolos.find(x => x.id === id);
        if (!protocolo) return;
        
        // ▼▼▼ ALTERAÇÃO v4.4: 'desc' removida ▼▼▼
        itens.push({
            id: app.generateId(),
            tipo: 'protocolo_header',
            nome: protocolo.nome,
            // desc: protocolo.desc, // REMOVIDO
            protocoloId: protocolo.id,
            desligado: false // v4.1
        });
        // ▲▲▲ FIM DA ALTERAÇÃO ▲▲▲

        protocolo.fases.forEach((fase) => {
            itens.push({ 
                id: app.generateId(), 
                tipo: 'fase', 
                faseId: fase.id, 
                nome: fase.nome,
                duracao: fase.duracao, 
                objetivo: fase.desc,   
                protocoloId: protocolo.id,
                desligado: false // v4.1
            });
            
            fase.itens.forEach((i) => {
                const valor = i.valorUnitario; // Este já é o valorProtocolo
                let valorAvulsoItem = valor;
                if (i.tipo === 'proc') {
                    const procOrig = appData.procedimentos.find(p => p.id === i.procId);
                    if (procOrig) valorAvulsoItem = procOrig.valorAvulso;
                } else if (i.tipo === 'kit') {
                     const kitOrig = appData.kits.find(k => k.id === i.kitId);
                    if (kitOrig) valorAvulsoItem = kitOrig.valorOriginal;
                }

                itens.push({ 
                    ...itemBase, 
                    id: app.generateId(),
                    tipo: i.tipo, 
                    itemId: i.procId || i.kitId, 
                    nome: i.nome, 
                    valorAvulso: valorAvulsoItem,
                    valorProtocolo: valor, // Salva o valor base do protocolo
                    valorNegociado: valor, // Inicia o valor negociado = valor protocolo
                    qtd: i.qtd, 
                    faseId: fase.id, 
                    composicao: i.composicao || null,
                    protocoloId: protocolo.id 
                });
            });
        });
    }

    app.closeAddItemModal();
    app.renderOrcamentoCart(); 
    app.updateOrcamentoSummary();
};

/**
 * [FUNÇÃO ATUALIZADA v5.2]
 * - Layout da Fase alterado (Fase 1 | Nome | 30 dias)
 * - Adicionados botões de Editar e Duplicar Fase
 */
app.renderOrcamentoCart = () => {
    const container = document.getElementById('orc-cart-container');
    const vazio = document.getElementById('orc-cart-empty');
    if (!container || !vazio) return;

    // 1. Limpa o container, MAS preserva o 'vazio'
    while (container.firstChild && container.firstChild !== vazio) {
        container.removeChild(container.firstChild);
    }

    const itens = uiState.orcamentoEmEdicao.itens;

    // 2. Mostra/Esconde a mensagem de "vazio"
    if (itens.length === 0) {
        vazio.classList.remove('hidden');
        return; // Para aqui se não há itens
    } else {
        vazio.classList.add('hidden');
    }

    // v4.1: Guarda o estado "desligado" das fases
    const fasesDesligadas = new Set(
        itens.filter(i => i.tipo === 'fase' && i.desligado).map(i => i.faseId)
    );

    // ▼▼▼ ALTERAÇÃO v4.5: Mapeia o índice das fases ▼▼▼
    const fasesNoOrcamento = itens.filter(i => i.tipo === 'fase');
    const faseIndices = new Map(fasesNoOrcamento.map((f, idx) => [f.faseId, idx + 1]));
    // ▲▲▲ FIM DA ALTERAÇÃO ▲▲▲

    // 3. Itera e constrói os elementos
    itens.forEach((item) => {
        const div = document.createElement('div');
        // v4.1: Checa se o item está desligado pela fase PAI
        const isDesligado = item.desligado || (item.faseId && fasesDesligadas.has(item.faseId));

        if (item.tipo === 'protocolo_header') {
            div.className = 'protocolo-header-item'; // Não pode ser desligado
            // ▼▼▼ ALTERAÇÃO v4.4: <p> de descrição removido ▼▼▼
            div.innerHTML = `
                <div class="flex-1">
                    <h4 class="font-bold text-trico-primary text-lg">${item.nome}</h4>
                </div>
                <button type="button" class="btn-icon-danger" title="Remover Protocolo Inteiro">
                    <i data-lucide="trash-2" class="w-4 h-4"></i>
                </button>
            `;
            // ▲▲▲ FIM DA ALTERAÇÃO ▲▲▲
            div.querySelector('button').onclick = () => app.removeProtocoloFromOrcamento(item.protocoloId);
        
        } else if (item.tipo === 'fase') {
            div.className = 'fase-header-item'; 
            if(item.desligado) div.classList.add('opacity-50');

            // ▼▼▼ ALTERAÇÃO v5.2: Novo layout da fase com | ▼▼▼
            const faseIndex = faseIndices.get(item.faseId) || '?';
            const faseTexto = `Fase ${faseIndex} | ${item.nome} | ${item.duracao || '?'} dias`;

            div.innerHTML = `
                <div class="flex-1 flex items-center gap-3">
                    <input type="checkbox" id="fase-toggle-${item.id}" class="form-checkbox" ${item.desligado ? '' : 'checked'}>
                    <div>
                        <span class="font-bold text-trico-primary">${faseTexto}</span>
                    </div>
                </div>
                <div class="flex items-center gap-1">
                    <button type="button" class="btn-icon" title="Editar Fase" onclick="app.openEditFaseModal('${item.faseId}')">
                        <i data-lucide="pencil" class="w-4 h-4"></i>
                    </button>
                    <button type="button" class="btn-icon" title="Duplicar Fase" onclick="app.duplicarFaseInOrcamento('${item.faseId}')">
                        <i data-lucide="copy" class="w-4 h-4"></i>
                    </button>
                    <button type="button" class="btn-icon-danger" title="Remover Fase Inteira" onclick="app.removeFaseFromOrcamento('${item.faseId}')">
                        <i data-lucide="trash-2" class="w-4 h-4"></i>
                    </button>
                </div>
            `;
            // ▲▲▲ FIM DA ALTERAÇÃO ▲▲▲

            div.querySelector(`#fase-toggle-${item.id}`).onchange = (e) => app.toggleFase(item.faseId, !e.target.checked);
            
        } else {
            // Renderização padrão de item (proc ou kit)
            div.className = `cart-item group ${item.faseId ? 'ml-8' : ''}`;
            if(isDesligado) div.classList.add('opacity-50'); // v4.1
            
            const composicaoHtml = item.composicao 
                ? `<div class="text-xs text-gray-400 mt-0.5">Contém: ${item.composicao.map(ci => ci.qtd + 'x ' + ci.nome).join(', ')}</div>` 
                : '';
            
            // v4.1: Define estado do bônus
            const isBonus = item.descontoPerc === 100;
            const inputDisabled = isBonus ? 'disabled' : '';

            div.innerHTML = `
                <div class="flex-1">
                    <p class="font-medium">${item.qtd}x ${item.nome}</p>
                    ${composicaoHtml}
                </div>
                <div class="w-28 space-y-1">
                    <div class="flex items-center gap-2">
                        <label class="input-label text-xs mb-0">Desc.(%)</label>
                        <input type="number" id="item-desc-${item.id}" class="input-std text-center !p-1.5" value="${item.descontoPerc || 0}" min="0" max="100" ${inputDisabled}>
                    </div>
                    <div class="flex items-center justify-end gap-1.5">
                        <label for="item-bonus-${item.id}" class="text-xs text-trico-gold font-medium cursor-pointer">Bônus</label>
                        <input type="checkbox" id="item-bonus-${item.id}" class="form-checkbox !h-4 !w-4" ${isBonus ? 'checked' : ''}>
                    </div>
                </div>
                <div class="w-48 text-right">
                    <span class="text-xs text-gray-400 line-through">R$ ${(item.valorAvulso * item.qtd).toFixed(2)}</span>
                    <p id="item-price-${item.id}" class="font-semibold text-trico-primary text-lg">R$ ${(item.valorNegociado * item.qtd).toFixed(2)}</p>
                </div>
                <button type="button" class="btn-icon-danger opacity-0 group-hover:opacity-100 transition-opacity" title="Remover Item">
                    <i data-lucide="x" class="w-4 h-4"></i>
                </button>
            `;
            // Adiciona eventos de input/clique
            div.querySelector(`#item-desc-${item.id}`).oninput = (e) => app.updateItemDesconto(item.id, e.target.value);
            div.querySelector(`#item-bonus-${item.id}`).onchange = (e) => app.toggleItemBonus(item.id, e.target.checked);
            div.querySelector('button').onclick = () => app.removeItemFromOrcamento(item.id);
        }
        
        // 4. Adiciona o elemento construído ANTES do 'vazio'
        container.insertBefore(div, vazio);
    });

    // 5. Renderiza os ícones DEPOIS que tudo está no DOM
    app.refreshIcons();
};

/**
 * [FUNÇÃO ATUALIZADA v4.2]
 * - Desconto agora é aplicado sobre 'valorProtocolo'
 */
app.updateItemDesconto = (itemId, percentual) => {
    const item = uiState.orcamentoEmEdicao.itens.find(i => i.id === itemId);
    if(!item) return;
    
    item.descontoPerc = parseFloat(percentual) || 0;
    // [CORREÇÃO v4.2] Desconto é sobre o VALOR PROTOCOLO
    item.valorNegociado = item.valorProtocolo * (1 - (item.descontoPerc / 100));
    
    // Apenas atualiza o texto do preço deste item
    const priceElement = document.getElementById(`item-price-${item.id}`);
    if (priceElement) {
        priceElement.textContent = `R$ ${(item.valorNegociado * item.qtd).toFixed(2)}`;
    }
    
    app.updateOrcamentoSummary(); // Atualiza o total
};

/**
 * [ATUALIZADO v4.2]
 * - Bônus também é sobre 'valorProtocolo'
 */
app.toggleItemBonus = (itemId, isBonus) => {
    const item = uiState.orcamentoEmEdicao.itens.find(i => i.id === itemId);
    if (!item) return;

    const descInput = document.getElementById(`item-desc-${item.id}`);

    if (isBonus) {
        item.descontoPerc = 100;
        item.valorNegociado = 0;
        if (descInput) {
            descInput.value = 100;
            descInput.disabled = true;
        }
    } else {
        item.descontoPerc = 0;
        item.valorNegociado = item.valorProtocolo; // Volta ao valor de protocolo
        if (descInput) {
            descInput.value = 0;
            descInput.disabled = false;
        }
    }

    // Atualiza o preço na tela e o resumo
    const priceElement = document.getElementById(`item-price-${item.id}`);
    if (priceElement) {
        priceElement.textContent = `R$ ${(item.valorNegociado * item.qtd).toFixed(2)}`;
    }
    app.updateOrcamentoSummary();
};

/**
 * [NOVA FUNÇÃO v4.1]
 * Desliga ou liga uma fase inteira e seus itens.
 */
app.toggleFase = (faseId, desligar) => {
    uiState.orcamentoEmEdicao.itens.forEach(item => {
        // Desliga/liga a própria fase E todos os itens filhos
        if (item.faseId === faseId) {
            item.desligado = desligar;
        }
    });
    
    // Rerenderiza o carrinho para mostrar a opacidade
    app.renderOrcamentoCart();
    // Recalcula o total (que agora ignora itens desligados)
    app.updateOrcamentoSummary();
};

app.removeItemFromOrcamento = (itemId) => {
    uiState.orcamentoEmEdicao.itens = uiState.orcamentoEmEdicao.itens.filter(i => i.id !== itemId);
    app.renderOrcamentoCart(); // Rerender
    app.updateOrcamentoSummary();
};

app.removeFaseFromOrcamento = (faseId) => {
    if(!confirm('Remover esta fase e todos os seus itens do orçamento?')) return;
    // Remove a fase E todos os itens vinculados a ela
    uiState.orcamentoEmEdicao.itens = uiState.orcamentoEmEdicao.itens.filter(i => i.faseId !== faseId);
    app.renderOrcamentoCart(); // Rerender
    app.updateOrcamentoSummary();
};

/**
 * [NOVA FUNÇÃO v4.5]
 * Duplica uma fase inteira e seus itens dentro do orçamento.
 */
app.duplicarFaseInOrcamento = (faseId) => {
    const orcItens = uiState.orcamentoEmEdicao.itens;
    const newFaseId = app.generateId(); // Gera um novo ID único para a fase
    
    // 1. Encontra todos os itens da fase que queremos duplicar
    const itensDaFaseOriginal = orcItens.filter(item => item.faseId === faseId);
    if (itensDaFaseOriginal.length === 0) return; // Segurança

    // 2. Encontra o índice do último item dessa fase no array principal
    const ultimoItemOriginal = itensDaFaseOriginal[itensDaFaseOriginal.length - 1];
    const indiceParaInserir = orcItens.indexOf(ultimoItemOriginal) + 1;

    // 3. Cria cópias profundas dos itens com novos IDs
    const itensDuplicados = itensDaFaseOriginal.map(item => {
        const novoItem = JSON.parse(JSON.stringify(item)); // Cria cópia
        novoItem.id = app.generateId(); // Novo ID único para o item
        novoItem.faseId = newFaseId; // Associa à nova fase
        
        // Se for o header da fase, atualiza o nome
        if (novoItem.tipo === 'fase') {
            novoItem.nome = `${novoItem.nome} (Cópia)`;
        }
        return novoItem;
    });

    // 4. Insere os itens duplicados no array
    orcItens.splice(indiceParaInserir, 0, ...itensDuplicados);

    // 5. Atualiza a tela
    app.renderOrcamentoCart();
    app.updateOrcamentoSummary();
};


app.removeProtocoloFromOrcamento = (protocoloId) => {
    if (!confirm('Remover este protocolo e todos os seus itens do orçamento?')) return;
    
    // Filtra mantendo apenas os itens que NÃO têm o protocoloId
    uiState.orcamentoEmEdicao.itens = uiState.orcamentoEmEdicao.itens.filter(i => i.protocoloId !== protocoloId);
    
    app.renderOrcamentoCart();
    app.updateOrcamentoSummary();
};


/**
 * [FUNÇÃO ATUALIZADA v5.6]
 * - Calcula valores À Vista e Parcelado.
 */
app.updateOrcamentoSummary = () => {
    let totalAvulso = 0, totalNegociado = 0;
    
    // v4.1: Guarda o estado "desligado" das fases
    const fasesDesligadas = new Set(
        uiState.orcamentoEmEdicao.itens.filter(i => i.tipo === 'fase' && i.desligado).map(i => i.faseId)
    );

    uiState.orcamentoEmEdicao.itens.forEach((item) => {
        const isDesligado = item.desligado || (item.faseId && fasesDesligadas.has(item.faseId));

        if(item.tipo !== 'fase' && item.tipo !== 'protocolo_header' && !isDesligado) { 
            totalAvulso += (item.valorAvulso * item.qtd);
            totalNegociado += (item.valorNegociado * item.qtd);
        }
    });
    
    document.getElementById('orc-total-avulso').textContent = `R$ ${totalAvulso.toFixed(2)}`;
    document.getElementById('orc-total-negociado').textContent = `R$ ${totalNegociado.toFixed(2)}`;

    // ▼▼▼ NOVO v5.6: Lógica de Desconto Duplo ▼▼▼
    
    // Desconto à Vista
    const descontoAVistaInput = document.getElementById('orc-desconto-final-perc');
    const descontoAVistaPerc = parseFloat(descontoAVistaInput?.value) || 0;
    uiState.orcamentoEmEdicao.descontoAVistaPerc = descontoAVistaPerc;
    const valorFinalAVista = totalNegociado * (1 - (descontoAVistaPerc / 100));
    document.getElementById('orc-valor-final-avista').textContent = `R$ ${valorFinalAVista.toFixed(2)}`;

    // Desconto Parcelado
    const descontoParceladoInput = document.getElementById('orc-desconto-parcelado-perc');
    const descontoParceladoPerc = parseFloat(descontoParceladoInput?.value) || 0;
    uiState.orcamentoEmEdicao.descontoParceladoPerc = descontoParceladoPerc;

    const parcelasInput = document.getElementById('orc-parcelas-select');
    const numParcelas = parseInt(parcelasInput?.value) || 1;
    uiState.orcamentoEmEdicao.numParcelas = numParcelas;

    const valorFinalParcelado = totalNegociado * (1 - (descontoParceladoPerc / 100));
    const valorDaParcela = valorFinalParcelado / numParcelas;

    document.getElementById('orc-valor-final-parcelado').textContent = `${numParcelas}x R$ ${valorDaParcela.toFixed(2)}`;
    
    // ▲▲▲ FIM DA MUDANÇA v5.6 ▲▲▲
};

app.saveOrcamento = async () => {
    const orc = uiState.orcamentoEmEdicao;
    // Pega os valores dos selects no momento de salvar
    orc.pacienteId = document.getElementById('orc-paciente-select').value;
    orc.medicoId = document.getElementById('orc-medico-select').value;
    
    if (!orc.pacienteId) return alert('Selecione um paciente.');
    if (!orc.medicoId) return alert('Selecione um médico.');
    
    const itensValidos = orc.itens.filter(i => i.tipo !== 'fase' && i.tipo !== 'protocolo_header');
    if (itensValidos.length === 0) return alert('Adicione ao menos um item ao orçamento.');

    // ▼▼▼ CORREÇÃO v5.6: Recalcula totais finais com novos campos ▼▼▼
    const { 
        totalAvulso, 
        totalNegociado, 
        valorFinalAVista, 
        valorFinalParcelado 
    } = app.recalculateTotals(
        orc.itens, 
        orc.descontoAVistaPerc, 
        orc.descontoParceladoPerc,
        orc.numParcelas
    );

    const novoOrcamento = {
        id: orc.id || app.generateOrcamentoId(),
        data: new Date().toISOString(),
        pacienteId: orc.pacienteId,
        medicoId: orc.medicoId,
        itens: orc.itens, 
        totalAvulso: totalAvulso,
        totalNegociado: totalNegociado,
        descontoAVistaPerc: orc.descontoAVistaPerc || 0,
        descontoParceladoPerc: orc.descontoParceladoPerc || 0,
        numParcelas: orc.numParcelas || 1,
        valorFinalAVista: valorFinalAVista,
        valorFinalParcelado: valorFinalParcelado
    };
    // ▲▲▲ FIM DA CORREÇÃO ▲▲▲

    const indice = appData.orcamentos.findIndex(o => o.id === novoOrcamento.id);
    if (indice >= 0) {
        appData.orcamentos[indice] = novoOrcamento;
    } else {
        appData.orcamentos.push(novoOrcamento);
    }

    await app.saveCollection('orcamentos');
    alert('Orçamento salvo com sucesso!');
    app.toggleOrcamentoList(true);
    app.renderOrcamentosList();
};

app.generateOrcamentoId = () => {
    const today = new Date();
    const year = today.getFullYear();
    const month = (today.getMonth() + 1).toString().padStart(2, '0');
    const day = today.getDate().toString().padStart(2, '0');
    
    const prefix = `${year}.${day}.${month}`; 
    
    const todayIds = appData.orcamentos
        .filter(o => o.id.startsWith(prefix))
        .map(o => parseInt(o.id.split('-')[1]) || 0);
        
    const nextNum = todayIds.length > 0 ? Math.max(...todayIds) + 1 : 1;
    
    return `${prefix}-${nextNum.toString().padStart(2, '0')}`;
};

/**
 * [FUNÇÃO ATUALIZADA v5.6]
 * - Calcula valores À Vista e Parcelado.
 */
app.recalculateTotals = (itens, descontoAVistaPerc, descontoParceladoPerc, numParcelas) => {
    let totalAvulso = 0, totalNegociado = 0;

    // v4.1: Guarda o estado "desligado" das fases
    const fasesDesligadas = new Set(
        itens.filter(i => i.tipo === 'fase' && i.desligado).map(i => i.faseId)
    );

    itens.forEach(item => {
        const isDesligado = item.desligado || (item.faseId && fasesDesligadas.has(item.faseId));

        if (item.tipo !== 'fase' && item.tipo !== 'protocolo_header' && !isDesligado) {
            totalAvulso += item.valorAvulso * item.qtd;
            totalNegociado += item.valorNegociado * item.qtd;
        }
    });
    
    const valorFinalAVista = totalNegociado * (1 - ((descontoAVistaPerc || 0) / 100));
    const valorFinalParcelado = totalNegociado * (1 - ((descontoParceladoPerc || 0) / 100));

    return { totalAvulso, totalNegociado, valorFinalAVista, valorFinalParcelado };
};

// -----------------------------------------------------------------------------
// ORÇAMENTO: EDITOR DE FASE (Modal v4.5)
// -----------------------------------------------------------------------------

/**
 * [NOVA FUNÇÃO v4.5]
 * Abre o modal para editar os itens de uma fase específica dentro do orçamento.
 */
app.openEditFaseModal = (faseId) => {
    uiState.orcamentoFaseEditandoId = faseId;
    const modal = document.getElementById('orc-edit-fase-modal');
    if (!modal) return;

    // Pega o header da fase para o título
    const faseHeader = uiState.orcamentoEmEdicao.itens.find(i => i.tipo === 'fase' && i.faseId === faseId);
    if (faseHeader) {
        document.getElementById('orc-edit-fase-title').textContent = `Editando Fase: ${faseHeader.nome}`;
    }

    // Popula o <select> com todos os itens (procs e kits)
    const select = document.getElementById('orc-edit-fase-select');
    select.innerHTML = app.getItemOptions(); // Reutiliza a função do Gerador de Protocolos
    select.value = '';

    // Renderiza a lista de itens atuais da fase
    app.renderEditFaseItens();

    modal.classList.remove('hidden');
    app.refreshIcons();
};

/**
 * [NOVA FUNÇÃO v4.5]
 * Fecha o modal de edição de fase e atualiza o carrinho principal.
 */
app.closeEditFaseModal = () => {
    const modal = document.getElementById('orc-edit-fase-modal');
    if (modal) {
        modal.classList.add('hidden');
    }
    uiState.orcamentoFaseEditandoId = null;

    // Atualiza o carrinho principal e os totais
    app.renderOrcamentoCart();
    app.updateOrcamentoSummary();
};

/**
 * [NOVA FUNÇÃO v4.5]
 * Renderiza a lista de itens *dentro* do modal de edição de fase.
 */
app.renderEditFaseItens = () => {
    const faseId = uiState.orcamentoFaseEditandoId;
    if (!faseId) return;

    const container = document.getElementById('orc-edit-fase-itens');
    const vazio = document.getElementById('orc-edit-fase-empty');
    
    // Pega apenas os itens (proc/kit) desta fase
    const itensDaFase = uiState.orcamentoEmEdicao.itens.filter(i => 
        i.faseId === faseId && (i.tipo === 'proc' || i.tipo === 'kit')
    );

    vazio.classList.toggle('hidden', itensDaFase.length > 0);
    let html = '';

    itensDaFase.forEach(item => {
        html += `
            <div class="flex justify-between items-center p-3 bg-gray-50 rounded-lg border">
                <span class="font-medium text-sm">${item.qtd}x ${item.nome}</span>
                <button type="button" class="btn-icon-danger" title="Remover" onclick="app.removeItemFromFaseInOrcamento('${item.id}')">
                    <i data-lucide="x" class="w-4 h-4"></i>
                </button>
            </div>
        `;
    });

    container.innerHTML = html;
    app.refreshIcons();
};

/**
 * [NOVA FUNÇÃO v4.5]
 * Adiciona um item (proc/kit) à fase que está sendo editada no modal.
 */
app.addItemToFaseInOrcamento = () => {
    const faseId = uiState.orcamentoFaseEditandoId;
    const faseHeader = uiState.orcamentoEmEdicao.itens.find(i => i.faseId === faseId && i.tipo === 'fase');
    if (!faseId || !faseHeader) return;

    const select = document.getElementById('orc-edit-fase-select');
    const valorSelecionado = select.value;
    if (!valorSelecionado) return;

    const tipo = valorSelecionado.charAt(0); // 'p' ou 'k'
    const id = valorSelecionado.substring(2);

    // Encontra o item base (proc ou kit)
    let itemBaseOrig;
    let novoItem = {
        id: app.generateId(),
        tipo: tipo === 'p' ? 'proc' : 'kit',
        qtd: 1,
        descItemPerc: 0,
        desligado: false,
        faseId: faseId,
        protocoloId: faseHeader.protocoloId // Herda o ID do protocolo
    };

    if (novoItem.tipo === 'proc') {
        itemBaseOrig = appData.procedimentos.find(x => x.id === id);
        novoItem.itemId = itemBaseOrig.id;
        novoItem.nome = itemBaseOrig.nome;
        novoItem.valorAvulso = itemBaseOrig.valorAvulso;
        novoItem.valorProtocolo = itemBaseOrig.valorProtocolo;
        novoItem.valorNegociado = itemBaseOrig.valorProtocolo;

    } else { // 'kit'
        itemBaseOrig = appData.kits.find(x => x.id === id);
        novoItem.itemId = itemBaseOrig.id;
        novoItem.nome = itemBaseOrig.nome;
        novoItem.valorAvulso = itemBaseOrig.valorOriginal;
        novoItem.valorProtocolo = itemBaseOrig.valorProtocolo;
        novoItem.valorNegociado = itemBaseOrig.valorProtocolo;
        novoItem.composicao = itemBaseOrig.itens;
    }

    // Acha o índice do último item desta fase para inserir depois
    const allItensFase = uiState.orcamentoEmEdicao.itens.filter(i => i.faseId === faseId);
    const ultimoItem = allItensFase[allItensFase.length - 1];
    const indiceParaInserir = uiState.orcamentoEmEdicao.itens.indexOf(ultimoItem) + 1;

    // Insere o novo item no array principal do orçamento
    uiState.orcamentoEmEdicao.itens.splice(indiceParaInserir, 0, novoItem);

    // Atualiza a lista *do modal*
    app.renderEditFaseItens();
    select.value = '';
};

/**
 * [NOVA FUNÇÃO v4.5]
 * Remove um item da fase que está sendo editada no modal.
 */
app.removeItemFromFaseInOrcamento = (itemId) => {
    // Apenas remove o item do array principal do orçamento
    uiState.orcamentoEmEdicao.itens = uiState.orcamentoEmEdicao.itens.filter(i => i.id !== itemId);
    
    // Atualiza a lista *do modal*
    app.renderEditFaseItens();
};
// =============================================================================
// FIM DO BLOCO DE ORÇAMENTO
// =============================================================================


// -----------------------------------------------------------------------------
// PACIENTES
// -----------------------------------------------------------------------------

app.handlePacienteSearch = (termo) => { 
    uiState.pacienteSearchTerm = (termo || '').toLowerCase(); 
    app.renderPacientes(); 
};

app.renderPacientes = () => { 
    const corpo = document.getElementById('lista-pacientes'); 
    const vazio = document.getElementById('empty-pacientes');
    if (!corpo || !vazio) return; 

    const lista = appData.pacientes
        .filter(p => p.nome.toLowerCase().includes(uiState.pacienteSearchTerm) || (p.telefone && p.telefone.includes(uiState.pacienteSearchTerm)))
        .sort((a,b) => a.nome.localeCompare(b.nome)); 

    vazio.classList.toggle('hidden', lista.length > 0); 
    
    let html = '';
    lista.forEach(p => { 
        html += `
        <tr class="hover:bg-trico-primary/5 transition-colors group">
            <td class="py-4 px-6"><p class="font-medium text-gray-800">${p.nome}</p></td>
            <td class="py-4 px-6 text-gray-600">${p.telefone || ''}</td>
            <td class="py-4 px-6 text-center flex justify-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                <button onclick="app.editPaciente('${p.id}')" class="btn-icon" title="Editar" type="button"><i data-lucide="pencil" class="w-4 h-4"></i></button>
                <button onclick="app.deletePaciente('${p.id}')" class="btn-icon-danger" title="Excluir" type="button"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
            </td>
        </tr>`; 
    }); 
    corpo.innerHTML = html;
    app.refreshIcons(); 
};

app.savePaciente = async () => { 
    const id = document.getElementById('paciente-id').value; 
    const paciente = { 
        id: id || app.generateId(), 
        nome: document.getElementById('paciente-nome').value, 
        telefone: document.getElementById('paciente-telefone').value 
    };
    
    if (!paciente.nome) return alert('O nome é obrigatório.');

    if(id) { 
        const indice = appData.pacientes.findIndex(x => x.id == id); 
        if(indice >=0) appData.pacientes[indice] = paciente; 
    } else { 
        appData.pacientes.push(paciente); 
    }
    
    app.renderPacientes(); 
    app.resetPacienteForm(); 
    await app.saveCollection('pacientes'); // Salva no DB
};

app.editPaciente = (id) => { 
    const paciente = appData.pacientes.find(x => x.id === id); 
    if(!paciente) return; 
    document.getElementById('paciente-id').value = paciente.id; 
    document.getElementById('paciente-nome').value = paciente.nome; 
    document.getElementById('paciente-telefone').value = paciente.telefone || ''; 
    document.getElementById('form-paciente-title').innerHTML = '<i data-lucide="pencil" class="w-5 h-5 text-trico-gold"></i><span>Editando Paciente</span>'; 
    document.getElementById('btn-cancel-paciente').classList.remove('hidden'); 
    app.refreshIcons(); 
    document.getElementById('paciente-nome').focus();
};

app.resetPacienteForm = () => { 
    document.getElementById('form-paciente').reset(); 
    document.getElementById('paciente-id').value = ''; 
    document.getElementById('form-paciente-title').innerHTML = '<i data-lucide="user-plus" class="w-5 h-5 text-trico-gold"></i><span>Novo Paciente</span>'; 
    document.getElementById('btn-cancel-paciente').classList.add('hidden'); 
    app.refreshIcons(); 
};

app.deletePaciente = async (id) => { 
    if(confirm('Excluir paciente?')) { 
        appData.pacientes = appData.pacientes.filter(p => p.id !== id); 
        app.renderPacientes(); 
        await app.saveCollection('pacientes'); // Salva no DB
    } 
};

// -----------------------------------------------------------------------------
// PROCEDIMENTOS (CATÁLOGO) (ATUALIZADO v5.6)
// -----------------------------------------------------------------------------

app.handleProcSearch = (termo) => { 
    uiState.procSearchTerm = (termo || '').toLowerCase(); 
    uiState.tabProcAtiva === 'simples' ? app.renderProcedimentos() : app.renderKits(); 
};

app.toggleProcTab = (qual) => { 
    uiState.tabProcAtiva = qual; 
    const isSimples = qual === 'simples'; 
    document.getElementById('tab-simples').classList.toggle('hidden', !isSimples); 
    document.getElementById('tab-kits').classList.toggle('hidden', isSimples); 
    app.updateTabStyles(isSimples); 
    if (!isSimples) app.atualizarSelectKit(); 
    app.handleProcSearch(uiState.procSearchTerm); 
};

app.updateTabStyles = (isSimples) => { 
    const botaoSimples = document.getElementById('tab-simples-btn');
    const botaoKits = document.getElementById('tab-kits-btn'); 
    botaoSimples.className = isSimples ? 'px-6 py-2 rounded-lg font-medium text-sm bg-white text-trico-primary shadow-sm transition-all' : 'px-6 py-2 rounded-lg font-medium text-sm text-gray-500 hover:text-trico-primary transition-all'; 
    botaoKits.className = !isSimples ? 'px-6 py-2 rounded-lg font-medium text-sm bg-white text-trico-primary shadow-sm transition-all' : 'px-6 py-2 rounded-lg font-medium text-sm text-gray-500 hover:text-trico-primary transition-all'; 
};

// --- NOVAS FUNÇÕES DE CÁLCULO v4.0 ---
app.calcularProcTotal = () => {
    const avulso = parseFloat(document.getElementById('proc-valor-avulso').value) || 0;
    const desconto = parseFloat(document.getElementById('proc-desconto-perc').value) || 0;
    const valorProtocolo = avulso * (1 - (desconto / 100));
    document.getElementById('proc-valor-protocolo').value = valorProtocolo.toFixed(2);
};

app.calcularProcDesconto = () => {
    const avulso = parseFloat(document.getElementById('proc-valor-avulso').value) || 0;
    const protocolo = parseFloat(document.getElementById('proc-valor-protocolo').value) || 0;
    if (avulso === 0) {
        document.getElementById('proc-desconto-perc').value = 0;
        return;
    }
    const desconto = ((avulso - protocolo) / avulso) * 100;
    document.getElementById('proc-desconto-perc').value = desconto.toFixed(1);
};
// --- FIM ---

app.renderProcedimentos = () => { 
    const corpo = document.getElementById('lista-proc-simples'); 
    const vazio = document.getElementById('empty-procs');
    if (!corpo || !vazio) return; 

    const lista = appData.procedimentos
        .filter(p => p.nome.toLowerCase().includes(uiState.procSearchTerm))
        .sort((a,b) => a.nome.localeCompare(b.nome)); 
        
    vazio.classList.toggle('hidden', lista.length > 0); 
    
    let html = '';
    lista.forEach(p => { 
        html += `<tr class="hover:bg-trico-primary/5 group">
            <td class="py-4 px-6"><p class="font-medium">${p.nome}</p><p class="text-xs text-gray-500">${p.desc||''}</p></td>
            <td class="py-4 px-6 text-right font-medium text-gray-600">R$ ${p.valorAvulso.toFixed(2)}</td>
            <td class="py-4 px-6 text-right font-medium text-trico-primary">R$ ${p.valorProtocolo.toFixed(2)}</td>
            <td class="py-4 px-6 text-center flex justify-center gap-2 opacity-0 group-hover:opacity-100">
                <button onclick="app.editProc('${p.id}')" class="btn-icon" title="Editar" type="button"><i data-lucide="pencil" class="w-4 h-4"></i></button>
                <button onclick="app.deleteProc('${p.id}')" class="btn-icon-danger" title="Excluir" type="button"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
            </td>
        </tr>`; 
    }); 
    corpo.innerHTML = html;
    app.refreshIcons(); 
};

app.saveProc = async () => { 
    const id = document.getElementById('proc-id').value;
    const nome = document.getElementById('proc-nome').value;
    const desc = document.getElementById('proc-desc').value;
    const valorAvulso = parseFloat(document.getElementById('proc-valor-avulso').value);
    const descontoPerc = parseFloat(document.getElementById('proc-desconto-perc').value) || 0;
    const valorProtocolo = parseFloat(document.getElementById('proc-valor-protocolo').value);
    
    if (isNaN(valorAvulso) || isNaN(valorProtocolo)) return alert('Informe um valor válido.');
    if (!nome) return alert('O nome é obrigatório.');

    const proc = { id: id || app.generateId(), nome, desc, valorAvulso, valorProtocolo, descontoPerc };
    let idParaSalvar = proc.id;

    if(id) { 
        const indice = appData.procedimentos.findIndex(x => x.id == id); 
        if(indice >=0) appData.procedimentos[indice] = proc; 
    } else { 
        appData.procedimentos.push(proc); 
    } 
    
    // ▼▼▼ NOVO v5.6: Sincronização em Cascata ▼▼▼
    // 1. Atualiza KITS que usam este procedimento (passando o NOVO valor AVULSO)
    let kitsAtualizados = app.syncKitPricesFromProc(idParaSalvar, valorAvulso);
    
    // 2. Atualiza PROTOCOLOS que usam este procedimento (passando o NOVO valor PROTOCOLO)
    let protosAtualizadosProc = app.syncProtocolPrices('proc', idParaSalvar, valorProtocolo);
    
    let protosAtualizadosKit = false;
    if (kitsAtualizados.length > 0) {
        // 3. Atualiza PROTOCOLOS que usam os KITS (que acabaram de ser atualizados)
        kitsAtualizados.forEach(kitId => {
            const kit = appData.kits.find(k => k.id === kitId);
            if (kit) {
                const kitProtosUpdated = app.syncProtocolPrices('kit', kit.id, kit.valorProtocolo);
                if (kitProtosUpdated) protosAtualizadosKit = true;
            }
        });
    }
    // ▲▲▲ FIM DA MUDANÇA ▲▲▲
    
    app.resetProcForm(); 
    app.renderProcedimentos(); 
    await app.saveCollection('procedimentos'); // Salva procedimentos

    // ▼▼▼ NOVO v5.6: Salva coleções atualizadas e mostra alerta ▼▼▼
    let savedCollections = [];
    let alertMsg = 'Procedimento salvo!';

    if (kitsAtualizados.length > 0) {
        await app.saveCollection('kits');
        savedCollections.push(`${kitsAtualizados.length} Kit(s)`);
    }
    if (protosAtualizadosProc || protosAtualizadosKit) {
        await app.saveCollection('protocolos');
        savedCollections.push('Protocolos');
    }

    if (savedCollections.length > 0) {
        alertMsg += ` ${savedCollections.join(' e ')} foram atualizados.`;
    }
    alert(alertMsg);
    // ▲▲▲ FIM DA MUDANÇA ▲▲▲
};

app.editProc = (id) => { 
    const p = appData.procedimentos.find(x => x.id === id); 
    if(!p) return; 
    document.getElementById('proc-id').value = p.id; 
    document.getElementById('proc-nome').value = p.nome; 
    document.getElementById('proc-desc').value = p.desc || ''; 
    document.getElementById('proc-valor-avulso').value = p.valorAvulso; 
    document.getElementById('proc-valor-protocolo').value = p.valorProtocolo;
    document.getElementById('proc-desconto-perc').value = p.descontoPerc || 0;
    
    document.getElementById('form-proc-title').innerHTML = '<i data-lucide="pencil" class="w-5 h-5 text-trico-gold"></i><span>Editando</span>'; 
    document.getElementById('btn-cancel-proc').classList.remove('hidden'); 
    app.refreshIcons(); 
    document.getElementById('proc-nome').focus();
};

app.resetProcForm = () => { 
    document.getElementById('form-proc-simples').reset(); 
    document.getElementById('proc-id').value = ''; 
    document.getElementById('form-proc-title').innerHTML = '<i data-lucide="plus-circle" class="w-5 h-5 text-trico-gold"></i><span>Novo</span>'; 
    document.getElementById('btn-cancel-proc').classList.add('hidden'); 
    app.refreshIcons(); 
};

app.deleteProc = async (id) => { 
    if(confirm('Excluir procedimento?')) { 
        appData.procedimentos = appData.procedimentos.filter(p => p.id !== id); 
        app.renderProcedimentos(); 
        await app.saveCollection('procedimentos'); // Salva no DB
    } 
};

// -----------------------------------------------------------------------------
// KITS (CATÁLOGO) (ATUALIZADO v4.0)
// -----------------------------------------------------------------------------

app.atualizarSelectKit = () => { 
    const select = document.getElementById('kit-add-select'); 
    if (!select) return;
    
    let optionsHtml = '<option value="">Selecione...</option>';
    // ▼▼▼ CORREÇÃO v5.7: Formato de moeda ▼▼▼
    appData.procedimentos.sort((a,b) => a.nome.localeCompare(b.nome))
        .forEach(p => { optionsHtml += `<option value="${p.id}">${p.nome} (${app.formatCurrency(p.valorAvulso)})</option>`; }); 
    // ▲▲▲ FIM DA CORREÇÃO ▲▲▲
    select.innerHTML = optionsHtml;
};

app.addItemToKit = () => { 
    const procedimentoId = document.getElementById('kit-add-select').value;
    const quantidade = parseInt(document.getElementById('kit-add-qtd').value) || 1; 
    if(!procedimentoId) return; 
    
    const proc = appData.procedimentos.find(x => x.id === procedimentoId); 
    if (!proc) return;
    
    // ▼▼▼ CORREÇÃO v5.6: Usa 'valorAvulso' do procedimento ▼▼▼
    uiState.kitEmEdicao.itens.push({
        procId: proc.id, 
        nome: proc.nome, 
        valorUnitario: proc.valorAvulso, // Usa o valor AVULSO
        qtd: quantidade, 
        totalItem: proc.valorAvulso * quantidade // Calcula com valor AVULSO
    }); 
    // ▲▲▲ FIM DA CORREÇÃO ▲▲▲
    
    app.renderKitItens(); 
    app.calcularKitTotal(); 
    document.getElementById('kit-add-qtd').value = 1;
    document.getElementById('kit-add-select').value = "";
};

app.renderKitItens = () => { 
    const ul = document.getElementById('kit-itens-list'); 
    if (!ul) return;
    
    let html = '';
    uiState.kitEmEdicao.itens.forEach((i, indice) => { 
        html += `<li class="flex justify-between text-sm bg-white p-2 rounded border border-gray-100">
            <span><b>${i.qtd}x</b> ${i.nome}</span>
            <div class="flex gap-3">
                <span class="text-gray-500">${app.formatCurrency(i.totalItem)}</span>
                <button onclick="app.removeItemKit(${indice})" class="text-red-400" type="button" title="Remover"><i data-lucide="x-circle" class="w-4 h-4"></i></button>
            </div>
        </li>`; 
    }); 
    ul.innerHTML = html;
    app.refreshIcons(); 
};

app.removeItemKit = (indice) => { 
    uiState.kitEmEdicao.itens.splice(indice, 1); 
    app.renderKitItens(); 
    app.calcularKitTotal(); 
};

// --- NOVAS FUNÇÕES DE CÁLCULO v4.0 ---
app.calcularKitTotal = () => { 
    const soma = uiState.kitEmEdicao.itens.reduce((acc, i) => acc + i.totalItem, 0); 
    // ▼▼▼ CORREÇÃO v5.7: Formato de moeda ▼▼▼
    document.getElementById('kit-valor-original').textContent = app.formatCurrency(soma); 
    // ▲▲▲ FIM DA CORREÇÃO ▲▲▲
    
    const desconto = parseFloat(document.getElementById('kit-desconto-perc')?.value) || 0; 
    // Atualiza o 'Valor Protocolo' (input numérico, mantém .toFixed)
    document.getElementById('kit-valor-protocolo').value = (soma * (1 - (desconto / 100))).toFixed(2); 
};

app.calcularKitDesconto = () => {
    const soma = uiState.kitEmEdicao.itens.reduce((acc, i) => acc + i.totalItem, 0); 
    if (soma === 0) {
        document.getElementById('kit-desconto-perc').value = 0;
        return;
    }
    const protocolo = parseFloat(document.getElementById('kit-valor-protocolo').value) || 0;
    const desconto = ((soma - protocolo) / soma) * 100;
    document.getElementById('kit-desconto-perc').value = desconto.toFixed(1);
};
// --- FIM ---

app.saveKit = async () => { 
    const id = document.getElementById('kit-id').value;
    const nome = document.getElementById('kit-nome').value;
    if (!nome) return alert('O nome do kit é obrigatório.');
    if (uiState.kitEmEdicao.itens.length === 0) return alert('Kit vazio.'); 
    
    const textoOriginal = document.getElementById('kit-valor-original').textContent || 'R$ 0,00';
    // Remove "R$ ", "." e troca "," por "."
    const valorOriginal = parseFloat(textoOriginal.replace('R$ ', '').replace(/\./g, '').replace(',', '.')) || 0;
    
    const valorProtocolo = parseFloat(document.getElementById('kit-valor-protocolo').value || '0') || 0;
    const descontoPerc = parseFloat(document.getElementById('kit-desconto-perc').value || '0') || 0;

    const kit = {
        id: id || app.generateId(),
        nome: nome,
        itens: uiState.kitEmEdicao.itens,
        valorOriginal: valorOriginal,
        valorProtocolo: valorProtocolo,
        descontoPerc: descontoPerc 
    };
    let idParaSalvar = kit.id;

    if(id) {
        const indice = appData.kits.findIndex(k => k.id === id);
        if (indice >= 0) appData.kits[indice] = kit;
    } else {
        appData.kits.push(kit);
    }
    
    // ▼▼▼ NOVO v5.6: Sincroniza preços dos protocolos ▼▼▼
    const protocolsUpdated = app.syncProtocolPrices('kit', idParaSalvar, kit.valorProtocolo);
    // ▲▲▲ FIM DA MUDANÇA ▲▲▲
    
    app.resetKitForm();
    app.renderKits(); 
    await app.saveCollection('kits');
    
    let alertMsg = 'Kit salvo!';
    if (protocolsUpdated) {
        await app.saveCollection('protocolos');
        alertMsg += ' Os protocolos salvos que usam este item foram atualizados.';
    }
    alert(alertMsg);
};

app.renderKits = () => { 
    const container = document.getElementById('lista-kits'); 
    const vazio = document.getElementById('empty-kits');
    if (!container || !vazio) return; 

    const lista = appData.kits
        .filter(k => k.nome.toLowerCase().includes(uiState.procSearchTerm))
        .sort((a,b) => a.nome.localeCompare(b.nome)); 
        
    vazio.classList.toggle('hidden', lista.length > 0); 
    
    let html = '';
    lista.forEach(k => { 
        const descr = k.itens.map(i => `${i.qtd}x ${i.nome}`).join(', '); 
        html += `<div class="card flex flex-col gap-2 p-4 hover:border-trico-gold/50">
            <div class="flex justify-between items-start">
                <div>
                    <h4 class="font-bold text-trico-primary">${k.nome}</h4>
                    <p class="text-xs text-gray-500 mt-1">${descr}</p>
                </div>
                <div class="text-right shrink-0 ml-4">
                    <span class="text-xs line-through text-gray-400">${app.formatCurrency(k.valorOriginal)}</span>
                    <span class="font-bold text-trico-gold block text-lg">${app.formatCurrency(k.valorProtocolo)}</span>
                    </div>
            </div>
            <div class="flex justify-end gap-2">
                <button onclick="app.editKit('${k.id}')" class="btn-icon" type="button" title="Editar"><i data-lucide="pencil" class="w-4 h-4"></i></button>
                <button onclick="app.deleteKit('${k.id}')" class="btn-icon-danger" type="button" title="Excluir"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
            </div>
        </div>`; 
    }); 
    container.innerHTML = html;
    app.refreshIcons(); 
};

app.editKit = (id) => {
    const kit = appData.kits.find(k => k.id === id);
    if (!kit) return;
    
    // Carrega dados para o formulário
    document.getElementById('kit-id').value = kit.id;
    document.getElementById('kit-nome').value = kit.nome;
    document.getElementById('kit-valor-protocolo').value = kit.valorProtocolo.toFixed(2);
    // ▼▼▼ CORREÇÃO v5.7: Formato de moeda ▼▼▼
    document.getElementById('kit-valor-original').textContent = app.formatCurrency(kit.valorOriginal);
    // ▲▲▲ FIM DA CORREÇÃO ▲▲▲
    
    document.getElementById('kit-desconto-perc').value = kit.descontoPerc || 0;

    // Carrega itens para o editor
    uiState.kitEmEdicao = JSON.parse(JSON.stringify(kit));
    app.renderKitItens();
    
    document.getElementById('btn-cancel-kit').classList.remove('hidden');
    document.getElementById('kit-nome').focus();
};

app.resetKitForm = () => {
    document.getElementById('form-kit').reset();
    document.getElementById('kit-id').value = '';
    uiState.kitEmEdicao = { itens: [] };
    app.renderKitItens();
    app.calcularKitTotal();
    document.getElementById('btn-cancel-kit').classList.add('hidden');
};

app.deleteKit = async (id) => { 
    if(confirm('Excluir kit?')) { 
        appData.kits = appData.kits.filter(k => k.id !== id); 
        app.renderKits(); 
        await app.saveCollection('kits');
    } 
};

// -----------------------------------------------------------------------------
// SINCRONIZAÇÃO DE PREÇOS (NOVO v5.6)
// -----------------------------------------------------------------------------

/**
 * [NOVA FUNÇÃO v5.6]
 * Sincroniza os preços de *Kits* quando um *Procedimento* é atualizado.
 * @param {string} procId - O ID do procedimento que foi atualizado.
 * @param {number} novoValorAvulso - O novo valorAvulso do procedimento.
 * @returns {Array<string>} - Retorna uma lista de IDs de kits que foram atualizados.
 */
app.syncKitPricesFromProc = (procId, novoValorAvulso) => {
    const kitsAtualizados = [];

    appData.kits.forEach(kit => {
        let kitPriceHasChanged = false;
        let novoValorOriginalKit = 0;

        kit.itens.forEach(item => {
            // Se o item no kit corresponde ao procedimento atualizado
            if (item.procId === procId) {
                if (item.valorUnitario !== novoValorAvulso) {
                    item.valorUnitario = novoValorAvulso;
                    kitPriceHasChanged = true;
                }
            }
            item.totalItem = item.valorUnitario * item.qtd;
            novoValorOriginalKit += item.totalItem;
        });

        // Se o preço de um item mudou, recalcula o preço final do kit
        if (kitPriceHasChanged) {
            kit.valorOriginal = novoValorOriginalKit;
            // Recalcula o valor de protocolo mantendo o desconto salvo
            kit.valorProtocolo = kit.valorOriginal * (1 - ((kit.descontoPerc || 0) / 100));
            kitsAtualizados.push(kit.id);
        }
    });

    return kitsAtualizados; // Retorna IDs dos kits afetados
};


/**
 * [NOVA FUNÇÃO v5.6]
 * Sincroniza os preços dos Protocolos Salvos quando um Procedimento ou Kit é atualizado.
 * @param {string} tipo - 'proc' ou 'kit'
 * @param {string} itemId - O ID do procedimento ou kit que foi atualizado.
 * @param {number} novoValor - O novo valorProtocolo.
 * @returns {boolean} - Retorna true se algum protocolo foi de fato atualizado.
 */
app.syncProtocolPrices = (tipo, itemId, novoValor) => {
    let protocolsUpdated = false;
    const keyToFind = (tipo === 'proc') ? 'procId' : 'kitId';

    appData.protocolos.forEach(protocolo => {
        protocolo.fases.forEach(fase => {
            fase.itens.forEach(item => {
                // Se o item na fase corresponde ao item atualizado
                if (item.tipo === tipo && item[keyToFind] === itemId) {
                    // Se o valor for diferente, atualiza
                    if (item.valorUnitario !== novoValor) {
                        item.valorUnitario = novoValor;
                        protocolsUpdated = true;
                    }
                }
            });
        });
    });

    return protocolsUpdated;
};

// -----------------------------------------------------------------------------
// PROTOCOLOS (v4.4 - ATUALIZADO)
// -----------------------------------------------------------------------------

app.addFase = () => { 
    uiState.protocoloEmEdicao.fases.push({ 
        id: app.generateId(), 
        nome: `Fase ${uiState.protocoloEmEdicao.fases.length + 1}`, 
        duracao: 30, 
        desc: '', 
        itens: [] 
    }); 
    app.renderFases(); 
    app.updateProtocoloSummary(); 
};

app.removeFase = (id) => { 
    if(confirm('Remover fase?')) { 
        uiState.protocoloEmEdicao.fases = uiState.protocoloEmEdicao.fases.filter(f => f.id !== id); 
        app.renderFases(); 
        app.updateProtocoloSummary(); 
    } 
};

/**
 * [FUNÇÃO ATUALIZADA v4.2]
 * - Campo 'Objetivo da Fase' agora é um <textarea>
 */
app.renderFases = () => { 
    const container = document.getElementById('fases-container'); 
    if (!container) return; 
    
    const itemOptionsHtml = app.getItemOptions();
    let fasesHtml = '';

    uiState.protocoloEmEdicao.fases.forEach((f, indice) => { 
        const faseInputId = `fase-nome-${f.id}`;
        const objetivoInputId = `fase-objetivo-${f.id}`;
        
        fasesHtml += `<div class="card border-l-4 border-trico-gold">
            
            <div class="flex justify-between mb-4">
                <h3 id="fase-header-${f.id}" class="text-lg font-bold text-trico-primary flex gap-2 items-center">
                    <span class="bg-trico-primary text-trico-gold w-8 h-8 rounded-full flex items-center justify-center text-sm shrink-0">${indice+1}</span>
                    <span>${f.nome}</span>
                    <span class="text-gray-500 font-normal text-sm ml-2 whitespace-nowrap">(${f.duracao} dias)</span>
                </h3>
                <button onclick="app.removeFase('${f.id}')" class="text-gray-400 hover:text-red-500" type="button" title="Excluir Fase"><i data-lucide="x" class="w-5 h-5"></i></button>
            </div>

            <div class="grid grid-cols-3 gap-4 mb-4 bg-gray-50 p-4 rounded-lg">
                <div class="col-span-1">
                    <label class="input-label">Nome da Fase</label>
                    <input id="${faseInputId}" class="input-std font-medium text-trico-primary" value="${f.nome}" onchange="app.updateFase('${f.id}','nome',this.value, true)">
                </div>
                <div class="col-span-1">
                    <label class="input-label">Duração (dias)</label>
                    <input type="number" class="input-std" value="${f.duracao}" onchange="app.updateFase('${f.id}','duracao',this.value, true)">
                </div>
                <div class="col-span-3">
                    <label class="input-label">Objetivo da Fase</label>
                    <textarea id="${objetivoInputId}" class="input-std" rows="3" oninput="app.updateFase('${f.id}','desc',this.value)">${f.desc}</textarea>
                </div>
            </div>
            <div class="border-t pt-4">
                <div class="flex gap-2 mb-3">
                    <select id="sel-${f.id}" class="input-std flex-[3]">${itemOptionsHtml}</select>
                    <input type="number" id="qtd-${f.id}" class="input-std w-20 text-center" value="1" min="1">
                    <button onclick="app.addItemToFase('${f.id}')" class="btn-secondary !px-3" type="button" title="Adicionar"><i data-lucide="plus" class="w-4 h-4"></i></button>
                </div>
                <ul id="list-${f.id}" class="space-y-2 mb-3"></ul>
                <div class="text-right text-sm bg-gray-50 p-2 rounded">Subtotal: <span id="sub-${f.id}" class="font-bold text-trico-primary">R$ 0,00</span></div>
            </div>
        </div>`; 
        setTimeout(() => app.renderFaseItens(f.id), 0); 
    }); 
    
    container.innerHTML = fasesHtml;
    app.refreshIcons(); 
};

/**
 * [FUNÇÃO ATUALIZADA v4.0]
 * - Usa 'valorProtocolo' para popular o select de itens
 */
app.getItemOptions = () => { 
    let opcoes = '<option value="">Adicionar item...</option><optgroup label="Procedimentos">'; 
    // ▼▼▼ CORREÇÃO v5.7: Formato de moeda ▼▼▼
    appData.procedimentos.sort((a,b) => a.nome.localeCompare(b.nome))
        .forEach(p => { opcoes += `<option value="p-${p.id}">${p.nome} (${app.formatCurrency(p.valorProtocolo)})</option>`; }); 
    opcoes += '</optgroup><optgroup label="Kits">'; 
    appData.kits.sort((a,b) => a.nome.localeCompare(b.nome))
        .forEach(k => { opcoes += `<option value="k-${k.id}">${k.nome} (${app.formatCurrency(k.valorProtocolo)})</option>`; }); 
    // ▲▲▲ FIM DA CORREÇÃO ▲▲▲
    return opcoes + '</optgroup>'; 
};

app.updateFase = (faseId, campo, valor, updateHeader = false) => { 
    const fase = uiState.protocoloEmEdicao.fases.find(x => x.id === faseId); 
    if(!fase) return;
    
    fase[campo] = (campo === 'duracao') ? (parseInt(valor) || 0) : valor; 
    
    if(campo === 'duracao') {
        app.updateProtocoloSummary(); 
    }
    
    // Atualiza o header da fase dinamicamente se 'nome' or 'duracao' mudar
    if (updateHeader) {
        const header = document.getElementById(`fase-header-${fase.id}`);
        if (header) {
            const indice = uiState.protocoloEmEdicao.fases.findIndex(x => x.id === faseId);
            header.innerHTML = `
                <span class="bg-trico-primary text-trico-gold w-8 h-8 rounded-full flex items-center justify-center text-sm shrink-0">${indice+1}</span>
                <span>${fase.nome}</span>
                <span class="text-gray-500 font-normal text-sm ml-2 whitespace-nowrap">(${fase.duracao} dias)</span>
            `;
        }
    }
};

/**
 * [FUNÇÃO ATUALIZADA v4.0]
 * - Usa 'valorProtocolo' ao adicionar itens
 */
app.addItemToFase = (faseId) => { 
    const valorSelecionado = document.getElementById(`sel-${faseId}`).value;
    const quantidade = parseInt(document.getElementById(`qtd-${faseId}`).value) || 1; 
    if(!valorSelecionado) return; 

    const tipo = valorSelecionado.charAt(0);
    const id = valorSelecionado.substring(2); 
    let item = { qtd: quantidade, tipo: tipo === 'p' ? 'proc' : 'kit' }; 

    if(tipo === 'p') { 
        const proc = appData.procedimentos.find(x => x.id === id); 
        item = {...item, procId: proc.id, nome: proc.nome, valorUnitario: proc.valorProtocolo}; 
    } else { 
        const kit = appData.kits.find(x => x.id === id); 
        item = {...item, kitId: kit.id, nome: kit.nome, valorUnitario: kit.valorProtocolo, composicao: kit.itens}; 
    } 
    
    uiState.protocoloEmEdicao.fases.find(x => x.id === faseId).itens.push(item); 
    app.renderFaseItens(faseId); 
    app.updateProtocoloSummary(); 
};

app.renderFaseItens = (faseId) => { 
    const fase = uiState.protocoloEmEdicao.fases.find(x => x.id === faseId);
    const ul = document.getElementById(`list-${faseId}`); 
    if (!fase || !ul) return; 

    let html = '';
    let subtotal = 0; 
    fase.itens.forEach((i, indice) => { 
        subtotal += i.qtd * i.valorUnitario; 
        const composicao = i.tipo === 'kit' ? `<div class="text-xs text-gray-400 mt-0.5 ml-2">Contém: ${i.composicao.map(c => `${c.qtd}x ${c.nome}`).join(', ')}</div>` : ''; 
        html += `<li class="flex justify-between items-start text-sm py-2 px-3 hover:bg-gray-50 rounded border border-gray-100">
            <div><span class="font-medium"><b>${i.qtd}x</b> ${i.nome}</span>${composicao}</div>
            <div class="flex items-center gap-3 shrink-0 ml-4">
                <span class="text-gray-500">${app.formatCurrency(i.qtd * i.valorUnitario)}</span>
                <button onclick="app.removeItemFromFase('${faseId}', ${indice})" class="text-red-300 hover:text-red-500" type="button" title="Remover"><i data-lucide="x-circle" class="w-4 h-4"></i></button>
            </div>
        </li>`; 
    }); 
    
    ul.innerHTML = html;
    // ▼▼▼ CORREÇÃO v5.7: Formato de moeda ▼▼▼
    document.getElementById(`sub-${faseId}`).textContent = app.formatCurrency(subtotal); 
    // ▲▲▲ FIM DA CORREÇÃO ▲▲▲
    app.refreshIcons(); 
};

app.removeItemFromFase = (faseId, indice) => { 
    uiState.protocoloEmEdicao.fases.find(x => x.id === faseId).itens.splice(indice, 1); 
    app.renderFaseItens(faseId); 
    app.updateProtocoloSummary(); 
};

app.updateProtocoloSummary = () => { 
    let dias = 0, total = 0; 
    uiState.protocoloEmEdicao.fases.forEach(f => { 
        dias += (parseInt(f.duracao) || 0); 
        f.itens.forEach(i => { total += (i.qtd * i.valorUnitario); }); 
    }); 
    document.getElementById('resumo-duracao').textContent = `${dias} dias`; 
    // ▼▼▼ CORREÇÃO v5.7: Formato de moeda ▼▼▼
    document.getElementById('resumo-valor-final').textContent = app.formatCurrency(total); 
    // ▲▲▲ FIM DA CORREÇÃO ▲▲▲
};

/**
 * [FUNÇÃO ATUALIZADA v4.4]
 * - Adiciona 'categoria'
 */
app.saveProtocolo = async () => { 
    const prot = uiState.protocoloEmEdicao;
    // AGORA 'prot.nome' ESTARÁ CORRETO
    if (!prot.nome) return alert('Nome obrigatório.'); 
    if (prot.fases.length === 0) return alert('Adicione fases.'); 
    
    // v4.4: Pega a categoria do input
    const categoria = document.getElementById('proto-categoria').value;
    const desc = document.getElementById('proto-desc').value; // v5.1: Garante que a descrição seja salva

    const protocolo = {
        ...prot,
        id: prot.id || app.generateId(),
        categoria: categoria, // v4.4
        desc: desc, // v5.1
    };
    
    const indice = appData.protocolos.findIndex(x => x.id === protocolo.id); 
    if(indice >= 0) {
        appData.protocolos[indice] = protocolo; // Atualiza
    } else {
        appData.protocolos.push(protocolo); // Adiciona
    }
    
    await app.saveCollection('protocolos'); 
    alert('Protocolo salvo!'); 
    app.toggleProtocolList(true); // Mostra a lista após salvar
};

/**
 * [FUNÇÃO ATUALIZADA v4.4]
 * - Limpa o campo 'categoria'
 */
app.novoProtocolo = () => { 
    // Limpa o objeto de edição
    uiState.protocoloEmEdicao = {id: null, nome: '', categoria: '', desc: '', indicacao: '', beneficios: '', consequencias: '', fases: []}; 
    
    // Limpa os campos do formulário
    document.getElementById('proto-nome').value = ''; 
    document.getElementById('proto-categoria').value = ''; // v4.4
    document.getElementById('proto-desc').value = ''; 
    document.getElementById('proto-indicacao').value = '';
    document.getElementById('proto-beneficios').value = '';
    document.getElementById('proto-consequencias').value = '';
    
    app.renderFases(); // Limpa as fases na UI
    app.updateProtocoloSummary();
    app.toggleProtocolList(false); // Mostra o builder
    app.addFase(); // Adiciona a primeira fase
};

app.toggleProtocolList = (mostrar) => { 
    const builder = document.getElementById('protocolo-builder');
    const lista = document.getElementById('protocolo-list-view'); 
    
    // BUG CORRIGIDO (v3.2): A lógica estava invertida
    if(mostrar) {
        app.renderProtocolList(); // Atualiza a lista antes de mostrar
        builder.classList.add('hidden');
        lista.classList.remove('hidden');
    } else {
        builder.classList.remove('hidden');
        lista.classList.add('hidden');
    }
    
    app.refreshIcons();
};

// ▼▼▼ FUNÇÕES NOVAS v3.5 (Search/Pagination) ▼▼▼
app.setProtocoloSearch = (termo) => {
    uiState.protocoloSearchTerm = (termo || '').toLowerCase();
    uiState.protocolosPage = 1;
    app.renderProtocolList();
};

app.changeProtocolosPage = (delta) => {
    const totalPages = Math.max(1, Math.ceil(app.getFilteredProtocolos().length / uiState.protocolosRowsPerPage));
    let proxima = uiState.protocolosPage + delta;
    if (proxima < 1) proxima = 1;
    if (proxima > totalPages) proxima = totalPages;
    uiState.protocolosPage = proxima;
    app.renderProtocolList();
};

/**
 * [FUNÇÃO ATUALIZADA v4.4]
 * - Adiciona 'categoria' na busca
 */
app.getFilteredProtocolos = () => {
    const termo = uiState.protocoloSearchTerm;
    // Ordem alfabética, como solicitado
    const lista = [...appData.protocolos].sort((a, b) => a.nome.localeCompare(b.nome));
    if (!termo) return lista;
    return lista.filter((p) => {
        return p.nome.toLowerCase().includes(termo) || 
               (p.desc && p.desc.toLowerCase().includes(termo)) ||
               (p.categoria && p.categoria.toLowerCase().includes(termo)); // v4.4
    });
};
// ▲▲▲ FIM DAS NOVAS FUNÇÕES ▲▲▲

/**
 * [FUNÇÃO ATUALIZADA v5.6]
 * - Exibe 'categoria' no lugar de 'desc'
 * - Adiciona botão "Duplicar"
 */
app.renderProtocolList = () => { 
    const container = document.getElementById('lista-protocolos-salvos'); // Agora é um <tbody>
    const vazio = document.getElementById('empty-protocolos');
    const range = document.getElementById('protocolos-range');
    const rotuloPagina = document.getElementById('protocolos-page-label');
    if (!container || !vazio || !range || !rotuloPagina) return; 

    // Aplicar filtro e paginação
    const filtrados = app.getFilteredProtocolos();
    const total = filtrados.length;
    const porPagina = uiState.protocolosRowsPerPage;
    if (uiState.protocolosPage > Math.max(1, Math.ceil(total / porPagina))) {
        uiState.protocolosPage = 1;
    }
    const pagina = uiState.protocolosPage;
    
    const inicio = (pagina - 1) * porPagina;
    const fim = Math.min(inicio + porPagina, total);
    const itensPagina = filtrados.slice(inicio, fim);
    
    vazio.classList.toggle('hidden', itensPagina.length > 0);
    
    let html = '';
    itensPagina.forEach(p => { 
        let total = 0; 
        p.fases.forEach(f => { f.itens.forEach(i => { total += i.qtd * i.valorUnitario; }); }); 
        
        html += `
        <tr class="hover:bg-trico-primary/5 group">
            <td class="px-6 py-3 font-medium text-trico-primary">${p.nome}</td>
            <td class="px-6 py-3 text-sm text-gray-600 truncate" title="${p.categoria || ''}">${p.categoria || '-'}</td>
            <td class="px-6 py-3 text-sm text-gray-600">${p.fases.length}</td>
            <td class="px-6 py-3 text-sm text-gray-800 font-semibold text-right">${app.formatCurrency(total)}</td>
            <td class="px-6 py-3 text-center">
                <div class="flex justify-center gap-2">
                    <button class="btn-icon" type="button" title="Duplicar" onclick="event.stopPropagation(); app.duplicarProtocolo('${p.id}')"><i data-lucide="copy" class="w-4 h-4"></i></button>
                    <button class="btn-icon" type="button" title="Editar" onclick="app.loadProtocolo('${p.id}')"><i data-lucide="pencil" class="w-4 h-4"></i></button>
                    <button onclick="event.stopPropagation(); app.deleteProtocolo('${p.id}')" class="btn-icon-danger" type="button" title="Excluir"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
                </div>
            </td>
        </tr>`; 
    }); 
    container.innerHTML = html;
    
    range.textContent = total > 0 ? `Mostrando ${inicio + 1}-${fim} de ${total}` : 'Nenhum resultado';
    rotuloPagina.textContent = `Página ${pagina}`;

    app.refreshIcons(); 
};

/**
 * [FUNÇÃO ATUALIZADA v4.4]
 * - Carrega 'categoria'
 */
app.loadProtocolo = (id) => { 
    const p = appData.protocolos.find(x => x.id === id); 
    if(!p) return; 
    
    // Clona o protocolo para edição
    uiState.protocoloEmEdicao = JSON.parse(JSON.stringify(p)); 
    
    // Garante que os novos campos existam se for um protocolo antigo
    uiState.protocoloEmEdicao.categoria = p.categoria || ''; // v4.4
    uiState.protocoloEmEdicao.indicacao = p.indicacao || '';
    uiState.protocoloEmEdicao.beneficios = p.beneficios || '';
    uiState.protocoloEmEdicao.consequencias = p.consequencias || '';
    
    // Preenche o formulário
    document.getElementById('proto-nome').value = p.nome; 
    document.getElementById('proto-categoria').value = p.categoria || ''; // v4.4
    document.getElementById('proto-desc').value = p.desc || ''; 
    document.getElementById('proto-indicacao').value = p.indicacao || '';
    document.getElementById('proto-beneficios').value = p.beneficios || '';
    document.getElementById('proto-consequencias').value = p.consequencias || '';
    
    app.renderFases(); 
    app.updateProtocoloSummary(); 
    app.toggleProtocolList(false); // Mostra o builder
};

/**
 * [NOVA FUNÇÃO v5.6]
 * Duplica um protocolo salvo.
 */
app.duplicarProtocolo = async (id) => {
    const original = appData.protocolos.find(p => p.id === id);
    if (!original) return;

    // Cria uma cópia profunda
    const copia = JSON.parse(JSON.stringify(original));
    
    // Modifica a cópia
    copia.id = app.generateId();
    copia.nome = `${original.nome} (Cópia)`;

    // Adiciona ao array
    appData.protocolos.push(copia);
    
    // Atualiza a UI e o DB
    app.renderProtocolList();
    await app.saveCollection('protocolos');
};


app.deleteProtocolo = async (id) => { 
    if(confirm('Excluir protocolo?')) { 
        appData.protocolos = appData.protocolos.filter(p => p.id !== id); 
        app.renderProtocolList(); // Atualiza UI
        await app.saveCollection('protocolos'); // Salva no DB
    } 
};

// =============================================================================
// SEÇÃO DE TEXTOS (ATUALIZADA v3.9 / v4.3 Layout)
// =============================================================================

// ▼▼▼ FUNÇÕES NOVAS v3.9 (Search/Pagination) ▼▼▼
app.setTextoSearch = (termo) => {
    uiState.textoSearchTerm = (termo || '').toLowerCase();
    uiState.textosPage = 1;
    app.renderTextosList();
};

app.changeTextosPage = (delta) => {
    const totalPages = Math.max(1, Math.ceil(app.getFilteredTextos().length / uiState.textosRowsPerPage));
    let proxima = uiState.textosPage + delta;
    if (proxima < 1) proxima = 1;
    if (proxima > totalPages) proxima = totalPages;
    uiState.textosPage = proxima;
    app.renderTextosList();
};

app.getFilteredTextos = () => {
    const termo = uiState.textoSearchTerm;
    // Ordem alfabética por Título
    const lista = [...appData.textos].sort((a, b) => (a.titulo || '').localeCompare(b.titulo || ''));
    if (!termo) return lista;
    return lista.filter((t) => {
        return (t.titulo && t.titulo.toLowerCase().includes(termo)) || 
               (t.conteudo && t.conteudo.toLowerCase().includes(termo));
    });
};
// ▲▲▲ FIM DAS NOVAS FUNÇÕES ▲▲▲

/**
 * [FUNÇÃO REESCRITA v4.3]
 * - Renderiza como CARDS (não mais tabela)
 * - Usa paginação e busca
 */
app.renderTextosList = () => {
    const container = document.getElementById('lista-textos'); // Agora é um <div>
    const vazio = document.getElementById('empty-textos');
    const range = document.getElementById('textos-range');
    const rotuloPagina = document.getElementById('textos-page-label');
    if (!container || !vazio || !range || !rotuloPagina) return;

    const filtrados = app.getFilteredTextos();
    const total = filtrados.length;
    const porPagina = uiState.protocolosRowsPerPage;
    if (uiState.textosPage > Math.max(1, Math.ceil(total / porPagina))) {
        uiState.textosPage = 1;
    }
    const pagina = uiState.textosPage;

    const inicio = (pagina - 1) * porPagina;
    const fim = Math.min(inicio + porPagina, total);
    const itensPagina = filtrados.slice(inicio, fim);

    vazio.classList.toggle('hidden', itensPagina.length > 0);

    let html = '';
    
    // ▼▼▼ INÍCIO DA ALTERAÇÃO (Layout Card) ▼▼▼
    itensPagina.forEach(texto => {
        html += `
            <div class="card p-4 flex flex-col sm:flex-row justify-between sm:items-start group">
                
                <div class="flex-1 pr-4 mb-3 sm:mb-0">
                    <h4 class="font-bold text-trico-primary">${texto.titulo}</h4>
                    
                    <p class="text-sm text-gray-600 mt-1 whitespace-pre-wrap">${texto.conteudo}</p>
                </div>
                
                <div class="flex gap-2 shrink-0">
                    <button class="btn-icon" onclick="app.editTexto('${texto.id}')" title="Editar">
                        <i data-lucide="pencil" class="w-4 h-4"></i>
                    </button>
                    <button class="btn-icon-danger" onclick="app.deleteTexto('${texto.id}')" title="Excluir">
                        <i data-lucide="trash-2" class="w-4 h-4"></i>
                    </button>
                </div>
    
            </div>
        `;
    });
    // ▲▲▲ FIM DA ALTERAÇÃO ▲▲▲
    
    container.innerHTML = html;

    range.textContent = total > 0 ? `Mostrando ${inicio + 1}-${fim} de ${total}` : 'Nenhum resultado';
    rotuloPagina.textContent = `Página ${pagina}`;

    app.refreshIcons();
};

/**
 * [FUNÇÃO ATUALIZADA v3.9]
 * - Salva Título e Conteúdo (Tipo removido)
 */
app.saveTexto = async () => {
    const id = document.getElementById('texto-id').value;
    const titulo = document.getElementById('texto-titulo').value;
    const conteudo = document.getElementById('texto-conteudo').value;

    if (!titulo || !conteudo) {
        return alert('Título e Conteúdo são obrigatórios.');
    }

    const texto = {
        id: id || app.generateId(),
        titulo: titulo,
        conteudo: conteudo
        // 'tipo' não é mais salvo
    };

    if (id) {
        // Editando
        const indice = appData.textos.findIndex(t => t.id === id);
        if (indice >= 0) appData.textos[indice] = texto;
    } else {
        // Novo
        appData.textos.push(texto);
    }

    await app.saveCollection('textos');
    app.resetTextoForm();
    app.renderTextosList();
};

/**
 * [FUNÇÃO ATUALIZADA v3.9]
 * - Carrega Título e Conteúdo (Tipo removido)
 */
app.editTexto = (id) => {
    const texto = appData.textos.find(t => t.id === id);
    if (!texto) return;

    uiState.textoEditandoId = id;
    document.getElementById('texto-id').value = texto.id;
    document.getElementById('texto-titulo').value = texto.titulo;
    document.getElementById('texto-conteudo').value = texto.conteudo;
    // Campo 'texto-tipo' não existe mais
    
    document.getElementById('btn-cancel-texto').classList.remove('hidden');
    document.getElementById('texto-titulo').focus();
};

/**
 * [FUNÇÃO ATUALIZADA v3.9]
 * - Reseta o novo formulário simples
 */
app.resetTextoForm = () => {
    uiState.textoEditandoId = null;
    document.getElementById('form-texto').reset();
    document.getElementById('texto-id').value = '';
    document.getElementById('btn-cancel-texto').classList.add('hidden');
};

app.deleteTexto = async (id) => {
    if (!confirm('Excluir este texto?')) return;
    
    appData.textos = appData.textos.filter(t => t.id !== id);
    await app.saveCollection('textos');
    app.renderTextosList();
    
    // Se estava editando este texto, reseta o form
    if (uiState.textoEditandoId === id) {
        app.resetTextoForm();
    }
};


// -----------------------------------------------------------------------------
// CONFIGURAÇÕES E MÉDICOS
// -----------------------------------------------------------------------------

app.renderMedicos = () => { 
    const lista = document.getElementById('lista-medicos'); 
    const vazio = document.getElementById('empty-medicos');
    if (!lista || !vazio) return; 
    
    const medicos = appData.medicos; 
    vazio.classList.toggle('hidden', medicos.length > 0); 
    
    let html = '';
    medicos.forEach(m => { 
        html += `<li class="py-3 flex justify-between items-center group">
        <div>
            <p class="font-medium text-trico-primary">${m.nome}</p>
            <p class="text-xs text-gray-500 bg-gray-100 px-2 py-0.5 rounded-md w-fit mt-1">${m.crm}</p>
        </div>
        <button onclick="app.deleteMedico('${m.id}')" class="btn-icon-danger opacity-0 group-hover:opacity-100" type="button" title="Remover"><i data-lucide="x" class="w-4 h-4"></i></button>
    </li>`; 
    }); 
    lista.innerHTML = html;
    app.refreshIcons(); 
};

app.addMedico = async () => { 
    const inputNome = document.getElementById('medico-nome');
    const inputCrm = document.getElementById('medico-crm');
    
    if(inputNome.value.trim()){
        appData.medicos.push({
            id: app.generateId(), 
            nome: inputNome.value.trim(), 
            crm: inputCrm.value.trim()
        }); 
        inputNome.value = ''; 
        inputCrm.value = ''; 
        app.renderMedicos(); 
        await app.saveCollection('medicos');
    }
};

app.deleteMedico = async (id) => { 
    appData.medicos = appData.medicos.filter(m => m.id !== id); 
    app.renderMedicos(); 
    await app.saveCollection('medicos');
};

app.saveConfig = async () => { 
    appData.config = {
        nome: document.getElementById('conf-nome').value, 
        logoUrl: document.getElementById('conf-logo').value, 
        tel: document.getElementById('conf-tel').value, 
        wpp: document.getElementById('conf-wpp').value, 
        end1: document.getElementById('conf-end1').value, 
        end2: document.getElementById('conf-end2').value
    }; 
    app.updateLogoPreview(appData.config.logoUrl); 
    await app.saveConfigData();
    alert('Configurações salvas!'); 
};

app.populateConfigInputs = () => { 
    const c = appData.config; 
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.value = v || ''; }
    set('conf-nome', c.nome);
    set('conf-logo', c.logoUrl);
    set('conf-tel', c.tel);
    set('conf-wpp', c.wpp);
    set('conf-end1', c.end1);
    set('conf-end2', c.end2);
};

app.updateLogoPreview = (url) => { 
    const imagem = document.getElementById('header-logo');
    const placeholder = document.getElementById('header-logo-placeholder');
    if (!imagem || !placeholder) return;
    
    if(url && url.length > 10){ 
        imagem.src = url; 
        imagem.classList.remove('hidden'); 
        placeholder.classList.add('hidden'); 
    } else { 
        imagem.classList.add('hidden'); 
        placeholder.classList.remove('hidden'); 
    } 
};

// -----------------------------------------------------------------------------
// INICIALIZAÇÃO DO APP
// -----------------------------------------------------------------------------
window.app = app;
document.addEventListener('DOMContentLoaded', app.init);

// =============================================================================
// SEÇÃO DE IMPRESSÃO (v5.6 - Mídia Print CORRIGIDO)
// =============================================================================

/**
 * [NOVA FUNÇÃO v5.7]
 * Formata um número para o padrão de moeda BRL (R$ 1.000,00).
 */
app.formatCurrency = (value) => {
    if (isNaN(value)) value = 0;
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
};

/**
 * Fecha a visualização de impressão.
 */
app.fecharImpressao = () => {
    const printView = document.getElementById('print-view');
    if (printView) {
        printView.classList.add('hidden');
    }
};

/**
 * Aciona a caixa de diálogo de impressão do navegador.
 */
app.iniciarImpressao = () => {
    window.print();
};

/**
 * [FUNÇÃO ATUALIZADA v5.5]
 * Ponto de entrada: Adiciona classe 'summary-mode' se for resumido.
 * @param {string} orcamentoId - O ID do orçamento a ser visualizado.
 * @param {boolean} isResumido - Flag para impressão resumida.
 */
app.abrirVisualizacao = (orcamentoId, isResumido = false) => {
    const orcamento = appData.orcamentos.find(o => o.id === orcamentoId);
    if (!orcamento) {
        alert('Erro: Orçamento não encontrado.');
        return;
    }

    const printView = document.getElementById('print-view');
    if (!printView) return;

    // ▼▼▼ NOVO v5.5: Adiciona/Remove classe para modo resumido ▼▼▼
    if (isResumido) {
        printView.classList.add('summary-mode');
    } else {
        printView.classList.remove('summary-mode');
    }
    // ▲▲▲ FIM DA MUDANÇA ▲▲▲

    // Chama a função principal para construir o HTML
    app.gerarImpressao(orcamento);

    // Mostra a tela de impressão
    printView.classList.remove('hidden');
    
    app.refreshIcons();
};

/**
 * [FUNÇÃO REESCRITA v5.6]
 * Constrói o HTML do layout 'mdia.html' com base nos dados do orçamento.
 * @param {object} orcamento - O objeto do orçamento salvo.
 */
app.gerarImpressao = (orcamento) => {
    const config = appData.config;
    const paciente = appData.pacientes.find(p => p.id === orcamento.pacienteId) || { nome: 'N/A' };
    const medico = appData.medicos.find(m => m.id === orcamento.medicoId) || { nome: 'N/A', crm: '' };
    
    const headerProtocolo = orcamento.itens.find(i => i.tipo === 'protocolo_header');
    let protoOriginal = null;
    let nomeProtocolo = 'Proposta de Tratamento';
    let descProtocolo = `Orçamento #${orcamento.id}`;

    if (headerProtocolo) {
        nomeProtocolo = headerProtocolo.nome;
        protoOriginal = appData.protocolos.find(p => p.id === headerProtocolo.protocoloId);
        if (protoOriginal) {
            descProtocolo = protoOriginal.desc || '';
        }
    }
    
    // --- Funções Auxiliares ---
    const set = (id, valor) => {
        const el = document.getElementById(id);
        if(el) el.textContent = valor;
    }
    const setHtml = (id, valor) => {
        const el = document.getElementById(id);
        if(el) el.innerHTML = valor;
    }
    const setLogo = (id, url) => {
        const img = document.getElementById(id);
        if(img) img.src = url;
    }
    // ▼▼▼ CORREÇÃO v5.7: Usa a nova formatação de moeda ▼▼▼
    const formatBRL = app.formatCurrency;
    // ▲▲▲ FIM DA CORREÇÃO ▲▲▲

    // --- PÁGINA 1: Capa e Informações ---
    
    // Headers (Páginas 1 e 4)
    const headerInfoHtml = `
        <strong>${config.nome || 'TricoMaster'}</strong><br>
        ${config.end1 || ''}<br>
        ${config.end2 || ''}<br>
        Telefone: ${config.tel || ''}<br>
        WhatsApp: ${config.wpp || ''}
    `;
    // Define o logo e header
    setLogo('mp-logo-img', config.logoUrl);
    setHtml('mp-header-info', headerInfoHtml);
    setLogo('mp-logo-img-p4', config.logoUrl);
    setHtml('mp-header-info-p4', headerInfoHtml);
    
    // Logos das páginas 2 e 3 (que podem ser escondidas)
    setLogo('mp-logo-img-p2', config.logoUrl);
    setHtml('mp-header-info-p2', headerInfoHtml);
    setLogo('mp-logo-img-p3', config.logoUrl);
    setHtml('mp-header-info-p3', headerInfoHtml);


    // Dados do Paciente/Médico
    set('mp-data', new Date(orcamento.data).toLocaleDateString('pt-BR'));
    set('mp-paciente', paciente.nome);
    set('mp-medico', medico.nome);
    set('mp-crm', medico.crm || 'N/A');

    // Dados do Protocolo (Capa)
    set('mp-protocolo-nome', nomeProtocolo);
    set('mp-protocolo-descricao', descProtocolo); 

    // Textos do Protocolo
    set('mp-indicacao', protoOriginal ? protoOriginal.indicacao : 'Não especificado.');
    set('mp-beneficios', protoOriginal ? protoOriginal.beneficios : 'Não especificado.');
    set('mp-consequencias', protoOriginal ? protoOriginal.consequencias : 'Não especificado.');
    
    // Texto "Por que..." é estático no HTML da Página 2.

    
    // --- PÁGINA 3: Resumo e Fases ---
    set('mp-tratamento-nome-resumo', nomeProtocolo); 

    const fases = orcamento.itens.filter(i => i.tipo === 'fase' && !i.desligado);
    const itensValidos = orcamento.itens.filter(i => (i.tipo === 'proc' || i.tipo === 'kit') && !i.desligado);

    let fasesHtml = '';
    let tabelaHtml = `
        <thead>
            <tr>
                <th>Fase</th>
                <th>Valor Avulso</th>
                <th>Valor no Protocolo</th>
            </tr>
        </thead>
        <tbody>
    `;

    if (fases.length > 0) {
        // --- LÓGICA PARA ORÇAMENTO BASEADO EM FASES ---
        let tempoTotal = 0;
        let numProcedimentos = 0;

        fases.forEach((fase, index) => {
            const faseId = fase.faseId;
            const itensDaFase = itensValidos.filter(i => i.faseId === faseId);
            
            let subtotalAvulso = 0;
            let subtotalProtocolo = 0;
            let itensHtml = '<ul>';
            
            // ▼▼▼ CORREÇÃO v5.5: Adiciona composição do kit ▼▼▼
            itensDaFase.forEach(item => {
                itensHtml += `<li>${item.qtd}x ${item.nome}`;
                // Se for kit, adiciona composição
                if (item.tipo === 'kit' && item.composicao && item.composicao.length > 0) {
                    const composicaoStr = item.composicao.map(comp => `${comp.qtd}x ${comp.nome}`).join(', ');
                    itensHtml += `<div class="kit-composition">(Contém: ${composicaoStr})</div>`;
                }
                itensHtml += `</li>`;
                
                subtotalAvulso += item.valorAvulso * item.qtd;
                subtotalProtocolo += item.valorNegociado * item.qtd;
                numProcedimentos += item.qtd;
            });
            // ▲▲▲ FIM DA CORREÇÃO ▲▲▲
            itensHtml += '</ul>';
            
            tempoTotal += (fase.duracao || 0);

            const nomeFaseFormatado = `Fase ${index + 1} | ${fase.nome}`;
            
            // HTML da Página 3 (Fases)
            fasesHtml += `
                <div class="phase-block">
                    <div class="phase-header">
                        <div class="phase-name">${nomeFaseFormatado}</div>
                        <div class="phase-duration">Duração: ${fase.duracao || '?'} dias</div>
                    </div>
                    <div class="phase-subtitle">Objetivo da Fase</div>
                    <p>${fase.objetivo || 'Não especificado.'}</p>
                    <div class="phase-subtitle">Procedimentos da Fase</div>
                    ${itensHtml}
                    <div class="phase-value">
                        Valor da Fase no Protocolo: <span>${formatBRL(subtotalProtocolo)}</span>
                    </div>
                </div>
            `;
            
            // HTML da Página 4 (Tabela)
            tabelaHtml += `
                <tr>
                    <td>${nomeFaseFormatado}</td>
                    <td>${formatBRL(subtotalAvulso)}</td>
                    <td>${formatBRL(subtotalProtocolo)}</td>
                </tr>
            `;
        });

        // Preenche o Resumo da Página 3
        set('mp-num-fases', `${fases.length} ${fases.length > 1 ? 'fases' : 'fase'}`);
        set('mp-num-procedimentos', `${numProcedimentos} ${numProcedimentos > 1 ? 'procedimentos' : 'procedimento'}`);
        set('mp-tempo-total', `${tempoTotal} dias de tratamento`);

    } else {
        // --- LÓGICA PARA ORÇAMENTO AVULSO (SEM FASES) ---
        let numProcedimentos = 0;
        let itensHtml = '<ul>';
        
        itensValidos.forEach(item => {
            // ▼▼▼ CORREÇÃO v5.5: Adiciona composição do kit ▼▼▼
            itensHtml += `<li>${item.qtd}x ${item.nome}`;
            if (item.tipo === 'kit' && item.composicao && item.composicao.length > 0) {
                const composicaoStr = item.composicao.map(comp => `${comp.qtd}x ${comp.nome}`).join(', ');
                itensHtml += `<div class="kit-composition">(Contém: ${composicaoStr})</div>`;
            }
            itensHtml += `</li>`;
            // ▲▲▲ FIM DA CORREÇÃO ▲▲▲

            numProcedimentos += item.qtd;
            
            // HTML da Página 4 (Tabela) - 1 linha por item
            tabelaHtml += `
                <tr>
                    <td>${item.nome}</td>
                    <td>${formatBRL(item.valorAvulso * item.qtd)}</td>
                    <td>${formatBRL(item.valorNegociado * item.qtd)}</td>
                </tr>
            `;
        });
        itensHtml += '</ul>';

        // Preenche o Resumo da Página 3
        set('mp-num-fases', 'Nenhuma fase');
        set('mp-num-procedimentos', `${numProcedimentos} ${numProcedimentos > 1 ? 'itens' : 'item'}`);
        set('mp-tempo-total', 'Tratamento avulso');

        // Preenche o Bloco de "Fases" da Página 3
        fasesHtml = `
            <div class="phase-block">
                <div class="phase-header">
                    <div class="phase-name">Procedimentos Inclusos</div>
                </div>
                ${itensHtml}
            </div>
        `;
    }

    // Finaliza e insere o HTML da P3 e P4
    tabelaHtml += '</tbody>';
    setHtml('mp-fases', fasesHtml); // Insere fases na Pág 3
    setHtml('mp-tabela-comparativo', tabelaHtml); // Insere tabela na Pág 4

    // --- PÁGINA 4: Totais ---
    // ▼▼▼ CORREÇÃO v5.6: Usa os novos campos de valor ▼▼▼
    const economia = orcamento.totalAvulso - orcamento.totalNegociado;
    set('mp-economia-total', formatBRL(economia));
    
    // v5.6: Trata orçamentos antigos
    const valorAVista = (orcamento.valorFinalAVista !== undefined) ? orcamento.valorFinalAVista : (orcamento.valorFinal || 0);
    const valorParceladoTotal = (orcamento.valorFinalParcelado !== undefined) ? orcamento.valorFinalParcelado : (orcamento.totalNegociado || 0);
    const numParcelas = orcamento.numParcelas || 1;
    
    set('mp-valor-final-avista', formatBRL(valorAVista));

    // Formata o valor parcelado
    const valorParcelado = valorParceladoTotal / numParcelas;
    set('mp-valor-final-parcelado', `${numParcelas}x ${formatBRL(valorParcelado)}`);
    // ▲▲▲ FIM DA CORREÇÃO ▲▲▲
};
