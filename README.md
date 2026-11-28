# GGA Surface Check

A browser calculator for the **work function minus electron affinity** descriptor discussed by Gerrits and colleagues:

**D = W(surface) − EA(molecule)**, in electronvolts.

Select a molecule and metal surface, inspect the source values, and compare the result with the paper's approximate 7 eV criterion. The app includes literature presets, custom inputs, sensitivity checks, an energy alignment diagram, pinned comparisons, CSV export, text copying, and printing.

The app is a complete static website. It uses plain HTML, CSS, and JavaScript: no installation, build command, server, API key, or paid service is required to run it. Calculations and custom entries stay in your browser. Source links open external reference websites.

## Open it on your Windows computer

1. Right-click the downloaded ZIP and choose **Extract All**.
2. Open the extracted `gga-surface-check` folder. If extraction created an additional outer folder, continue until you see `index.html` beside `styles.css` and `app.js`.
3. Double-click **index.html**. If Windows asks, choose Edge, Chrome, or Firefox.
4. Keep the neighboring files and folders together. You can use the calculator offline; opening an external reference still requires an internet connection.

Opening the HTML directly is sufficient. Node.js and Git are only needed for the optional developer workflows below.

## Use the calculator

Choose a molecular preset and a surface preset. Check the displayed method and source before interpreting the result. The presets contain eight molecules and selected clean single-crystal metal surfaces; this is a curated dataset, not a complete chemistry database.

For a species or surface that is missing, use the custom option and enter a referenced value. Optional source/method fields preserve the citation in your exported result. Editing a preset energy automatically marks it as custom and clears the inherited source and range. Enter **signed electron affinities**: a negative affinity remains negative. For example, `5.07 - (-1.162)` is `6.232`, not `3.908`. All energies and sensitivity inputs use eV.

Indicate whether the surface is clean. An oxidized, coated, or adsorbate-covered surface can have a different work function, and using a clean-surface preset does not establish applicability to that condition.

The result panel shows the substitution, descriptor, and interpretation. The diagram illustrates the vacuum-referenced energy difference. It is a schematic of this descriptor, not a calculated molecular orbital spectrum or an adsorption potential-energy surface.

Use the comparison controls to pin several results and review them together. Export the comparison table to CSV, copy or download a text summary, or use the print control to print or save a PDF through your browser. Comparisons remain in this tab until it is reloaded; export results you want to retain. The website does not write custom entries back into the published dataset.

### Worked example: H₂S + clean Fe(110)

| Quantity | Value | Source and convention |
| --- | ---: | --- |
| Fe(110) work function | 5.07 eV | Derry et al., Table I; quoted uncertainty ±0.04 eV |
| H₂S electron affinity | −1.162 eV | NIST CCCBDB, G4, with unscaled zero-point energy included |
| W − EA | **6.232 eV** | 5.07 − (−1.162) |

The work-function uncertainty is Derry's estimated **80% confidence interval**. NIST does not supply a corresponding uncertainty for this H₂S G4 entry. Entering only ±0.04 eV gives a partial sensitivity range of **6.192–6.272 eV**; it omits the unknown EA uncertainty and is not a combined confidence interval. Sources: [Derry et al.](https://doi.org/10.1116/1.4934685), [NIST H₂S electron affinities](https://cccbdb.nist.gov/elecaff2x.asp?casno=7783064).

### Interpret the threshold carefully

