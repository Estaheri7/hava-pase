const searchForm = document.getElementById("search-form");
const cityInput = document.getElementById("city-input");
const searchButton = document.getElementById("search-button");
const statusMessage = document.getElementById("status-message");
const citySelection = document.getElementById("city-selection");
const cityResults = document.getElementById("city-results");
const currentCard = document.getElementById("current-weather");
const forecastList = document.getElementById("forecast-list");
const forecastTemplate = document.getElementById("forecast-template");
const cacheStatus = document.getElementById("cache-status");
const cacheMessage = document.getElementById("cache-message");
const unitSwitch = document.getElementById("unit-switch");
const recentSection = document.getElementById("recent-cities");
const recentList = document.getElementById("recent-list");

const GEOCODING_URL = "https://geocoding-api.open-meteo.com/v1/search";
const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";
const FORECAST_DAYS = 7;
const CACHE_TTL = 30 * 60 * 1000;
const CACHE_PREFIX = "hava-pase:weather:";
const UNIT_KEY = "hava-pase:unit";
const RECENT_KEY = "hava-pase:recent";
const RECENT_LIMIT = 5;

// Keep the last successfully displayed city and its complete weather response.
let selectedCity = null;
let weatherData = null;

// Keep the display preference separate from the Celsius API response.
let temperatureUnit = readTemperatureUnit();
let recentCities = readRecentCities();

// Store all WMO code groups in one place for current and daily weather.
const WEATHER_CONDITIONS = [
    { codes: [0], label: "صاف", icon: "☀️" },
    { codes: [1, 2], label: "کمی ابری", icon: "🌤️" },
    { codes: [3], label: "ابری", icon: "☁️" },
    { codes: [45, 48], label: "مه", icon: "🌫️" },
    { codes: [51, 53, 55, 56, 57], label: "نم‌نم باران", icon: "🌦️" },
    { codes: [61, 63, 65, 66, 67], label: "باران", icon: "🌧️" },
    { codes: [71, 73, 75, 77], label: "برف", icon: "❄️" },
    { codes: [80, 81, 82], label: "رگبار باران", icon: "🌧️" },
    { codes: [85, 86], label: "رگبار برف", icon: "🌨️" },
    { codes: [95, 96, 99], label: "رعد و برق", icon: "⛈️" }
];

// Display a message inside the page instead of using an alert.
function showMessage(message, type = "info") {
    statusMessage.textContent = message;
    statusMessage.dataset.type = type;
    // The badge provides visible confirmation while the live region announces the result.
    statusMessage.classList.toggle("visually-hidden", type === "success");
}

// Prevent repeated searches during either API request.
function setLoading(loading, label = "در حال جستجو...") {
    searchButton.disabled = loading;
    searchButton.textContent = loading ? label : "جستجو";
    for (const button of recentList.querySelectorAll("button")) {
        button.disabled = loading;
    }
}

// Request up to five matching cities from the geocoding API.
async function searchCities(name) {
    const params = new URLSearchParams({ name, count: "5", language: "fa" });
    const response = await fetch(`${GEOCODING_URL}?${params}`);

    if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
    }

    const data = await response.json();
    if (!Array.isArray(data.results)) return [];

    // Remove repeated records with the same label and coordinates.
    const citiesByLocation = new Map();
    for (const city of data.results) {
        if (!isValidCity(city)) continue;

        const location = JSON.stringify([cityLabel(city), city.latitude, city.longitude]);
        if (!citiesByLocation.has(location)) {
            citiesByLocation.set(location, city);
        }
    }
    return [...citiesByLocation.values()];
}

// Request current conditions and seven daily forecasts for a city.
async function fetchWeather(city) {
    if (!Number.isFinite(city.latitude) || !Number.isFinite(city.longitude)) {
        throw new Error("Invalid city coordinates");
    }

    const params = new URLSearchParams({
        latitude: city.latitude,
        longitude: city.longitude,
        current: "temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code,is_day",
        daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
        timezone: "auto",
        forecast_days: String(FORECAST_DAYS),
        temperature_unit: "celsius",
        wind_speed_unit: "kmh"
    });

    const response = await fetch(`${FORECAST_URL}?${params}`);
    if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
    }

    const data = await response.json();
    if (!isValidWeather(data)) {
        throw new Error("Invalid weather response");
    }

    return data;
}

// Validate both live and cached weather using the same rules.
function isValidWeather(data) {
    if (!data || !data.current) return false;

    const current = data.current;
    return [
        current.temperature_2m,
        current.apparent_temperature,
        current.relative_humidity_2m,
        current.wind_speed_10m,
        current.weather_code
    ].every(Number.isFinite) && [0, 1].includes(current.is_day)
        && isValidForecast(data.daily);
}

