// State and rules for the prototype. No page code here, so tests can run it in Node.
// Everything is sample data and stays in this browser.

export const VERSION = 2;
export const KEY = 'basilan-msme-hub';
export const ME = 1; // the enterprise shown in the enterprise view
export const LOT_TARGET = 1000;
export const TOWNS = ['City of Lamitan', 'Maluso']; // Stage 1 pilot areas in the Terms of Reference
export const CATS = ['Food', 'Craft', 'Farm'];
export const SIZES = ['Nano', 'Micro', 'Small', 'Medium'];
export const FACILITIES = [
  ['Ice plant, Lantawan', 'Ice for the catch, by the kilo'],
  ['Cold storage, Lamitan', 'Chilled space near the port'],
  ['Shared packing room, Maluso', 'Sealer and label printer'],
];

export const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

// Fixed national holidays only. The full hub needs the yearly proclamation, including Eid.
const HOLIDAYS = ['01-01', '04-09', '05-01', '06-12', '08-21', '11-01', '11-30', '12-08', '12-24', '12-25', '12-30', '12-31'];

/** The next working days, starting tomorrow. */
export function workdays(today, count) {
  const out = [];
  for (let n = 1; out.length < count; n++) {
    const d = addDays(today, n);
    if (d.getDay() % 6 && !HOLIDAYS.includes(iso(d).slice(5))) out.push(iso(d));
  }
  return out;
}

export function seed(today = new Date()) {
  const on = (n) => iso(addDays(today, n));
  return {
    version: VERSION, pending: 0, nextId: 100,
    ents: [
      { id: 1, name: 'Kapeng Lamitan', town: 'City of Lamitan', cat: 'Food', prod: 'Native coffee, 250 g', price: 180, unit: 'pack', cert: null },
      { id: 2, name: 'Isdang Maluso', town: 'Maluso', cat: 'Food', prod: 'Bottled sardines, 220 g', price: 150, unit: 'bottle', qty: 300, cert: { no: 'SAMPLE-0002', issuer: 'Sample certifier', until: on(300) } },
      { id: 3, name: 'Tennun Weavers Group', town: 'City of Lamitan', cat: 'Craft', prod: 'Yakan tennun table runner', price: 1200, unit: 'piece', qty: 18, noHalal: true, cert: null },
      { id: 4, name: 'Maluso Rubber Growers', town: 'Maluso', cat: 'Farm', prod: 'Rubber cup lump, grade 1', tonnes: 8.4, ready: on(45), noHalal: true, cert: null },
      { id: 5, name: 'Seaweed Growers of Maluso', town: 'Maluso', cat: 'Farm', prod: 'Dried seaweed', tonnes: 2.1, ready: on(60), noHalal: true, cert: null },
    ],
    stock: 120,
    lot: { kg: 640, growers: 14, joined: 0, collect: on(50) },
    cargo: { joined: 0, crates: 26, room: 40, sails: on(12) },
    checks: [true, true, true, true, false, false],
    halal: 'draft', // draft, queued, sent, certified
    help: 'no', // no, queued, asked, visit
    visitOn: '',
    inq: [{ id: 1, ent: 1, from: 'Zamboanga cafe buyer', qty: '60 packs', msg: 'Can you deliver by the end of the month?', reply: '', mine: false }],
    sales: [
      { id: 1, item: '24 packs of coffee', amt: 4320, on: on(-2) },
      { id: 2, item: 'Market day, Lamitan', amt: 2700, on: on(-5) },
      { id: 3, item: '12 packs of coffee', amt: 2160, on: on(-9) },
    ],
    bookings: [],
    sms: [],
  };
}

/** A badge needs a number, an issuer and an expiry date, and hides itself after that date. */
export const halalValid = (ent, today = new Date()) => Boolean(ent.cert && ent.cert.no && ent.cert.issuer && ent.cert.until >= iso(today));

