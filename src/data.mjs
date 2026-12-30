// Turns open datasets into the compact country list and clue list the game ships with.
import { createRequire } from 'node:module';
import { feature } from 'topojson-client';
import { geoBounds, geoCentroid, geoArea } from 'd3-geo';
const require = createRequire(import.meta.url);
const raw = require('world-countries/countries.json');
export const topo50 = require('world-atlas/countries-50m.json');
export const topo110 = require('world-atlas/countries-110m.json');

const EXTRA = ['VAT', 'PSE', 'TWN', 'UNK', 'XKX'];
// How readily a country comes to mind, by our own judgement: 1 = first guess, 5 = hardly anyone.
const FAME = {
  1: 'USA CAN MEX BRA ARG GBR FRA DEU ITA ESP RUS CHN IND JPN AUS EGY ZAF',
  2: 'PRT NLD BEL CHE AUT SWE NOR DNK FIN POL GRC TUR IRL UKR ISL SAU IRN IRQ ISR ARE THA VNM IDN KOR PHL PAK NZL NGA KEN MAR COL PER CHL CUB ETH AFG',
  3: 'CZE HUN ROU HRV BGR SRB SVK BLR LTU LVA EST LUX JOR SYR LBN QAT KWT PRK MYS SGP BGD NPL LKA MMR KHM MNG KAZ TWN VEN ECU BOL URY PRY JAM CRI PAN GTM HTI DOM DZA TUN LBY SDN GHA CIV SEN CMR COD AGO TZA UGA ZWE MDG SOM RWA MLI VAT MCO MLT CYP PSE FJI',
  4: 'SVN BIH ALB MKD MNE MDA GEO ARM AZE UZB TKM KGZ TJK LAO BTN MDV BRN OMN YEM BHR HND NIC SLV BLZ BHS TTO BRB GUY SUR PNG WSM TON ZMB MOZ NAM BWA MWI BFA NER TCD CAF COG GAB GIN LBR SLE BEN TGO GMB MRT ERI DJI SSD BDI MUS SYC AND SMR LIE UNK',
};
const tier = {};
for (const [t, s] of Object.entries(FAME)) for (const c of s.split(' ')) tier[c] = +t;

const POPULAR_NAMES = { COD: 'DR Congo', COG: 'Republic of the Congo' };
const chosen = raw.filter((c) => c.unMember || EXTRA.includes(c.cca3));
const code = (c) => (c.cca3 === 'XKX' ? 'UNK' : c.cca3);
const feats = feature(topo50, topo50.objects.countries).features;
const shapeOf = (c) => feats.find((f) => f.id === c.ccn3 || (code(c) === 'UNK' && f.properties.name === 'Kosovo'));

// Corrections where the dataset is out of date or wrong.
const get = (k) => raw.find((c) => c.cca3 === k);
get('LKA').borders = []; // no land border with India
get('CAN').borders = ['USA', 'DNK']; get('DNK').borders = ['DEU', 'CAN']; // Hans Island, 2022
for (const k of ['MLI', 'BFA', 'NER']) delete get(k).languages.fra; // French dropped as official
delete get('ISR').languages.ara; // special status, not official, since 2018
get('ZWE').currencies = { ZWG: { name: 'Zimbabwe Gold' } };
get('BGR').currencies = { EUR: { name: 'Euro' } }; // January 2026
// Territories count as the country that governs them, so their land borders do too.
const GOVERNS = { GUF: 'FRA', MAF: 'FRA', SXM: 'NLD', GIB: 'GBR', HKG: 'CHN', MAC: 'CHN' };
const touching = {};
const link = (a, b) => { if (a !== b) { (touching[a] ||= new Set()).add(b); (touching[b] ||= new Set()).add(a); } };
for (const c of raw) for (const b of c.borders || []) link(GOVERNS[c.cca3] || c.cca3, GOVERNS[b] || b);
link('GBR', 'CYP'); // Akrotiri and Dhekelia
const UNSURE_CAPITAL = ['PSE', 'GNQ']; // contested, or in the middle of moving