// Verify that the forecast contains seven complete, matching daily arrays.
function isValidForecast(daily) {
    if (!daily) return false;

    const fields = [
        daily.time,
        daily.weather_code,
        daily.temperature_2m_max,
        daily.temperature_2m_min,
        daily.precipitation_probability_max
    ];

    if (!fields.every(field => Array.isArray(field) && field.length === FORECAST_DAYS)) {
        return false;
    }

    // Confirm each date is a real YYYY-MM-DD calendar date.
    for (const date of daily.time) {
        if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
        const parsed = new Date(`${date}T00:00:00Z`);
        if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) return false;
    }

    // Unknown numeric weather codes are valid; missing measurements are not.
    return fields.slice(1).every(field => field.every(Number.isFinite));
}

// Identify a location by its coordinates, regardless of the search language.
function cacheKey(city) {
    if (!Number.isFinite(city.latitude) || !Number.isFinite(city.longitude)) {
        throw new Error("Invalid city coordinates");
    }
    return `${CACHE_PREFIX}${city.latitude},${city.longitude}`;
}

// Check whether a city has the information needed for a direct weather request.
function isValidCity(city) {
    return city && typeof city.name === "string" && city.name.trim() !== ""
        && Number.isFinite(city.latitude) && Math.abs(city.latitude) <= 90
        && Number.isFinite(city.longitude) && Math.abs(city.longitude) <= 180;
}

// Restore up to five distinct locations in most-recent-first order.
function readRecentCities() {
    try {
        const saved = JSON.parse(localStorage.getItem(RECENT_KEY));
        if (!Array.isArray(saved)) return [];

        const cities = [];
        for (const city of saved) {
            if (!isValidCity(city)) continue;
            if (cities.some(item => cacheKey(item) === cacheKey(city))) continue;
            cities.push(city);
            if (cities.length === RECENT_LIMIT) break;
        }
        return cities;
    } catch (error) {
        return [];
    }
}

// Move a successfully viewed city to the front, then save at most five cities.
function rememberCity(city) {
    recentCities = [city, ...recentCities.filter(item => cacheKey(item) !== cacheKey(city))]
        .slice(0, RECENT_LIMIT);

    try {
        localStorage.setItem(RECENT_KEY, JSON.stringify(recentCities));
    } catch (error) {
        // Keep the history available in memory when storage is unavailable.
    }

    renderRecentCities();
}

// Display recent-city buttons that load weather directly without geocoding.
function renderRecentCities() {
    recentList.replaceChildren();
    recentSection.hidden = recentCities.length === 0;

    for (const city of recentCities) {
        const button = document.createElement("button");
        button.type = "button";
        const sameName = recentCities.some(item => item !== city && item.name === city.name);
        const label = cityChoiceLabel(city, recentCities);
        button.textContent = sameName ? label : city.name;
        button.title = label;
        button.setAttribute("aria-label", `نمایش هوای ${label}`);
        button.setAttribute("aria-pressed", String(
            selectedCity !== null && cacheKey(selectedCity) === cacheKey(city)
        ));
        button.disabled = searchButton.disabled;
        button.addEventListener("click", () => {
            // Reuse the saved coordinates instead of searching for the name again.
            if (!searchButton.disabled) selectCity(city);
        });
        recentList.appendChild(button);
    }
}

// Read and validate saved weather, including expired entries for fallback.
function readWeatherCache(city) {
    const key = cacheKey(city);
    try {
        const entry = JSON.parse(localStorage.getItem(key));
        if (!entry || !Number.isFinite(entry.savedAt) || entry.savedAt < 0
            || entry.savedAt > Date.now() || !isValidWeather(entry.data)) {
            return null;
        }
        return entry;
    } catch (error) {
        // Missing storage or corrupted JSON should not stop live requests.
        return null;
    }
}

// Save the complete API response with its original retrieval timestamp.
function writeWeatherCache(city, entry) {
    try {
        localStorage.setItem(cacheKey(city), JSON.stringify(entry));
    } catch (error) {
        // Continue displaying live weather if browser storage is unavailable.
    }
}

// Remember the provenance and original timestamp of the displayed response.
function showWeatherSource(source, savedAt) {
    cacheStatus.dataset.source = source;
    cacheStatus.dataset.savedAt = String(savedAt);
    cacheStatus.hidden = false;

    // Keep an old-data label visible beside the readings, even after another search.
    currentCard.dataset.source = source;
    document.getElementById("weather-label").textContent = source === "stale"
        ? "وضعیت هوا — داده قدیمی" : "وضعیت فعلی هوا";
    document.getElementById("forecast-heading").textContent = source === "stale"
        ? "پیش‌بینی هفت روز — داده قدیمی" : "پیش‌بینی هفت روز آینده";

    updateWeatherAge();
}

