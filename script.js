const searchForm = document.getElementById("search-form");
const cityInput = document.getElementById("city-input");
const searchButton = document.getElementById("search-button");
const statusMessage = document.getElementById("status-message");
const citySelection = document.getElementById("city-selection");
const cityResults = document.getElementById("city-results");

const GEOCODING_URL = "https://geocoding-api.open-meteo.com/v1/search";
let selectedCity = null;

// Display a message inside the page instead of using an alert.
function showMessage(message, type = "info") {
    statusMessage.textContent = message;
    statusMessage.dataset.type = type;
}

// Prevent repeated searches while the API request is running.
function setLoading(loading) {
    searchButton.disabled = loading;
    searchButton.textContent = loading ? "در حال جستجو..." : "جستجو";
}

// Request up to five matching cities from the geocoding API.
async function searchCities(name) {
    const params = new URLSearchParams({ name, count: "5", language: "fa" });
    const response = await fetch(`${GEOCODING_URL}?${params}`);

    if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
    }

    const data = await response.json();
    return Array.isArray(data.results) ? data.results : [];
}

// Build a readable city label, including missing location information.
function cityLabel(city) {
    return [city.name, city.admin1 || "استان نامشخص", city.country || "کشور نامشخص"].join("، ");
}

// Remember the chosen city's coordinates.
function selectCity(city) {
    selectedCity = city;
    cityInput.value = city.name;
    citySelection.hidden = true;
    cityResults.replaceChildren();

    showMessage(`شهر انتخاب شد: ${cityLabel(city)}`, "success");
}

// Create a selectable button for every matching city.
function showCityResults(cities) {
    cityResults.replaceChildren();

    for (const city of cities) {
        const item = document.createElement("li");
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = cityLabel(city);
        button.addEventListener("click", () => selectCity(city));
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
    selectedCity = null;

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
            selectCity(cities[0]);
        } else {
            showCityResults(cities);
        }
    } catch (error) {
        showMessage("ارتباط با سرویس جستجو برقرار نشد. دوباره تلاش کنید.", "error");
    } finally {
        setLoading(false);
    }
}

searchForm.addEventListener("submit", handleSearch);
