import { act, load, save, seed, findEnts, halalValid, progress, salesTotal, salesCsv, workdays, iso, KEY, ME, LOT_TARGET, TOWNS, FACILITIES } from './store.js';
import { translate, FEATURES } from './text.js';

const PREFS = `${KEY}-prefs`;
const $ = (q, el = document) => el.querySelector(q);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

let disk = null;
try { disk = window.localStorage; } catch { /* storage is blocked: the app still works until it is closed */ }
const storage = disk ?? { getItem: () => null, setItem: () => { throw new Error('blocked'); } };
let s = load(storage);
let prefs = { lang: 'en', theme: 'dark' };
try { prefs = { ...prefs, ...JSON.parse(storage.getItem(PREFS)) }; } catch { /* keep defaults */ }
let pretendOffline = false, wasOnline = navigator.onLine, install = null, route = [], toastTimer, storageWarned = false, keepToast = false;
const find = { q: '', cat: 'All', town: 'All' };

const online = () => navigator.onLine && !pretendOffline;
const t = (text, ...args) => esc(translate(prefs.lang, text, ...args));
const loc = () => (prefs.lang === 'fil' ? 'fil-PH' : 'en-PH');
const asDate = (d) => new Date(`${d}T00:00:00`);
const date = (d) => esc(asDate(d).toLocaleDateString(loc(), { day: 'numeric', month: 'short', year: 'numeric' }));
const day = (d) => esc(asDate(d).toLocaleDateString(loc(), { weekday: 'short', day: 'numeric', month: 'short' }));
const num = (n) => Number(n).toLocaleString('en-PH');
const peso = (n) => `₱${num(n)}`;

const ICON = {
  home: 'M3 11l9-7 9 7M5 10v10h14V10M10 20v-6h4v6', halal: 'M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6zM9 12l2 2 4-4', sell: 'M4 8h16l-1 12H5zM8 8a4 4 0 018 0',
  move: 'M2 6h12v10H2zM14 10h4l4 3v3h-8M6 19a2 2 0 100-4 2 2 0 000 4zM17 19a2 2 0 100-4 2 2 0 000 4z', sales: 'M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2zM9 8h6M9 12h6',
  enroll: 'M10 11a4 4 0 100-8 4 4 0 000 8zM3 21c0-4 3-7 7-7M17 13v8M13 17h8', check: 'M9 4h6v3H9zM9 5H5v16h14V5h-4M9 14l2 2 4-4', progress: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  find: 'M11 18a7 7 0 100-14 7 7 0 000 14zM16 16l5 5', tennun: 'M4 4h16v16H4zM4 12l8-8 8 8-8 8z', mine: 'M4 5h16v11H9l-5 4z',
};
const TABS = {
  seller: [['home', 'Home'], ['halal', 'Halal'], ['sell', 'Sell'], ['move', 'Book'], ['sales', 'Sales']],
  officer: [['enroll', 'Enroll'], ['check', 'Check'], ['progress', 'Progress']],
  buyer: [['find', 'Find'], ['tennun', 'Tennun'], ['mine', 'My inquiries']],
};
const ROLE = { seller: 'Kapeng Lamitan', officer: 'Negosyo Center officer', buyer: 'Buyer' };

/* Small parts */
const tag = (text, cls = '') => `<span class="tag ${cls}">${text}</span>`;
const stage = (n) => tag(t('Stage {0}', n));
const head = (title, extra = '') => `<div class="r"><h1 tabindex="-1">${title}</h1>${extra}</div>`;
const field = (label, input) => `<label class="f"><span>${label}</span>${input}</label>`;
const options = (list, chosen) => list.map(([v, name]) => `<option value="${esc(v)}"${v === chosen ? ' selected' : ''}>${name}</option>`).join('');
const err = '<p class="err" role="alert"></p>';
const amount = (e) => (e.id === ME ? t('{0} packs ready', num(s.stock)) : e.qty ? t(e.unit === 'bottle' ? '{0} bottles ready' : '{0} pieces ready', num(e.qty)) : e.tonnes ? t('{0} tonnes on', num(e.tonnes)) + ' ' + day(e.ready) : t('{0} enterprise', translate(prefs.lang, e.size)));
const price = (e) => (e.price ? t({ pack: '{0} a pack', bottle: '{0} a bottle', piece: '{0} each' }[e.unit], peso(e.price)) : t('Price on request'));
const product = (e) => (e.prod ? t(e.prod) : t('Products to be added'));
const entCard = (e) => `<a class="card" href="#/buyer/item/${e.id}"><span class="r"><strong>${esc(e.name)}</strong>${halalValid(e) ? tag(t('Halal (sample)'), 'gold') : ''}</span><span>${product(e)}</span><span class="soft">${t(e.town)}. ${amount(e)}</span></a>`;
const status = (q) => tag(q.waiting ? t('Waiting for signal') : q.reply ? t('Answered') : q.mine && route[0] === 'buyer' ? t('Sent') : t('New'));

