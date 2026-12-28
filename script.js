'use strict';
const GEO_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const WEATHER_URL = 'https://api.open-meteo.com/v1/forecast';
const $ = (id) => document.getElementById(id);

// --- Safe LocalStorage (the app still works if it is blocked) ---
const store = {
  get(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* preference is not saved */ }
  }
};

const savedRecent = store.get('recent', []);
const state = {
  city: null, data: null, busy: false, searchId: 0,
  unit: store.get('unit', 'C'),
  recent: Array.isArray(savedRecent) ? savedRecent : []
};

// --- WMO weather codes: [codes, description, day icon, night icon] ---
const WMO = [
  [[0], 'Clear sky', '☀️', '🌙'], [[1], 'Mainly clear', '🌤️', '🌙'],
  [[2], 'Partly cloudy', '⛅', '☁️'], [[3], 'Overcast', '☁️'],
  [[45, 48], 'Fog', '🌫️'], [[51, 53, 55], 'Drizzle', '🌦️', '🌧️'],
  [[56, 57], 'Freezing drizzle', '🌧️'], [[61, 63, 65], 'Rain', '🌧️'],
  [[66, 67], 'Freezing rain', '🌧️'], [[71, 73, 75, 77], 'Snowfall', '❄️'],
  [[80, 81, 82], 'Rain showers', '🌦️', '🌧️'], [[85, 86], 'Snow showers', '🌨️'],
  [[95, 96, 97, 99], 'Thunderstorm', '⛈️']
];
const findCode = (code) => WMO.find(([codes]) => codes.includes(code));
const getWeatherDescription = (code) => findCode(code)?.[1] ?? 'Unknown conditions';
const getWeatherIcon = (code, isDay = 1) => {
  const entry = findCode(code);
  if (!entry) return '❔';
  return isDay ? entry[2] : entry[3] ?? entry[2];
};

// --- Formatting ---
const format = (value, suffix = '') => Number.isFinite(value) ? `${Math.round(value)}${suffix}` : '—';
const temperature = (celsius) =>
  format(Number.isFinite(celsius) && state.unit === 'F' ? celsius * 9 / 5 + 32 : celsius, `°${state.unit}`);
const clock = (iso) => iso?.slice(11, 16) ?? '—';
const dateLabel = (date, options) => new Date(`${date}T12:00`).toLocaleDateString('en', options);
const compass = (degrees) => Number.isFinite(degrees)
  ? `${['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(degrees / 45) % 8]} (${Math.round(degrees)}°)`
  : '—';
const placeName = (city) => [city.name, city.admin1, city.country].filter(Boolean).join(', ');

// Creates elements with textContent, so API text is never parsed as HTML
function el(tag, text = '', className = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  node.className = className;
  return node;
}
function button(text, onClick) {
  const node = el('button', text);
  node.type = 'button';
  node.addEventListener('click', onClick);
  return node;
}

// --- UI states ---
function showError(message) { $('error').textContent = message; $('error').hidden = false; }
function clearError() { $('error').hidden = true; }
function showLoading(message) { $('loading-text').textContent = message; $('loading').hidden = false; }
function hideLoading() { $('loading').hidden = true; }

// --- API ---
async function getJSON(url) {
  let response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(10000) });
  } catch (error) {
    if (error.name === 'TimeoutError') throw new Error('The request timed out. Try again.');
    throw new Error('Network connection failed. Check your internet and try again.');
  }
  if (response.status === 429) throw new Error('Too many requests. Wait a minute and try again.');
  if (!response.ok) throw new Error(`The weather service returned an error (${response.status}).`);
  try { return await response.json(); } catch { throw new Error('The service sent an invalid response.'); }
}

async function fetchCitySuggestions(name) {
  const params = new URLSearchParams({ name, count: 5, language: 'en', format: 'json' });
  const data = await getJSON(`${GEO_URL}?${params}`);
  return data.results ?? [];
}

async function fetchWeatherData({ latitude, longitude }) {
  const params = new URLSearchParams({
    latitude, longitude, timezone: 'auto', forecast_days: 7,
    current: 'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,wind_speed_10m,wind_direction_10m,visibility',
    hourly: 'temperature_2m,precipitation_probability,weather_code,is_day',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max,precipitation_probability_max'
  });
  const data = await getJSON(`${WEATHER_URL}?${params}`);
  if (!data.current?.time || !data.hourly?.time || !data.daily?.time) {
    throw new Error('Weather data is incomplete for this place.');
  }
  return data;
}