/** What buyers can see: records still waiting for signal are not shown. */
export function findEnts(s, { q = '', cat = 'All', town = 'All' } = {}, today = new Date()) {
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return s.ents.filter((e) => !e.waiting
    && (cat === 'All' || (cat === 'Halal' ? halalValid(e, today) : e.cat === cat))
    && (town === 'All' || e.town === town)
    && words.every((w) => `${e.name} ${e.prod} ${e.town}`.toLowerCase().includes(w)));
}

export function progress(s) {
  const added = s.ents.filter((e) => e.id >= 100 && !e.waiting);
  const inMaluso = added.filter((e) => e.town === 'Maluso').length;
  const lamitan = 38 + added.length - inMaluso, maluso = 24 + inMaluso;
  const answered = 17 + s.inq.filter((q) => q.reply && !q.waiting).length;
  return {
    enrolled: lamitan + maluso, lamitan, maluso,
    halalApps: 8 + (s.halal === 'sent' || s.halal === 'certified' ? 1 : 0),
    answered: Math.round((answered / (25 + s.inq.length)) * 100),
  };
}

export const salesTotal = (s) => s.sales.reduce((sum, x) => sum + x.amt, 0);

/** Spreadsheet programs run cells that start with = + - or @, so those are made plain text. */
const cell = (v) => { const t = /^[=+\-@\t\r]/.test(String(v)) ? `'${v}` : String(v); return `"${t.replace(/"/g, '""')}"`; };
export const salesCsv = (s) => ['Date,Sale,Amount in pesos (sample data)', ...s.sales.map((x) => [cell(x.on), cell(x.item), x.amt].join(','))].join('\r\n');

/**
 * Applies one action. Returns { s, ok, say, args }: the new state, whether it worked,
 * and the message to show. Offline actions are kept and counted, then sent by "sync".
 */