const VIEW = {
  seller: {
    home() {
      const own = s.inq.filter((q) => q.ent === ME), open = own.filter((q) => !q.reply).length;
      const badge = halalValid(s.ents[0]) ? 'Halal certified (sample)' : s.halal !== 'draft' ? 'Halal: applied' : s.checks.includes(false) ? 'Halal: preparing' : 'Halal: ready to apply';
      const permits = [['Business name', 'Done'], ['Barangay clearance', 'Done'], ["Mayor's permit", s.help === 'visit' ? 'Visit set' : 'Next'], ['Tax registration', 'Later']];
      return `${head(open === 1 ? t('A buyer is waiting for your answer') : open ? t('{0} buyers are waiting for your answer', open) : t('All buyers are answered'))}
      <div class="cols"><div class="stack">
        <section class="card fill"><div class="r"><h2>Kapeng Lamitan</h2></div><p>${tag(t(badge))}</p><p class="soft">${t('Micro enterprise, City of Lamitan. Profile verified.')}</p></section>
        <section class="card"><h2>${t('Buyer inquiries')}</h2>${own.map((q) => `<div class="sep"><div class="r"><strong>${t(q.from)}</strong>${status(q)}</div><p>${t(q.qty)}</p>${q.msg ? `<p>${t(q.msg)}</p>` : ''}
          ${q.reply ? `<p class="soft">${t('You replied:')} ${t(q.reply)}</p>` : `<div class="two"><button class="p" data-do="reply" data-id="${q.id}" data-full="1">${t('Available')}</button><button class="g" data-do="reply" data-id="${q.id}">${t('Offer less')}</button></div>`}</div>`).join('')}</section>
      </div><div class="stack">
        <section class="card rows"><h2>${t('Permits')}</h2><p class="soft">${t('Take these one at a time. The next one is marked.')}</p><div>${permits.map(([a, b]) => `<div class="r"><span>${t(a)}</span>${tag(t(b), b === 'Next' ? 'gold' : '')}</div>`).join('')}</div>
          <button class="g" data-do="help"${s.help === 'no' ? '' : ' disabled'}>${s.help === 'visit' ? t('Officer visits on') + ' ' + day(s.visitOn) + ', 9 AM' : t({ no: "Get help with the mayor's permit", queued: 'Request waiting for signal', asked: 'Request sent' }[s.help])}</button></section>
        <section class="card"><h2>${t('Text messages')}</h2><p class="soft">${t('Key updates would also arrive by SMS. This prototype only shows them here.')}</p>${s.sms.map((m) => `<p class="sep">${t(m)}</p>`).join('')}</section>
      </div></div>`;
    },
    halal() {
      const names = ['Ingredient list with sources', 'No shared equipment with non-halal items', 'Clean storage and transport plan', 'Business name certificate copy', 'Product label draft', 'Staff briefed on halal handling'];
      const n = s.checks.filter(Boolean).length, all = n === names.length, cert = s.ents[0].cert, draft = s.halal === 'draft';
      const steps = [['Prepare', true], ['Certifier review', s.halal === 'sent' || s.halal === 'certified'], ['Certified', s.halal === 'certified']];
      const note = s.halal === 'certified' ? ['Certificate confirmed', `${t('Buyers can now see your halal badge. It hides itself after')} ${date(cert.until)}.`]
        : s.halal === 'sent' ? ['With the certifier', t('The certifier reviews your documents and may visit. You will get an SMS with the decision.')]
        : s.halal === 'queued' ? ['Waiting for signal', t('Your application is saved on this phone.')] : null;
      return `${head(t('Halal readiness'))}<p class="soft">${t('This checklist prepares your application. Only a halal certification body can certify your product.')}</p>
      <ol class="step3">${steps.map(([name, on]) => `<li${on ? ' class="on"' : ''}>${t(name)}</li>`).join('')}</ol>
      ${note ? `<section class="card fill"><h2>${t(note[0])}</h2><p>${note[1]}</p>${s.halal === 'sent' ? `<p class="soft">${t('To try the next step, switch to the officer view and open Check.')}</p>` : ''}</section>` : ''}
      <section class="card rows"><div class="r"><h2>${t('Your checklist')}</h2>${tag(t('{0} of {1}', n, names.length))}</div>${names.map((c, i) => `<label class="tick"><input type="checkbox" id="c${i}" data-do="check" data-i="${i}"${s.checks[i] ? ' checked' : ''}${draft ? '' : ' disabled'}><span>${t(c)}</span></label>`).join('')}</section>
      ${draft ? `<button class="p" data-do="apply"${all ? '' : ' disabled'}>${all ? t('Send application to the certifier') : t('Complete all items to apply')}</button>` : ''}`;
    },
    sell() {
      const { lot } = s;
      return `${head(t('Sell'))}<div class="cols">
      <section class="card"><div class="r"><h2>${t('Native coffee, 250 g')}</h2>${tag(t('Live'))}</div><p>${t('{0} a pack', '₱180')}</p>
        <div class="r"><span>${t('Packs available')}</span><div class="num"><button class="g" data-do="stock" data-by="-10" aria-label="${t('Ten fewer packs')}">−</button><strong aria-live="polite">${s.stock}</strong><button class="g" data-do="stock" data-by="10" aria-label="${t('Ten more packs')}">+</button></div></div>
        <a class="g" href="#/buyer/item/${ME}">${t('See it as a buyer')}</a></section>
      <section class="card fill"><div class="r"><h2>${t('Sell as a group')}</h2>${stage(2)}</div><p>${t('Lamitan coffee growers. Collection on')} ${day(lot.collect)}.</p>
        <progress max="${LOT_TARGET}" value="${lot.kg}" aria-label="${t('Group volume')}"></progress><p>${t('{0} kg of {1} kg promised by {2} growers', num(lot.kg), num(LOT_TARGET), lot.growers)}</p>
        ${lot.joined ? `<p><strong>${t('Your share: {0} kg', num(lot.joined))}</strong></p>` : `<form class="stack" data-do="lot" novalidate>${field(t('Your share in kilos'), '<input id="lot-kg" name="kg" type="number" min="1" inputmode="numeric" value="40">')}${err}<button class="p">${t('Join the group')}</button></form>`}</section></div>`;
    },
    move() {
      const days = workdays(new Date(), 4), { cargo } = s;
      return `${head(t('Book'), stage(2))}<div class="cols"><section class="card"><h2>${t('Book a facility')}</h2>
      <form class="stack" data-do="book"><fieldset class="opts"><legend>${t('Facility')}</legend>${FACILITIES.map(([a, b], i) => `<label><input type="radio" name="fac" id="fac${i}" value="${i}"${i ? '' : ' checked'}><strong>${t(a)}</strong><span class="soft">${t(b)}</span></label>`).join('')}</fieldset>
      <fieldset class="opts days"><legend>${t('Choose a day')}</legend>${days.map((d, i) => `<label><input type="radio" name="day" id="day${i}" value="${d}"${i ? '' : ' checked'}><span>${day(d)}</span></label>`).join('')}</fieldset>${err}<button class="p">${t('Reserve')}</button></form></section>
      <div class="stack"><section class="card fill"><h2>${t('Shared cargo')}</h2><p>${t('Port of Lamitan to Zamboanga. Sails on')} ${day(cargo.sails)}.</p><progress max="${cargo.room}" value="${cargo.crates}" aria-label="${t('Space taken')}"></progress><p>${t('{0} of {1} crates taken', cargo.crates, cargo.room)}</p>
        ${cargo.joined ? `<p><strong>${t('Your crates: {0}', cargo.joined)}</strong></p>` : `<form class="stack" data-do="cargo" novalidate>${field(t('How many crates?'), '<input id="crates" name="crates" type="number" min="1" inputmode="numeric" value="2">')}${err}<button class="p">${t('Join this shipment')}</button></form>`}</section>
      <section class="card"><h2>${t('Your bookings')}</h2>${s.bookings.map((b) => `<div class="sep"><div class="r"><span>${t(FACILITIES[b.fac][0])}<br><span class="soft">${day(b.day)}${b.waiting ? `. ${t('Waiting for signal')}` : ''}</span></span><button class="g" data-do="unbook" data-id="${b.id}">${t('Cancel')}</button></div></div>`).join('') || `<p class="soft">${t('Nothing is booked yet.')}</p>`}</section></div></div>`;
    },
    sales() {
      return `${head(t('Sales records'), stage(3))}<div class="cols"><div class="stack"><section class="card fill"><span>${t('Total recorded')}</span><strong class="big">${peso(salesTotal(s))}</strong></section>
      <form class="card" data-do="sale" novalidate>${field(t('What did you sell?'), `<input id="sale-item" name="item" maxlength="80" autocomplete="off" placeholder="${t('10 packs of coffee')}">`)}${field(t('Amount in pesos'), '<input id="sale-amt" name="amt" type="number" min="1" step="any" inputmode="decimal" placeholder="1800">')}${err}<button class="p">${t('Add sale')}</button></form></div>
      <div class="stack"><section class="card rows"><h2>${t('Latest sales')}</h2><div>${s.sales.map((x) => `<div class="r"><span>${t(x.item)}<br><span class="soft">${date(x.on)}</span></span><strong>${peso(x.amt)}</strong></div>`).join('')}</div></section>
      <button class="g" data-do="csv">${t('Download for a finance application')}</button><p class="soft">${t('Later, you could choose an Islamic bank or microfinance provider and agree before anything is shared.')}</p></div></div>`;
    },
  },
  officer: {
    enroll() {
      const added = s.ents.filter((e) => e.id >= 100);
      return `${head(t('Enroll an enterprise'))}<div class="cols"><form class="card" data-do="enroll" novalidate><p class="soft">${t('Prototype: use a made-up name, not a real person or business.')}</p>
      ${field(t('Enterprise name'), `<input id="en-name" name="name" maxlength="80" autocomplete="off" placeholder="${t('Name on the signboard')}">`)}
      ${field(t('City or municipality'), `<select id="en-town" name="town">${options(TOWNS.map((x) => [x, t(x)]))}</select>`)}
      ${field(t('Main product group'), `<select id="en-cat" name="cat">${options([['Food', t('Food')], ['Craft', t('Craft')], ['Farm', t('Farm and sea')]])}</select>`)}
      ${field(t('Size'), `<select id="en-size" name="size">${options([['Nano', t('Nano, home-based')], ['Micro', t('Micro, up to ₱3 million in assets')], ['Small', t('Small, up to ₱15 million')], ['Medium', t('Medium, up to ₱100 million')]])}</select>`)}
      <label class="tick"><input type="checkbox" id="en-ok" name="consent"><span>${t('The owner agrees to the use of their data for this service. I read the notice to them.')}</span></label>${err}<button class="p">${t('Save enterprise')}</button></form>
      <section class="card rows"><h2>${t('Enrolled on this phone')}</h2>${added.map((e) => `<div class="r"><span>${esc(e.name)}<br><span class="soft">${t(e.town)}</span></span>${tag(e.waiting ? t('Waiting for signal') : t('Enrolled'))}</div>`).join('') || `<p class="soft">${t('No one yet. You can enroll without signal, for example during a field visit.')}</p>`}</section></div>`;
    },
    check() {
      const halal = s.halal === 'sent', help = s.help === 'asked';
      return `${head(t('Requests to check'))}${halal || help ? '' : `<p class="soft">${t('Nothing is waiting. A halal application or a permit request appears here once an enterprise sends it.')}</p>`}<div class="cols">
      ${halal ? `<form class="card" data-do="certify" novalidate><div class="r"><h2>Kapeng Lamitan</h2>${tag('Halal')}</div><p>${t('The application is with the certifier. Record the certificate only after the certifier confirms it.')}</p>
        ${field(t('Certificate number'), `<input id="cert-no" name="no" maxlength="40" autocomplete="off" placeholder="${t('From the certifier')}">`)}${field(t('Issued by'), `<input id="cert-by" name="issuer" maxlength="80" autocomplete="off" placeholder="${t('Halal certification body')}">`)}${field(t('Valid until'), `<input id="cert-until" name="until" type="date" min="${iso(new Date())}">`)}
        <label class="tick"><input type="checkbox" id="cert-ok" name="ok"><span>${t('I confirmed the number, issuer and expiry date with the certifier.')}</span></label>${err}<button class="p">${t('Show halal badge')}</button></form>` : ''}
      ${help ? `<section class="card"><div class="r"><h2>Kapeng Lamitan</h2>${tag(t('Permit help'))}</div><p>${t("Needs help with the mayor's permit.")}</p><button class="p" data-do="visit">${t('Set a visit for')} ${day(workdays(new Date(), 2)[1])}, 9 AM</button></section>` : ''}</div>`;
    },
    progress() {
      const p = progress(s);
      const stats = [['Active in the last 90 days', 'Target 40%', '44%'], ['Halal applications', 'Target 20', p.halalApps], ['Inquiries answered', 'Target 60% in 3 days', `${p.answered}%`], ['Newly registered', 'Target 40', 15]];
      return `${head(t('Pilot progress'))}<div class="cols"><div class="stack"><section class="card fill"><span>${t('Verified enterprises')}</span><strong class="big">${p.enrolled}</strong><progress max="150" value="${p.enrolled}" aria-label="${t('Verified enterprises')}"></progress><span>${t('Stage 1 target: 150')}</span></section>
      <section class="card"><h2>${t('By pilot area')}</h2>${[['City of Lamitan', p.lamitan], ['Maluso', p.maluso]].map(([a, n]) => `<div class="r"><span>${t(a)}</span><strong>${n}</strong></div><progress max="${p.enrolled}" value="${n}" aria-label="${t(a)}"></progress>`).join('')}</section></div>
      <section class="card rows"><h2>${t('Sample results')}</h2><div>${stats.map(([a, b, c]) => `<div class="r"><span>${t(a)}<br><span class="soft">${t(b)}</span></span><strong>${c}</strong></div>`).join('')}</div></section></div>`;
    },
  },
  buyer: {
    find() {
      const chip = (kind, v, name) => `<button class="pill${find[kind] === v ? ' on' : ''}" id="${kind}-${esc(v).replace(/ /g, '-')}" aria-pressed="${find[kind] === v}" data-pick="${kind}" data-v="${esc(v)}">${t(name)}</button>`;
      return `${head(t('Find products from Basilan'))}${field(t('Search'), `<input id="find-q" type="search" value="${esc(find.q)}" placeholder="${t('Coffee, rubber, sardines')}">`)}
      <div class="chips" role="group" aria-label="${t('Product group')}">${[['All', 'All'], ['Food', 'Food'], ['Craft', 'Craft'], ['Farm', 'Farm and sea'], ['Halal', 'Halal']].map(([v, n]) => chip('cat', v, n)).join('')}</div>
      <div class="chips" role="group" aria-label="${t('Place')}">${[['All', 'All places'], ...TOWNS.map((x) => [x, x])].map(([v, n]) => chip('town', v, n)).join('')}</div><div id="results" class="stack">${results()}</div>`;
    },
    item(id) {
      const e = s.ents.find((x) => x.id === Number(id) && !x.waiting);
      const back = `<p><a href="#/buyer/find">${t('Back to results')}</a></p>`;
      if (!e) return `${back}${head(t('This enterprise is no longer listed.'))}`;
      const ok = halalValid(e);
      const [h, p] = ok ? ['Halal certificate confirmed (sample)', `${t('An officer confirmed this certificate with its issuer.')} ${t('Certificate {0}, issued by {1}.', e.cert.no, e.cert.issuer)} ${t('Valid until')} ${date(e.cert.until)}.`]
        : e.noHalal ? ['Halal badge not used', t('This product is not listed as a halal-certified item.')] : ['No halal certificate yet', t('This enterprise has no confirmed certificate on the hub.')];
      return `${back}${head(esc(e.name))}<div class="cols"><div class="stack"><section class="card fill"><h2>${product(e)}</h2><p>${price(e)}</p><p class="soft">${amount(e)}. ${t(e.town)}.</p></section><section class="card"><h2>${t(h)}</h2><p>${p}</p></section></div>
      <form class="card" data-do="inquire" data-ent="${e.id}" novalidate><h2>${t('Send an inquiry')}</h2>${field(t('How much do you need?'), `<input id="iq-qty" name="qty" maxlength="60" autocomplete="off" placeholder="${t('50 packs a month')}">`)}${field(t('Message'), `<textarea id="iq-msg" name="msg" rows="3" maxlength="400" placeholder="${t('Delivery place and date')}"></textarea>`)}${err}<button class="p">${t('Send inquiry')}</button><p class="soft">${t('In the full hub, the enterprise gets this in the app and by SMS. You agree on payment and delivery directly.')}</p></form></div>`;
    },
    tennun() {
      return `${head(t('Yakan tennun'), stage(2))}<div class="swatch" role="presentation"></div><div class="cols"><section class="card"><h2>${t('Woven in Basilan')}</h2><p>${t('Tennun is the handwoven cloth of the Yakan people. This page will present weavers, their designs and where each piece was made.')}</p><p>${t('A weaver decides what is shown. Names, photos and patterns appear only with their permission.')}</p></section>
      <div class="stack">${s.ents.filter((e) => e.id === 3).map(entCard).join('')}</div></div>`;
    },
    mine() {
      const mine = s.inq.filter((q) => q.mine);
      return `${head(t('My inquiries'))}${mine.length ? '' : `<p class="soft">${t('You have not sent an inquiry yet. Open a product to send one.')}</p>`}<div class="cols">${mine.map((q) => `<section class="card"><div class="r"><h2>${esc(s.ents.find((e) => e.id === q.ent)?.name)}</h2>${status(q)}</div><p>${esc(q.qty)}</p>${q.msg ? `<p>${esc(q.msg)}</p>` : ''}${q.reply && !q.waiting ? `<p><strong>${t('Reply:')}</strong> ${t(q.reply)}</p>` : q.ent === ME && !q.reply ? `<p class="soft">${t('To answer it, switch to the enterprise view.')}</p>` : ''}</section>`).join('')}</div>`;
    },
  },
};

