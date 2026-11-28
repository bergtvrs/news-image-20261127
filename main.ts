// news-image-20261127 — a one-picture broadsheet for Friday 27 November 2026.
// Dependency-free Node program: draws the whole poster itself (own bitmap
// font, own shapes, own dot map) and writes a deterministic PNG.
// Only node:fs, node:path, node:zlib are used. No network, no assets.

import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';

const W = 1024;
const H = 1024;
const OUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// ---------------------------------------------------------------- canvas
const px = new Uint8Array(W * H * 3);
function setPx(x, y, r, g, b) {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 3;
  px[i] = r; px[i + 1] = g; px[i + 2] = b;
}
function fillRect(x, y, w, h, c) {
  for (let yy = y; yy < y + h; yy++)
    for (let xx = x; xx < x + w; xx++) setPx(xx, yy, c[0], c[1], c[2]);
}
function frameRect(x, y, w, h, c, t) {
  fillRect(x, y, w, t, c); fillRect(x, y + h - t, w, t, c);
  fillRect(x, y, t, h, c); fillRect(x + w - t, y, t, h, c);
}
function line(x0, y0, x1, y1, c, t) {
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
  for (let s = 0; s <= steps; s++) {
    const x = Math.round(x0 + (x1 - x0) * s / steps);
    const y = Math.round(y0 + (y1 - y0) * s / steps);
    fillRect(x - (t >> 1), y - (t >> 1), t, t, c);
  }
}
function disc(cx, cy, r, c) {
  for (let y = cy - r; y <= cy + r; y++)
    for (let x = cx - r; x <= cx + r; x++)
      if ((x - cx) * (x - cx) + (y - cy) * (y - cy) <= r * r) setPx(x, y, c[0], c[1], c[2]);
}
function poly(points, c) {
  let minY = 1e9, maxY = -1e9;
  for (const p of points) { minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]); }
  for (let y = minY; y <= maxY; y++) {
    const xs = [];
    for (let i = 0; i < points.length; i++) {
      const a = points[i], b = points[(i + 1) % points.length];
      if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y))
        xs.push(a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1]));
    }
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2)
      for (let x = Math.round(xs[i]); x <= Math.round(xs[i + 1]); x++) setPx(x, y, c[0], c[1], c[2]);
  }
}

// ---------------------------------------------------------------- palette
const PAPER = [243, 238, 226];
const INK = [24, 24, 28];
const FAINT = [92, 88, 80];
const RED = [176, 32, 32];
const BLUE = [30, 74, 128];
const SEA = [58, 108, 148];
const SEAD = [40, 84, 122];
const SAND = [232, 222, 198];
const GOLD = [196, 148, 44];
const PANEL = [250, 247, 238];