// Refresh the displayed age without sending another API request.
function updateWeatherAge() {
    if (cacheStatus.hidden) return;

    const savedAt = Number(cacheStatus.dataset.savedAt);
    const minutes = Math.max(0, Math.floor((Date.now() - savedAt) / 60000));
    const age = minutes.toLocaleString("fa-IR");
    const source = cacheStatus.dataset.source;
    const labels = {
        live: "از سرویس اصلی",
        cache: "از حافظه موقت",
        stale: "داده قدیمی — از حافظه موقت"
    };
    cacheMessage.textContent = `${labels[source]} — دریافت شده ${age} دقیقه پیش`;
}

// Find a condition by WMO code and use a moon for clear nights.
function weatherInfo(code, isDay = 1) {
    const condition = WEATHER_CONDITIONS.find(item => item.codes.includes(code));

    if (!condition) {
        return { label: "نامشخص", icon: "❔" };
    }

    if (code === 0 && isDay === 0) {
        return { label: condition.label, icon: "🌙" };
    }

    // Avoid displaying a sun icon for partly cloudy nights.
    if ([1, 2].includes(code) && isDay === 0) {
        return { label: condition.label, icon: "☁️" };
    }

    return condition;
}

// Restore the saved display unit, falling back to Celsius if unavailable.
function readTemperatureUnit() {
    try {
        return localStorage.getItem(UNIT_KEY) === "F" ? "F" : "C";
    } catch (error) {
        return "C";
    }
}

// Mark exactly one unit button as selected for styling and accessibility.
function updateUnitButtons() {
    for (const button of unitSwitch.querySelectorAll("button")) {
        button.setAttribute("aria-pressed", String(button.dataset.unit === temperatureUnit));
    }
}

// Save a new display unit and render the original weather without fetching it again.
function setTemperatureUnit(unit) {
    if (!["C", "F"].includes(unit) || unit === temperatureUnit) return;

    temperatureUnit = unit;
    try {
        localStorage.setItem(UNIT_KEY, unit);
    } catch (error) {
        // The switch still works for this page if storage is unavailable.
    }

    updateUnitButtons();
    if (selectedCity && weatherData) {
        renderCurrentWeather(selectedCity, weatherData.current);
        renderForecast(weatherData.daily);
    }
}

// Convert the original Celsius value only when formatting it for display.
function formatTemperature(value) {
    const displayedValue = temperatureUnit === "F" ? value * 9 / 5 + 32 : value;
    return `${displayedValue.toFixed(1)}°${temperatureUnit}`;
}

// List the city, province and country for each location.
function cityLabel(city) {
    return [
        city.name,
        city.admin1 || "استان نامشخص",
        city.country || "کشور نامشخص"
    ].join("، ");
}

// Add coordinates in Persian digits when two locations have the same label.
function cityChoiceLabel(city, cities) {
    const label = cityLabel(city);
    if (!cities.some(item => item !== city && cityLabel(item) === label)) return label;

    const options = { useGrouping: false, maximumFractionDigits: 20 };
    const latitude = city.latitude.toLocaleString("fa-IR", options);
    const longitude = city.longitude.toLocaleString("fa-IR", options);
    return `${label} — عرض ${latitude}، طول ${longitude}`;
}

// Update the radar using the selected city and its current measurements.
function renderCurrentWeather(city, current) {
    const condition = weatherInfo(current.weather_code, current.is_day);

    document.getElementById("city-name").textContent = `${city.name}، ${city.country || "کشور نامشخص"}`;
    document.getElementById("current-temperature").textContent = formatTemperature(current.temperature_2m);
    document.getElementById("feels-like").textContent = formatTemperature(current.apparent_temperature);
    document.getElementById("humidity").textContent = `${current.relative_humidity_2m}%`;
    document.getElementById("wind-speed").textContent = `${current.wind_speed_10m.toFixed(1)} km/h`;
    document.getElementById("weather-symbol").textContent = condition.icon;
    document.getElementById("weather-condition").textContent = condition.label;

    // Switch the theme with CSS classes rather than setting colors in JavaScript.
    currentCard.classList.toggle("is-day", current.is_day === 1);
    currentCard.classList.toggle("is-night", current.is_day === 0);
}

// Get a Persian weekday without shifting the city's date to the browser timezone.
function weekdayName(date) {
    return new Date(`${date}T00:00:00Z`).toLocaleDateString("fa-IR", {
        weekday: "long",
        timeZone: "UTC"
    });
}

