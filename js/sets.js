import { el } from './util.js';

// What each packet set is called on the site, when it was held, and where its packets are online.
// The name in the bank files never changes: players' packet choices, picked rounds and saved questions hold it.
// Here it gets the tournament's number and the year it was held. Whatever isn't in the bank's own name is marked with
// parentheses in this table; they aren't shown, the page draws that part in another color: BASH 2025, AVES 2 2026.
//   'Name in the bank': [packets' address, shown name (when it isn't the same), year held (when the bank's year column is wrong or empty)]
// '' as the address = no public packets known. A new set needs a line here (tests/sets.test.js).
// Dates: scibowl.stanford.edu/tournaments, isobowl.com, the packets' own files; DOE years: science.osti.gov.
const DRIVE = 'https://drive.google.com/drive/folders/';
const DOC = 'https://docs.google.com/document/d/';
const LIVE = 'https://www.scibowl.live/packets/';
const SBR = 'https://sbreader.org/sets/';
const ISO = 'https://isobowl.com/premier/tournaments/';
const OSTI = 'https://science.osti.gov/wdts/nsb/Regional-Competitions/Resources/';
const HS = `${OSTI}HS-Sample-Questions`, MS = `${OSTI}MS-Sample-Questions`;
const NOSB = 'https://nosb.org/sample-questions-and-study-resources/';

