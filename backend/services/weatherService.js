const WeatherRecord = require("../../schemas/WeatherRecord");
const { assessWeatherRisk } = require("./aiClient");

const WEATHER_CODE_LABELS = {
  0: "Clear Sky",
  1: "Mainly Clear",
  2: "Partly Cloudy",
  3: "Overcast",
  45: "Foggy",
  48: "Depositing Rime Fog",
  51: "Light Drizzle",
  53: "Moderate Drizzle",
  61: "Light Rain",
  63: "Moderate Rain",
  65: "Heavy Rain",
  80: "Rain Showers",
  95: "Thunderstorm",
};

function labelWeatherCode(code) {
  return WEATHER_CODE_LABELS[code] || "Variable Clouds";
}

function buildFallbackWeather(latitude, longitude) {
  const today = new Date();
  const historical7d = [];
  const forecast7d = [];

  for (let i = -7; i < 0; i++) {
    const d = new Date(today);
    d.setDate(today.getDate() + i);
    historical7d.push({
      date: d.toISOString().slice(0, 10),
      tempMax: 30 + (i % 3),
      tempMin: 21 + (i % 2),
      humidityMean: 74 + ((i + 7) % 10),
      precipitationMm: i === -2 ? 12.4 : 1.5,
      windMaxKmh: 14,
      weatherCode: i === -2 ? 61 : 2,
    });
  }

  for (let i = 0; i < 7; i++) {
    const d = new Date(today);
    d.setDate(today.getDate() + i);
    forecast7d.push({
      date: d.toISOString().slice(0, 10),
      tempMax: 31 - (i % 3),
      tempMin: 22,
      humidityMean: 76 + (i % 8),
      precipitationMm: i === 2 ? 14.2 : 2.1,
      windMaxKmh: 16,
      weatherCode: i === 2 ? 63 : 3,
    });
  }

  return {
    latitude,
    longitude,
    current: {
      temperatureC: 27.4,
      humidityPct: 78,
      precipitationMm: 2.1,
      windSpeedKmh: 12.5,
      weatherCode: 3,
      conditionLabel: "Overcast (Cached Estimate)",
    },
    historical7d,
    forecast7d,
    source: "fallback",
  };
}

async function fetchOpenMeteo(latitude, longitude) {
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.searchParams.set("latitude", String(latitude));
  url.searchParams.set("longitude", String(longitude));
  url.searchParams.set(
    "current",
    "temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,weather_code"
  );
  url.searchParams.set(
    "daily",
    "weather_code,temperature_2m_max,temperature_2m_min,relative_humidity_2m_mean,precipitation_sum,wind_speed_10m_max"
  );
  url.searchParams.set("past_days", "7");
  url.searchParams.set("forecast_days", "7");
  url.searchParams.set("timezone", "auto");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5500);
  try {
    const res = await fetch(url.toString(), { signal: controller.signal });
    if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`);
    const data = await res.json();

    const dates = data.daily?.time || [];
    const todayStr = new Date().toISOString().slice(0, 10);
    const historical7d = [];
    const forecast7d = [];

    for (let i = 0; i < dates.length; i++) {
      const entry = {
        date: dates[i],
        tempMax: data.daily.temperature_2m_max?.[i] ?? 30,
        tempMin: data.daily.temperature_2m_min?.[i] ?? 20,
        humidityMean: data.daily.relative_humidity_2m_mean?.[i] ?? 65,
        precipitationMm: data.daily.precipitation_sum?.[i] ?? 0,
        windMaxKmh: data.daily.wind_speed_10m_max?.[i] ?? 10,
        weatherCode: data.daily.weather_code?.[i] ?? 2,
      };
      if (dates[i] < todayStr) historical7d.push(entry);
      else forecast7d.push(entry);
    }

    const cur = data.current || {};
    return {
      latitude,
      longitude,
      current: {
        temperatureC: cur.temperature_2m ?? 26.5,
        humidityPct: cur.relative_humidity_2m ?? 70,
        precipitationMm: cur.precipitation ?? 0,
        windSpeedKmh: cur.wind_speed_10m ?? 10,
        weatherCode: cur.weather_code ?? 2,
        conditionLabel: labelWeatherCode(cur.weather_code ?? 2),
      },
      historical7d: historical7d.slice(-7),
      forecast7d: forecast7d.slice(0, 7),
      source: "open-meteo",
    };
  } finally {
    clearTimeout(timer);
  }
}

async function getFieldWeather(field, { cropName = "Tomato", growthStage = "Vegetative", forceRefresh = false } = {}) {
  const existing = await WeatherRecord.findOne({ field: field._id }).sort({ fetchedAt: -1 });
  const threeHoursAgo = Date.now() - 3 * 60 * 60 * 1000;

  if (!forceRefresh && existing && existing.fetchedAt && existing.fetchedAt.getTime() > threeHoursAgo) {
    return existing;
  }

  let fetched;
  try {
    fetched = await fetchOpenMeteo(field.latitude, field.longitude);
  } catch (err) {
    console.warn(`[WeatherService] Open-Meteo unreachable (${err.message}); using resilient fallback.`);
    if (existing) return existing;
    fetched = buildFallbackWeather(field.latitude, field.longitude);
  }

  const risk = await assessWeatherRisk({
    cropName,
    growthStage,
    temperatureC: fetched.current.temperatureC,
    humidityPct: fetched.current.humidityPct,
    rainfallMm: fetched.current.precipitationMm,
    historical7d: fetched.historical7d,
    forecast7d: fetched.forecast7d,
  });

  const record = await WeatherRecord.create({
    field: field._id,
    latitude: field.latitude,
    longitude: field.longitude,
    current: fetched.current,
    historical7d: fetched.historical7d,
    forecast7d: fetched.forecast7d,
    diseaseRiskIndex: risk.riskScore,
    riskLevel: risk.riskLevel,
    riskDrivers: risk.drivers,
    source: fetched.source,
    fetchedAt: new Date(),
  });

  return record;
}

module.exports = {
  getFieldWeather,
  labelWeatherCode,
};