The default threshold is approximately **7 eV**, following [Gerrits et al. (2020)](https://doi.org/10.1021/acs.jpclett.0c02452). Their correlation concerns the performance of GGA exchange based descriptions of **molecule–metal dissociative chemisorption barriers**. A result below the threshold flags a potentially difficult case; a result above it identifies the side where the paper found better performance. Neither result proves the accuracy of a particular functional, geometry, reaction pathway, or calculation.

The default **±0.25 eV borderline band is an app setting**, chosen to make proximity to the approximate threshold visible. It is not a fitted confidence interval or a parameter reported by Gerrits et al. You can adjust the threshold and band to explore sensitivity; changing them changes the app's interpretation, not the underlying literature.

Optional ± inputs describe sensitivity to the supplied energies. The app combines them conservatively by adding their magnitudes, rather than assuming independent Gaussian errors. A missing uncertainty means unknown, not exactly zero. Treat a range based on only one known input as partial.

The app performs arithmetic and applies transparent rules. It does not run DFT, predict unknown affinities with AI, scrape databases, or automatically establish whether a new chemical system belongs to the paper's domain. See [DATA.md](DATA.md) for provenance, method exceptions, and limitations.

## Publish on GitHub Pages: browser-only steps

These steps publish the app at `https://USERNAME.github.io/gga-surface-check/`. Replace `USERNAME` with your GitHub account name. A public repository supports GitHub Pages on GitHub Free; its uploaded source files are public. See [GitHub's site-creation documentation](https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site).

### 1. Create the repository

Sign in at [github.com](https://github.com/), open the **+** menu, and choose **New repository**. Name it **gga-surface-check** and select **Public**. For this new project, leave automatic README, `.gitignore`, and license creation off because the download already includes its README. Click **Create repository**.

### 2. Upload the extracted contents

On the empty repository page, select the link to **upload an existing file**. If files already exist, choose **Add file → Upload files**.

In File Explorer, open the extracted folder that contains `index.html`. Drag its **contents** into the GitHub upload area, including the `tests` folder. Upload the files, not the ZIP and not the outer `gga-surface-check` folder. The file list at the repository's top level must show `index.html` directly. [GitHub's upload instructions](https://docs.github.com/en/repositories/working-with-files/managing-files/adding-a-file-to-a-repository?platform=windows) explain the upload and commit controls.

Use a commit message such as `Add GGA Surface Check`, select the option to commit to **main**, and complete the commit.

Check that **.nojekyll** is present at the repository's top level. If it was omitted, choose **Add file → Create new file**, name it exactly `.nojekyll`, and commit it to `main`. It can be empty; if the editor requires content, add a line such as `Static website; no Jekyll build.` The filename's presence disables Jekyll processing. See [creating files on GitHub](https://docs.github.com/en/repositories/working-with-files/managing-files/creating-new-files).

### 3. Enable Pages

Open the repository's **Settings → Pages**. Under **Build and deployment**, set:

| Setting | Selection |
| --- | --- |
| Source | Deploy from a branch |
| Branch | main |
| Folder | /(root) |

Click **Save**. This follows [GitHub's branch publishing instructions](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site). The app needs no custom workflow or build command.

### 4. Open and check the published site

Return to **Settings → Pages** and use **Visit site** when available. Your project URL should be:

`https://USERNAME.github.io/gga-surface-check/`

GitHub says publishing can take up to 10 minutes after a push. Check that the H₂S/Fe(110) example gives **6.232 eV**, then try a custom value and a comparison export. These steps prepare deployment; downloading the app alone does not create or publish a GitHub repository.

### Update the live version

Edit the local files, preview `index.html`, then upload the changed files to the same repository paths and commit to `main`. Pages publishes the new commit automatically. Preserve the file names and folder structure so relative links continue to work.

| Symptom | Check |
| --- | --- |
| A 404 page | Confirm Pages uses `main` and `/(root)`, and that `index.html` is at the repository's top level. Check the repository's **Actions** tab for deployment status. |
| A README appears instead of the app | Confirm `index.html` was uploaded to the publishing root, not inside an extra folder. |
| Styling or controls are missing | Confirm `styles.css`, `app.js`, `data.js`, and `model.js` are alongside `index.html`, with unchanged capitalization. |
| An older version remains visible | Wait for deployment to finish, then press **Ctrl+F5** to reload. |
| Copying is blocked locally | Use text selection or CSV export. Clipboard permissions can differ when opening local HTML. |

For additional publishing issues, see [GitHub's Pages troubleshooting guide](https://docs.github.com/en/pages/getting-started-with-github-pages/troubleshooting-404-errors-for-github-pages-sites).

## Optional: upload with Git

For a newly created, empty GitHub repository, open a terminal in the extracted folder and run the following after replacing the path and username. Git must already be installed; authenticate using Git's normal sign-in flow.

```powershell
cd "C:\path\to\gga-surface-check"
git init -b main
git add .
git commit -m "Add GGA Surface Check"
git remote add origin https://github.com/USERNAME/gga-surface-check.git
git push -u origin main
```

Then enable Pages using `main` and `/(root)` as above. These commands assume the remote repository is empty; if you already uploaded files, continue with browser uploads or clone that existing repository before editing it.

## Files and data maintenance

| File | Purpose |
| --- | --- |
| `index.html` | Page content and controls |
| `styles.css` | Responsive layout and print styles |
| `app.js` | Browser interactions, comparison table, and exports |
| `data.js` | Curated values and references |
| `model.js` | Descriptor and sensitivity calculations |
| `favicon.svg` | Site icon |
| `DATA.md` | Scientific provenance and data conventions |
| `tests/model.test.cjs` | Optional model tests |
| `.nojekyll` | Static publishing marker |

To add a documented preset, edit `data.js` with a text/code editor. Follow a neighboring record rather than changing the schema. Molecular records include an ID, label, formula, name, signed `ea`, uncertainty, method, source information, and a note. Surface records include an ID, label, element, facet, `workFunction`, uncertainty, source information, and a note. References belong in `sources`; record the data version and verification date consistently. Use `null` for unknown uncertainty. Preserve surface reconstruction labels and the actual calculation method, including exceptions to G4.

After editing, reopen the app, select the changed preset, and check its number, source, and signed subtraction. If Node.js is installed, run the optional tests from the extracted folder:

```powershell
node --test tests/model.test.cjs
```

No dependency installation is required. A passing arithmetic test does not validate a newly entered scientific source; verify the reference separately.

## Scientific references

- Gerrits et al., *Density Functional Theory for Molecule–Metal Surface Reactions: When Does the Generalized Gradient Approximation Get It Right, and What to Do If It Does Not*, J. Phys. Chem. Lett. **11**, 10552–10560 (2020). [DOI and supporting information](https://doi.org/10.1021/acs.jpclett.0c02452). Method: SI §S1.5; original presets: Tables S1–S2.
- Derry, Kern, and Worth, *Recommended values of clean metal surface work functions*, J. Vac. Sci. Technol. A **33**, 060801 (2015). [DOI](https://doi.org/10.1116/1.4934685).
- [NIST Computational Chemistry Comparison and Benchmark Database](https://cccbdb.nist.gov/), SRD 101. Use the source links attached to individual molecular entries for the relevant method and value.

Deployment documentation checked against GitHub Docs on **November 28, 2026**.