const all = chosen.map((c) => {
  const f = shapeOf(c);
  const b = f && geoBounds(f);
  // Where the dot goes: the middle of the largest piece of land.
  let at = [c.latlng[1], c.latlng[0]];
  if (f) {
    const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    const big = polys.map((p) => ({ type: 'Polygon', coordinates: p })).sort((x, y) => geoArea(y) - geoArea(x))[0];
    at = geoCentroid(big);
  }
  const currencies = Object.entries(c.currencies || {}).map(([k, v]) => [k, v.name.toLowerCase()]);
  return {
    code: code(c), id: f?.id ?? null, name: POPULAR_NAMES[code(c)] || c.name.common,
    capital: c.capital?.[0] || '', region: c.region, sub: c.subregion, area: c.area,
    borders: [...(touching[code(c)] || [])], home: (c.borders || []).length, landlocked: c.landlocked, langs: Object.values(c.languages || {}),
    currencies, tier: tier[code(c)] || 5, south: !!b && b[1][1] < 0, at: at.map((n) => +n.toFixed(2)),
  };
});

const plain = (s) => s.normalize('NFD').replace(/[^a-zA-Z]/g, '').toUpperCase();
const defs = [];
const clue = (kind, text, test) => defs.push({ kind, text, test });
// When counting neighbours, accept an answer that is right either with or without territories.
const touches = (x, test) => test(x.home) || test(x.borders.length);
const by = Object.fromEntries(all.map((c) => [c.code, c]));

for (const [c, n] of Object.entries({ CHN: 'China', RUS: 'Russia', BRA: 'Brazil', FRA: 'France', IND: 'India', TUR: 'Türkiye', COD: 'DR Congo', TZA: 'Tanzania', SDN: 'Sudan', AUT: 'Austria', HUN: 'Hungary', SRB: 'Serbia', MLI: 'Mali', ZAF: 'South Africa', IRN: 'Iran', SAU: 'Saudi Arabia', DZA: 'Algeria', NER: 'Niger', ZMB: 'Zambia', UKR: 'Ukraine' }))
  clue('neighbour', `Shares a land border with ${n}`, (x) => by[c].borders.includes(x.code));
for (const l of ['French', 'Spanish', 'Arabic', 'Portuguese', 'English'])
  clue('language', `Has ${l} as an official language`, (x) => x.langs.includes(l));
clue('coast', 'Has no coastline', (x) => x.landlocked);
clue('coast', 'Landlocked, and in Africa', (x) => x.landlocked && x.region === 'Africa');
clue('coast', 'Landlocked, and in Asia', (x) => x.landlocked && x.region === 'Asia');
clue('coast', 'Has no land border with anyone', (x) => touches(x, (n) => n === 0));
clue('border', 'Touches exactly one other country', (x) => touches(x, (n) => n === 1));
clue('border', 'Touches exactly two other countries', (x) => touches(x, (n) => n === 2));
clue('border', 'Touches seven or more countries', (x) => touches(x, (n) => n >= 7));
clue('size', 'Smaller than 1,000 square kilometres', (x) => x.area < 1000);
clue('size', 'Larger than one million square kilometres', (x) => x.area > 1e6);
clue('size', 'An African country smaller than 30,000 square kilometres', (x) => x.region === 'Africa' && x.area < 30000);
clue('place', 'Lies on the equator', (x) => 'ECU COL BRA STP GAB COG COD UGA KEN SOM MDV IDN KIR'.split(' ').includes(x.code));
clue('place', 'Lies entirely south of the equator', (x) => x.south || x.code === 'TUV');
clue('place', 'Is in the Caribbean', (x) => x.sub === 'Caribbean');
clue('place', 'Is in Oceania', (x) => x.region === 'Oceania');
clue('place', 'Is in South America', (x) => x.sub === 'South America');
clue('money', 'Uses the euro', (x) => x.currencies.some((m) => m[0] === 'EUR'));
clue('money', 'Pays in some kind of dollar', (x) => x.currencies.some((m) => /dollar/.test(m[1])));
clue('money', 'Pays in some kind of franc', (x) => x.currencies.some((m) => /franc/.test(m[1])));
clue('money', 'Pays in some kind of peso', (x) => x.currencies.some((m) => /peso/.test(m[1])));
clue('money', 'Pays in some kind of dinar', (x) => x.currencies.some((m) => /dinar/.test(m[1])));
clue('money', 'Pays in some kind of pound', (x) => x.currencies.some((m) => /pound/.test(m[1])));
for (const l of 'BCGLMNPST') clue('name', `Name begins with ${l}`, (x) => plain(x.name)[0] === l);
clue('name', 'Name is four letters long', (x) => plain(x.name).length === 4);
clue('name', 'Name is five letters long', (x) => plain(x.name).length === 5);
clue('name', 'Name ends in “stan”', (x) => /STAN$/.test(plain(x.name)));
clue('name', 'Name ends in “land” or “lands”', (x) => /LANDS?$/.test(plain(x.name)));
clue('name', 'Name contains the letter Z', (x) => /Z/.test(plain(x.name)));
clue('name', 'An African country whose name ends in a consonant', (x) => x.region === 'Africa' && /[^AEIOUY]$/.test(plain(x.name)));
for (const l of 'ABDLMPST') clue('capital', `Capital city begins with ${l}`, (x) => !UNSURE_CAPITAL.includes(x.code) && plain(x.capital)[0] === l);