const SETS = {
  'AVES 2024': [`${DRIVE}1-ZwTmmC0L-v4hjQGavnbOWIkecD2OxNv`, 'AVES (1) 2024'],
  'AVES 2026': [`${DRIVE}16rgOrp3b902ePdvg11p04Oc8Ifk8XiCg`, 'AVES (2) 2026'],
  'BASED 2025': [`${DRIVE}1bYeVvloGyqFsAz3TZ5cAlTehkEzkGQf7`],
  BASH: [`${DRIVE}1rYTln5rOWSPeAa3-OEK_eEGbUNcb4W8-`, 'BASH (2025)', 2025],
  'BASIS Peoria': [`${LIVE}basis-peoria-rounds`],
  'BTHS 2025': [`${DRIVE}17CvnsTwOrde25C_GdXJjapoF9y37HKwc`, 'BTHS (1 2024)', 2024],             // October 27, 2024
  'BTHS Fall 2025': [`${DOC}1NVRNr-nRXVQW6AefNX6r7MeJBYF2Tjc5p6SzFgllOz0/edit`, 'BTHS Fall (2) 2025'],
  'BUMS 2026': [`${DRIVE}1HDMEgswmUXrrlmNEmn5zommGRd8Wijg1`],
  'Berkeley Fall 2023': [`${DRIVE}19x6F0gK_ziVAbzL1qE4PGgsJn1Bt_hcs`],
  'Berkeley Spring 2023': [`${DRIVE}1xWFCsimVzSmA--Hj2zCUngBYfpAt-eCh`],
  'CAST 2021': [`${DRIVE}1Kdss_MJHBrtIOfvzkrA7aPzyPtSaa6lr`],
  'CLASH 2026': [`${DRIVE}1A_K1nvnxtUkv27bHmG5_g16fo6cOJj49`],
  'CLASH MS 2026': [`${DRIVE}1LSzWzBinzqIvYLl9jiKA2NdQprJ_HY9H`],
  CSBL: [`${DRIVE}1L7iFkKdPA65qulB_iQQoBN_k3u82hlu_`, 'CSBL (2021)', 2021],
  'CSBL 2': [`${DRIVE}1L7iFkKdPA65qulB_iQQoBN_k3u82hlu_`, 'CSBL 2 (2022)', 2022],                 // year from the owner
  'CUT 2026': [`${DRIVE}1LfLPcoBuy_6xa2i5OmpLG2OQQVB3doqO`],
  'Carmel 2017': [''],
  'Carmel 2018': [''],
  'Carmel 2019': [''],
  'Carmel 2020': [''],
  'Carmel Tryout 2017': [''],
  'Carmel Tryout 2018': [''],
  'Carmel Tryout 2019': [''],
  'Clements 2025': [`${DRIVE}1dnii3a8XzUXNGRi03W-uiIsr9IxfoelF`],
  'DASONI 2 2025': [`${DRIVE}1BaSIl2thBYCij_uIYms9Hxna-XdXeI4V`, 'DASONI 2 (2026)', 2026],         // April 19, 2026
  'DASONI Competitive 2022': [`${DRIVE}1WqT8cYNYAQxdNoxtGeRnynfDnQyYwkPE`, 'DASONI (1) Competitive 2022'],
  'DASONI Standard 2022': [`${DRIVE}1qzktGL4ldxGSzn44X63cbm22F1JgRIFK`, 'DASONI (1) Standard 2022'],
  'DAST 2021': [`${DRIVE}1iAaIzJkEr3l2UUeNmnSK30eaumdvdndQ`],
  'DAST 2024': [`${DRIVE}1rgirIz4q2NocJ91M96kNVxFJwRRQkqKO`],
  'DVMS 2025': [`${DRIVE}1Lhh-LG0yCRYQiQO5dat6eZWUadAxoTWA`],
  Deadbird: [`${LIVE}deadbird-invitational`, 'Deadbird (2021)', 2021],
  'Discord Summer 2019': [`${LIVE}summer`],
  'Discord Winter': [`${LIVE}ccwt`, 'Discord Winter (2020)', 2020],
  'ESBOT 2023': [`${DRIVE}1PAsTEqru1GXl_wwheX1GioDrDooCWVeY`, 'ESBOT (2) 2023'],
  'ESS 2024': [`${DOC}1bhQ4zxP0kBwUdLbNK_N5sw-u1BB_fLa0w8rmzWstJIM/edit`, 'ESS (1) 2024'],
  'ESS2 2025': [`${DOC}1wiaCnWSdKKxaWqbmBkB5Ny1AhpvpMv5_6MvdewTOGXM/edit`],
  'Enloe 2022': [`${DRIVE}1VXztUyuVroqyolRnZGCD3GeSff1BDkmn`, 'Enloe 2022 (ESBOT 1)'],
  'Evan Zhong Study Sets': [`${SBR}evan-zhong-study-sets/`, 'Evan Zhong Study Sets (2017)'],
  'FE!M 2025': [`${DRIVE}1pbjCAO25spaXxLma6yZDt5tWcXVRtzgT`],
  GWHS: [`${LIVE}gwhs-rounds`],
  'HSBT 2026': [`${DRIVE}1rauwk5NrExMDUPs3HUPAVHSslBnyM2Az`],
  'ICSBT1 2024': [`${DRIVE}1ywYw9bqiHZZgRdR9lQO6WrwHoSy5JWzl`],
  'ICSBT2 2025': [`${DRIVE}1l201ieWA_q5eRqwoU5UfU7bDnBmfe5zu`],
  'ICSBT3 2026': [`${DRIVE}1nD2_8m_aVokkfA9yM5Cqab2USsYf_erh`],
  'ISOBowl 2026': [`${ISO}isobowl-invitational-tournament/packets`],
  'ISOBowl MS 2026': [`${ISO}isobowl-invitational-tournament-ms-division/packets`],
  'Iolani 2024': [`${LIVE}isbl`],
  'Iolani 2025': [`${LIVE}isbi-2025`],
  'LOST1 2020': [`${LIVE}lost-1`],
  'LOST2 2021': [`${LIVE}lost-2`],
  'LOST3 2026': [`${DRIVE}1Jw63HTT_xUi7NG7jnmVb1EYSGGkHKLaG`],
  'LOST3 MS 2026': [`${DRIVE}1Jw63HTT_xUi7NG7jnmVb1EYSGGkHKLaG`],
  'Lexington 2016': [''],
  'Lexington 2021': [`${DRIVE}1F3cs_XWiN6-NqNZ7GcQXoHHo8Es-VNzm`],
  'Lexington Biology Bowl 2026': [`${SBR}lexington-biology-bowl-2026/`],
  MEHS: [`${LIVE}mehs-rounds`],
  'MHS 2020': [`${LIVE}mhs-rounds`],
  'MIT 2020': [`${DRIVE}15dr9C2tDSBGW0M-oJDU8qrxg0qpZ22MR`],
  'MIT 2021': [`${DRIVE}1xBSlKAc5pkZC5SQmpUpEaEEywifgdMl2`],
  'MIT 2022': [`${DRIVE}1gh-j4YxBev9mxn0Dab7F6lTSy0FsWiey`],
  'MIT 2023': [`${DRIVE}12PbnOBUHXLJNZc-uNrXqGdEZKreGXBth`],
  'MIT 2024': [`${DRIVE}12cLDrc_dSZCk2f3kMq72_ydrK375LGij`],
  'MIT 2025': [`${DRIVE}1QqJU4NRSQ0FDYJXQaMVGqLhllj7CgNB7`],
  'MIT 2026': [`${DRIVE}13WEpuNmHUbn1znPbFW7EpRyFTbHNrSUE`],
  'MIT MS Study Guides': ['https://sites.google.com/view/mit-science-bowl/middle-school/resources'],
  'MNSBT 2024': [`${DRIVE}1S5vEVubo0ukuUofJ5nxZlrR8s7L1w5B4`],
  MOOSE: [`${SBR}moose-2021/`, 'MOOSE (2021)', 2021],                                              // scibowl.live's "Moose" folder holds DAST by mistake
  'MOOSE MS 2026': [`${ISO}moose-ms/packets`],
  'MOSFET 2021': [`${LIVE}mosfet1`, 'MOSFET (2020)', 2020],                                        // December 19-20, 2020
  'MOSFET 2024': [`${DRIVE}1BxisCTCG_w1bcxPP179FZPdycHiyOdZi`],
  'MOSFET 2025': [`${DRIVE}1ZGjAwidSzjzOZEQ9SbJAihSPKF4jigjV`],
  'Mitosisphere 2026': [''],
  'NASTI 2026': ['', 'NASTI (1) 2026'],
  'NCB 2026': [`${DRIVE}1Ab7a_f-JRH1F-_xr417nXmezPFp0-7Ih`, 'NCB (1) 2026'],
  'NCB2 2026': [`${ISO}national-chemistry-bowl/packets`],
  'NNHS 2021': [`${LIVE}nnhs-rounds`],
  'NOHO Scrim': [''],
  'NSB Nationals': [`${LIVE}nesb`, 'NSB Nationals (1998)', 1998],                                  // scibowldb.com has the same questions as "98Nats"
  'NSB Nationals 2005': [`${SBR}nsb-nationals-2005/`],
  'NSBA1 2022': [`${LIVE}nsba1`],
  'NSBA2 2023': [`${DRIVE}1eZYrCsX8jm0SjZHhBqZ9fhDtQ0r2VGq8`],
  'NSBA4 2026': [`${ISO}nsba-4/packets`],
  'NSFBL 2022': [`${DRIVE}1vz6ozM3HumxUPByiaWUSKTu_TqQsHXkV`],
  'NSI 2023': [`${DRIVE}119N3pndPKMs1unU_47H7Q8IN0JChQyOz`, 'NSI (1) 2023'],
  'NSI2 2024': [`${DRIVE}1KAH631IbDu9Nwo6EhMdSzDPDAj3hTN6B`],
  'NWI 2024': [`${DRIVE}1hlogtMY7ofWwT90llG0ICDCswBjsPsLl`, 'NWI (1) 2024'],
  'NWI2 2025': [`${LIVE}nwi-2025`],
  'Packets 2026': [`${SBR}yale-2026/`, 'Yale 2026'],                                               // its Packets 1 and 2 are Yale's (January 17, 2026)
  'Pokahu 2024': [`${DRIVE}1z_7exdYB04NXTPvUYbE8__-ycCned0v1`],
  'Prometheus 2022': [`${DRIVE}1hufIfOcNUOlSWIE6rOkR0mda2b3qm0an`],
  'Prometheus Ignis 2023': [`${DRIVE}1qKhFvTaqx5wB9Idb7MfgbrJ2wULDlRq6`],
  'Prometheus Olympus 2023': [`${DRIVE}1C_59S8dXNWHTH5087uxhJ1rmU54aosSw`],
  'Question Exchange 2016': [`${SBR}question-exchange-2016/`],
  'Roundshare 2024': [''],
  'Roundshare Archive': ['https://oly.mehvix.com/'],
  'SBL 2020': [`${LIVE}sbl`],
  'SBST Spring': [`${DRIVE}1hVHVKod55JAXRHfQ6BC6o9GfFJPUfM1j`, 'SBST Spring (2020)', 2020],
  SBSTWO: [`${DRIVE}1HM8ZJIab1wlFIfY0nuruKbSdQqCTUz20`, 'SBSTWO (2021)', 2021],
  'SCB 2025': [`${DRIVE}1L3mTHcjmVeCcpPPlpb0xPyG9quj-ITlP`],
  'SMH 2024': [`${DRIVE}1fTrzbuWpyHYsNQ-5-Bk_B6v_tF5dz4Az`],
  'SMH 2026': [`${DRIVE}1P7xzAzj2GuAH8nniT78jpM3aioCAA7B2`],
  SSBT: [`${DRIVE}1mEUXnzCUn5RenMRcyo-tHbMqhjKEyQEq`, 'SSBT (2022)', 2022],
  'Stanford 2025': [`${DRIVE}1tEYdgQluh--Di6w3gzoT0DuAj1iy11qf`],
  'Stanford 2026': [`${DRIVE}1zSejn-gT31qupNL0CjlfQFmA_sDfOqqW`],
  'THUMB 2025': [`${DRIVE}1zvlPxPE8UfG-Vxpy8B0OHg1u2rTvByD4`],
  'TJSBT 2025': [`${DRIVE}1cL6nrDavTU74-x9lhEt9QuZ43OVKthX5`],
  'TOMB 2026': [`${ISO}trio-online-math-bowl-tomb/packets`],
  'Texas 2025': [`${DRIVE}1dOEqQJPtWBgRzAYo-7Cz28gFCe_LZolo`],
  'Texas 2026': [`${DRIVE}17VxXpvTxq3oc1gRhK7VGPE0GZeBorhze`],
  'Tycho Practice': [`${SBR}tycho-practice-rounds/`, 'Tycho Practice (2017)'],
  WISC: [`${DRIVE}1oEMDY28WsyUg2TgvIyABKLYO7URirF1y`, 'WISC (2021)', 2021],
  'WSBT 2023': [`${DRIVE}1Vk-6B-LjX42FS9ATS__629nBje5a6Ynx`],
  Walton: [`${LIVE}walton-rounds`],

  // Department of Energy
  'DOE CSUB Regionals': [`${LIVE}csub`],
  'DOE CSUN Regionals': [`${DRIVE}1l7ReQmkw9N8Dn4yp_9S2pnW-FZO5SXAq`],
  'DOE LADWP Regionals 2023': [`${SBR}ladwp-2023/`],
  'DOE MS Sample Rounds': [MS],
  'DOE Regionals 2002': ['https://sciencebowlquizbowl.wordpress.com/science-bowl-packets-2/national-science-bowl-updated/'],
  'DOE Set 13-14': [`${HS}#set13`, 'DOE Set 13-14 (2019)', 2019],
  'DOE Subject Sets 1991': [`${SBR}science-bowl-subject-sets-1991-93/`],
  'DOE Subject Sets 1992': [`${SBR}science-bowl-subject-sets-1991-93/`],
  'DOE Subject Sets 1993': [`${SBR}science-bowl-subject-sets-1991-93/`],

  // Practice question banks
  'Practice: Mira Loma': [`${SBR}mira-loma-question-database/`],
  'Practice: ScibowlDB': [`${SBR}scibowldb-hw/`],
  'Practice: Stuyvesant Bank': [`${SBR}stuyvesant-question-bank/`],
  'Practice: scibowl.com': [`${SBR}scibowl-com-submissions/`],

  // Ocean Science Bowl
  'Blue Heron Bowl': [''],
  'June Yin QB Packet': [''],
  'Lake Sturgeon Bowl': [''],
  'NOSB 1999 Practice': [''],
  'NOSB 2018': [NOSB],
  'NOSB Practice 2016': [NOSB],
  'NOSB Practice 2017': [''],
  'NOSB Practice Set': [''],
  'NOSB Sample Questions': [NOSB],
};
// The Department of Energy's numbered sample sets, with the year each was used at regionals.
const HS_YEARS = { 1: 2009, 2: 2012, 3: 2007, 4: 2011, 5: 2011, 6: 2012, 7: 2013, 8: 2014, 9: 2015, 10: 2016, 11: 2017, 12: 2018, 15: 2020, 16: 2021, 17: 2022 };
const MS_YEARS = { 1: 2009, 2: 2008, 3: 2007, 4: 2010, 5: 2011, 6: 2012, 7: 2013, 8: 2014, 9: 2015, 10: 2016, 11: 2017, 12: 2018, 13: 2019, 14: 2020, 15: 2021, 16: 2022 };
for (const [n, y] of Object.entries(HS_YEARS)) SETS[`DOE Set ${n}`] = [HS + (n < 15 ? `#set${n}` : ''), `DOE Set ${n} (${y})`, y];
for (const [n, y] of Object.entries(MS_YEARS)) SETS[`DOE MS Set ${n}`] = [MS + (n < 14 ? `#set${n}` : `#set-${n}`), `DOE MS Set ${n} (${y})`, y];