// ---------------------------------------------------------------- font 5x7
// Classic 5x7 bitmap font. Every glyph keeps the letter's real shape:
// M = outer legs + centre V, N = outer legs + diagonal, W = two Vs,
// $ = an S pierced by a vertical stroke in the centre column.
const GLYPH = {
  'A': ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  'B': ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  'C': ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  'D': ['11100', '10010', '10001', '10001', '10001', '10010', '11100'],
  'E': ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  'F': ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  'G': ['01110', '10001', '10000', '10111', '10001', '10001', '01111'],
  'H': ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  'I': ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  'J': ['00111', '00010', '00010', '00010', '00010', '10010', '01100'],
  'K': ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  'L': ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  'M': ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  'N': ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  'O': ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  'P': ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  'Q': ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  'R': ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  'S': ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  'T': ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  'U': ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  'V': ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  'W': ['10001', '10001', '10001', '10001', '10101', '11011', '01010'],
  'X': ['10001', '01010', '00100', '00100', '00100', '01010', '10001'],
  'Y': ['10001', '01010', '00100', '00100', '00100', '00100', '00100'],
  'Z': ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['01110', '10001', '00001', '00110', '00001', '10001', '01110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  ',': ['00000', '00000', '00000', '00000', '01100', '01100', '00100'],
  ':': ['00000', '01100', '01100', '00000', '01100', '01100', '00000'],
  ';': ['00000', '01100', '01100', '00000', '01100', '01100', '00100'],
  "'": ['00100', '00100', '01000', '00000', '00000', '00000', '00000'],
  '’': ['00100', '00100', '01000', '00000', '00000', '00000', '00000'],
  '-': ['00000', '00000', '00000', '01111', '00000', '00000', '00000'],
  '–': ['00000', '00000', '00000', '01111', '00000', '00000', '00000'],
  '—': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '·': ['00000', '00000', '00000', '00100', '00000', '00000', '00000'],
  '/': ['00001', '00010', '00010', '00100', '01000', '01000', '10000'],
  '+': ['00000', '00100', '00100', '01110', '00100', '00100', '00000'],
  '%': ['11001', '11010', '00010', '00100', '01000', '01011', '10011'],
  '$': ['00100', '01111', '10100', '01110', '00101', '11110', '00100'],
  '(': ['00010', '00100', '01000', '01000', '01000', '00100', '00010'],
  ')': ['01000', '00100', '00010', '00010', '00010', '00100', '01000'],
  '!': ['00100', '00100', '00100', '00100', '00100', '00000', '00100'],
  '?': ['01110', '10001', '00001', '00110', '00100', '00000', '00100'],
  '=': ['00000', '00000', '11111', '00000', '11111', '00000', '00000'],
  '>': ['10000', '01000', '00100', '00010', '00100', '01000', '10000'],
  '<': ['00001', '00010', '00100', '01000', '00100', '00010', '00001'],
  '*': ['00000', '10101', '01110', '10101', '00000', '00000', '00000'],
  '&': ['01100', '10010', '10100', '01000', '10101', '10010', '01101'],
  '#': ['01010', '01010', '11111', '01010', '11111', '01010', '01010'],
  '"': ['01010', '01010', '01010', '00000', '00000', '00000', '00000'],
  '_': ['00000', '00000', '00000', '00000', '00000', '00000', '11111'],
};
function textW(s, scale) { return s.length === 0 ? 0 : s.length * 6 * scale - scale; }
function drawText(s, x, y, scale, c, bold) {
  const str = String(s).toUpperCase();
  for (let ci = 0; ci < str.length; ci++) {
    const g = GLYPH[str[ci]] || GLYPH['?'];
    const gx = x + ci * 6 * scale;
    for (let r = 0; r < 7; r++)
      for (let col = 0; col < 5; col++)
        if (g[r][col] === '1') {
          fillRect(gx + col * scale, y + r * scale, scale, scale, c);
          if (bold) fillRect(gx + col * scale + 1, y + r * scale, scale, scale, c);
        }
  }
  return textW(str, scale);
}
function drawCentered(s, cx, y, scale, c, bold) {
  return drawText(s, Math.round(cx - textW(String(s).toUpperCase(), scale) / 2), y, scale, c, bold);
}
function truncate(s, max) {
  if (s.length <= max) return s;
  let cut = s.slice(0, max - 1);
  const sp = cut.lastIndexOf(' ');
  if (sp > max * 0.55) cut = cut.slice(0, sp);
  return cut + '.';
}
function wrap(s, max) {
  const words = String(s).split(' ');
  const lines = [];
  let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).trim().length > max) { if (cur) lines.push(cur); cur = w; }
    else cur = (cur + ' ' + w).trim();
  }
  if (cur) lines.push(cur);
  return lines;
}

