# Small Hydro, Big Impact

A one-page website for our ENG 202C proposal to the U.S. Department of Energy: **using small hydroelectric generators to replace the burning of fossil fuels.**

It's plain HTML, CSS and JavaScript. There's no build step and nothing to install.

## Files

```
index.html        the whole page
css/styles.css    styles
js/main.js        menu, scroll effects, interactive charts and the cost slider
images/           photos (WebP), the DOE seal (SVG) and the favicon
netlify.toml      Netlify settings (publish the repository root)
```

## Preview locally

Open `index.html` in a browser.

## Publish (GitHub → Netlify)

1. Create a new repository on GitHub and upload these files (keep the folder structure).
2. In Netlify, choose **Add new site → Import an existing project → GitHub** and pick the repository.
3. Leave **Build command** empty and set **Publish directory** to `.` (`netlify.toml` already does this).
4. Click **Deploy**. Every push to GitHub redeploys the site automatically.

## Credits

Photo and data credits, with licenses, are in the page footer under **Sources & image credits**. Most photos come from Wikimedia Commons and are public domain or CC0; a few use CC BY / CC BY-SA and are credited there.

This is a student project. It is not affiliated with or endorsed by the U.S. Department of Energy.