function results() {
  const list = findEnts(s, find);
  return list.length ? `<div class="cols">${list.map(entCard).join('')}</div>` : `<p>${t('No enterprise matches. Try another word or choose All.')}</p>`;
}

const settings = () => `<div class="chips"><button class="pill" data-set="lang">${prefs.lang === 'en' ? 'Filipino' : 'English'}</button><button class="pill" data-set="theme" aria-pressed="${prefs.theme === 'bright'}">${prefs.theme === 'bright' ? t('Dark screen') : t('Bright screen for outdoors')}</button>${install ? `<button class="pill on" data-set="install">${t('Install on this device')}</button>` : ''}</div>`;
const strip = () => `<div class="strip">${t('Prototype with sample data and badges.')} <a href="#/about">${t('About')}</a></div>`;

const START = () => `${strip()}<main class="start"><div class="hero"><img src="/icons/seal.webp" width="84" height="84" alt="${t('Seal of the Ministry of Trade, Investments and Tourism')}"><h1 class="brand" tabindex="-1">Basilan MSME Hub</h1><p>${t('Register, get halal-ready, sell together and reach buyers. It works even without signal.')}</p></div>
  <div class="stack"><h2>${t('Open the hub as')}</h2>
  <a class="card lead" href="#/seller/home"><strong>${t('An enterprise')}</strong><span>${t('Kapeng Lamitan, a coffee maker')}</span></a>
  <a class="card fill" href="#/officer/enroll"><strong>${t('A Negosyo Center officer')}</strong><span>${t('Enroll, check and monitor')}</span></a>
  <a class="card fill" href="#/buyer/find"><strong>${t('A buyer')}</strong><span>${t('Find products and send inquiries')}</span></a></div>
  <div class="wide">${settings()}</div></main>`;