// ---------------------------------------------------------------- data
// [number, region, headline, one-line summary] — verified list, 27 Nov 2026.
const STORIES = [
  [1, 'MIDDLE EAST', 'US DISABLES IRAN BLOCKADE RUNNER', 'CENTCOM: CREW UNHURT, SHIP STOPPED'],
  [8, 'MIDDLE EAST', 'ISRAELI STRIKES IN GAZA KILL EIGHT', 'HAMAS FIGURE AND WIFE AMONG DEAD'],
  [2, 'EAST ASIA', 'CHINESE SHARES SOAR MOST IN TWO YEARS', 'BEIJING SIGNALS STATE-BACKED SUPPORT'],
  [23, 'EAST ASIA', 'SEOUL REPATRIATES SIX NORTH KOREANS, ONE STAYS', 'ONE SAILOR STAYS AS DEFECTOR'],
  [41, 'EAST ASIA', 'TAIWAN HOLDS LOCAL ELECTIONS SATURDAY', 'DPP SEEKS COMEBACK BEFORE 2028'],
  [42, 'EAST ASIA', 'CHINA ISSUES FIVE-YEAR DEFENCE EDUCATION PLAN', 'PLAN RUNS TO 2030, COVERS STUDENTS'],
  [3, 'EUROPE WEST', 'EU LEADERS DEADLOCK ON BUDGET, UKRAINE LOAN', 'BRUSSELS TALKS STALL, RESUME DECEMBER'],
  [11, 'EUROPE WEST', "SPAIN'S CAMPAIGN CLOSES BEFORE SUNDAY VOTE", 'SANCHEZ CONFIDENT DESPITE PP-VOX LEAD'],
  [17, 'EUROPE WEST', 'S&P CUTS FRANCE OUTLOOK TO NEGATIVE', 'BUDGET PRESSURE, WEAK GROWTH CITED'],
  [18, 'EUROPE WEST', 'FRENCH INFLATION COOLS TO 2.9 PERCENT', 'DOWN FROM 3.4 PERCENT IN OCTOBER'],
  [19, 'EUROPE WEST', "SPAIN'S INFLATION FALLS TO 4.1 PERCENT", 'LOWEST IN FOUR MONTHS, INE ESTIMATE'],
  [22, 'EUROPE WEST', 'SAP CONFIRMS SECURITY INCIDENT', 'NO EVIDENCE CUSTOMER DATA ACCESSED'],
  [33, 'EUROPE WEST', 'TANKER CAPSIZES OFF IBIZA, ONE CREWMAN DIES', '17 RESCUED, SEVEN IN HOSPITAL'],
  [35, 'EUROPE WEST', 'GERMAN BOAT DEALER LINKED TO CHANNEL SMUGGLING', 'BBC PROBE LINKS DEALER TO GANGS'],
  [36, 'EUROPE WEST', 'DEPARDIEU WILL STAND TRIAL, APPEALS COURT RULES', '2018 ALLEGATION BY CHARLOTTE ARNOULD'],
  [40, 'EUROPE WEST', 'AIRLINE SHUTDOWN WAVE SPREADS ACROSS EUROPE', 'JET FUEL PRICES DRIVE THE WAVE'],
  [50, 'EUROPE WEST', "FRANCE'S THIRD-QUARTER GDP REVISED DOWN", 'Q3 NOW -0.2 PERCENT AFTER FLAT Q2'],
  [4, 'OCEANIA', 'NEW ZEALAND COALITION FALLS A SEAT SHORT', '65 OF 130 SEATS, ONE BELOW MAJORITY'],
  [15, 'OCEANIA', 'AUSTRALIA SANCTIONS PAIR OVER IRGC ARSON ATTACKS', 'PAIR LINKED TO IRGC ARSON ATTACKS'],
  [5, 'GLOBAL', 'UN WARNS HUNGER WILL WORSEN IN 16 HOTSPOTS', 'FAMINE RISK IN PARTS OF SUDAN'],
  [25, 'GLOBAL', 'UNHCR WARNS FUNDING CUTS HIT PROTECTION WORK', 'REFUGEE PROTECTION WORK AT RISK'],
  [28, 'GLOBAL', "TRUMP'S NEW TARIFFS REACH 14 ECONOMIES", 'TARIFFS UP TO 20 PERCENT SET'],
  [6, 'EUROPE EAST', 'DRONE BREACHES LATVIAN AIRSPACE; NATO JETS SCRAMBLE', 'NATO JETS SCRAMBLE NEAR RUSSIAN BORDER'],
  [12, 'EUROPE EAST', "ZELENSKY CALLS TRUMP'S PUTIN FRIENDSHIP 'STRANGE'", 'PUTIN CALLED AGGRESSOR IN REPLY'],
  [7, 'AFRICA', 'THIRTEEN SOLDIERS KILLED IN SOUTHWEST NIGER', 'ISLAMIC STATE CLAIMS THE ATTACK'],
  [24, 'AFRICA', "383,000 DISPLACED FROM SUDAN'S KORDOFAN IN A YEAR", 'IOM COUNT AMID ONGOING WAR'],
  [31, 'AFRICA', 'LOW-COST HIV PREVENTION SHOT ARRIVES IN AFRICA', 'TWICE-YEARLY SHOT, ABOUT $40 A YEAR'],
  [32, 'AFRICA', 'CAIRO TANKER DRIVER ARRESTED AFTER DEADLY FIRE', '31 KILLED IN RING ROAD FIRE'],
  [34, 'AFRICA', "AFRICA'S OPPOSITION FACES GROWING LEGAL PRESSURE", 'ARRESTS AND BANS SQUEEZE OPPOSITION'],
  [45, 'AFRICA', 'MOROCCO PLANS $222 MILLION TOURISM PUSH', '2.217 BILLION DIRHAM PLANNED FOR 2027'],
  [46, 'AFRICA', 'EBOLA-ORPHANED NEWBORN DISCHARGED CURED IN BENI', 'RARE GOOD NEWS FROM THE OUTBREAK'],
  [43, 'SOUTH ASIA', 'NIFTY 50 FALLS AS ASIA RALLIES', 'ONLY ASIAN INDEX TO FALL FRIDAY'],
  [9, 'NORTH AMERICA', "THANKSGIVING NOR'EASTER EASES, OUTAGES FALL", 'OUTAGES FALL BUT TRAVEL STILL HIT'],
  [10, 'NORTH AMERICA', "HACKERS BREACH AIR FORCE'S CLOUD ONE PLATFORM", 'INTRUDERS REACHED THE CONTROL PLANE'],
  [13, 'NORTH AMERICA', 'US GOODS TRADE DEFICIT JUMPS TO $149.5 BILLION', 'IMPORTS HIT A RECORD HIGH'],
  [14, 'NORTH AMERICA', 'UNITED FIDELITY BANK SHUT IN BIGGEST FAILURE IN TWO YEARS', 'FIRST CITIZENS TAKES OVER DEPOSITS'],
  [21, 'NORTH AMERICA', 'BLACK FRIDAY ONLINE SALES HEAD PAST $13 BILLION', 'ADOBE: ON TRACK PAST $13 BILLION'],
  [27, 'NORTH AMERICA', 'US JUDGE BLOCKS NEW BIRTHRIGHT CITIZENSHIP LIMITS', 'COURT BLOCKS LATEST TRUMP MOVE'],
  [29, 'NORTH AMERICA', 'TRUMP WOULD WELCOME PUTIN AT FLORIDA G20', 'TRUMP DOUBTS PUTIN WILL ATTEND'],
  [37, 'NORTH AMERICA', 'PREGNANT INMATE ESCAPES IN NEW MEXICO', 'SEIZED POLICE CAR DURING MEDICAL TRIP'],
  [38, 'NORTH AMERICA', 'BRIDGE CLOSURE ALERT SENT CALLERS TO SEX HOTLINE', 'MARYLAND AUTHORITY FIXES WRONG NUMBER'],
  [44, 'NORTH AMERICA', "US SHARE OF CANADA'S VEHICLE IMPORTS SLIDES", 'MEXICO, JAPAN, KOREA SHARES RISE'],
  [48, 'NORTH AMERICA', 'SPURS EDGE LAKERS IN NBA CUP THRILLER', 'CASTLE 26, WEMBANYAMA 25 AND 16'],
  [49, 'NORTH AMERICA', 'KOIVUN WINS SKINS GAME AT SEVEN UNDER', 'KOIVUN 65, ONE AHEAD OF KOEPKA'],
  [16, 'SOUTHEAST ASIA', 'DUTERTE TRIAL EVE: FAMILIES HEAD FOR THE HAGUE', 'ICC TRIAL OF DUTERTE OPENS MONDAY'],
  [30, 'SOUTHEAST ASIA', 'MYANMAR REJECTS PARTS OF ICJ GENOCIDE RULING', 'ICJ GENOCIDE RULING PARTLY REJECTED'],
  [20, 'LATIN AMERICA', 'MEXICO PROTESTS US DEA TIP LINE', 'SHEINBAUM CALLS IT A SOVEREIGNTY ISSUE'],
  [26, 'LATIN AMERICA', 'LULA TAPS BRADESCO CHAIRMAN AS FINANCE CHIEF', 'MARKETS RISE ON THE APPOINTMENT'],
  [39, 'LATIN AMERICA', 'MEXICO SEEKS TALKS ON SPACEX LAUNCHES', 'DEBRIS FEARS ON TAMAULIPAS COAST'],
  [47, 'LATIN AMERICA', "ANTHROPIC LISTS ON MEXICO'S STOCK EXCHANGE", 'TICKER ANT LISTED IN PESOS'],
];
const COLUMNS = [
  ['MIDDLE EAST', 'EAST ASIA', 'EUROPE WEST'],
  ['OCEANIA', 'GLOBAL', 'EUROPE EAST', 'AFRICA', 'SOUTH ASIA'],
  ['NORTH AMERICA', 'SOUTHEAST ASIA', 'LATIN AMERICA'],
];
const counts = {};
for (const s of STORIES) counts[s[1]] = (counts[s[1]] || 0) + 1;
const REGION_TOTAL = Object.keys(counts).length;
const regionSorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);