// Create seven cards from the HTML template, with placeholders before a search.
function renderForecast(daily = null) {
    forecastList.replaceChildren();

    for (let i = 0; i < FORECAST_DAYS; i++) {
        const card = forecastTemplate.content.firstElementChild.cloneNode(true);
        card.classList.toggle("today", i === 0);
        card.querySelector("h3").textContent = i === 0 ? "امروز" : daily ? weekdayName(daily.time[i]) : "—";

        if (daily) {
            const condition = weatherInfo(daily.weather_code[i]);
            const icon = card.querySelector(".forecast-icon");
            icon.textContent = condition.icon;
            icon.setAttribute("aria-label", condition.label);
            icon.title = condition.label;

            card.querySelector(".high bdi").textContent = formatTemperature(daily.temperature_2m_max[i]);
            card.querySelector(".low bdi").textContent = formatTemperature(daily.temperature_2m_min[i]);
            card.querySelector(".precipitation bdi").textContent = `${daily.precipitation_probability_max[i]}%`;
        }

        forecastList.appendChild(card);
    }
}

// Load and display real weather when a city is chosen.
async function selectCity(city) {
    cityInput.value = city.name;
    citySelection.hidden = true;
    cityResults.replaceChildren();

    setLoading(true, "در حال دریافت هوا...");
    showMessage(`در حال دریافت وضعیت هوای ${city.name}...`);

    try {
        let entry = readWeatherCache(city);
        let source = "cache";
        const cacheHit = entry !== null && Date.now() - entry.savedAt < CACHE_TTL;

        if (!cacheHit) {
            try {
                const data = await fetchWeather(city);
                entry = { savedAt: Date.now(), data };
                writeWeatherCache(city, entry);
                source = "live";
            } catch (error) {
                // Reuse only a validated entry for this exact location.
                if (!entry) throw error;
                source = "stale";
            }
        }

        renderCurrentWeather(city, entry.data.current);
        renderForecast(entry.data.daily);
        selectedCity = city;
        weatherData = entry.data;
        showWeatherSource(source, entry.savedAt);
        rememberCity(city);

        if (source === "stale") {
            showMessage(`دریافت هوای جدید ${city.name} ناموفق بود؛ داده قدیمی همین شهر نمایش داده شد. پیش‌بینی مربوط به زمان دریافت داده است.`, "warning");
        } else {
            showMessage(source === "cache"
                ? `وضعیت هوای ${city.name} از حافظه موقت نمایش داده شد.`
                : `وضعیت هوای ${city.name} دریافت شد.`, "success");
        }
    } catch (error) {
        // Keep previous readings visible, but identify them as the previous result.
        const previous = selectedCity
            ? ` اطلاعات نمایش داده شده مربوط به آخرین نتیجه (${cityLabel(selectedCity)}) است.`
            : "";
        showMessage(`دریافت وضعیت هوای ${city.name} ناموفق بود. دوباره تلاش کنید.${previous}`, "error");
    } finally {
        setLoading(false);
    }
}

// Create a selectable button for every matching city.
function showCityResults(cities) {
    cityResults.replaceChildren();

    for (const city of cities) {
        const item = document.createElement("li");
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = cityChoiceLabel(city, cities);
        button.addEventListener("click", () => {
            // Ignore additional clicks while weather is being requested.
            if (!searchButton.disabled) selectCity(city);
        });
        item.appendChild(button);
        cityResults.appendChild(item);
    }

    citySelection.hidden = false;
    showMessage("چند شهر پیدا شد؛ شهر مورد نظر را انتخاب کنید.");
}

// Validate the form, search for cities, and handle each possible result.
async function handleSearch(event) {
    event.preventDefault();
    if (searchButton.disabled) return;

    const name = cityInput.value.trim();
    citySelection.hidden = true;
    cityResults.replaceChildren();

    if (!name) {
        showMessage("لطفاً نام شهر را وارد کنید.", "error");
        cityInput.focus();
        return;
    }

    setLoading(true);
    showMessage("در حال جستجوی شهر...");

    try {
        const cities = await searchCities(name);

        if (cities.length === 0) {
            showMessage("شهری با این نام پیدا نشد.", "error");
        } else if (cities.length === 1) {
            await selectCity(cities[0]);
        } else {
            showCityResults(cities);
        }
    } catch (error) {
        showMessage("ارتباط با سرویس جستجو برقرار نشد. دوباره تلاش کنید.", "error");
    } finally {
        setLoading(false);
    }
}

// Render empty forecast cards until the first successful weather request.
renderForecast();
searchForm.addEventListener("submit", handleSearch);

// Restore the switch appearance and listen for temperature unit changes.
updateUnitButtons();
for (const button of unitSwitch.querySelectorAll("button")) {
    // Use the unit stored on the clicked button.
    button.addEventListener("click", () => setTemperatureUnit(button.dataset.unit));
}

// Restore recent cities so the user can select one without searching again.
renderRecentCities();

// Update the age label once per minute, without refreshing the weather.
setInterval(updateWeatherAge, 60000);