export function act(state, type, data = {}, { online = true, today = new Date() } = {}) {
  const s = structuredClone(state);
  const fail = (say, ...args) => ({ s: state, ok: false, say, args });
  const done = (say, ...args) => {
    if (online) return { s, ok: true, say, args };
    s.pending += 1;
    return { s, ok: true, say: 'Saved on this phone. It will send when signal returns.', args: [] };
  };
  const text = (k) => String(data[k] ?? '').trim();
  const whole = (k) => Math.floor(Number(data[k]));
  const waiting = online ? {} : { waiting: true };

  switch (type) {
    case 'sync': {
      const n = s.pending;
      s.pending = 0;
      for (const x of [...s.ents, ...s.inq, ...s.bookings]) delete x.waiting;
      if (s.halal === 'queued') s.halal = 'sent';
      if (s.help === 'queued') s.help = 'asked';
      return { s, ok: true, say: n === 0 ? 'Signal is back. Nothing was waiting.' : n === 1 ? '1 saved update sent.' : '{0} saved updates sent.', args: [n] };
    }
    case 'reply': {
      const q = s.inq.find((x) => x.id === data.id);
      if (!q || q.reply) return fail('This inquiry is already answered.');
      q.reply = data.full ? 'Yes, we can supply this.' : 'We can supply half now and the rest next month.';
      Object.assign(q, waiting);
      return done('Reply sent to the buyer.');
    }
    case 'inquire': {
      const ent = s.ents.find((x) => x.id === data.ent);
      if (!ent) return fail('This enterprise is no longer listed.');
      if (!text('qty')) return fail('Say how much you need.');
      s.inq.unshift({ id: s.nextId++, ent: ent.id, from: 'New buyer', qty: text('qty'), msg: text('msg'), reply: '', mine: true, ...waiting });
      return done('Inquiry sent to {0}.', ent.name);
    }
    case 'check':
      if (s.halal !== 'draft') return fail('The application is already sent.');
      s.checks[data.i] = !s.checks[data.i];
      return { s, ok: true, say: '', args: [] };
    case 'apply':
      if (s.halal !== 'draft') return fail('The application is already sent.');
      if (s.checks.includes(false)) return fail('Complete all items to apply');
      s.halal = online ? 'sent' : 'queued';
      return done('Application sent. Track it here.');
    case 'certify': {
      if (!online) return fail('Connect first. A badge needs a live check.');
      if (s.halal !== 'sent') return fail('There is no application to check.');
      if (!text('no') || !text('issuer') || !text('until')) return fail('Enter the number, issuer and expiry date.');
      if (text('until') < iso(today)) return fail('This certificate has expired.');
      if (!data.ok) return fail('Confirm the details with the certifier first.');
      s.ents.find((x) => x.id === ME).cert = { no: text('no'), issuer: text('issuer'), until: text('until') };
      s.halal = 'certified';
      s.sms.unshift('Your halal certificate is confirmed. Buyers can now see your badge.');
      return done('Badge shown. The enterprise gets an SMS.');
    }
    case 'help':
      if (s.help !== 'no') return fail('Request sent');
      s.help = online ? 'asked' : 'queued';
      return done('Request sent to the Negosyo Center.');
    case 'visit':
      if (s.help !== 'asked') return fail('There is no request to answer.');
      s.help = 'visit';
      s.visitOn = workdays(today, 2)[1];
      s.sms.unshift('An officer will visit you about your permit. Open the hub to see the date.');
      return done('Visit set. The enterprise gets an SMS.');
    case 'stock':
      s.stock = Math.max(0, s.stock + data.by);
      return { s, ok: true, say: '', args: [] };
    case 'lot': {
      const n = whole('kg'), room = LOT_TARGET - s.lot.kg;
      if (s.lot.joined) return fail('You are in this group');
      if (!(n > 0) || n > room) return fail('Enter 1 to {0} kilos.', room);
      s.lot.kg += n; s.lot.growers += 1; s.lot.joined = n;
      return done('{0} kg added to the group.', n);
    }
    case 'cargo': {
      const n = whole('crates'), room = s.cargo.room - s.cargo.crates;
      if (s.cargo.joined) return fail('You are on this shipment');
      if (!(n > 0) || n > room) return fail('Enter 1 to {0} crates.', room);
      s.cargo.crates += n; s.cargo.joined = n;
      return done('{0} crates added to the shipment.', n);
    }
    case 'book': {
      const fac = Number(data.fac);
      if (!FACILITIES[fac] || !data.day) return fail('Choose a facility and a day.');
      if (s.bookings.some((b) => b.fac === fac && b.day === data.day)) return fail('You already booked this.');
      s.bookings.push({ id: s.nextId++, fac, day: data.day, ...waiting });
      return done('Reserved.');
    }
    case 'unbook':
      s.bookings = s.bookings.filter((b) => b.id !== data.id);
      return done('Booking cancelled.');
    case 'sale': {
      const amt = Math.round(Number(data.amt) * 100) / 100;
      if (!text('item') || !(amt > 0) || !Number.isFinite(amt)) return fail('Add what you sold and the amount.');
      s.sales.unshift({ id: s.nextId++, item: text('item'), amt, on: iso(today) });
      return done('Sale recorded.');
    }
    case 'enroll': {
      if (!text('name')) return fail('Enter the enterprise name.');
      if (!TOWNS.includes(data.town) || !CATS.includes(data.cat) || !SIZES.includes(data.size)) return fail('Choose a place, product group and size.');
      if (s.ents.some((e) => e.town === data.town && e.name.toLowerCase() === text('name').toLowerCase())) return fail('This enterprise is already enrolled there.');
      if (!data.consent) return fail('Record the owner’s consent before saving.');
      s.ents.push({ id: s.nextId++, name: text('name'), town: data.town, cat: data.cat, size: data.size, prod: '', cert: null, ...waiting });
      return done('{0} is enrolled.', text('name'));
    }
    default: throw new Error(`Unknown action: ${type}`);
  }
}

/** Reads saved state, or starts again when it is missing, broken or from an older version. */
export function load(storage, today = new Date()) {
  try {
    const s = JSON.parse(storage.getItem(KEY));
    if (s && s.version === VERSION && Array.isArray(s.ents)) return s;
  } catch { /* fall through to fresh sample data */ }
  return seed(today);
}
export function save(storage, s) {
  try { storage.setItem(KEY, JSON.stringify(s)); return true; } catch { return false; }
}
