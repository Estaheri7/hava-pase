const searchForm = document.getElementById("search-form");
const cityInput = document.getElementById("city-input");
const statusMessage = document.getElementById("status-message");

// Prevent page reload and prepare the form for API integration.
function handleSearch(event) {
    event.preventDefault();

    const city = cityInput.value.trim();

    if (!city) {
        statusMessage.textContent = "لطفاً نام شهر را وارد کنید.";
        return;
    }

    statusMessage.textContent = "جستجوی شهر هنوز فعال نشده است.";
}

searchForm.addEventListener("submit", handleSearch);
