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
    borders: c.borders || [], landlocked: c.landlocked, langs: Object.values(c.languages || {}),
    currencies, tier: tier[code(c)] || 5, south: !!b && b[1][1] < 0, at: at.map((n) => +n.toFixed(2)),
  };
});

const plain = (s) => s.normalize('NFD').replace(/[^a-zA-Z]/g, '').toUpperCase();
const defs = [];
const clue = (kind, text, test) => defs.push({ kind, text, test });
const by = Object.fromEntries(all.map((c) => [c.code, c]));

for (const [c, n] of Object.entries({ CHN: 'China', RUS: 'Russia', BRA: 'Brazil', FRA: 'France', IND: 'India', TUR: 'Türkiye', COD: 'DR Congo', TZA: 'Tanzania', SDN: 'Sudan', AUT: 'Austria', HUN: 'Hungary', SRB: 'Serbia', MLI: 'Mali', ZAF: 'South Africa', IRN: 'Iran', SAU: 'Saudi Arabia', DZA: 'Algeria', NER: 'Niger', ZMB: 'Zambia', UKR: 'Ukraine' }))
  clue('neighbour', `Shares a land border with ${n}`, (x) => by[c].borders.includes(x.code));
for (const l of ['French', 'Spanish', 'Arabic', 'Portuguese', 'English'])
  clue('language', `Has ${l} as an official language`, (x) => x.langs.includes(l));
clue('coast', 'Has no coastline', (x) => x.landlocked);
clue('coast', 'Landlocked, and in Africa', (x) => x.landlocked && x.region === 'Africa');
clue('coast', 'Landlocked, and in Asia', (x) => x.landlocked && x.region === 'Asia');
clue('coast', 'Has no land border with anyone', (x) => !x.borders.length);
clue('border', 'Touches exactly one other country', (x) => x.borders.length === 1);
clue('border', 'Touches exactly two other countries', (x) => x.borders.length === 2);
clue('border', 'Touches seven or more countries', (x) => x.borders.length >= 7);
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
