'use strict';
const $ = id => document.getElementById(id), money = v => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v / 100), esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const key = 'cypherbank-demo-v1', cats = ['Transferências', 'Alimentação', 'Transporte', 'Compras', 'Lazer', 'Assinaturas', 'Contas'], month = () => new Date().toISOString().slice(0, 7), fresh = () => ({ name: 'Francisco', balance: 250000, firewall: { limit: 100000, initial: 100000, spent: 0 }, month: month(), blocked: [], institutions: [], cards: [], stars: 120, pro: false, proUntil: 0, plan: 'free', planUntil: 0, plus: false, plusUntil: 0, family: [], raffle: null, invest: { CDI: 0, USD: 0, BTC: 0 }, history: [], claimed: [], purchases: [], draws: 0, drawResults: [], days: 0, debitEnabled: true, credit: null, mode: 'debit' });
// Cada perfil tem seu próprio saldo, cartões, plano e histórico.
// O Firewall pertence ao perfil, nunca à modalidade.
const emptyCredit = salary => ({ limit: salary, debt: 0 });
const firewallField = () => `<label class="field">Teto mensal do Firewall (R$)<input name="firewall" type="number" min="0.01" max="1000000" step="0.01" placeholder="Ex.: 800" required></label><p>O mesmo teto será usado no crédito e no débito.</p>`;
const salaryField = () => `<label class="field">Salário mensal (R$)<input name="salary" type="number" min="0.01" max="1000000" step="0.01" placeholder="2500" required></label><p>O limite do crédito será igual ao salário informado. Use valores de demonstração.</p>`;
const validCents = (n, fallback, min = 0) => Number.isSafeInteger(n) && n >= min ? n : fallback;
const accountsKey = key + '-accounts-v2';
const sessionKey = key + '-active-account-v2';
const accountId = name => String(name).trim().replace(/\s+/g, ' ').toLocaleLowerCase('pt-BR');
const cleanName = name => String(name).trim().replace(/\s+/g, ' ');
let accounts = [], activeId = null, s = fresh(), logged = false, page = 'dashboard', visible = true, action = null, toastTimer;
function hydrate(saved) {
    const result = { ...fresh(), ...saved, invest: { ...fresh().invest, ...saved.invest } };
    if (!saved.plan && saved.pro && saved.proUntil > Date.now()) {
        result.plan = 'pro'; result.planUntil = saved.proUntil;
    }
    for (const k of ['blocked', 'institutions', 'cards', 'family', 'history', 'claimed', 'purchases', 'drawResults']) {
        if (!Array.isArray(result[k])) result[k] = [];
    }
    if (!['free', 'pro', 'premium', 'premiumfamily', 'family'].includes(result.plan)) result.plan = 'free';
    if (typeof result.name !== 'string' || !result.name.trim()) result.name = 'Francisco';
    for (const k of ['balance', 'stars']) {
        if (!Number.isSafeInteger(result[k]) || result[k] < 0) result[k] = fresh()[k];
    }
    // Migração de V6/V7/V8: unifica o teto e soma os gastos apenas uma vez.
    result.debitEnabled = saved.debitEnabled !== false;
    const c = saved.credit;
    result.credit = c && Number.isSafeInteger(c.limit) && c.limit > 0 ? {
        limit: c.limit,
        debt: validCents(c.debt, 0)
    } : null;
    if (saved.firewall && typeof saved.firewall === 'object') {
        const f = saved.firewall;
        const limit = validCents(f.limit, 100000, 1);
        result.firewall = { limit, initial: Math.min(limit, validCents(f.initial, 1, 1)), spent: validCents(f.spent, 0) };
    } else {
        let limit = validCents(saved.limit, 100000, 1);
        const creditLimit = result.credit ? validCents(c.firewall, validCents(c.initialFirewall, c.limit, 1), 1) : limit;
        if (result.credit && !saved.sharedFirewall) limit = result.debitEnabled ? Math.min(limit, creditLimit) : creditLimit;
        if (result.credit && !result.debitEnabled) limit = Math.min(limit, c.limit);
        result.firewall = {
            limit,
            initial: result.credit ? Math.min(limit, validCents(c.initialFirewall, limit, 1)) : 1,
            spent: validCents(saved.spent, 0) + (result.credit ? validCents(c.spent, 0) : 0)
        };
    }
    // Não manter cópias legadas de teto e consumo.
    delete result.limit;
    delete result.spent;
    delete result.sharedFirewall;
    if (!result.debitEnabled && !result.credit) result.debitEnabled = true;
    result.mode = saved.mode === 'credit' && result.credit || !result.debitEnabled ? 'credit' : 'debit';
    return result;
}
try {
    const stored = localStorage.getItem(accountsKey);
    if (stored !== null) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) accounts = parsed.filter(a => a && typeof a.id === 'string' && a.state).map(a => ({ id: a.id, state: hydrate(a.state) }));
        activeId = localStorage.getItem(sessionKey);
    } else {
        // Migração da versão anterior, sem perder a conta existente.
        const old = JSON.parse(localStorage.getItem(key));
        if (old && typeof old.name === 'string' && old.name.trim()) {
            const state = hydrate(old);
            accounts.push({ id: accountId(state.name), state });
            if (localStorage.getItem(key + '-session') === '1') activeId = accountId(state.name);
        }
    }
    const active = accounts.find(a => a.id === activeId);
    if (active) { s = active.state; logged = true; }
    else activeId = null;
} catch (e) { activeId = null; }
function save() {
    if (activeId) {
        const entry = accounts.find(a => a.id === activeId);
        if (entry) entry.state = s;
    }
    try {
        localStorage.setItem(accountsKey, JSON.stringify(accounts));
        if (logged && activeId) localStorage.setItem(sessionKey, activeId);
        else localStorage.removeItem(sessionKey);
    } catch (e) { /* sessão em memória se o navegador bloquear armazenamento */ }
}
function rollover() {
    if (!activeId) return;
    if (s.month !== month()) {
        const endOfPreviousMonth = new Date(s.month + '-01T00:00:00Z');
        endOfPreviousMonth.setUTCMonth(endOfPreviousMonth.getUTCMonth() + 1);
        const cutoff = endOfPreviousMonth.getTime() - 1;
        if (s.firewall.spent <= s.firewall.limit && s.history.some(t => t.month === s.month && t.kind === 'payment')) {
            const factor = s.plus && s.plusUntil > cutoff && (!s.plusSince || s.plusSince <= cutoff) ? 2 : 1;
            const points = 100 * factor;
            s.stars += points;
            s.history.unshift({ name: 'Recompensa mensal', amount: 0, kind: 'reward', detail: '+' + points + ' estrelas', date: new Date().toISOString(), month: month() });
            s.days++;
        }
        s.firewall.spent = 0; // A fatura não desaparece na virada do mês.
        s.claimed = [];
        s.month = month();
    }
    if (s.plan !== 'free' && Date.now() >= s.planUntil) { s.plan = 'free'; s.planUntil = 0; }
    if (s.plus && Date.now() >= s.plusUntil) { s.plus = false; s.plusUntil = 0; }
    save();
}
rollover();
const isCredit = () => s.mode === 'credit';
const enabled = mode => mode === 'credit' ? !!s.credit : s.debitEnabled;
const limitFor = () => s.firewall.limit;
const spentFor = () => s.firewall.spent;
const maximumFirewall = () => s.credit && !s.debitEnabled ? s.credit.limit : 100000000;
const remainingFirewall = () => Math.max(0, limitFor() - spentFor());
const fundsFor = (mode = s.mode) => mode === 'credit' ? Math.max(0, s.credit.limit - s.credit.debt) : s.balance;
const available = (mode = s.mode) => Math.min(remainingFirewall(), fundsFor(mode));
const pct = () => limitFor() ? Math.min(100, spentFor() / limitFor() * 100) : 100;
const totalInvest = () => Object.values(s.invest).reduce((a, b) => a + b, 0);
const products = [
    {
        "id": "fone",
        "name": "Headphone Bluetooth",
        "price": 14990,
        "stars": 180,
        "category": "Eletrônicos",
        "photo": "1599955051125-571f47e04316",
        "alt": "Headphone Bluetooth"
    },
    {
        "id": "controle",
        "name": "Controle gamer",
        "price": 24990,
        "stars": 280,
        "category": "Games",
        "photo": "1605640194512-2f7440046c2a",
        "alt": "Controle gamer"
    },
    {
        "id": "relogio",
        "name": "Smartwatch",
        "price": 19990,
        "stars": 230,
        "category": "Eletrônicos",
        "photo": "1624096104992-9b4fa3a279dd",
        "alt": "Smartwatch"
    },
    {
        "id": "ps5",
        "name": "PlayStation 5",
        "price": 379990,
        "stars": 5000,
        "category": "Games",
        "photo": null,
        "alt": "PlayStation 5"
    },
    {
        "id": "xbox",
        "name": "Xbox Series X",
        "price": 399990,
        "stars": 5200,
        "category": "Games",
        "photo": null,
        "alt": "Xbox Series X"
    },
    {
        "id": "switch",
        "name": "Nintendo Switch 2",
        "price": 349990,
        "stars": 4600,
        "category": "Games",
        "photo": null,
        "alt": "Nintendo Switch 2"
    },
    {
        "id": "tenis",
        "name": "Tênis esportivo",
        "price": 18990,
        "stars": 250,
        "category": "Moda e esporte",
        "photo": "1542291026-7eec264c27ff",
        "alt": "Tênis esportivo"
    },
    {
        "id": "mochila",
        "name": "Mochila urbana",
        "price": 11990,
        "stars": 160,
        "category": "Moda e esporte",
        "photo": "1553062407-98eeb64c6a62",
        "alt": "Mochila urbana"
    },
    {
        "id": "cafe",
        "name": "Cafeteira",
        "price": 15990,
        "stars": 210,
        "category": "Casa e cozinha",
        "photo": "1517668808822-9ebb02f2a0e6",
        "alt": "Cafeteira"
    },
    {
        "id": "caneca",
        "name": "Caneca térmica",
        "price": 5990,
        "stars": 80,
        "category": "Casa e cozinha",
        "photo": "1514228742587-6b1558fcca3d",
        "alt": "Caneca térmica"
    },
    {
        "id": "livro",
        "name": "Kit de livros",
        "price": 8990,
        "stars": 120,
        "category": "Livros e lazer",
        "photo": "1495446815901-a7297e633e8d",
        "alt": "Kit de livros"
    },
    {
        "id": "bola",
        "name": "Bola de futebol",
        "price": 7990,
        "stars": 110,
        "category": "Moda e esporte",
        "photo": "1614632537190-23e4146777db",
        "alt": "Bola de futebol"
    },
    {
        "id": "perfume",
        "name": "Perfume",
        "price": 12990,
        "stars": 170,
        "category": "Beleza",
        "photo": "1541643600914-78b084683601",
        "alt": "Perfume"
    },
    {
        "id": "skincare",
        "name": "Kit de cuidados pessoais",
        "price": 8990,
        "stars": 120,
        "category": "Beleza",
        "photo": "1608248543803-ba4f8c70ae0b",
        "alt": "Kit de cuidados pessoais"
    }
];
const assets = { CDI: { name: 'Reserva CDI', symbol: '%', desc: 'Renda fixa', rate: 0.009, detail: '0,9% ao mês no simulador' }, USD: { name: 'Dólar americano', symbol: '$', desc: 'Exposição cambial', rate: .015, detail: 'Variação de cenário de -3% a +4%' }, BTC: { name: 'Bitcoin', symbol: '₿', desc: 'Criptoativo', rate: .04, detail: 'Variação de cenário de -8% a +10%' } };
const button = (label, open, cls = 'primary', extra = '') => `<button class="btn ${cls}" data-open="${open}" ${extra}>${label}</button>`, pageBtn = (label, p) => `<button class="btn outline small" data-page="${p}">${label}</button>`, title = (label, sub) => `<div class="page-title"><span class="eyebrow">CYPHERBANK / ${label.toUpperCase()}</span><h1>${label}</h1><p>${sub}</p></div>`, chart = () => `<svg class="chart" viewBox="0 0 300 80" preserveAspectRatio="none" aria-label="Gráfico meramente ilustrativo"><defs><linearGradient id="fade" x2="0" y2="1"><stop stop-color="#6df53b" stop-opacity=".25"/><stop offset="1" stop-color="#6df53b" stop-opacity="0"/></linearGradient></defs><path d="M0 65 L25 58 L50 63 L80 42 L105 48 L130 25 L155 36 L180 21 L205 30 L230 10 L255 21 L300 4 V80 H0Z" fill="url(#fade)"/><path d="M0 65 L25 58 L50 63 L80 42 L105 48 L130 25 L155 36 L180 21 L205 30 L230 10 L255 21 L300 4" fill="none" stroke="#6df53b" stroke-width="2.5"/></svg>`;
const plans = {
    free: { name: 'Gratuito', price: 0, features: ['Pix e pagamentos', 'Firewall financeiro', 'Investimentos e estrelas'] },
    pro: { name: 'Cypher Pro', price: 1990, features: ['Todos os recursos gratuitos', 'Benefícios fitness', 'Clube de vantagens Pro'] },
    premium: { name: 'Pro Premium', price: 3990, features: ['Todos os benefícios Pro', 'Benefícios premium', 'Ofertas especiais na loja'] },
    premiumfamily: { name: 'Premium Família', price: 4990, features: ['Todos os recursos gratuitos', 'Ofertas especiais na loja', 'Compartilhe benefícios com até 4 familiares', 'Envie dinheiro para familiares pelo Pix'] },
    family: { name: 'Pro Premium Família', price: 5990, features: ['Todos os benefícios Premium', 'Compartilhe benefícios com até 4 familiares', 'Envie dinheiro para familiares pelo Pix'] }
};
const planName = () => plans[s.plan].name + (s.plus ? ' + Plus' : '');
const multiplier = () => s.plus && s.plusUntil > Date.now() ? 2 : 1;
const hasFamily = () => ['premiumfamily', 'family'].includes(s.plan);
const monthlyPayment = () => s.history.some(t => t.kind === 'payment' && t.month === s.month);
const goals = () => [['first', 'Faça um pagamento neste mês', 40, monthlyPayment()], ['budget', 'Defina um limite de até R$ 800', 50, limitFor() <= 80000], ['invest', 'Mantenha dinheiro investido', 60, totalInvest() > 0]];
let storeCategory = 'Todos', storeSearch = '';
const storeCategories = ['Todos', ...new Set(products.map(p => p.category))];
function productImage(p) {
    return `<img class="product-image" src="assets/${p.id}.svg" alt="${p.alt}">`;
}
function storeCards() {
    const items = products.filter(p => (storeCategory === 'Todos' || p.category === storeCategory) && p.name.toLocaleLowerCase('pt-BR').includes(storeSearch.toLocaleLowerCase('pt-BR')));
    return items.length ? items.map(p => `<article class="panel store-card">${productImage(p)}<div class="product-content"><span class="pill">${p.category}</span><h3>${p.name}</h3><div class="metric">${money(p.price)}</div><p class="star">ou ★ ${p.stars} estrelas</p><div class="actions">${button('Comprar', 'buy', 'primary small', `data-product="${p.id}"`)}${button('Trocar ★', 'exchange', 'outline small', `data-product="${p.id}"`)}</div></div></article>`).join('') : '<p>Nenhum produto encontrado.</p>';
}
function familyPanel() {
    if (!hasFamily()) return '';
    return `<div class="panel block"><div class="section-head"><h3>Minha família (${s.family.length}/4)</h3>${button('Adicionar familiar','familyadd','outline small',s.family.length >= 4 ? 'disabled' : '')}</div><p>Compartilhe os benefícios do plano e envie dinheiro pelo Pix.</p>${s.family.map((n,i) => `<div class="list-row"><span class="list-icon">♡</span><div><b>${esc(n)}</b><small>Benefícios compartilhados nesta conta</small></div><div class="actions">${button('Enviar Pix','familypix','primary small',`data-member="${i}"`)}${button('Remover','familyremove','outline small',`data-member="${i}"`)}</div></div>`).join('')}</div>`;
}

