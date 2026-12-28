# weather-app (SkyCast)
A responsive weather dashboard built with HTML5, CSS3 and vanilla JavaScript. No build step or API key.

## Features
City search with up to 5 matches · current conditions · 24-hour and 7-day forecasts · sunrise, sunset, UV, visibility · °C/°F · current location · 5 recent cities · light/dark themes · loading, error and empty states · manual refresh.

## APIs
- [Geocoding](https://open-meteo.com/en/docs/geocoding-api): city name to coordinates.
- [Forecast](https://open-meteo.com/en/docs): current, hourly and daily weather, in the city’s timezone.

Open-Meteo’s free API is for non-commercial use; data is CC BY 4.0.

## Design decisions
- Temperatures are stored in Celsius and converted on screen, so switching units needs no request.
- API text is inserted with `textContent`, never as HTML.
- Open-Meteo has no reverse geocoding, so “My location” shows coordinates.

## Run
Open `index.html`, or use an editor’s live server (recommended for location access).

## Screenshots
Add `assets/desktop.png` and `assets/mobile.png`, then link them here.

## Deploy to GitHub Pages
1. Create a repository named `weather-app` and upload these files to its root.
2. Go to Settings → Pages → Deploy from a branch → `main` / `(root)`.
3. Live demo: `https://<your-username>.github.io/weather-app/`

## Manual test checklist
- [ ] Chennai, Coimbatore, London, Tokyo, New York
- [ ] Invalid and empty searches; choosing among several matches
- [ ] °C/°F, hourly, 7-day, refresh
- [ ] Theme and unit kept after reload; recent cities
- [ ] Location denied; offline (DevTools → Network → Offline)
- [ ] Phone-width layout

