// Country, region and sub-national data. Country names come from Intl.DisplayNames,
// so the list only needs ISO-3166 alpha-2 codes.

export const REGION_COUNTRIES: Record<string, string> = {
  north_america: "US CA MX GL PM",
  caribbean_central_america: "BZ CR SV GT HN NI PA AG BS BB CU DM DO GD HT JM KN LC VC TT PR AW CW SX BQ KY BM VG VI AI MS TC GP MQ BL MF",
  south_america: "AR BO BR CL CO EC GY PY PE SR UY VE GF FK",
  europe: "AD AL AT BA BE BG BY CH CY CZ DE DK EE ES FI FO FR GB GG GI GR HR HU IE IM IS IT JE LI LT LU LV MC MD ME MK MT NL NO PL PT RO RS RU SE SI SK SM UA VA XK AX SJ",
  middle_east: "AE BH IL IQ IR JO KW LB OM PS QA SA SY TR YE",
  north_africa: "DZ EG LY MA SD TN EH",
  sub_saharan_africa: "AO BF BI BJ BW CD CF CG CI CM CV DJ ER ET GA GH GM GN GQ GW KE KM LR LS MG ML MR MU MW MZ NA NE NG RE RW SC SL SN SO SS ST SZ TD TG TZ UG YT ZA ZM ZW SH",
  caucasus_central_asia: "AM AZ GE KZ KG TJ TM UZ",
  south_asia: "AF BD BT IN LK MV NP PK",
  east_asia: "CN HK JP KP KR MN MO TW",
  southeast_asia: "BN ID KH LA MM MY PH SG TH TL VN",
  oceania: "AU NZ FJ PG SB VU NC PF WS TO KI TV NR FM MH PW CK NU GU MP AS WF TK NF",
};

export const REGION_LABELS: Record<string, string> = {
  north_america: "North America",
  caribbean_central_america: "Central America & Caribbean",
  south_america: "South America",
  europe: "Europe",
  middle_east: "Middle East",
  north_africa: "North Africa",
  sub_saharan_africa: "Sub-Saharan Africa",
  caucasus_central_asia: "Caucasus & Central Asia",
  south_asia: "South Asia",
  east_asia: "East Asia",
  southeast_asia: "Southeast Asia",
  oceania: "Oceania",
  eu: "European Union",
  gcc: "GCC (Gulf)",
  mena: "MENA",
  emea: "EMEA",
  apac: "APAC",
  latam: "LATAM",
  americas: "Americas",
  dach: "DACH",
  nordics: "Nordics",
  benelux: "Benelux",
  anz: "Australia & New Zealand",
  uk_ireland: "UK & Ireland",
};

const EU = "AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE";

/** Meta-regions built from the base regions. */
export const GROUP_COUNTRIES: Record<string, string> = {
  eu: EU,
  gcc: "AE BH KW OM QA SA",
  mena: `${REGION_COUNTRIES.middle_east} ${REGION_COUNTRIES.north_africa}`,
  emea: `${REGION_COUNTRIES.europe} ${REGION_COUNTRIES.middle_east} ${REGION_COUNTRIES.north_africa} ${REGION_COUNTRIES.sub_saharan_africa}`,
  apac: `${REGION_COUNTRIES.south_asia} ${REGION_COUNTRIES.east_asia} ${REGION_COUNTRIES.southeast_asia} ${REGION_COUNTRIES.oceania}`,
  latam: `MX ${REGION_COUNTRIES.caribbean_central_america} ${REGION_COUNTRIES.south_america}`,
  americas: `${REGION_COUNTRIES.north_america} ${REGION_COUNTRIES.caribbean_central_america} ${REGION_COUNTRIES.south_america}`,
  dach: "DE AT CH",
  nordics: "DK FI IS NO SE",
  benelux: "BE NL LU",
  anz: "AU NZ",
  uk_ireland: "GB IE",
};

const split = (s: string) => s.split(/\s+/).filter(Boolean);

export const ALL_COUNTRY_CODES: string[] = Array.from(
  new Set(Object.values(REGION_COUNTRIES).flatMap(split)),
).sort();