const ABOUT = () => `${strip()}<main class="about"><p><a href="#/">${t('Back to start')}</a></p>${head(t('About this prototype'))}
  <div class="cols"><section class="card"><h2>${t('What is real and what is not')}</h2><ul class="plain"><li>${t('Every enterprise, price, number, certificate and halal badge here is made up for review.')}</li><li>${t('Nothing is sent to MTIT, a certifier or a buyer. No SMS goes out.')}</li><li>${t('What you type stays in this browser. Please do not enter real personal details.')}</li><li>${t('The hub does not certify halal products, lend money or hold payments.')}</li><li>${t('The Filipino text is a draft and still needs review.')}</li></ul></section>
  <section class="card"><h2>${t('Things to try')}</h2><ul class="plain"><li>${t('Send an inquiry as a buyer, then answer it in the enterprise view.')}</li><li>${t('Finish the halal checklist, then confirm the certificate as an officer.')}</li><li>${t('Turn the signal off, enroll an enterprise, then turn it on again.')}</li></ul></section></div>
  <section class="card"><h2>${t('Put it on your phone')}</h2><p>${t('Android: open the Chrome menu and choose Install app or Add to Home screen. iPhone: tap Share in Safari, then Add to Home Screen.')}</p>${settings()}</section>
  <section class="card"><h2>${t('What each stage adds')}</h2><div class="cols">${[1, 2, 3].map((n) => `<div class="sep"><strong>${t('Stage {0}', n)}</strong><ul class="plain">${FEATURES[n].map((f) => `<li>${t(f)}</li>`).join('')}</ul></div>`).join('')}</div><p class="soft">${t('The stages follow the draft Terms of Reference and can still change.')}</p></section>
  <section class="card"><h2>${t('Start again')}</h2><p>${t('This clears what you entered on this device and brings back the sample data.')}</p><button class="g" data-set="reset">${t('Clear and start again')}</button></section></main>`;

