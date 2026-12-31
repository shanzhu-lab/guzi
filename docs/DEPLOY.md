# How Guzi is deployed

Guzi is served at <https://shanzhu.de/guzi>, from GitHub Pages.
Every push to `main` runs [`deploy.yml`](../.github/workflows/deploy.yml),
which runs the checks, builds the site in the dev shell and publishes `build/`.
The page takes its domain from the organization's page, `shanzhu-lab.github.io`.

`npm run build` writes a static site to `build/`: `index.html`, and a `404.html` that starts the same app.
GitHub Pages, Netlify and Cloudflare Pages serve it for deep links such as `/zeichen/503`.

Below a sub-path, the build needs to know it:

```sh
BASE_PATH=/guzi npm run build
```
