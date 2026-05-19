/**
 * Weather Dashboard — async Fetch API + nested JSON rendering
 * APIs: Open-Meteo Geocoding + Forecast (free, no API key)
 */

const GEOCODING_URL = "https://geocoding-api.open-meteo.com/v1/search";
const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";

const searchForm = document.getElementById("search-form");
const cityInput = document.getElementById("city-input");
const searchBtn = document.getElementById("search-btn");
const btnText = searchBtn.querySelector(".btn-text");
const btnSpinner = searchBtn.querySelector(".btn-spinner");
const statusEl = document.getElementById("status");
const dashboard = document.getElementById("dashboard");
const locationName = document.getElementById("location-name");
const locationMeta = document.getElementById("location-meta");
const lastUpdated = document.getElementById("last-updated");
const metricsGrid = document.getElementById("metrics-grid");
const detailsList = document.getElementById("details-list");

const WEATHER_CODES = {
  0: "Clear sky",
  1: "Mainly clear",
  2: "Partly cloudy",
  3: "Overcast",
  45: "Fog",
  48: "Depositing rime fog",
  51: "Light drizzle",
  53: "Moderate drizzle",
  55: "Dense drizzle",
  61: "Slight rain",
  63: "Moderate rain",
  65: "Heavy rain",
  71: "Slight snow",
  73: "Moderate snow",
  75: "Heavy snow",
  80: "Rain showers",
  95: "Thunderstorm",
};

/**
 * Generic fetch wrapper with async/await and layered error handling.
 */
async function fetchJSON(url, options = {}) {
  let response;

  try {
    response = await fetch(url, {
      ...options,
      headers: { Accept: "application/json", ...options.headers },
    });
  } catch (error) {
    if (error.name === "TypeError") {
      throw new Error(
        "Network request failed. Check your internet connection and try again."
      );
    }
    throw new Error(`Unexpected error: ${error.message}`);
  }

  if (!response.ok) {
    throw new Error(
      `Server responded with ${response.status} ${response.statusText}. Please try again later.`
    );
  }

  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error("Invalid JSON received from the weather service.");
  }

  return data;
}

/**
 * Resolve city name → coordinates via geocoding REST API.
 */
async function geocodeCity(cityName) {
  const params = new URLSearchParams({
    name: cityName.trim(),
    count: "1",
    language: "en",
    format: "json",
  });

  const data = await fetchJSON(`${GEOCODING_URL}?${params}`);

  if (!data.results || data.results.length === 0) {
    throw new Error(
      `No location found for "${cityName}". Try a different spelling or add a country (e.g. "Paris, France").`
    );
  }

  return data.results[0];
}

/**
 * Fetch current weather for lat/lon from forecast REST API.
 */
async function fetchWeather(latitude, longitude) {
  const params = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
    current: [
      "temperature_2m",
      "relative_humidity_2m",
      "wind_speed_10m",
      "wind_direction_10m",
      "apparent_temperature",
      "weather_code",
      "surface_pressure",
      "precipitation",
    ].join(","),
    timezone: "auto",
  });

  return fetchJSON(`${FORECAST_URL}?${params}`);
}

/**
 * Parse nested JSON into a flat view model for the UI.
 */