export const COUNTRY_REGION: Record<string, string> = {};
for (const [r, list] of Object.entries(REGION_COUNTRIES)) for (const c of split(list)) COUNTRY_REGION[c] = r;

export function regionsForCountry(code: string): string[] {
  const out: string[] = [];
  if (COUNTRY_REGION[code]) out.push(COUNTRY_REGION[code]);
  for (const [g, list] of Object.entries(GROUP_COUNTRIES)) if (split(list).includes(code)) out.push(g);
  return out;
}

export function countriesForRegion(region: string): string[] {
  const list = REGION_COUNTRIES[region] ?? GROUP_COUNTRIES[region];
  return list ? Array.from(new Set(split(list))) : [];
}

let displayNames: Intl.DisplayNames | null = null;
export function countryName(code: string): string {
  if (code === "WW") return "Worldwide";
  try {
    displayNames ??= new Intl.DisplayNames(["en"], { type: "region" });
    return displayNames.of(code) ?? code;
  } catch {
    return code;
  }
}

export function countryFlag(code: string): string {
  if (!/^[A-Z]{2}$/.test(code)) return "🌐";
  return String.fromCodePoint(...[...code].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}

/** Common aliases and major cities → ISO2. Lower-case keys. */
const COUNTRY_ALIASES: Record<string, string> = {
  usa: "US", "u.s.": "US", "u.s.a.": "US", "united states of america": "US", us: "US",
  uk: "GB", "u.k.": "GB", england: "GB", scotland: "GB", wales: "GB", "northern ireland": "GB", britain: "GB", "great britain": "GB",
  uae: "AE", emirates: "AE", "u.a.e.": "AE", ksa: "SA", "saudi": "SA", "south korea": "KR", korea: "KR", "north korea": "KP",
  russia: "RU", "czech republic": "CZ", czechia: "CZ", holland: "NL", "the netherlands": "NL", turkey: "TR", türkiye: "TR", turkiye: "TR",
  vietnam: "VN", "viet nam": "VN", "ivory coast": "CI", "côte d'ivoire": "CI", "hong kong sar": "HK", macau: "MO", "taiwan, province of china": "TW",
  "iran": "IR", syria: "SY", laos: "LA", "palestine": "PS", "bolivia": "BO", "venezuela": "VE", "tanzania": "TZ", "moldova": "MD",
  "dr congo": "CD", "democratic republic of the congo": "CD", "republic of the congo": "CG", "eswatini": "SZ", swaziland: "SZ", "burma": "MM",
};

const CITY_ALIASES: Record<string, string> = {
  london: "GB", manchester: "GB", birmingham: "GB", edinburgh: "GB", glasgow: "GB", leeds: "GB", bristol: "GB",
  "new york": "US", "new york city": "US", nyc: "US", "san francisco": "US", "los angeles": "US", chicago: "US", seattle: "US", austin: "US", boston: "US",
  "washington, dc": "US", "washington dc": "US", atlanta: "US", dallas: "US", houston: "US", denver: "US", miami: "US",
  toronto: "CA", vancouver: "CA", montreal: "CA", calgary: "CA", ottawa: "CA",
  sydney: "AU", melbourne: "AU", brisbane: "AU", perth: "AU", adelaide: "AU", canberra: "AU",
  auckland: "NZ", wellington: "NZ",
  dubai: "AE", "abu dhabi": "AE", sharjah: "AE", riyadh: "SA", jeddah: "SA", dammam: "SA", doha: "QA", "kuwait city": "KW", manama: "BH", muscat: "OM",
  karachi: "PK", lahore: "PK", islamabad: "PK", rawalpindi: "PK", faisalabad: "PK", peshawar: "PK", multan: "PK",
  bangalore: "IN", bengaluru: "IN", mumbai: "IN", delhi: "IN", "new delhi": "IN", hyderabad: "IN", chennai: "IN", pune: "IN", gurgaon: "IN", gurugram: "IN", noida: "IN", kolkata: "IN",
  singapore: "SG", "kuala lumpur": "MY", jakarta: "ID", manila: "PH", bangkok: "TH", "ho chi minh city": "VN", hanoi: "VN",
  tokyo: "JP", osaka: "JP", seoul: "KR", beijing: "CN", shanghai: "CN", shenzhen: "CN", taipei: "TW",
  berlin: "DE", munich: "DE", münchen: "DE", hamburg: "DE", frankfurt: "DE", "frankfurt am main": "DE", cologne: "DE", köln: "DE", koln: "DE", düsseldorf: "DE", dusseldorf: "DE",
  stuttgart: "DE", leipzig: "DE", dresden: "DE", hannover: "DE", hanover: "DE", nürnberg: "DE", nuremberg: "DE", bremen: "DE", essen: "DE", dortmund: "DE", bonn: "DE", karlsruhe: "DE", mannheim: "DE",
  graz: "AT", salzburg: "AT", linz: "AT", basel: "CH", bern: "CH", lausanne: "CH", "the hague": "NL", utrecht: "NL", eindhoven: "NL", antwerp: "BE", ghent: "BE",
  marseille: "FR", toulouse: "FR", lille: "FR", bordeaux: "FR", nantes: "FR", valencia: "ES", seville: "ES", malaga: "ES", turin: "IT", florence: "IT", naples: "IT", bologna: "IT",
  gothenburg: "SE", malmö: "SE", malmo: "SE", aarhus: "DK", bergen: "NO", tallinn: "EE", riga: "LV", vilnius: "LT", wroclaw: "PL", wrocław: "PL", gdansk: "PL", poznan: "PL", brno: "CZ", sofia: "BG", belgrade: "RS", zagreb: "HR", ljubljana: "SI", bratislava: "SK", kyiv: "UA", cork: "IE", galway: "IE", luxembourg: "LU", valletta: "MT", nicosia: "CY", limassol: "CY", paris: "FR", lyon: "FR", madrid: "ES", barcelona: "ES",
  amsterdam: "NL", rotterdam: "NL", brussels: "BE", zurich: "CH", geneva: "CH", vienna: "AT", dublin: "IE", lisbon: "PT", porto: "PT",
  milan: "IT", rome: "IT", stockholm: "SE", copenhagen: "DK", oslo: "NO", helsinki: "FI", warsaw: "PL", krakow: "PL", prague: "CZ", budapest: "HU", bucharest: "RO",
  athens: "GR", istanbul: "TR", "tel aviv": "IL", cairo: "EG", lagos: "NG", nairobi: "KE", johannesburg: "ZA", "cape town": "ZA", casablanca: "MA",
  "mexico city": "MX", "são paulo": "BR", "sao paulo": "BR", "rio de janeiro": "BR", "buenos aires": "AR", santiago: "CL", bogota: "CO", bogotá: "CO", lima: "PE",
  dhaka: "BD", colombo: "LK", kathmandu: "NP",
};

/** True when the string is a country name or country alias (not a city). */
export function isCountryWord(s: string): boolean {
  const l = s.trim().toLowerCase();
  if (COUNTRY_ALIASES[l]) return true;
  const code = countryIndex().get(l);
  return Boolean(code && countryName(code).toLowerCase() === l);
}

let nameIndex: Map<string, string> | null = null;
/** Lower-case country name / alias / city → ISO2 */
export function countryIndex(): Map<string, string> {
  if (nameIndex) return nameIndex;
  const m = new Map<string, string>();
  for (const c of ALL_COUNTRY_CODES) m.set(countryName(c).toLowerCase(), c);
  for (const [k, v] of Object.entries(COUNTRY_ALIASES)) m.set(k, v);
  for (const [k, v] of Object.entries(CITY_ALIASES)) m.set(k, v);
  nameIndex = m;
  return m;
}

/** States/provinces for the countries most often searched (filter UI + parsing). */
export const SUBDIVISIONS: Record<string, Record<string, string>> = {
  US: {
    AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut", DE: "Delaware", DC: "District of Columbia",
    FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine",
    MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada",
    NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon",
    PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia",
    WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming", PR: "Puerto Rico",
  },
  CA: { AB: "Alberta", BC: "British Columbia", MB: "Manitoba", NB: "New Brunswick", NL: "Newfoundland and Labrador", NS: "Nova Scotia", NT: "Northwest Territories", NU: "Nunavut", ON: "Ontario", PE: "Prince Edward Island", QC: "Quebec", SK: "Saskatchewan", YT: "Yukon" },
  AU: { ACT: "Australian Capital Territory", NSW: "New South Wales", NT: "Northern Territory", QLD: "Queensland", SA: "South Australia", TAS: "Tasmania", VIC: "Victoria", WA: "Western Australia" },
  GB: { ENG: "England", SCT: "Scotland", WLS: "Wales", NIR: "Northern Ireland" },
  AE: { AZ: "Abu Dhabi", DU: "Dubai", SH: "Sharjah", AJ: "Ajman", UQ: "Umm Al Quwain", RK: "Ras Al Khaimah", FU: "Fujairah" },
  PK: { PB: "Punjab", SD: "Sindh", KP: "Khyber Pakhtunkhwa", BA: "Balochistan", IS: "Islamabad Capital Territory", GB: "Gilgit-Baltistan", JK: "Azad Kashmir" },
  IN: {
    AP: "Andhra Pradesh", AS: "Assam", BR: "Bihar", CH: "Chandigarh", CT: "Chhattisgarh", DL: "Delhi", GA: "Goa", GJ: "Gujarat", HR: "Haryana", HP: "Himachal Pradesh",
    JH: "Jharkhand", KA: "Karnataka", KL: "Kerala", MP: "Madhya Pradesh", MH: "Maharashtra", OR: "Odisha", PB: "Punjab", RJ: "Rajasthan", TN: "Tamil Nadu",
    TG: "Telangana", UP: "Uttar Pradesh", UT: "Uttarakhand", WB: "West Bengal",
  },
  DE: { BW: "Baden-Württemberg", BY: "Bavaria", BE: "Berlin", BB: "Brandenburg", HB: "Bremen", HH: "Hamburg", HE: "Hesse", NI: "Lower Saxony", MV: "Mecklenburg-Vorpommern", NW: "North Rhine-Westphalia", RP: "Rhineland-Palatinate", SL: "Saarland", SN: "Saxony", ST: "Saxony-Anhalt", SH: "Schleswig-Holstein", TH: "Thuringia" },
  SA: { RI: "Riyadh", MK: "Makkah", EP: "Eastern Province", MD: "Madinah", AS: "Asir", QS: "Qassim" },
};

/** Currency typically used in each country (for salary display defaults). */
export const COUNTRY_CURRENCY: Record<string, string> = {
  US: "USD", CA: "CAD", GB: "GBP", AU: "AUD", NZ: "NZD", IN: "INR", PK: "PKR", AE: "AED", SA: "SAR", QA: "QAR", KW: "KWD", BH: "BHD", OM: "OMR",
  SG: "SGD", MY: "MYR", ZA: "ZAR", BR: "BRL", MX: "MXN", JP: "JPY", CN: "CNY", HK: "HKD", CH: "CHF", SE: "SEK", NO: "NOK", DK: "DKK", PL: "PLN",
  DE: "EUR", FR: "EUR", ES: "EUR", IT: "EUR", NL: "EUR", BE: "EUR", AT: "EUR", IE: "EUR", PT: "EUR", FI: "EUR", GR: "EUR", LU: "EUR",
  EG: "EGP", NG: "NGN", KE: "KES", PH: "PHP", ID: "IDR", TH: "THB", VN: "VND", BD: "BDT", LK: "LKR", TR: "TRY", IL: "ILS", KR: "KRW", TW: "TWD",
  AR: "ARS", CL: "CLP", CO: "COP", PE: "PEN", RU: "RUB", UA: "UAH", RO: "RON", CZ: "CZK", HU: "HUF",
};
