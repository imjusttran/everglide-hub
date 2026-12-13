# Everglide Hub (unofficial)

A web configurator for Everglide keyboards with a Wootility-style interface. It talks to the keyboard directly from the browser through WebHID, so there is nothing to install and no server involved.

- **Keymap**: remap any key on 4 layers (letters, media, mouse, FN and profile keys, or a raw hex code). Reset a key to its default.
- **Actuation**: per-key actuation and release point, Rapid Trigger (and Continuous Rapid Trigger on protocol 1.3.0.0+), start point, sensitivities, top and bottom deadzones.
- **Lighting**: on/off, effect, brightness, speed, direction, 8-colour palette.
- **Device**: profiles (4 slots, rename, switch), polling rate, Windows/macOS mode, firmware info, profile export/import as JSON.
- **Demo mode** with a virtual keyboard: open `index.html?demo=1` or press "Try demo mode".
- English and Vietnamese UI.

## Requirements

Chrome, Edge or Opera on desktop, served over HTTPS (GitHub Pages works) or `http://localhost`. Firefox and Safari do not support WebHID.

## Run locally

```
python -m http.server 8000
```

then open http://localhost:8000. There is no build step.

## Publish on GitHub

```
git init
git add .
git commit -m "Everglide Hub"
git branch -M main
git remote add origin https://github.com/<you>/<repo>.git
git push -u origin main
```

Then in the repository go to **Settings → Pages → Source: GitHub Actions**. The included workflow deploys the site on every push to `main`.

## Notes and risks

- The protocol (64-byte vendor reports on usage page 0xFFB0 / 0xFF80) was inferred from the public web driver, not from vendor documentation. It was tested only against the built-in virtual keyboard, **not against real hardware**. Export a profile before changing anything, and expect rough edges.
- Writes apply to the keyboard immediately. Factory reset and calibration are intentionally not exposed.
- Close any other tab or app using the official driver before connecting.
- Not affiliated with Everglide or Sparklink PlayJoy. Names belong to their owners.