function parseWeatherPayload(geocodeResult, forecastData) {
  const { current, current_units: units } = forecastData;

  if (!current) {
    throw new Error("Weather data is incomplete. The API returned no current conditions.");
  }

  const {
    name,
    country,
    admin1: region,
    latitude,
    longitude,
    timezone,
  } = geocodeResult;

  const locationParts = [name, region, country].filter(Boolean);
  const description =
    WEATHER_CODES[current.weather_code] ?? `Code ${current.weather_code}`;

  return {
    location: {
      displayName: locationParts[0],
      fullLabel: locationParts.join(", "),
      coordinates: { latitude, longitude },
      timezone,
    },
    updatedAt: current.time,
    metrics: [
      {
        id: "temperature",
        icon: "🌡️",
        label: "Temperature",
        value: current.temperature_2m,
        unit: units.temperature_2m,
      },
      {
        id: "humidity",
        icon: "💧",
        label: "Humidity",
        value: current.relative_humidity_2m,
        unit: units.relative_humidity_2m,
      },
      {
        id: "wind",
        icon: "💨",
        label: "Wind Speed",
        value: current.wind_speed_10m,
        unit: units.wind_speed_10m,
      },
    ],
    details: [
      { label: "Conditions", value: description },
      {
        label: "Feels like",
        value: `${current.apparent_temperature} ${units.apparent_temperature}`,
      },
      {
        label: "Wind direction",
        value: formatWindDirection(current.wind_direction_10m),
      },
      {
        label: "Pressure",
        value: `${current.surface_pressure} ${units.surface_pressure}`,
      },
      {
        label: "Precipitation",
        value: `${current.precipitation} ${units.precipitation}`,
      },
      {
        label: "Coordinates",
        value: `${latitude.toFixed(2)}°, ${longitude.toFixed(2)}°`,
      },
    ],
    raw: { geocode: geocodeResult, forecast: forecastData },
  };
}

function formatWindDirection(degrees) {
  const directions = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  const index = Math.round(degrees / 45) % 8;
  return `${degrees}° (${directions[index]})`;
}

function setStatus(message, type = "info") {
  statusEl.textContent = message;
  statusEl.className = `status status--${type}`;
}

function setLoading(isLoading) {
  searchBtn.disabled = isLoading;
  cityInput.disabled = isLoading;
  btnText.hidden = isLoading;
  btnSpinner.hidden = !isLoading;
}

function renderMetricCard({ icon, label, value, unit }) {
  const card = document.createElement("article");
  card.className = "metric-card";
  card.innerHTML = `
    <span class="metric-icon" aria-hidden="true">${icon}</span>
    <p class="metric-label">${label}</p>
    <p class="metric-value">
      ${value}<span class="metric-unit">${unit}</span>
    </p>
  `;
  return card;
}

function renderDetails(details) {
  detailsList.replaceChildren();
  for (const { label, value } of details) {
    const row = document.createElement("div");
    row.innerHTML = `<dt>${label}</dt><dd>${value}</dd>`;
    detailsList.appendChild(row);
  }
}

/**
 * Dynamically render parsed nested JSON into the dashboard DOM.
 */
function renderDashboard(viewModel) {
  const { location, updatedAt, metrics, details } = viewModel;

  locationName.textContent = location.displayName;
  locationMeta.textContent = location.fullLabel;

  const updatedDate = new Date(updatedAt);
  lastUpdated.textContent = `Last updated: ${updatedDate.toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  })} (${location.timezone})`;

  metricsGrid.replaceChildren();
  for (const metric of metrics) {
    metricsGrid.appendChild(renderMetricCard(metric));
  }

  renderDetails(details);
  dashboard.classList.remove("hidden");
}

/**
 * Main async flow: geocode → forecast → parse → render.
 */
async function loadWeatherForCity(cityName) {
  setLoading(true);
  setStatus(`Fetching weather for "${cityName}"…`, "info");
  dashboard.classList.add("hidden");

  try {
    const geocodeResult = await geocodeCity(cityName);
    const { latitude, longitude } = geocodeResult;

    const forecastData = await fetchWeather(latitude, longitude);
    const viewModel = parseWeatherPayload(geocodeResult, forecastData);

    renderDashboard(viewModel);
    setStatus(`Showing live data for ${viewModel.location.fullLabel}.`, "success");
  } catch (error) {
    setStatus(error.message, "error");
    dashboard.classList.add("hidden");
  } finally {
    setLoading(false);
  }
}

searchForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const city = cityInput.value.trim();
  if (city.length < 2) return;
  loadWeatherForCity(city);
});

setStatus("Enter a city name and press Search to load live weather.", "info");