function notify(msg, fail = false) {
    const t = $('toast');
    t.textContent = msg;
    t.className = 'show' + (fail ? ' fail' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.className = '', 3500);
}
function record(name, amount, kind, detail = '') {
    s.history.unshift({ name, amount, kind, detail, date: new Date().toISOString(), month: month() });
    save();
}
function parseAmount(v) {
    const n = Math.round(Number(v) * 100);
    if (!Number.isSafeInteger(n) || n <= 0 || n > 100000000)
        throw Error('Informe um valor positivo de até R$ 1.000.000,00.');
    return n;
}
// A lista de instituições é independente das categorias.
const normalize = name => String(name).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const aliases = [['playstation', 'psn', 'psstore', 'playstationnetwork'], ['xbox', 'xboxlive', 'gamepass', 'xboxgamepass']];
function assertInstitution(label) {
    const target = normalize(label);
    const blocked = s.institutions.find(name => {
        const term = normalize(name);
        const group = aliases.find(a => a.includes(term));
        return term && (target.includes(term) || (group && group.some(a => target.includes(a))));
    });
    if (blocked) throw Error('Firewall: instituição bloqueada (' + blocked + ').');
}
const trashIcon = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/></svg>';
function institutionsPanel() {
    return `<div class="panel block"><div class="section-head"><h3>Bloquear instituições</h3>${button('＋ Adicionar instituição', 'institutionadd')}</div><p>Bloqueie pagamentos pelo nome da empresa ou estabelecimento, como PlayStation, Xbox ou Steam.</p>${s.institutions.length ? s.institutions.map((n,i) => `<div class="list-row institution-row"><span class="list-icon">◈</span><div><b>${esc(n)}</b><small>Pagamentos bloqueados</small></div><button class="icon-btn remove-institution" data-open="institutionremove" data-index="${i}" aria-label="Desbloquear ${esc(n)}" title="Desbloquear">${trashIcon}</button></div>`).join('') : '<p class="muted block">Nenhuma instituição bloqueada.</p>'}</div>`;
}
function cardsPanel() {
    return title('Meus cartões', 'Solicite e gerencie seus cartões digitais.') + `<div class="panel section-head"><div><h3>Solicitar cartão</h3><p>${s.credit && s.debitEnabled ? 'Escolha crédito ou débito.' : s.credit ? 'Cartões de crédito disponíveis.' : 'Cartões de débito disponíveis.'} Você pode criar quantos quiser.</p></div>${button('＋ Novo cartão', 'cardadd')}</div><div class="grid two block">${s.cards.length ? s.cards.map((c,i) => `<article class="panel card-item"><div class="cy-card ${c.type === 'Crédito' ? 'credit-card' : 'debit-card'}"><div class="split"><b class="cy-card-brand">CY<span>PHERBANK</span></b><span>${esc(c.type)}</span></div><div class="card-chip"></div><div class="card-number">•••• &nbsp; •••• &nbsp; •••• &nbsp; ${esc(c.last)}</div><div class="split"><b>${esc(s.name.toUpperCase())}</b><span>VIRTUAL</span></div></div><div class="section-head block"><div><h3>${esc(c.type)} • ${esc(c.last)}</h3><span class="pill ${c.locked ? 'bad' : 'good'}">${c.locked ? 'Bloqueado' : 'Ativo'}</span></div><div class="actions">${button(c.locked ? 'Desbloquear' : 'Bloquear','cardtoggle','outline small',`data-index="${i}"`)}<button class="icon-btn remove-institution" data-open="cardremove" data-index="${i}" aria-label="Excluir cartão ${esc(c.last)}">${trashIcon}</button></div></div>${button('Pagar com cartão','cardpay','primary small',`data-index="${i}" ${c.locked || !enabled(c.type === 'Crédito' ? 'credit' : 'debit') ? 'disabled' : ''}`)}<small class="muted card-note">${c.type === 'Crédito' ? (s.credit ? 'Compras lançadas na fatura de crédito.' : 'Ative a conta de crédito para usar este cartão.') : 'Débito direto no saldo.'}</small></article>`).join('') : '<div class="panel"><h3>Nenhum cartão ainda</h3><p>Solicite seu primeiro cartão para começar.</p></div>'}</div>`;
}
function spend(n, cat, label, mode = s.mode) {
    if (!enabled(mode)) throw Error('Ative esta modalidade de conta primeiro.');
    assertInstitution(label);
    if (s.blocked.includes(cat)) throw Error('Firewall: esta categoria está bloqueada.');
    if (n > remainingFirewall()) throw Error('Firewall: esse pagamento ultrapassa seu limite mensal.');
    if (n > fundsFor(mode)) throw Error(mode === 'credit' ? 'Crédito insuficiente. Pague a fatura para liberar limite.' : 'Saldo insuficiente.');
    if (mode === 'credit') {
        s.credit.debt += n;

    } else {
        s.balance -= n;

    }
    s.firewall.spent += n;
    record(label, -n, 'payment', cat + ' · ' + (mode === 'credit' ? 'Crédito' : 'Débito'));
}
function accountControls() {
    return `<section class="panel account-switch"><div><span class="muted">Modalidade da conta</span><h3>${isCredit() ? 'Conta de crédito' : 'Conta de débito'}</h3></div><div class="actions">${s.debitEnabled ? `<button class="btn ${!isCredit() ? 'primary' : 'outline'} small" data-mode="debit">Débito</button>` : button('+ Abrir conta de débito','enabledebit','outline small')}${s.credit ? `<button class="btn ${isCredit() ? 'primary' : 'outline'} small" data-mode="credit">Crédito</button>` : button('+ Abrir conta de crédito','enablecredit','outline small')}</div></section>`;
}
function invoicePanel() {
    return `<div class="panel block"><div class="section-head"><div><span class="muted">Fatura em aberto</span><div class="metric">${money(s.credit.debt)}</div></div>${button('Pagar fatura','invoice','primary small',s.credit.debt ? '' : 'disabled')}</div><p>Limite total: ${money(s.credit.limit)} · Crédito disponível: ${money(fundsFor('credit'))}</p><p>O pagamento da fatura libera crédito, mas não reinicia o Firewall mensal.</p></div>`;
}
function historyRows(list) {
    return list.length ? list.map(t => `<div class="list-row"><span class="list-icon">${t.amount > 0 ? '↙' : t.amount < 0 ? '↗' : '★'}</span><div><b>${esc(t.name)}</b><small>${esc(t.detail)} · ${new Date(t.date).toLocaleString('pt-BR')}</small></div><strong class="${t.amount > 0 ? 'positive' : ''}">${t.amount > 0 ? '+ ' : t.amount < 0 ? '− ' : ''}${t.amount ? money(Math.abs(t.amount)) : '—'}</strong></div>`).join('') : '<p class="muted" style="margin-top:16px">Nenhuma movimentação ainda. Faça sua primeira operação!</p>';
}
function firewallCard() {
    return `<div class="panel" id="shared-firewall-card"><div class="section-head"><h3>Firewall compartilhado</h3><span class="pill ${remainingFirewall() ? 'good' : 'bad'}">${remainingFirewall() ? '● Ativo' : '● Limite atingido'}</span></div><p style="margin-top:12px">Limite restante (crédito + débito)</p><div class="metric" id="firewall-remaining">${money(remainingFirewall())}</div><div class="progress ${pct() >= 90 ? 'danger' : ''}"><i style="width:${pct()}%"></i></div><div class="split"><span id="firewall-spent">Gasto total: ${money(spentFor())}</span><span id="firewall-limit">Teto: ${money(limitFor())}</span></div><p class="muted">Mesmo valor nas duas modalidades. Toda compra reduz este limite.</p><div class="block">${pageBtn('Gerenciar trava', 'firewall')}</div></div>`;
}
function render() {
    if (!logged)
        return;
    rollover();
    $('profile-name').textContent = s.name;
    $('avatar').textContent = s.name[0].toUpperCase();
    $('profile-plan').textContent = planName();
    $('app-nav').querySelector('[data-page=invest]').hidden = isCredit();
    document.querySelectorAll('#app-nav button').forEach(b => b.classList.toggle('active', b.dataset.page === page));
    let html = '';
    switch (page) {
        case 'dashboard':
            html = title('Olá, ' + esc(s.name.split(' ')[0]) + '!', 'Seu dinheiro, suas regras. Aqui está seu resumo financeiro.') + `<div class="dashboard-top"><div class="panel balance"><div class="section-head"><span class="muted">${isCredit() ? 'Crédito disponível' : 'Saldo disponível'}</span><button class="icon-btn" data-toggle="balance" aria-label="Mostrar ou ocultar saldo">${visible ? '◉' : '○'}</button></div><div class="amount">${visible ? money(fundsFor()) : 'R$ ••••••'}</div><div class="quick"><button data-open="pix"><span>◇</span>Pix</button><button data-open="pay"><span>▤</span>Pagar</button>${isCredit() ? '<button data-open="invoice"><span>▤</span>Fatura</button>' : '<button data-open="deposit"><span>＋</span>Depositar</button><button data-page="invest"><span>↗</span>Investir</button>'}<button data-page="store"><span>▣</span>Loja</button><button data-page="cards"><span>▰</span>Cartões</button></div></div>${firewallCard()}</div>${isCredit() ? invoicePanel() : ''}<div class="grid ${isCredit() ? 'two' : 'three'} block">${isCredit() ? '' : `<div class="panel"><span class="muted">Investimentos</span><div class="metric">${money(totalInvest())}</div>${pageBtn('Minha carteira', 'invest')}</div>`}<div class="panel"><span class="muted">Suas estrelas</span><div class="metric star">★ ${s.stars}</div>${pageBtn('Recompensas', 'rewards')}</div><div class="panel"><span class="muted">Seu plano</span><div class="metric">${esc(planName())}</div>${pageBtn('Ver planos', 'pro')}</div></div><div class="panel block"><div class="section-head"><h3>Últimas movimentações</h3>${pageBtn('Ver extrato', 'history')}</div>${historyRows(s.history.slice(0, 4))}</div>`;
            break;
        case 'pix':
            html = title('Pix e pagamentos', 'Envie, receba e acompanhe seus pagamentos.') + `<div class="grid two"><div class="panel"><span class="feature-icon">◇</span><h3>Transferência Pix</h3><p>Informe o apelido do destinatário e o valor.</p>${button('Fazer Pix', 'pix')}</div><div class="panel"><span class="feature-icon">▤</span><h3>Pagar uma conta</h3><p>Pague uma conta ou compra.</p>${button('Pagar agora', 'pay')}</div>${isCredit() ? `<div class="panel"><h3>Fatura de crédito</h3><p>Em aberto: ${money(s.credit.debt)}</p>${button('Pagar fatura','invoice','primary',s.credit.debt ? '' : 'disabled')}</div>` : `<div class="panel"><span class="feature-icon">＋</span><h3>Receber / depositar</h3><p>Adicione saldo à sua conta.</p>${button('Adicionar saldo', 'deposit')}</div>`}${firewallCard()}</div>`;
            break;
        case 'cards':
            html = cardsPanel();
            break;
        case 'firewall':
            html = title('Firewall', 'Um único teto mensal para Pix, compras e assinaturas de ambas as modalidades.') + `<div class="grid two">${firewallCard()}<div class="panel"><h3>Configurar limite</h3><p>O teto escolhido vale para crédito e débito. Alterá-lo em uma tela atualiza a outra sem apagar os gastos. O valor não pode ficar abaixo do teto inicial nem do total já gasto.</p>${button('Editar limite mensal', 'limit')}<p class="block">Renovação automática no próximo mês.</p></div></div><div class="panel block"><h3>Bloquear categorias</h3><p>Marque as categorias que deseja impedir. O bloqueio é aplicado a novas operações.</p>${cats.map(c => `<label class="checkline"><input type="checkbox" data-cat="${c}" ${s.blocked.includes(c) ? 'checked' : ''}>${c}</label>`).join('')}<div class="notice">Investimentos e resgates são transferências internas e não consomem o teto. Compras com estrelas não usam saldo.</div></div>` + institutionsPanel();
            break;
        case 'invest':
            html = title('Investimentos', 'Acompanhe suas aplicações e resgates.') + `<div class="panel balance"><span class="muted">Patrimônio investido</span><div class="amount">${money(totalInvest())}</div><div class="split"><span>Saldo para investir: ${money(s.balance)}</span>${button('Simular 30 dias', 'simulate', 'outline small')}</div>${chart()}<small>Gráfico ilustrativo. Não representa preços de mercado.</small></div><div class="grid three block">${Object.entries(assets).map(([k, a]) => `<div class="panel"><span class="feature-icon">${a.symbol}</span><h3>${a.name}</h3><p>${a.desc}</p><div class="metric">${money(s.invest[k])}</div><p>${a.detail}</p><div class="actions">${button('Investir', 'invest', 'primary small', `data-asset="${k}"`)}${button('Resgatar', 'redeem', 'outline small', `data-asset="${k}" ${s.invest[k] ? '' : 'disabled'}`)}</div></div>`).join('')}</div><div class="notice">Taxas ilustrativas. Dólar e Bitcoin podem ter perdas simuladas. Não há cotação ao vivo, impostos ou promessa de retorno.</div>`;
            break;
        case 'store':
            html = title('Loja CY', 'Encontre seus favoritos e aproveite suas estrelas.') + `<div class="panel section-head"><div><span class="muted">Saldo de recompensas</span><div class="metric star">★ ${s.stars} estrelas</div></div>${pageBtn('Como ganhar', 'rewards')}</div><div class="panel block"><label class="field">Buscar produtos<input id="store-search" placeholder="Ex.: PlayStation, tênis, livros" value="${esc(storeSearch)}"></label><div class="category-tabs">${storeCategories.map(cat => `<button class="btn small ${storeCategory === cat ? 'primary' : 'outline'}" data-category="${cat}">${cat}</button>`).join('')}</div></div><div class="grid three block" id="store-results">${storeCards()}</div><div class="panel block"><h3>Meus pedidos</h3>${s.purchases.length ? s.purchases.map(p => `<div class="list-row"><span class="list-icon">▣</span><div><b>${esc(p.name)}</b><small>${esc(p.method)}</small></div><span class="pill good">Confirmado</span></div>`).join('') : '<p>Nenhum pedido ainda.</p>'}<small>Imagens ilustrativas.</small></div>`;
            break;
        case 'rewards':
            html = title('Estrelas', 'Transforme suas metas em recompensas.') + `<div class="grid two"><div class="panel balance"><span class="muted">Suas estrelas</span><div class="amount star">★ ${s.stars}</div><p>Ganhe ${100 * multiplier()} estrelas ao fechar um mês com pagamentos e dentro do teto.</p><span class="pill ${s.plus ? 'good' : ''}">${s.plus ? 'Plus ativo • 2× estrelas' : 'Multiplicador normal'}</span><div class="actions">${pageBtn('Trocar na loja', 'store')}${pageBtn('Ver planos', 'pro')}</div></div><div class="panel"><span class="feature-icon">🎁</span><h3>Sorteio PlayStation 5</h3><p>Use 500 estrelas para participar. A inscrição não dá estrelas extras.</p>${pageBtn('Ver sorteio', 'draw')}</div></div><div class="panel block"><h3>Metas mensais</h3><p>Resgate cada meta uma vez por mês. O Plus dobra as novas recompensas, não o saldo de estrelas que você já possui.</p>${goals().map(([id,label,points,ok]) => `<div class="list-row"><span class="list-icon">★</span><div><b>${label}</b><small>+${points * multiplier()} estrelas · ${s.claimed.includes(id) ? 'Resgatada' : ok ? 'Concluída' : 'Pendente'}</small></div><button class="btn small ${ok ? 'primary' : 'outline'}" data-claim="${id}" ${!ok || s.claimed.includes(id) ? 'disabled' : ''}>${s.claimed.includes(id) ? 'Resgatado' : 'Resgatar'}</button></div>`).join('')}</div>`;
            break;
        case 'draw':
            html = title('Sorteios', 'Conheça o prêmio da campanha e participe com suas estrelas.') + `<div class="grid two"><article class="panel store-card raffle-card">${productImage(products.find(p => p.id === 'ps5'))}<div class="product-content"><span class="pill good">PRÊMIO DA CAMPANHA</span><h2>PlayStation 5</h2><p>Console de nova geração, SSD de alta velocidade e controle DualSense. Um prêmio para levar sua experiência de jogo a outro nível.</p><div class="metric star">★ 500 estrelas</div><p>Uma inscrição por conta. Nenhuma estrela é concedida pela inscrição ou pelo resultado.</p>${s.raffle ? `<div class="notice">Bilhete ${esc(s.raffle.ticket)} • ${s.raffle.result ? esc(s.raffle.result) : 'Inscrição confirmada'}</div>${s.raffle.result ? '' : button('Apurar resultado', 'drawresult', 'outline')}` : button('Participar · 500 ★', 'draw')}</div></article><div class="panel"><h3>Como funciona</h3><p>1. Acumule estrelas cumprindo suas metas.</p><p>2. Troque 500 estrelas por um bilhete.</p><p>3. Consulte o resultado da campanha.</p><div class="notice">Campanha de demonstração • chance de contemplação: 1 em 100. A participação não concede estrelas.</div><div class="metric star">★ ${s.stars} disponíveis</div>${pageBtn('Ver metas', 'rewards')}</div></div>`;
            break;
        case 'pro':
            html = title('Planos Cypher', 'Escolha o plano que combina com você e sua família.') + `<div class="panel section-head"><div><span class="muted">Seu plano atual</span><h3>${esc(planName())}</h3><p>${money(plans[s.plan].price + (s.plus ? 1000 : 0))} / 30 dias ${s.planUntil ? ' • Até ' + new Date(s.planUntil).toLocaleDateString('pt-BR') : s.plus ? ' • Plus até ' + new Date(s.plusUntil).toLocaleDateString('pt-BR') : ''}</p></div>${s.plan !== 'free' ? button('Cancelar plano', 'cancelpro','outline small') : ''}</div><div class="grid two block">${Object.entries(plans).map(([id,p]) => `<article class="panel ${s.plan === id ? 'balance' : ''}"><span class="pill ${s.plan === id ? 'good' : ''}">${s.plan === id ? 'PLANO ATUAL' : 'CYPHERBANK'}</span><h3 class="block">${p.name}</h3><div class="metric">${money(p.price + (s.plus ? 1000 : 0))} <small>/ 30 dias</small></div>${p.features.map(f => `<p>✓ ${f}</p>`).join('')}${s.plan === id ? '<span class="pill good">Ativo</span>' : button(id === 'free' ? 'Mudar para gratuito' : 'Assinar plano', 'pro', 'primary', `data-plan="${id}"`)}</article>`).join('')}</div><div class="panel block plus-panel"><div class="section-head"><div><span class="pill good">✦ CYPHER PLUS</span><h2>Duplique suas estrelas</h2></div><div class="metric">+ R$ 10,00</div></div><p>Adicione Plus a qualquer plano, inclusive o Gratuito, e ganhe 2× estrelas nas metas e na recompensa mensal. Não multiplica saldo nem estrelas já existentes.</p>${s.plus ? button('Desativar Plus', 'plusoff','outline') : button('Ativar Plus', 'plus')}</div>${familyPanel()}<div class="notice">Assinaturas são cobradas na modalidade ativa e passam pelo Firewall. Vigência de 30 dias, sem renovação automática. Benefícios de parceiros são conceituais.</div>`;
            break;
        case 'history':
            html = title('Extrato', 'Acompanhe cada movimentação da sua conta.') + `<div class="panel"><div class="section-head"><h3>Todas as movimentações</h3><button class="btn outline small" data-download="history">Baixar extrato TXT</button></div>${historyRows(s.history)}</div><div class="panel block"><h3>Gerenciar dados da conta</h3><p>Reinicie o saldo, limites e histórico quando quiser.</p>${button('Reiniciar conta', 'reset', 'outline')}</div>`;
            break;
    }
    $('page-content').innerHTML = accountControls() + html;
    setupImages();
}
function setupImages() {
    document.querySelectorAll('img[data-fallback]').forEach(img => {
        const fallback = () => {
            img.onerror = null;
            img.src = img.dataset.fallback;
        };
        img.onerror = fallback;
        if (img.complete && !img.naturalWidth)
            fallback();
    });
}
function showApp() {
    logged = true;
    rollover();
    visible = true;
    storeSearch = '';
    storeCategory = 'Todos';
    save();
    $('landing').hidden = true;
    $('app').hidden = false;
    $('public-nav').hidden = true;
    $('enter').hidden = true;
    $('create').hidden = true;
    $('exit').hidden = false;
    page = 'dashboard';
    render();
    window.scrollTo(0, 0);
}
function showLanding() {
    logged = false;
    save();
    activeId = null;
    s = fresh();
    action = null;
    $('landing').hidden = false;
    $('app').hidden = true;
    $('public-nav').hidden = false;
    $('enter').hidden = false;
    $('create').hidden = false;
    $('exit').hidden = true;
    window.scrollTo(0, 0);
}
const field = (label, name, type = 'text', extra = '') => `<label class="field">${label}<input name="${name}" type="${type}" ${extra} required></label>`, amountField = (label = 'Valor (R$)') => field(label, 'amount', 'number', 'min="0.01" max="1000000" step="0.01" placeholder="0,00"'), categoryField = () => `<label class="field">Categoria<select name="category">${cats.map(c => `<option>${c}</option>`).join('')}</select></label>`;
function modal(title, body, fn, submit = 'Confirmar') {
    action = fn;
    $('modal-title').textContent = title;
    $('modal-body').innerHTML = body;
    $('modal-error').textContent = '';
    $('modal-submit').textContent = submit;
    $('modal-submit').hidden = !fn;
    $('cancel-modal').textContent = fn ? 'Cancelar' : 'Fechar';
    $('modal').showModal();
}
function open(type, b = {}) {
    rollover();
    let p = products.find(x => x.id === b.dataset?.product), k = b.dataset?.asset;
    if (['deposit','invest','redeem','simulate'].includes(type) && isCredit()) {
        notify('Use a conta de débito para esta operação.', true); return;
    }
    switch (type) {
        case 'account':
        case 'register':
        case 'login': {
            const isLogin = type === 'login';
            const suggestions = isLogin ? accounts.map(a => `<option value="${esc(a.state.name)}"></option>`).join('') : '<option value="Francisco"></option>';
            modal(isLogin ? 'Entrar na minha conta' : 'Criar minha conta', `<p>${isLogin ? 'Digite o nome de um perfil já cadastrado neste navegador.' : 'Escolha um nome ou apelido para seu novo perfil.'} Não use dados pessoais ou bancários reais.</p>${field('Seu nome ou apelido', 'name', 'text', 'maxlength="40" placeholder="Ex.: Francisco" list="name-suggestions"')}<datalist id="name-suggestions">${suggestions}</datalist>${isLogin ? '' : `<label class="field">Modalidade inicial<select name="mode" id="register-mode"><option value="debit">Débito</option><option value="credit">Crédito</option></select></label><fieldset id="salary-box" hidden disabled style="border:0;padding:0;margin:0;min-width:0">${salaryField()}</fieldset>${firewallField()}`}`, d => {
                const name = cleanName(d.get('name'));
                if (!name) throw Error('Digite um nome.');
                const id = accountId(name);
                const existing = accounts.find(a => a.id === id);
                if (isLogin) {
                    if (!existing) throw Error('Conta não encontrada. Use Criar conta para se cadastrar.');
                    s = existing.state;
                } else {
                    if (existing) throw Error('Já existe uma conta com esse nome. Use Entrar.');
                    const mode = d.get('mode');
                    const ceiling = parseAmount(d.get('firewall'));
                    const credit = mode === 'credit' ? emptyCredit(parseAmount(d.get('salary'))) : null;
                    if (credit && ceiling > credit.limit) throw Error('O Firewall inicial não pode superar o salário informado.');
                    s = { ...fresh(), name, mode: credit ? 'credit' : 'debit', debitEnabled: !credit, credit, firewall: { limit: ceiling, initial: ceiling, spent: 0 } };
                    if (credit) s.balance = 0;
                    accounts.push({ id, state: s });
                }
                activeId = id;
                showApp();
                return isLogin ? 'Bem-vindo de volta, ' + s.name + '!' : 'Conta criada com sucesso!';
            }, isLogin ? 'Entrar' : 'Criar conta');
            break;
        }
        case 'enablecredit':
            if (s.credit) return;
            modal('Abrir conta de crédito', `${salaryField()}<p>Seu Firewall já está definido: ${money(limitFor())}. Restam ${money(remainingFirewall())} neste mês. Os dois valores serão mantidos ao abrir a conta.</p>`, d => {
                s.credit = emptyCredit(parseAmount(d.get('salary'))); s.mode = 'credit'; page = 'dashboard';
                save(); return 'Conta de crédito ativada!';
            }, 'Abrir crédito');
            break;
        case 'enabledebit':
            if (s.debitEnabled) return;
            modal('Abrir conta de débito', `<p>Abra uma conta de débito com saldo inicial de R$ 2.500,00. O Firewall de ${money(limitFor())} e os gastos já realizados serão mantidos nas duas modalidades.</p>`, () => {
                s.debitEnabled = true; s.balance = 250000; s.mode = 'debit'; page = 'dashboard';
                save(); return 'Conta de débito ativada!';
            }, 'Abrir débito');
            break;
        case 'invoice':
            if (!s.credit || !s.credit.debt) return;
            modal('Pagar fatura', `<p>Fatura em aberto: ${money(s.credit.debt)}. ${s.debitEnabled ? 'Pagamento com saldo da conta de débito.' : 'Registrar pagamento externo de demonstração.'}</p>${amountField()}`, d => {
                const n = parseAmount(d.get('amount'));
                if (n > s.credit.debt) throw Error('Valor superior à fatura.');
                if (s.debitEnabled && n > s.balance) throw Error('Saldo de débito insuficiente.');
                if (s.debitEnabled) s.balance -= n;
                s.credit.debt -= n;
                record('Pagamento de fatura', s.debitEnabled ? -n : 0, 'invoice', money(n) + ' · ' + (s.debitEnabled ? 'Débito' : 'Pagamento externo'));
                return 'Fatura atualizada!';
            }, 'Pagar fatura');
            break;
        case 'pix':
            modal('Enviar Pix', `<p>Firewall compartilhado restante: ${money(remainingFirewall())}. Disponível nesta modalidade: ${money(available())}</p>${field('Apelido do destinatário', 'recipient', 'text', 'maxlength="60" placeholder="Ex.: Francisco"')}${amountField()}${categoryField()}`, d => {
                spend(parseAmount(d.get('amount')), d.get('category'), 'Pix para ' + d.get('recipient').trim());
                return 'Pix enviado!';
            });
            break;
        case 'pay':
            modal('Pagar conta', `${field('Descrição do pagamento', 'recipient', 'text', 'maxlength="60" placeholder="Ex.: Conta de internet"')}${amountField()}${categoryField()}`, d => {
                spend(parseAmount(d.get('amount')), d.get('category'), 'Pagamento: ' + d.get('recipient').trim());
                return 'Pagamento realizado!';
            });
            break;
        case 'deposit':
            modal('Adicionar saldo', `<p>Informe o valor para adicionar ao saldo da conta.</p>${amountField()}`, d => {
                let n = parseAmount(d.get('amount'));
                s.balance += n;
                record('Depósito', n, 'deposit', 'Créditos internos');
                return 'Saldo adicionado!';
            });
            break;
        case 'limit':
            modal('Firewall compartilhado', `${field('Novo teto mensal (R$)', 'amount', 'number', `min="0.01" max="${maximumFirewall()/100}" step="0.01" value="${limitFor() / 100}"`)}<p>Teto inicial: ${money(s.firewall.initial)}. Já gasto: ${money(spentFor())}. Vale para crédito e débito.</p>`, d => {
                const n = parseAmount(d.get('amount'));
                if (n < spentFor()) throw Error('O teto não pode ficar abaixo do total já gasto.');
                if (n < s.firewall.initial) throw Error('O teto não pode ficar abaixo do valor inicial escolhido.');
                if (n > maximumFirewall()) throw Error('O teto não pode superar o limite total de crédito nesta conta.');
                s.firewall.limit = n;
                save();
                return 'Firewall atualizado nas duas modalidades!';
            });
            break;
        case 'institutionadd':
            modal('Bloquear instituição', field('Nome da instituição', 'institution', 'text', 'maxlength="60" placeholder="Ex.: PlayStation, Xbox"'), d => {
                const name = d.get('institution').trim();
                if (!normalize(name)) throw Error('Informe um nome válido.');
                if (s.institutions.some(n => normalize(n) === normalize(name))) throw Error('Esta instituição já está bloqueada.');
                s.institutions.push(name);
                save();
                return 'Instituição bloqueada!';
            }, 'Bloquear');
            break;
        case 'institutionremove': {
            const i = Number(b.dataset.index), name = s.institutions[i];
            if (!name) return;
            modal('Desbloquear instituição', `<p>Permitir novamente pagamentos para ${esc(name)}?</p>`, () => {
                s.institutions.splice(i, 1);
                save();
                return 'Instituição desbloqueada!';
            }, 'Desbloquear');
            break;
        }
        case 'cardadd':
            modal('Solicitar cartão', `<label class="field">Tipo de cartão<select name="cardtype">${s.credit ? '<option>Crédito</option>' : ''}${s.debitEnabled ? '<option>Débito</option>' : ''}</select></label>`, d => {
                const type = d.get('cardtype');
                if (!['Crédito', 'Débito'].includes(type) || !enabled(type === 'Crédito' ? 'credit' : 'debit')) throw Error('Modalidade de cartão indisponível.');
                const last = String(Math.floor(Math.random() * 10000)).padStart(4, '0');
                s.cards.push({ type, last, locked: false });
                save();
                return 'Cartão solicitado!';
            }, 'Solicitar');
            break;
        case 'cardtoggle': {
            const c = s.cards[Number(b.dataset.index)];
            if (!c) return;
            c.locked = !c.locked;
            save(); render(); notify(c.locked ? 'Cartão bloqueado.' : 'Cartão desbloqueado.');
            break;
        }
        case 'cardremove': {
            const i = Number(b.dataset.index), c = s.cards[i];
            if (!c) return;
            modal('Excluir cartão', `<p>Excluir cartão de ${esc(c.type.toLowerCase())} final ${esc(c.last)}?</p>`, () => {
                s.cards.splice(i, 1); save(); return 'Cartão excluído.';
            }, 'Excluir');
            break;
        }
        case 'cardpay': {
            const c = s.cards[Number(b.dataset.index)];
            if (!c || c.locked) return;
            modal('Pagar com cartão', `<p>${esc(c.type)} • Final ${esc(c.last)}</p>${field('Instituição ou estabelecimento','recipient','text','maxlength="60" placeholder="Ex.: Xbox"')}${amountField()}${categoryField()}`, d => {
                if (c.locked) throw Error('Cartão bloqueado.');
                spend(parseAmount(d.get('amount')), d.get('category'), 'Cartão ' + c.type + ': ' + d.get('recipient').trim(), c.type === 'Crédito' ? 'credit' : 'debit');
                return 'Pagamento realizado!';
            });
            break;
        }
        case 'invest':
        case 'redeem':
            if (!assets[k])
                return;
            modal((type === 'invest' ? 'Investir em ' : 'Resgatar de ') + assets[k].name, `<p>${type === 'invest' ? 'Saldo disponível: ' + money(s.balance) : 'Aplicado: ' + money(s.invest[k])}</p>${amountField()}`, d => {
                let n = parseAmount(d.get('amount'));
                if (type === 'invest') {
                    if (n > s.balance)
                        throw Error('Saldo insuficiente.');
                    s.balance -= n;
                    s.invest[k] += n;
                    record('Aplicação ' + k, -n, 'investment', 'Transferência interna');
                }
                else {
                    if (n > s.invest[k])
                        throw Error('Valor superior à aplicação.');
                    s.invest[k] -= n;
                    s.balance += n;
                    record('Resgate ' + k, n, 'investment', 'Transferência interna');
                }
                return 'Operação concluída!';
            });
            break;
        case 'simulate':
            modal('Simular 30 dias', `<p>Aplica +0,9% ao CDI e sorteia uma variação de cenário de -3% a +4% no dólar e -8% a +10% no Bitcoin. Pode repetir para experimentar cenários. Não altera o calendário real.</p>`, () => {
                if (!totalInvest())
                    throw Error('Faça uma aplicação primeiro.');
                let diff = 0;
                for (let [k, r] of Object.entries({ CDI: .009, USD: Math.random() * .07 - .03, BTC: Math.random() * .18 - .08 })) {
                    let gain = Math.round(s.invest[k] * r);
                    s.invest[k] += gain;
                    diff += gain;
                }
                record('Simulação de rendimentos', 0, 'simulation', 'Variação da carteira: ' + (diff < 0 ? '−' : '+') + money(Math.abs(diff)));
                return 'Cenário simulado: ' + (diff < 0 ? '−' : '+') + money(Math.abs(diff));
            });
            break;
        case 'buy':
        case 'exchange':
            if (!p)
                return;
            modal(type === 'buy' ? 'Confirmar compra' : 'Trocar estrelas', `<h3>${p.name}</h3><p>${type === 'buy' ? money(p.price) : p.stars + ' estrelas'}</p>`, () => {
                assertInstitution(p.name);
                if (type === 'buy')
                    spend(p.price, 'Compras', 'Loja CY: ' + p.name);
                else {
                    if (s.stars < p.stars)
                        throw Error('Estrelas insuficientes.');
                    s.stars -= p.stars;
                    record('Resgate: ' + p.name, 0, 'reward', p.stars + ' estrelas');
                }
                s.purchases.unshift({ name: p.name, method: type === 'buy' ? money(p.price) : p.stars + ' estrelas' });
                save();
                return 'Pedido confirmado!';
            });
            break;
        case 'pro': {
            const id = b.dataset.plan, plan = plans[id];
            if (!plan || id === s.plan) return;
            const cost = plan.price + (s.plus ? 1000 : 0);
            modal('Alterar plano', `<h3>${plan.name}</h3><p>${id === 'free' ? 'O plano pago será encerrado sem reembolso; o Plus já ativo continua até o vencimento.' : `Total a cobrar na modalidade ativa: ${money(cost)} por 30 dias, incluindo Plus se ativo. A mudança inicia um novo período sem reembolso proporcional.`}</p>`, () => {
                if (id !== 'free') {
                    spend(cost, 'Assinaturas', 'Assinatura ' + plan.name + (s.plus ? ' + Plus' : ''));
                    s.planUntil = Date.now() + 30 * 86400000;
                    if (s.plus) s.plusUntil = s.planUntil;
                } else s.planUntil = 0;
                s.plan = id;
                save();
                return 'Plano atualizado!';
            });
            break;
        }
        case 'cancelpro':
            modal('Cancelar plano', '<p>O plano será encerrado imediatamente, sem reembolso. O Plus, se ativo, permanece até o vencimento.</p>', () => {
                s.plan = 'free'; s.planUntil = 0; save(); return 'Plano cancelado.';
            });
            break;
        case 'plus':
            modal('Ativar Cypher Plus', `<p>Cobrar R$ 10,00 na modalidade ativa. Estrelas em dobro até ${new Date(s.planUntil || Date.now() + 30 * 86400000).toLocaleDateString('pt-BR')}.</p>`, () => {
                if (s.plus) throw Error('Plus já está ativo.');
                spend(1000, 'Assinaturas', 'Adicional Cypher Plus');
                s.plus = true;
                s.plusSince = Date.now();
                s.plusUntil = s.planUntil || Date.now() + 30 * 86400000;
                save(); return 'Plus ativado! Novos resgates valem 2× estrelas.';
            });
            break;
        case 'plusoff':
            modal('Desativar Plus', '<p>O multiplicador será removido imediatamente, sem reembolso.</p>', () => { s.plus = false; s.plusUntil = 0; save(); return 'Plus desativado.'; });
            break;
        case 'familyadd':
            if (!hasFamily()) return;
            modal('Adicionar familiar', field('Nome ou apelido', 'member','text','maxlength="40"'), d => {
                const name = d.get('member').trim();
                if (!name || s.family.length >= 4 || s.family.some(n => n.toLowerCase() === name.toLowerCase())) throw Error('Nome inválido, repetido ou limite atingido.');
                s.family.push(name); save(); return 'Familiar adicionado!';
            });
            break;
        case 'familyremove': {
            const idx = Number(b.dataset.member);
            if (!hasFamily() || !s.family[idx]) return;
            modal('Remover familiar', `<p>Remover ${esc(s.family[idx])} do plano?</p>`, () => { s.family.splice(idx,1); save(); return 'Familiar removido.'; });
            break;
        }
        case 'familypix': {
            const name = s.family[Number(b.dataset.member)];
            if (!hasFamily() || !name) return;
            modal('Pix para familiar', `<p>Destinatário: ${esc(name)}</p>${amountField()}`, d => { spend(parseAmount(d.get('amount')), 'Transferências', 'Pix para familiar: ' + name); return 'Pix enviado!'; });
            break;
        }
        case 'draw':
            modal('Participar do sorteio PS5', '<p>Confirme o uso de 500 estrelas para emitir seu bilhete. A inscrição não concede estrelas.</p>', () => {
                if (s.raffle) throw Error('Você já está inscrito nesta campanha.');
                if (s.stars < 500) throw Error('Você precisa de 500 estrelas.');
                s.stars -= 500;
                s.raffle = {ticket: 'CY-' + String(Math.floor(Math.random()*900000)+100000), result: null};
                s.draws++;
                record('Inscrição no sorteio PS5', 0, 'raffle', '−500 estrelas · ' + s.raffle.ticket);
                return 'Inscrição confirmada!';
            });
            break;
        case 'drawresult':
            modal('Apurar sorteio', '<p>Consultar o resultado ilustrativo da campanha? Não haverá crédito de estrelas.</p>', () => {
                if (!s.raffle || s.raffle.result) throw Error('Não há bilhete pendente.');
                s.raffle.result = Math.random() < .01 ? 'Bilhete contemplado: PlayStation 5' : 'Bilhete não contemplado';
                s.drawResults.unshift(s.raffle.result);
                record('Resultado do sorteio PS5', 0, 'raffle', s.raffle.result);
                return s.raffle.result;
            });
            break;
        case 'reset':
            modal('Reiniciar conta', '<p>Apaga todas as movimentações e restaura o limite inicial compartilhado.</p>', () => {
                const {name, debitEnabled, credit, mode, firewall} = s;
                s = {...fresh(), name, debitEnabled, credit: credit ? emptyCredit(credit.limit) : null, mode, firewall: { limit: firewall.initial, initial: firewall.initial, spent: 0 }};
                if (!debitEnabled) s.balance = 0;
                save();
                return 'Conta reiniciada.';
            }, 'Reiniciar');
            break;
    }
}
$('modal-form').addEventListener('submit', e => {
    e.preventDefault();
    try {
        if (action) {
            const msg = action(new FormData(e.currentTarget));
            save();
            $('modal').close();
            render();
            if (msg)
                notify(msg);
        }
    }
    catch (err) {
        $('modal-error').textContent = err.message;
    }
});
$('close-modal').onclick = $('cancel-modal').onclick = () => $('modal').close();
$('enter').onclick = () => open('login');
$('create').onclick = () => open('register');
$('exit').onclick = showLanding;
document.addEventListener('click', e => {
    const b = e.target.closest('button,[data-go]');
    if (!b)
        return;
    if (b.dataset.open)
        open(b.dataset.open, b);
    if (b.dataset.mode && logged && ['credit','debit'].includes(b.dataset.mode) && enabled(b.dataset.mode)) {
        s.mode = b.dataset.mode; page = 'dashboard'; save(); render();
    }
    if (b.dataset.page && logged) {
        if (b.dataset.page === 'invest' && isCredit()) return;
        page = b.dataset.page;
        render();
        window.scrollTo({ top: 0, behavior: 'auto' });
    }
    if (b.dataset.go && logged) {
        e.preventDefault();
        page = 'dashboard';
        render();
    }
    if (b.dataset.category) {
        storeCategory = b.dataset.category;
        render();
    }
    if (b.dataset.toggle) {
        visible = !visible;
        render();
    }
    if (b.dataset.claim && logged) {
        rollover();
        const item = goals().find(g => g[0] === b.dataset.claim);
        if (item && item[3] && !s.claimed.includes(item[0])) {
            const factor = multiplier();
            const points = item[2] * factor;
            s.claimed.push(item[0]);
            s.stars += points;
            record('Meta concluída: ' + item[1], 0, 'reward', '+' + points + ' estrelas' + (factor === 2 ? ' (Plus 2×)' : ''));
            render();
            notify('+' + points + ' estrelas resgatadas!' + (factor === 2 ? ' Plus 2× aplicado.' : ''));
        }
    }
    if (b.dataset.info) {
        const info = { about: ['Sobre', 'Cypherbank é uma plataforma de proteção financeira. O ambiente de demonstração não movimenta dinheiro real.'], privacy: ['Privacidade', 'Gerenciar dados da conta permanecem no navegador. Não informe dados financeiros reais.'], contact: ['Contato', 'Central de informações Cypherbank. Atendimento indisponível.'] }[b.dataset.info];
        modal(info[0], '<p>' + info[1] + '</p>', null);
    }
    if (b.dataset.download) {
        const txt = 'CYPHERBANK — EXTRATO DE DEMONSTRAÇÃO\n' + s.history.map(t => `${new Date(t.date).toLocaleString('pt-BR')} | ${t.name} | ${money(t.amount)} | ${t.detail}`).join('\n');
        const url = URL.createObjectURL(new Blob([txt], { type: 'text/plain;charset=utf-8' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = 'extrato-cypherbank.txt';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 500);
    }
});
document.addEventListener('input', e => {
    if (e.target.name === 'salary' && e.target.closest('#modal')) {
        const target = $('modal').querySelector('[name=firewall]');
        if (target) target.max = Number(e.target.value) > 0 ? e.target.value : '1000000';
    }
    if (e.target.id === 'store-search') {
        storeSearch = e.target.value;
        $('store-results').innerHTML = storeCards();
        setupImages();
    }
});
document.addEventListener('change', e => {
    if (e.target.id === 'register-mode') {
        const credit = e.target.value === 'credit';
        $('salary-box').hidden = !credit;
        $('salary-box').disabled = !credit;
        const target = $('modal').querySelector('[name=firewall]');
        const salary = $('modal').querySelector('[name=salary]');
        if (target) target.max = credit && Number(salary.value) > 0 ? salary.value : '1000000';
    }
    if (e.target.dataset.cat) {
        const c = e.target.dataset.cat;
        s.blocked = e.target.checked ? [...new Set([...s.blocked, c])] : s.blocked.filter(x => x !== c);
        save();
        notify(e.target.checked ? 'Categoria bloqueada.' : 'Categoria liberada.');
    }
});
if (logged)
    showApp();
else
    showLanding();
setTimeout(() => $('splash').classList.add('gone'), 1550);