const BIG_NUMBERS = [
  ['+3.73%', 'SHANGHAI COMPOSITE CLOSE 3,606.49'],
  ['$149.5B', 'US GOODS TRADE DEFICIT, OCTOBER'],
  ['900K+', 'CUSTOMERS OUT AT NOR\'EASTER PEAK'],
  ['65/130', 'NZ COALITION SEATS, ONE SHORT'],
  ['$95.44', 'BRENT CRUDE CLOSE, PER BARREL'],
  ['$9.7B', 'BLACK FRIDAY ONLINE BY 18:30 ET'],
];
const TIMELINE = [
  [0.5, '00:30 LATVIA DRONE', 0],
  [7.75, '07:45 FRANCE CPI 2.9%', 1],
  [11.5, '11:30 CLOUD ONE HACK', 0],
  [23.5, '23:30 BLACK FRIDAY $9.7B', 1],
  [23.55, '23:33 SEOUL BOAT', 0],
];
// Rough dot world map, 62 x 18. '#' land, '.' sea.
const MAP = [
  '...#####..##..........####################################....',
  '..#########.###......######################################...',
  '...############.........##############################........',
  '....##########.............###########################........',
  '.....########................#######################..........',
  '......######..................####################............',
  '.......####..#.................##################.............',
  '........###.####................################..............',
  '........##..######...............##############...............',
  '.........#...####................############.................',
  '............#####................##########..........##.......',
  '............#####.................########..........####......',
  '.............###..................######..........######......',
  '.............##...................#####............####.......',
  '............##....................###.............##..........',
  '...........##.....................##.............#####........',
  '..........##....................................########......',
  '..............................................................',
];
const MAP_MARKS = [[40, 8], [34, 3], [52, 6], [60, 15], [31, 10], [8, 4], [36, 9]];

