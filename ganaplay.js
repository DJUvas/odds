const URL_TEMPLATE = (sportId, champId) =>
  `https://sb2frontend-altenar2.biahosted.com/api/widget/GetEvents?culture=es-ES&timezoneOffset=360&integration=doradobetelsalvador&deviceType=1&numFormat=en-GB&countryCode=SV&eventCount=0&sportId=${sportId}&champIds=${champId}`;

const SPORT_MENU_URL =
  "https://sb2frontend-altenar2.biahosted.com/api/widget/GetClickableSportMenu?culture=es-ES&timezoneOffset=360&integration=doradobetelsalvador&deviceType=1&numFormat=en-GB&countryCode=SV&period=0";

const FUTBOL_ID = 66;

const buscarPrimero = (items, predicate) =>
  (items || []).find(predicate) || null;

async function fetchJson(url) {
  const resp = await fetch(url);
  if (!resp.ok) throw new Error(`HTTP ${resp.status} en ${url}`);
  return resp.json();
}

// Formatea un Date a 'YYYY-MM-DD HH:MM:SS' en UTC-6 (El Salvador)
function formatDateSV(date) {
  const svMs = date.getTime() - 6 * 60 * 60 * 1000;
  return new Date(svMs).toISOString().slice(0, 19).replace("T", " ");
}

export async function obtenerCuotasFiltradas({
  minOdd = 1.8,
  maxOdd = 2.02,
  daysAhead = 2,
  hoursAhead = 20,
  onStatus = () => {},
} = {}) {
  const min = Number(minOdd);
  const max = Number(maxOdd);

  if (Number.isNaN(min) || Number.isNaN(max)) {
    throw new Error("Las cuotas mínima y máxima deben ser números válidos.");
  }
  if (min > max) {
    throw new Error("La cuota mínima no puede ser mayor que la cuota máxima.");
  }

  onStatus("Obteniendo menú de deportes...");
  const sportMenuData = await fetchJson(SPORT_MENU_URL);

  const futbol = buscarPrimero(sportMenuData.sports, (x) => x.id === FUTBOL_ID);
  if (!futbol) throw new Error("No se encontró el deporte Fútbol (id 66)");

  const competitions = [];
  for (const catId of futbol.catIds || []) {
    const category = buscarPrimero(sportMenuData.categories, (x) => x.id === catId);
    if (!category) continue;
    for (const champId of category.champIds || []) {
      const competition = buscarPrimero(sportMenuData.champs, (x) => x.id === champId);
      if (competition) competitions.push(competition);
    }
  }

  onStatus(`Consultando ${competitions.length} competiciones...`);
  const allMarkets = {};
  await Promise.all(
    competitions.map(async (c) => {
      try {
        allMarkets[c.id] = await fetchJson(URL_TEMPLATE(0, c.id));
      } catch (e) {
        console.warn(`Error en competición ${c.id}:`, e);
      }
    })
  );

  const nowMs = Date.now();
  const endMs = nowMs + (daysAhead * 24 + hoursAhead) * 60 * 60 * 1000;
  const qualifying = [];

  for (const competition of Object.values(allMarkets)) {
    for (const odd of competition.odds || []) {
      if (![1, 2, 3].includes(odd.typeId)) continue;
      if (odd.price >= min && odd.price <= max) {
        const market = buscarPrimero(
          competition.markets,
          (x) => (x.oddIds || []).includes(odd.id)
        );
        if (!market || ![1].includes(market.typeId)) continue;

        const event = buscarPrimero(
          competition.events,
          (x) => (x.marketIds || []).includes(market.id)
        );
        if (!event) continue;

        const eventDate = new Date(event.startDate);
        const eventMs = eventDate.getTime();
        if (eventMs >= nowMs && eventMs <= endMs) {
          qualifying.push({
            event: event.name,
            odd: odd.price,
            bet: `${market.name} ${odd.name}`,
            event_date: formatDateSV(eventDate),
          });
        }
      }
    }
  }

  qualifying.sort((a, b) => a.event_date.localeCompare(b.event_date)); 
  return qualifying;
}