// --- Search ---
async function searchCity(event) {
  event.preventDefault();
  const name = $('city').value.trim();
  const id = ++state.searchId; // only the newest search may update the page
  $('suggestions').hidden = true;
  clearError();
  if (!name) return showError('Enter a city name to search.');
  showLoading('Searching for cities…');
  try {
    const cities = await fetchCitySuggestions(name);
    if (id !== state.searchId) return;
    if (!cities.length) return showError(`No city found for “${name}”. Check the spelling.`);
    displayCitySuggestions(cities);
  } catch (error) {
    if (id === state.searchId) showError(error.message);
  } finally {
    if (id === state.searchId && !state.busy) hideLoading();
  }
}

function displayCitySuggestions(cities) {
  const items = cities.map((city) => {
    const item = el('li');
    item.append(button(placeName(city), () => selectCity(city)));
    return item;
  });
  $('suggestions').replaceChildren(...items);
  $('suggestions').hidden = false;
}

function selectCity(city) {
  $('suggestions').hidden = true;
  $('city').value = '';
  loadWeather(city, true);
}

// Used for city selection, location and refresh. "busy" blocks duplicate requests.
async function loadWeather(city, remember = false) {
  if (state.busy) return;
  state.busy = true;
  $('refresh').disabled = $('locate').disabled = true;
  clearError();
  showLoading(`Loading weather for ${city.name}…`);
  try {
    const data = await fetchWeatherData(city);
    Object.assign(state, { city, data });
    render();
    if (remember) saveRecentCity(city);
  } catch (error) {
    showError(state.data ? `${error.message} Still showing ${state.city.name}.` : error.message);
  } finally {
    state.busy = false;
    $('locate').disabled = false;
    $('refresh').disabled = !state.city;
    hideLoading();
  }
}

// --- Rendering ---
function render() {
  if (!state.data) return;
  $('empty').hidden = true;
  $('dashboard').hidden = false;
  displayCurrentWeather();
  displayWeatherDetails();
  displayHourlyForecast();
  displayWeeklyForecast();
}

function localTime() {
  const options = { dateStyle: 'full', timeStyle: 'short' };
  try {
    return new Intl.DateTimeFormat('en', { ...options, timeZone: state.data.timezone }).format(new Date());
  } catch {
    return state.data.current.time.replace('T', ' ');
  }
}

function displayCurrentWeather() {
  const { current: c, daily: d } = state.data;
  const time = el('p', `Local time: ${localTime()}`);
  time.id = 'time';
  $('current').replaceChildren(
    el('h2', placeName(state.city)), time,
    el('p', temperature(c.temperature_2m), 'temp'),
    el('p', `${getWeatherIcon(c.weather_code, c.is_day)} ${getWeatherDescription(c.weather_code)}`, 'condition'),
    el('p', `Feels like ${temperature(c.apparent_temperature)}. High ${temperature(d.temperature_2m_max?.[0])}, low ${temperature(d.temperature_2m_min?.[0])}.`),
    el('p', `It is ${c.is_day ? 'daytime' : 'night-time'} there. Data updated at ${clock(c.time)}.`)
  );
}

function displayWeatherDetails() {
  const { current: c, daily: d } = state.data;
  const rows = [
    ['💧 Humidity', format(c.relative_humidity_2m, '%')],
    ['💨 Wind speed', format(c.wind_speed_10m, ' km/h')],
    ['🧭 Wind from', compass(c.wind_direction_10m)],
    ['☔ Precipitation', Number.isFinite(c.precipitation) ? `${c.precipitation} mm` : '—'],
    ['👁️ Visibility', format(c.visibility / 1000 || (c.visibility === 0 ? 0 : NaN), ' km')],
    ['🔆 UV index (today’s max)', format(d.uv_index_max?.[0])],
    ['🌅 Sunrise', clock(d.sunrise?.[0])],
    ['🌇 Sunset', clock(d.sunset?.[0])]
  ];
  $('details').replaceChildren(...rows.map(([label, value]) => {
    const card = el('div');
    card.append(el('span', label), el('strong', value));
    return card;
  }));
}