// ---------------------------------------------------------------- paper
fillRect(0, 0, W, H, PAPER);
fillRect(0, 0, W, 6, INK);

// ---------------------------------------------------------------- masthead
drawCentered('THE WORLD IN ONE PICTURE', 512, 12, 5, INK, true);
fillRect(16, 52, 992, 3, INK);
drawCentered('FRIDAY 27 NOVEMBER 2026', 512, 59, 3, RED, true);
drawCentered(STORIES.length + ' STORIES - ' + REGION_TOTAL + ' REGIONS - ONE DAY - EVERY STORY DATED THIS FRIDAY', 512, 85, 1, FAINT, false);
fillRect(16, 97, 992, 2, INK);
fillRect(16, 101, 992, 1, INK);

// ---------------------------------------------------------------- lead panel
const LX = 16, LY = 110, LW = 630;
frameRect(LX, LY, LW, 170, INK, 2);
// scene: sea
fillRect(LX + 2, LY + 2, LW - 4, 62, SEA);
for (let i = 0; i < 9; i++) fillRect(LX + 2, LY + 8 + i * 7, LW - 4, 2, i % 2 ? SEAD : SEA);
disc(LX + 560, LY + 18, 11, GOLD);
disc(LX + 560, LY + 18, 8, [238, 196, 92]);
// dashed route
for (let x = LX + 30; x < LX + 300; x += 14) fillRect(x, LY + 20, 8, 2, [240, 230, 200]);
// ship: hull + deck + containers + bridge
poly([[LX + 330, LY + 44], [LX + 560, LY + 44], [LX + 540, LY + 58], [LX + 352, LY + 58]], [26, 30, 44]);
fillRect(LX + 356, LY + 36, 150, 8, [52, 58, 72]);
fillRect(LX + 366, LY + 26, 34, 10, RED);
fillRect(LX + 404, LY + 26, 34, 10, GOLD);
fillRect(LX + 442, LY + 26, 34, 10, BLUE);
fillRect(LX + 500, LY + 20, 22, 24, [220, 216, 204]);
fillRect(LX + 505, LY + 14, 3, 8, INK);
for (let i = 0; i < 5; i++) line(LX + 330 - i * 9, LY + 56 + i * 2, LX + 300 - i * 9, LY + 56 + i * 2, [235, 240, 244], 2);
drawText('GULF OF OMAN', LX + 14, LY + 40, 2, [255, 255, 255], true);
drawText('BANDAR ABBAS', LX + 14, LY + 6, 2, [255, 255, 255], false);
drawText('PACIFIC ARCHER', LX + 386, LY + 47, 1, [255, 255, 255], false);
// headline + summary
drawText('LEAD - STORY 1 - MIDDLE EAST', LX + 12, LY + 68, 2, RED, true);
drawText('US DISABLES IRAN', LX + 12, LY + 88, 4, INK, true);
drawText('BLOCKADE RUNNER', LX + 12, LY + 120, 4, INK, true);
drawText(truncate('US AIRCRAFT DISABLED THE PALAU-FLAGGED PACIFIC ARCHER IN THE GULF OF OMAN', 100), LX + 12, LY + 154, 1, FAINT, false);