const infoOf = name => (Object.hasOwn(SETS, name) ? SETS[name] : null);
export const knownSets = () => Object.keys(SETS);

const marked = name => infoOf(name)?.[1] || name || '';
// The set's name as shown, as plain text ("BASH 2025"). A set not listed keeps its own name.
export const setName = name => (infoOf(name) ? marked(name).replace(/[()]/g, '') : marked(name));
// The same for the page: what was added to the bank's name is in its own color.
export const setNodes = name => marked(name).split(/(\([^)]*\))/).filter(Boolean)
  .map(part => (infoOf(name) && part.startsWith('(') ? el('span', { class: 'set-added' }, part.slice(1, -1)) : part));
export const packetsUrl = name => infoOf(name)?.[0] || '';
// The year it was held, when the bank's own year column doesn't have it right ('' otherwise).
export const yearHeld = name => String(infoOf(name)?.[2] || '');
// Does a "Find a packet" search match it, by either name?
export const setMatches = (name, needle) => {
  const n = String(needle).trim().toLowerCase();
  return !n || name.toLowerCase().includes(n) || setName(name).toLowerCase().includes(n);
};
export const compareSets = (a, b) => setName(a).localeCompare(setName(b), undefined, { numeric: true, sensitivity: 'base' });

// The order packets come in on the Questions page: newest tournament first ('new'), oldest first ('old') or A–Z ('set').
// Ones with no known year come after the others; the DOE rounds follow all the tournaments, the practice banks come last.
// years: Map of set name → year.
export function orderPackets(years, how = 'new') {
  const group = s => (s.startsWith('Practice: ') ? 2 : s.startsWith('DOE ') ? 1 : 0);
  const year = s => +years.get(s) || 0;
  const byYear = (a, b) => (!year(a) || !year(b) ? !year(a) - !year(b) : how === 'old' ? year(a) - year(b) : year(b) - year(a));
  return [...years.keys()].sort((a, b) => group(a) - group(b) || (how === 'set' ? 0 : byYear(a, b)) || compareSets(a, b));
}

const roundText = r => (/^\d+$/.test(String(r)) ? `Round ${r}` : r);
// "BASH 2025, Round 3, #14" (more: extra pieces for the end)
const restOf = (q, more) => [q.round ? roundText(q.round) : '', q.num ? `#${q.num}` : '', ...more].filter(Boolean);
export const sourceText = (q, ...more) => [setName(q.set), ...restOf(q, more)].filter(Boolean).join(', ');
export const sourceNodes = (q, ...more) => [...setNodes(q.set), (q.set ? ['', ...restOf(q, more)] : restOf(q, more)).join(', ')].filter(Boolean);

// A link to the set's packets online (null when none are known). short: just the arrow, for lists.
export function packetsLink(name, short = false) {
  const url = packetsUrl(name);
  if (!url) return null;
  const title = `Open the ${setName(name)} packets on ${new URL(url).hostname.replace(/^www\./, '')}`;
  return el('a', { class: 'packets-link', href: url, target: '_blank', rel: 'noopener', title, 'aria-label': title, onclick: e => e.stopPropagation() },
    short ? '↗' : 'Packets ↗');
}