function displayHourlyForecast() {
  const { hourly: h, current } = state.data;
  // Start at the hour containing the city's current time
  const start = Math.max(0, h.time.findIndex((t) => t.slice(0, 13) === current.time.slice(0, 13)));
  $('hourly').replaceChildren(...h.time.slice(start, start + 24).map((time, offset) => {
    const i = start + offset;
    const item = el('li', '', offset ? '' : 'now');
    const icon = el('span', getWeatherIcon(h.weather_code?.[i], h.is_day?.[i]), 'icon');
    icon.setAttribute('role', 'img');
    icon.setAttribute('aria-label', getWeatherDescription(h.weather_code?.[i]));
    item.append(
      el('span', offset ? clock(time) : 'Now'), icon,
      el('strong', temperature(h.temperature_2m?.[i])),
      el('small', `☔ ${format(h.precipitation_probability?.[i], '%')}`)
    );
    return item;
  }));
}

function displayWeeklyForecast() {
  const d = state.data.daily;
  $('daily').replaceChildren(...d.time.map((date, i) => {
    const item = el('li');
    const day = el('strong', i ? dateLabel(date, { weekday: 'short' }) : 'Today');
    day.append(el('small', dateLabel(date, { month: 'short', day: 'numeric' })));
    const summary = el('span', getWeatherDescription(d.weather_code?.[i]));
    summary.append(el('small', `☔ ${format(d.precipitation_probability_max?.[i], '%')}`));
    item.append(
      day, el('span', getWeatherIcon(d.weather_code?.[i]), 'icon'), summary,
      el('span', `${temperature(d.temperature_2m_max?.[i])} / ${temperature(d.temperature_2m_min?.[i])}`)
    );
    return item;
  }));
}

// --- Location (Open-Meteo has no reverse geocoding, so coordinates are shown) ---
function getCurrentLocation() {
  clearError();
  if (!navigator.geolocation) return showError('Location is not supported by this browser.');
  $('locate').disabled = true;
  showLoading('Waiting for your location…');
  const messages = {
    1: 'Location permission was denied. Search for a city instead.',
    2: 'Your location is unavailable right now.',
    3: 'Finding your location timed out. Try again.'
  };
  navigator.geolocation.getCurrentPosition(
    ({ coords: { latitude, longitude } }) => loadWeather({
      name: `My location (${latitude.toFixed(2)}, ${longitude.toFixed(2)})`, latitude, longitude
    }),
    (error) => {
      $('locate').disabled = false;
      hideLoading();
      showError(messages[error.code] ?? 'Could not get your location.');
    },
    { timeout: 10000 }
  );
}

// --- Recent cities ---
function saveRecentCity(city) {
  const same = (other) => other.latitude === city.latitude && other.longitude === city.longitude;
  state.recent = [city, ...state.recent.filter((other) => !same(other))].slice(0, 5);
  store.set('recent', state.recent);
  loadRecentCities();
}
function loadRecentCities() {
  $('recent').hidden = !state.recent.length;
  $('recent-list').replaceChildren(...state.recent.map((city) =>
    button(`${city.name}${city.country ? `, ${city.country}` : ''}`, () => loadWeather(city, true))));
}
function clearRecentCities() {
  state.recent = [];
  store.set('recent', []);
  loadRecentCities();
}

// --- Preferences ---
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  $('theme').textContent = theme === 'dark' ? '☀️ Light theme' : '🌙 Dark theme';
}
function toggleTheme() {
  const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  applyTheme(theme);
  store.set('theme', theme);
}
function updateTemperatureUnit(unit) {
  state.unit = unit;
  store.set('unit', unit);
  $('unit').textContent = `Show °${unit === 'C' ? 'F' : 'C'}`;
  render(); // converts stored Celsius values, no new request
}

function initializeApp() {
  applyTheme(store.get('theme', 'dark'));
  updateTemperatureUnit(state.unit === 'F' ? 'F' : 'C');
  loadRecentCities();
  $('search-form').addEventListener('submit', searchCity);
  $('locate').addEventListener('click', getCurrentLocation);
  $('theme').addEventListener('click', toggleTheme);
  $('unit').addEventListener('click', () => updateTemperatureUnit(state.unit === 'C' ? 'F' : 'C'));
  $('refresh').addEventListener('click', () => loadWeather(state.city));
  $('clear').addEventListener('click', clearRecentCities);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') $('suggestions').hidden = true; });
  setInterval(() => { if (state.data) $('time').textContent = `Local time: ${localTime()}`; }, 30000);
}
initializeApp();