// ---------------------------------------------------------------- map panel
const MX = 658, MY = 110, MW = 350;
frameRect(MX, MY, MW, 170, INK, 2);
drawText('THE DAY ON THE MAP', MX + 12, MY + 8, 2, INK, true);
const MAP_SCALE = 5;
for (let r = 0; r < MAP.length; r++)
  for (let c = 0; c < MAP[r].length; c++)
    if (MAP[r][c] === '#') fillRect(MX + 14 + c * MAP_SCALE, MY + 24 + r * 6, 3, 3, [108, 118, 96]);
for (const m of MAP_MARKS) disc(MX + 14 + m[0] * MAP_SCALE + 1, MY + 24 + m[1] * 6 + 1, 3, RED);
drawText('RED DOTS: LEAD STORY SITES', MX + 12, MY + 152, 1, FAINT, false);

// ---------------------------------------------------------------- big numbers
const NY = 288;
drawText('SIX BIG NUMBERS OF THE DAY', 16, NY, 2, INK, true);
const BW = 162, BGAP = 4;
for (let i = 0; i < 6; i++) {
  const bx = 16 + i * (BW + BGAP);
  frameRect(bx, NY + 18, BW, 58, INK, 1);
  fillRect(bx + 1, NY + 19, BW - 2, 26, SAND);
  drawCentered(BIG_NUMBERS[i][0], bx + BW / 2, NY + 22, 3, RED, true);
  const lab = wrap(BIG_NUMBERS[i][1], 26);
  for (let li = 0; li < Math.min(lab.length, 2); li++)
    drawCentered(lab[li], bx + BW / 2, NY + 50 + li * 10, 1, FAINT, false);
}

// ---------------------------------------------------------------- timeline + date check
const TY = 376;
drawText('THE DAY IN UTC', 16, TY, 2, INK, true);
const AX0 = 60, AX1 = 600, AY = TY + 34;
line(AX0, AY, AX1, AY, INK, 2);
for (let h = 0; h <= 24; h += 6) {
  const x = AX0 + (AX1 - AX0) * h / 24;
  line(x, AY - 4, x, AY + 4, INK, 2);
  drawText(h < 10 ? '0' + h : '' + h, x - 4, AY + 8, 1, FAINT, false);
}
for (const t of TIMELINE) {
  const x = Math.round(AX0 + (AX1 - AX0) * t[0] / 24);
  fillRect(x - 3, AY - 3, 7, 7, RED);
  fillRect(x - 1, AY - 1, 3, 3, [255, 255, 255]);
}
drawText('00:30 LATVIA DRONE', 41, TY + 16, 1, INK, false);
drawText('11:30 CLOUD ONE HACK', 289, TY + 16, 1, INK, false);
drawText('23:33 SEOUL BOAT', 474, TY + 16, 1, INK, false);
drawText('07:45 FRANCE CPI 2.9%', 204, AY + 20, 1, INK, false);
drawText('23:30 BLACK FRIDAY $9.7B', 402, AY + 20, 1, INK, false);
// date check box
const DX = 628, DY = TY - 4, DW = 380, DH = 64;
frameRect(DX, DY, DW, DH, RED, 2);
fillRect(DX + 2, DY + 2, DW - 4, 14, [246, 226, 214]);
drawText('DATE CHECK', DX + 10, DY + 4, 1, RED, true);
const dcLines = wrap('EVERY STORY HERE IS DATED FRIDAY 27 NOVEMBER 2026 AND WAS DATE-SCREENED. 19 ITEMS DATED 25-26 OR 28 NOV WERE SET ASIDE, NOT SHOWN.', 58);
for (let i = 0; i < dcLines.length; i++) drawText(dcLines[i], DX + 10, DY + 21 + i * 10, 1, INK, false);