// Every prompt reads as an instruction: "Pin a country ...".
const prompt = (t) => 'Pin ' + (/^An /.test(t) ? t.replace('An', 'an')
  : /^Landlocked, and in /.test(t) ? t.replace('Landlocked, and in', 'a landlocked country in')
  : /^(Smaller|Larger)/.test(t) ? 'a country ' + t[0].toLowerCase() + t.slice(1)
  : /^(Name|Capital)/.test(t) ? 'a country whose ' + t[0].toLowerCase() + t.slice(1)
  : 'a country that ' + t[0].toLowerCase() + t.slice(1));
export const clues = defs.map(({ kind, text, test }) => ({ kind, text: prompt(text), ok: all.filter(test).map((x) => x.code) })).filter((c) => c.ok.length >= 4);
export const countries = all.map(({ code, id, name, capital, tier, area, at }) => ({ code, id, name, capital, tier, area, at }));

// The Daily Expedition: three fixed prompts, each packing one item. Every accepted country has its rarity
// (km) and the reason it counts; `near` explains tempting misses. Exactly one country is on all three lists.
const trip = (text, item, icon, note, answers, near = {}) => ({
  kind: 'trip', text, item, icon, note, near, ok: Object.keys(answers),
  km: Object.fromEntries(Object.entries(answers).map(([c, a]) => [c, a[0]])),
  why: Object.fromEntries(Object.entries(answers).map(([c, a]) => [c, a[1]])),
});
export const expedition = [
  trip('Pin a country with an ongoing tradition of public baths at least 1000 years old',
    'A hammam towel', 'towel', 'For washing the old way: hot marble, steam, and no hurry at all.', {
      JPN: [40, 'People have been soaking in Japan’s hot springs for well over a thousand years.'],
      FIN: [40, 'The sauna is older than any written record of Finland.'],
      MAR: [55, 'Volubilis had a hammam around the year 800, and neighbourhood hammams are still busy.'],
      ITA: [55, 'The Romans made bathing a public affair, and Italians still take to the hot springs.'],
      RUS: [55, 'The banya already turns up in the earliest Russian chronicles.'],
      EGY: [70, 'Bathhouses here kept running from Roman times into the Islamic era.'],
      SYR: [70, 'Some of the first hammams were built here, and one in Damascus dates from the 12th century.'],
      TUN: [70, 'Hammam Mellègue still uses its Roman bathhouse.'],
      IRN: [70, 'Bathhouses were already part of town life here in the 10th century.'],
      GEO: [70, 'Tbilisi grew up around its hot sulphur baths, and they are still open.'],
      DZA: [85, 'At Hammam Essalihine, people still bathe among 2,000-year-old Roman ruins.'],
      JOR: [85, 'The desert castle of Qusayr ’Amra had its own hammam in the 8th century.'],
      IRQ: [85, 'Medieval Baghdad was said to have tens of thousands of bathhouses.'],
      LBN: [85, 'Romans and Umayyads both built baths here, and the hammam outlived them.'],
      PSE: [85, 'Hisham’s Palace near Jericho had a grand 8th-century bath, and Nablus still has hammams.'],
      CHN: [85, 'Public bathhouses spread through the cities during the Song dynasty, from 960 on.'],
      TUR: [100, 'Roman baths became hammams, and the steam has been rising ever since.'],
    }, {
      GBR: 'Bath is Roman, but the bathing there didn’t carry on unbroken.',
      HUN: 'So close. Budapest’s famous Ottoman baths are about 500 years old.',
    }),
  trip('Pin a country with a statue of a real, named cat',
    'Food for street cats', 'cats', 'For all the ones still waiting for their statue.', {
      GBR: [40, 'Hodge, Dr Johnson’s cat, sits on a dictionary in London. Street Cat Bob has a statue too.'],
      JPN: [55, 'Tama, the cat who was made stationmaster at Kishi, is honoured with a statue.'],
      AUS: [70, 'Trim, who sailed around Australia with Matthew Flinders, stands on a Sydney window ledge.'],
      FRA: [70, 'Félicette, the first cat in space, has her statue near Strasbourg.'],
      RUS: [70, 'Semyon of Murmansk is said to have walked home from Moscow. It took him six years.'],
      UKR: [85, 'Panteleimon, a restaurant’s much-loved Persian, sits near Kyiv’s Golden Gate.'],
      NZL: [85, 'Mrs Chippy, from Shackleton’s Endurance, lies in bronze on the carpenter’s grave in Wellington.'],
      POL: [85, 'Rysiek has a life-size bronze at a railway stop in Gdańsk.'],
      TUR: [100, 'Tombili, a stray with a gift for lounging, is cast in bronze in exactly that pose.'],
    }),
  trip('Pin a country that has had a historical event or era named after a flower',
    'Tulips', 'tulip', 'You know them from Amsterdam, but an empire fell for them first.', {
      PRT: [40, 'The Carnation Revolution of 1974, with flowers in the rifle barrels.'],
      NLD: [40, 'Tulip mania, when a single bulb could cost a fortune. It burst in 1637.'],
      GBR: [55, 'The Wars of the Roses, York against Lancaster.'],
      GEO: [55, 'The Rose Revolution of 2003, when protesters carried roses into parliament.'],
      TUN: [70, 'The Jasmine Revolution, which set off the Arab Spring.'],
      KGZ: [70, 'The Tulip Revolution of 2005.'],
      EGY: [85, 'The uprising of 2011 was also called the Lotus Revolution.'],
      HUN: [85, 'The Aster Revolution of 1918.'],
      TWN: [85, 'The Sunflower Movement of 2014.'],
      CHN: [85, 'The White Lotus Rebellion, which began in the 1790s.'],
      TUR: [100, 'The Tulip Era, 1718 to 1730, when the Ottoman court lost its heart to a flower.'],
    }),
  // The finale: only one country fits, and the card names the city.
  { ...trip('Pin the country with the one city where old baths, a bronze cat and an era named after a flower all come together',
    'Istanbul', 'city', 'Now you know what the towel, the cat food and the tulips are for.', {
      TUR: [100, 'The hammams, Tombili’s statue and the Tulip Era all belong to one city here.'],
    }, {
      NLD: 'The tulips, yes, but you know that city already. This time it’s somewhere else.',
      GBR: 'London has the bronze cat, and the Roses had their wars, but the old baths are missing.',
      PRT: 'Lisbon has its carnations, but the bronze cat is missing.',
      ITA: 'Rome has the baths, but no flower ever named an era there.',
      HUN: 'Budapest has asters and grand baths, but those baths are only about 500 years old.',
      UKR: 'Kyiv has Panteleimon the cat, but the flower is missing.',
      GEO: 'Tbilisi has hot baths and a Rose Revolution. So close! But where’s the cat?',
      EGY: 'Cairo has old baths and a Lotus Revolution, but the bronze cat is missing.',
      TUN: 'Tunis has old baths and a Jasmine Revolution, but the bronze cat is missing.',
      JPN: 'Japan has the baths and the cat, but the flower is missing.',
      RUS: 'Russia has the baths and the cat, but the flower is missing.',
    }), tag: 'Your destination' },
];