function shell(role, tab, id) {
  const current = tab === 'item' ? 'find' : tab;
  const net = online() ? t('Signal on') : s.pending ? t('Offline, {0} saved', s.pending) : t('Offline');
  return `<div class="shell">${strip()}<div class="side"><div class="side-in"><header class="top"><img src="/icons/seal.webp" width="36" height="36" alt=""><div class="who"><strong>${t(ROLE[role])}</strong><a href="#/">${t('Switch view')}</a></div><button class="pill${online() ? '' : ' off'}" data-set="net" aria-pressed="${!online()}">${net}</button></header>
  <nav aria-label="${t('Main')}">${TABS[role].map(([k, name]) => `<a href="#/${role}/${k}"${k === current ? ' aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[k]}"/></svg>${t(name)}</a>`).join('')}</nav></div></div>
  <main>${VIEW[role][tab](id)}</main></div>`;
}

const readRoute = () => {
  const [role, tab, id] = location.hash.replace(/^#\/?/, '').split('/');
  if (role === 'about') return ['about'];
  if (!Object.hasOwn(TABS, role)) return ['start'];
  return [role, Object.hasOwn(VIEW[role], tab ?? '') ? tab : TABS[role][0][0], id];
};
const focusKey = (el) => (el?.id ? `#${CSS.escape(el.id)}` : el?.dataset?.do ? `[data-do="${el.dataset.do}"]${el.dataset.id ? `[data-id="${el.dataset.id}"]` : ''}${el.dataset.by ? `[data-by="${el.dataset.by}"]` : ''}` : el?.dataset?.set ? `[data-set="${el.dataset.set}"]` : '');

function render({ keep = true } = {}) {
  const next = readRoute(), moved = next.join('/') !== route.join('/'), first = !route.length;
  const key = moved ? '' : focusKey(document.activeElement);
  // Keep half-typed forms when the page redraws under them, for example when signal returns.
  const typed = moved || !keep ? [] : [...document.querySelectorAll('main form :is(input,select,textarea)[id]')].map((el) => [el.id, el.value, el.checked]);
  route = next;
  document.documentElement.lang = prefs.lang;
  document.documentElement.dataset.theme = prefs.theme;
  $('meta[name=theme-color]').content = prefs.theme === 'bright' ? '#ffffff' : '#011a12';
  $('#app').innerHTML = route[0] === 'start' ? START() : route[0] === 'about' ? ABOUT() : shell(...route);
  for (const [id, value, checked] of typed) { const el = document.getElementById(id); if (!el) continue; if (el.type === 'checkbox' || el.type === 'radio') el.checked = checked; else el.value = value; }
  const title = $('h1')?.textContent;
  document.title = route[0] === 'start' ? 'Basilan MSME Hub (prototype)' : `${title} | Basilan MSME Hub (prototype)`;
  if (moved && !first) { window.scrollTo(0, 0); $('h1')?.focus({ preventScroll: true }); }
  else if (key) ($(key) && !$(key).disabled ? $(key) : $('h1'))?.focus({ preventScroll: true });
}

function say(text, ...args) {
  clearTimeout(toastTimer);
  $('#toast').textContent = text ? translate(prefs.lang, text, ...args) : '';
  if (text) toastTimer = setTimeout(() => { $('#toast').textContent = ''; }, 5000);
}
function store() {
  if (save(storage, s) || storageWarned) return;
  storageWarned = true;
  say('This browser blocks storage. Your entries will be lost when you close it.');
}
function run(type, data, form) {
  const r = act(s, type, data, { online: online() });
  if (!r.ok && form) { $('.err', form).textContent = translate(prefs.lang, r.say, ...r.args); return false; }
  s = r.s;
  render({ keep: !form });
  say(r.say, ...r.args);
  if (r.ok) store();
  return r.ok;
}
function netChanged() {
  const now = online();
  if (now === wasOnline) { render(); return; }
  wasOnline = now;
  if (now) run('sync'); else { render(); say('You are offline. You can keep working.'); }
}

const SET = {
  lang() { prefs.lang = prefs.lang === 'en' ? 'fil' : 'en'; savePrefs(); },
  theme() { prefs.theme = prefs.theme === 'bright' ? 'dark' : 'bright'; savePrefs(); },
  net() {
    if (!navigator.onLine) { say('This device has no signal. Your work is saved here.'); return; }
    pretendOffline = !pretendOffline; netChanged();
  },
  async install() { const p = install; install = null; await p.prompt(); render(); },
  reset() {
    if (!window.confirm(translate(prefs.lang, 'Clear everything you entered on this device?'))) return;
    s = seed(); store(); render(); say('The sample data is back.');
  },
};
function savePrefs() { try { storage.setItem(PREFS, JSON.stringify(prefs)); } catch { /* not kept */ } render(); }

document.addEventListener('click', (ev) => {
  const el = ev.target.closest('button');
  if (!el || el.disabled) return;
  if (el.dataset.set) { SET[el.dataset.set](); return; }
  if (el.dataset.pick) { find[el.dataset.pick] = el.dataset.v; render(); return; }
  if (el.dataset.do === 'csv') {
    // The byte order mark lets Excel show the text correctly.
    const url = URL.createObjectURL(new Blob(['\ufeff', salesCsv(s)], { type: 'text/csv;charset=utf-8' }));
    Object.assign(document.createElement('a'), { href: url, download: 'sample-sales-records.csv' }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    say('Sales records downloaded.');
  } else if (el.dataset.do) {
    const { id, by, full } = el.dataset;
    run(el.dataset.do, { id: Number(id), by: Number(by), full: Boolean(full) });
  }
});
document.addEventListener('change', (ev) => { if (ev.target.dataset.do === 'check') run('check', { i: Number(ev.target.dataset.i) }); });
document.addEventListener('input', (ev) => {
  if (ev.target.id === 'find-q') { find.q = ev.target.value; $('#results').innerHTML = results(); }
  const e = ev.target.form && $('.err', ev.target.form);
  if (e) e.textContent = '';
});
document.addEventListener('submit', (ev) => {
  ev.preventDefault();
  const form = ev.target;
  if (!form.dataset.do) return;
  const data = { ...Object.fromEntries(new FormData(form)), ent: Number(form.dataset.ent) };
  if (run(form.dataset.do, data, form) && form.dataset.do === 'inquire') { keepToast = true; location.hash = '#/buyer/mine'; }
});
window.addEventListener('hashchange', () => { if (!keepToast) say(''); keepToast = false; render(); });
window.addEventListener('online', netChanged);
window.addEventListener('offline', netChanged);
// Two windows can show both sides of an inquiry: each follows the other.
window.addEventListener('storage', (ev) => { if (ev.key === KEY) { s = load(storage); render(); } });
window.addEventListener('beforeinstallprompt', (ev) => { ev.preventDefault(); install = ev; if (route[0] === 'start' || route[0] === 'about') render(); });
window.addEventListener('appinstalled', () => { install = null; render(); });

if (s.pending && online()) { s = act(s, 'sync').s; store(); }
render();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => { /* the app still works with signal */ });