// ---------------------------------------------------------------- region strip
const RY = 448;
fillRect(16, RY, 992, 1, INK);
const rsFull = 'REGION COUNTS: ' + regionSorted.map(e => e[0] + ' ' + e[1]).join('  -  ') + '  -  TOTAL ' + STORIES.length;
const rsLines = wrap(rsFull, 160);
drawText(rsLines[0] || '', 16, RY + 6, 1, INK, true);
if (rsLines[1]) drawText(rsLines[1], 16, RY + 17, 1, FAINT, false);
fillRect(16, RY + 28, 992, 2, INK);

// ---------------------------------------------------------------- body, 3 columns
const BY = 484;
const COLW = 325, COLGAP = 8;
for (let ci = 0; ci < 3; ci++) {
  const cx = 16 + ci * (COLW + COLGAP);
  if (ci > 0) fillRect(cx - 5, BY, 1, 480, [200, 192, 172]);
  let y = BY;
  for (const region of COLUMNS[ci]) {
    const items = STORIES.filter(s => s[1] === region);
    fillRect(cx, y, COLW, 11, INK);
    drawText(region + ' - ' + items.length, cx + 5, y + 2, 1, [255, 255, 255], true);
    y += 14;
    for (const s of items) {
      const head = wrap(s[0] + '. ' + s[2], 52);
      for (const hl of head) { drawText(hl, cx + 2, y, 1, INK, true); y += 9; }
      const summ = wrap(s[3], 52);
      for (const sl of summ) { drawText(sl, cx + 10, y, 1, FAINT, false); y += 9; }
      y += 4;
    }
    y += 2;
  }
}

// ---------------------------------------------------------------- footer
fillRect(16, 982, 992, 2, INK);
drawCentered('30+ NAMED SOURCES - REUTERS, AP, BBC, UN NEWS, INSEE, INE, IOM, FDIC, ICC - FRIDAY 27 NOVEMBER 2026', 512, 990, 1, INK, false);
drawCentered('DRAWN BY A DEPENDENCY-FREE NODE PROGRAM - NO PHOTOGRAPHS', 512, 1003, 1, FAINT, false);

// ---------------------------------------------------------------- grain (deterministic)
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    let h = Math.imul(x + 1, 2654435761) ^ Math.imul(y + 1, 40503);
    h = Math.imul(h ^ (h >>> 15), 2246822519);
    h ^= h >>> 13;
    const d = ((h >>> 0) % 3 - 1) * 4;
    if (d !== 0) {
      const i = (y * W + x) * 3;
      px[i] = Math.max(0, Math.min(255, px[i] + d));
      px[i + 1] = Math.max(0, Math.min(255, px[i + 1] + d));
      px[i + 2] = Math.max(0, Math.min(255, px[i + 2] + d));
    }
  }
}

// ---------------------------------------------------------------- PNG encode
const CRC_TABLE = [];
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
  CRC_TABLE[n] = c >>> 0;
}
function crc32(buf) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  out.writeUInt32BE(crc32(td), 8 + data.length);
  return out;
}
const raw = Buffer.alloc(H * (1 + W * 3));
for (let y = 0; y < H; y++) {
  raw[y * (1 + W * 3)] = 0;
  Buffer.from(px.buffer, y * W * 3, W * 3).copy(raw, y * (1 + W * 3) + 1);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4);
ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk('IHDR', ihdr),
  chunk('IDAT', deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0)),
]);
mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(join(OUT_DIR, 'entry.png'), png);
console.log('wrote entry.png', png.length, 'bytes;', STORIES.length, 'stories;', REGION_TOTAL, 'regions');
