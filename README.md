# GGA Surface Check

A browser calculator for the **work function minus electron affinity** descriptor discussed by Gerrits and colleagues:

**D = W(surface) − EA(molecule)**, in electronvolts.

Search a molecule by formula, name, or CAS number, select an individual electron-affinity record, and compare **W − EA** with the paper's approximate 7 eV criterion. The default **NIST G4 only** policy uses the exact G4 composite method and the source overview's ZPE convention. The populated G4 snapshot contains **137 published molecular entries**, of which **136** are within the calculator's safeguards. Historical paper inputs and the wider all-method CCCBDB archive remain separately available.

For this update's exact file list, deployment steps, and scientific decisions, start with **[G4_UPDATE_GUIDE.md](G4_UPDATE_GUIDE.md)**.

The browser includes record-level method selection, source notes, experimental uncertainties, catalogue filters and pagination, full-snapshot and selected-species downloads, custom inputs, sensitivity checks, an energy diagram, pinned comparisons, and text/CSV/print exports.

The app is a complete static website. It uses plain HTML, CSS, and JavaScript: no installation, build command, server, API key, or paid service is required to run it. Calculations and custom entries stay in your browser. Source links open external reference websites.

## Open it on your Windows computer

1. Right-click the downloaded ZIP and choose **Extract All**.
2. Open the extracted `gga-surface-check` folder. If extraction created an additional outer folder, continue until you see `index.html` beside `styles.css` and `app.js`.
3. Double-click **index.html**. If Windows asks, choose Edge, Chrome, or Firefox.
4. Keep the neighboring files and folders together. You can use the calculator offline; opening an external reference still requires an internet connection.

Opening the HTML directly is sufficient. Node.js and Git are only needed for the optional developer workflows below.

## Use the calculator

1. Search the **Gas-phase molecule** field using a formula such as `H2S` or `H₂S`, a species name, or a CAS number with or without hyphens. Select the exact species; isomers are distinguished by their source identity, not merged by formula.
2. Select an **Electron-affinity record**. The method/basis search narrows this list. Open **Record details & source notes** to inspect the reported value, uncertainty, definition, ZPE convention, and provenance.
3. Select a clean metal surface and inspect its work function and source.
4. Compare alternative records by adding each result to the comparison table. The table and its CSV retain the method actually selected.

Select the input policy explicitly:

| Policy | Behavior |
| --- | --- |
| **NIST G4 only** (default) | Requires a molecular calculated record with exact method `G4`, method ID `74`, and predefined-basis ID `0`. No experimental, G4MP2, other-method, or historical fallback. Missing published G4 values stay blank. |
| **Paper references + H₂S extension** | Uses the seven historical Table S2 values, including its H₂O/HCl/CH₄ exceptions, plus the separate H₂S extension. N₂'s −1.982 eV remains explicitly sourced to the SI. |
| **Explore all methods / custom inputs** | Allows deliberate alternative or experimental selections and user-supplied values. The actual selected method and policy appear in results and exports. |

Values flagged as extreme, or outside the calculator's ±20 eV safeguard, cannot become screening defaults. No policy averages calculations. A method label alone does not validate an unbound anion, and the approximate 7 eV relationship has not been recalibrated for other methods or new species.

Atoms appear in a separate catalogue tab and can be enabled with **Include atoms** in exploration mode. Their numerical differences are available, but the molecular dissociative-chemisorption criterion is suppressed. A custom species-type control preserves this distinction when editing an atomic value.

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

At runtime the app performs local arithmetic and applies transparent rules. It does not run DFT, predict missing affinities, request NIST pages from a visitor's browser, or automatically establish whether a new chemical system belongs to the paper's domain. A separate maintainer script retrieves and validates the source snapshot. See [DATA.md](DATA.md) for provenance, method exceptions, and limitations.

## Browse and download the CCCBDB data

The **Electron affinities** section has separate Molecules, Atoms, and Surfaces tabs. Filter EA records by experimental/calculated/original value type, method, basis set, and text. Only 30 rows are rendered per page. **Use** loads that exact record into the calculator. Search and switching records do not request any external database.

| Download | Contents |
| --- | --- |
| Molecular **G4 JSON / G4 CSV** | All 137 molecular G4 values, exact source text and method identity, collection dates, source URLs, ZPE convention, and flags; JSON includes the complete G4 coverage inventory |
| CCCBDB snapshot JSON | The complete *included snapshot*, with species, records, coverage metadata, source conventions, and limitations |
| CCCBDB snapshot CSV | Every imported record, preserving numerical EA, original printed value, uncertainty, method/basis identifiers, source URL, reference code/DOI, overview precision source and original table text, quality flags, snapshot date, and coverage status |
| Selected species JSON/CSV | All included records for the selected species, including its preserved historical preset where applicable; JSON also identifies the selected record |
| Comparison CSV / result text | The numerical inputs and unrounded result/range endpoints actually used, source method and basis, uncertainties, interpretation, and snapshot provenance/completeness |
| [Public source cache package](data/cccbdb-package.json) | Verified small file parts restore the ZIP containing 408 cached source pages and their manifest; see the restore command below |

### Published molecular G4 snapshot: 2026-11-28

The G4 importer checked **162/162 molecular overviews** in the **192-entry calculated-EA index**; 30 atomic entries are outside its molecular scope. It found **137** exact G4 values and **25** checked overviews without a published G4 value. Of the 137, **17 are negative**; one is the anomalous SO₃ source value **−188469.105 eV**, retained for audit but excluded from screening. The other **136** pass the app's numerical bounds; that is not a claim of physical validation.

The new [G4 data](data/cccbdb-g4.json) and [G4 audit](data/cccbdb-g4-audit.json) are complete **for published numeric G4 values in those default overviews**. This does not mean every possible affinity derivable from every raw G4 state/conformer calculation. For example, N₂ has G4 calculation records but no G4 affinity in its audited overview. Its historical SI value is available only in paper-reference mode. No missing value is replaced by a different method.

The source-collection date remains **2026-11-28** when rebuilding the cache. Independent checking on 2026-11-29 confirmed that the live calculated-EA index had the same 192 ordered species. The new G4 dataset becomes authoritative when loaded: refreshing it updates molecular G4 rows even if the wider archive remains older.

### Preserved all-method archive: 2026-11-28

| Coverage | Included data |
| --- | --- |
| Calculated EA records | **44,171**, from **192 / 192** calculated overview pages |
| Calculated methods and bases | **47** method IDs; **33** explicit basis sets, plus methods with predefined bases |
| Experimental reference records | **129**, from retrieved experimental tables and calculated-page reference headers |
| Total EA records | **44,300** |
| Distinct species | **203**: **169 molecules** and **34 atoms** |
| Molecular EA records | **36,203**: **36,100 calculated** and **103 experimental** |
| Atomic EA records | **8,097**: **8,071 calculated** and **26 experimental** |
| Experimental page audit | **214 / 1,583** checked: **74** with an EA, **140** without one |
| Experimental pages still unchecked | **1,369** |

The calculated overview audit is complete under CCCBDB's default method settings. **Experimental coverage remains incomplete:** NIST returned HTTP 429 during the extended scan, and the importer stopped requests. Accordingly, `metadata.complete` and `coverage.experimentalComplete` are `false`, while `coverage.overviewComplete` is `true`. The catalogue contains **11 experimental-only species**, which would have been missed by importing only the calculated index. It also retains and flags **95** extreme calculated source entries rather than deleting them or using them as automatic screening defaults.

A download of the archive must not be described as every EA in the entire CCCBDB. Its [manifest](data/cccbdb-manifest.json) is authoritative for the experimental and all-method coverage. The 44,300 imported records exclude the eight historical presets. The UI reports this archive's incomplete experimental coverage separately from the completed G4 overview audit. If data cannot load, G4 values remain unavailable; the user can explicitly choose the preserved paper-reference mode.

### Coverage and scientific distinctions

The calculated importer enumerates the species in NIST's [calculated EA index](https://cccbdb.nist.gov/elecaff1x.asp) and reads every nonblank numerical method/basis cell on each successfully retrieved overview page under the source's default method settings. These include predefined composite methods, standard basis sets, and effective-core-potential tables. The optional single-point-ion setting and other session-option variants were not audited. Blank cells remain unavailable. Record counts reflect distinct source cells, not the number of chemically independent experiments.

Experimental references displayed on those overview pages and the separately audited experimental-species scan have their own coverage information. The full import enumerates NIST's [neutral-species inventory](https://cccbdb.nist.gov/getgroupx.asp) with `ion=noion` and checks each neutral species' experimental page for an EA, including species without calculated affinities. A page checked with no EA is distinct from a page that was never retrieved. **Completing the calculated index does not establish that the experimental inventory is complete.** Temporary source access failures or an unfinished scan must remain visible in the manifest; they are not filled with estimates. This repository is designed to resume from cached source pages and expand that coverage.

Calculated molecular overview values use the source's **unscaled vibrational zero-point energy** convention. The importer does not turn them into vertical attachment energies and does not automatically import every scaled-ZPE variant from calculation-detail pages. Experimental results remain identified as experimental; their definitions and source notes should be inspected before comparisons.

The source itself contains extreme calculated numbers, including some with magnitudes far above ordinary molecular electron affinities. They are preserved for traceability and export, flagged with `extreme-source-value`, and excluded from defaults and calculator screening outside ±20 eV. The bound is an application safeguard, not a physical validation test for values inside it. See [DATA.md](DATA.md) for the full contract.

## Update this existing GitHub Pages site

The project is hosted at [mathtoriyama.github.io/gga-surface-check](https://mathtoriyama.github.io/gga-surface-check/) from [mathtoriyama/gga-surface-check](https://github.com/mathtoriyama/gga-surface-check).

1. Pull or upload the changed files to the existing repository, keeping `index.html` at the root and the generated snapshot files under `data/`.
2. Keep `data.js`, every generated `data/cccbdb-ea.part-*.js` file, `data/cccbdb-ea.js`, **`data/cccbdb-g4.js`**, `catalog.js`, `model.js`, and `app.js` in the script order used by `index.html`. The all-method importer maintains its marked archive block; the G4 tag follows it.
3. Commit the complete update to the branch configured for Pages, currently the intended `main` / `/(root)` setup. The site has no backend or build service to configure.
4. Check the repository's Pages deployment, then reload the public site with **Ctrl+F5**. Confirm H₂S/Fe(110) is still **6.232 eV**, inspect the coverage banner/counts, select an alternative EA, and verify a comparison export.

The following section also describes setting up a separate new copy.

## Publish on GitHub Pages: browser-only steps

These steps publish the app at `https://USERNAME.github.io/gga-surface-check/`. Replace `USERNAME` with your GitHub account name. A public repository supports GitHub Pages on GitHub Free; its uploaded source files are public. See [GitHub's site-creation documentation](https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site).

### 1. Create the repository

Sign in at [github.com](https://github.com/), open the **+** menu, and choose **New repository**. Name it **gga-surface-check** and select **Public**. For this new project, leave automatic README, `.gitignore`, and license creation off because the download already includes its README. Click **Create repository**.

### 2. Upload the extracted contents

On the empty repository page, select the link to **upload an existing file**. If files already exist, choose **Add file → Upload files**.

In File Explorer, open the extracted folder that contains `index.html`. Drag its **contents** into the GitHub upload area, including the `data`, `scripts`, and `tests` folders. The loader `data/cccbdb-ea.js` and all `data/cccbdb-ea.part-*.js` files are required for the expanded catalogue. Keep the included binary `.part` files intact. Upload the extracted project contents, not the outer project ZIP or the outer `gga-surface-check` folder. The file list at the repository's top level must show `index.html` directly. [GitHub's upload instructions](https://docs.github.com/en/repositories/working-with-files/managing-files/adding-a-file-to-a-repository?platform=windows) explain the upload and commit controls.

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
| Styling or controls are missing | Confirm `styles.css`, `app.js`, `data.js`, `catalog.js`, and `model.js` are alongside `index.html`, and that `data/cccbdb-ea.js` and all its `cccbdb-ea.part-*.js` files exist with unchanged capitalization. |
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
| `index.html`, `styles.css` | Accessible controls, responsive layout, and print styles |
| `app.js` | Local interactions, record selection, comparisons, and exports |
| `data.js` | Preserved historical molecular presets, clean-surface values, and literature references |
| `catalog.js` | CAS-based merge, method-aware default selection, and searchable record catalogue |
| `model.js` | Descriptor arithmetic, sensitivity intervals, and molecular/surface scope |
| `data/cccbdb-g4.js`, `data/cccbdb-g4.json`, `data/cccbdb-g4.csv` | Authoritative, populated molecular G4 snapshot for browser use and direct download |
| `data/cccbdb-g4-audit.json` | G4 coverage, all 25 checked missing entries, source hashes, dates, and output hashes |
| `data/cccbdb-ea.json.gz.*.part` | Versioned gzip parts that restore the full JSON source snapshot and coverage metadata |
| `data/cccbdb-ea.part-*.js`, `data/cccbdb-ea.js` | Ordered browser data parts and synchronous loader, using classic scripts for `file://` compatibility |
| `data/cccbdb-manifest.json` | Source audit, coverage, cached-page hashes, and dataset hash |
| `data/cccbdb-source-cache.zip.*.part` | Versioned parts restoring public HTML responses and their source manifest |
| `data/cccbdb-package.json`, `data/cccbdb-scripts.html` | Ordered part hashes/sizes and the generated browser script block |
| `scripts/import_cccbdb.py` | Reproducible source import and validation |
| `scripts/import_cccbdb_g4.py` | Strict molecular G4 import, independent of the experimental sweep; validates every molecular overview before publishing |
| `scripts/restore_cccbdb_files.py` | Standard-library-only restoration and hash verification of full JSON and ZIP files |
| `scripts/requirements.txt` | Python import dependencies: `requests` and `lxml` |
| `tests/` | Model, catalogue, snapshot, and importer checks where included |
| `DATA.md` | Source definitions, scientific interpretation, schema, and coverage rules |
| `G4_UPDATE_GUIDE.md` | This update's implementation and verification instructions |
| `.nojekyll` | Optional static Pages publishing marker |

### Maintain the G4 snapshot

The populated files already work; this is only for reproducibility or future source updates. Use Python 3.10 or newer. Restore the bundled cache once into a fresh directory:

```powershell
python -m pip install -r scripts/requirements.txt
python scripts/restore_cccbdb_files.py
python -m zipfile -e data/cccbdb-source-cache.zip .cache/cccbdb
python scripts/import_cccbdb_g4.py --offline
```

An offline rebuild preserves the original collection date and verifies source hashes. Do not extract an old archive over a cache containing newer pages. To refresh G4 directly from NIST:

```powershell
python scripts/import_cccbdb_g4.py --refresh --request-interval 3
```

This sequential scan retrieves the index and every indexed molecular page; it does not scan experimental species or run quantum-chemistry calculations. On an access denial, rate limit, missing page, changed method metadata, or parsing failure it stops without replacing the four published G4 files. Successful cached pages are retained. Rerunning without `--refresh` resumes from cache; per-page collection dates remain visible. Mixed source dates are recorded as a date range, not presented as one fresh scrape. Commit all four generated G4 files together.

### Reproduce or resume the wider archive

Python is needed only to maintain the data; visitors need no Python runtime. From the repository root, install the small importer dependencies in an environment of your choice:

```powershell
python -m pip install -r scripts/requirements.txt
```

First, reconstruct and verify the full JSON and source ZIP from the versioned small parts. The restore helper uses only the Python standard library and makes no network requests:

```powershell
python scripts/restore_cccbdb_files.py
```

It writes `data/cccbdb-ea.json` and `data/cccbdb-source-cache.zip`. These large local conveniences are ignored by Git; the versioned package contains all their bytes losslessly. The site's **CCCBDB snapshot JSON/CSV** buttons also provide full data downloads without running Python. Every part and reconstructed file is checked against the [package manifest](data/cccbdb-package.json).

Then unpack the restored source archive into a **fresh** local cache directory. Run this once; do not overwrite a working cache containing newer responses:

```powershell
python -m zipfile -e data/cccbdb-source-cache.zip .cache/cccbdb
```

The archive has the expected source filenames at its root. The command therefore creates paths such as `.cache/cccbdb/elecaff1x.asp.html` and `.cache/cccbdb/exp2-12385136.html`, without an extra enclosing folder. It includes 192 calculated pages, 214 experimental pages, two inventories, and `source-manifest.json`; it contains no credentials or session files.

To reproduce the **included partial snapshot** entirely offline, preserving its snapshot date:

```powershell
python scripts/import_cccbdb.py --cache .cache/cccbdb --output data --offline --allow-partial --date 2026-11-28
```

This reproduces the 44,300 included records and the explicit 214 / 1,583 experimental coverage; it does not fetch the missing pages. The source archive supports the same generated JSON and dataset hash as the published snapshot when used with this importer revision.

To **resume the unfinished audit after NIST permits access**, reuse that same cache, with one worker and a minimum ten-second gap between source requests:

```powershell
python scripts/import_cccbdb.py --cache .cache/cccbdb --workers 1 --request-interval 10
```

The default import audits the calculated index **and the complete neutral experimental-species inventory**. This can be a substantial maintenance job; it is never run for a site visitor. The resume command reuses the completed calculated pages and checked experimental pages, then requests missing pages. It does not request the known 140 no-EA pages again. A successful complete run regenerates the browser parts/loader, compressed JSON parts, source ZIP parts, manifests, and `index.html` script block together and removes the incomplete status through the audit results.

`--refresh` requests cached pages again; use it only for an intentional new source check. Keep the working `.cache` directory out of published commits; the versioned ZIP parts deliberately contain only public source responses and their manifest. If NIST reports a temporary ban, throttling, or access failure, stop live requests and wait for service access to return. Reusing the cache is the supported way to resume; do not repeatedly retry or change routes to bypass a block.

After the cache is complete, a strict offline rebuild without the partial option is:

```powershell
python scripts/import_cccbdb.py --cache .cache/cccbdb --offline --date YYYY-MM-DD
```

Replace the date with the actual date of the source snapshot. The normal command fails when required pages are missing; it does not label an incomplete cache as complete. `--output` selects a different generated-output folder for development and always emits `cccbdb-scripts.html` with the required script order. When the output is the site's `data` folder, the marked block in the adjacent `index.html` is updated automatically. The experimental and calculated audits are both run by default; inspect their separate completion flags.

If a temporary source-access problem prevents completing the audit, an explicitly partial **offline** snapshot can be prepared without making another network request:

```powershell
python scripts/import_cccbdb.py --cache .cache/cccbdb --offline --allow-partial --date YYYY-MM-DD
```

`--allow-partial` is accepted only with `--offline`. It records `metadata.complete: false`, exact missing-source lists, and separate parsed/expected counts. The app displays the incomplete-coverage warning. This option is for an honestly labeled partial artifact, not a way to certify database completeness. Remove the partial status only through a subsequent successful complete audit. A source HTTP 429 stops the live importer and preserves the cache.

Review the generated metadata and manifest before publishing. Inspect new extreme values and changed source definitions. Commit all generated part files, loader, manifests, script block, and corresponding documentation together, so the live app and downloads describe the same snapshot. Each browser part is at most 400,000 bytes; each binary part is at most 300,000 bytes. The restored full JSON and ZIP remain local and untracked. Do not hand-edit generated records to remove inconvenient source values.

Historical screening presets and surface records remain in `data.js`. Update them only after checking a specific source, preserve the paper's exceptions and reconstruction labels, and use `null` for unknown uncertainty. Adding a new CCCBDB record does not authorize replacing a historical paper value.

### Run the checks

The JavaScript tests need Node.js but no package installation:

```powershell
node --test tests/*.test.cjs
```

The importer tests use Python with the dependencies above:

```powershell
python -m unittest discover -s tests -p "test_*.py"
```

Tests verify parsing, data identity, source-cell coverage where available, default selection, signed subtraction, precision preservation, uncertainty handling, and scope. They do not validate the accuracy of the underlying quantum-chemistry calculations or extend the empirical criterion to additional chemistry.

## Scientific references

- Gerrits et al., *Density Functional Theory for Molecule–Metal Surface Reactions: When Does the Generalized Gradient Approximation Get It Right, and What to Do If It Does Not*, J. Phys. Chem. Lett. **11**, 10552–10560 (2020). [DOI and supporting information](https://doi.org/10.1021/acs.jpclett.0c02452). Method: SI §S1.5; original presets: Tables S1–S2.
- Derry, Kern, and Worth, *Recommended values of clean metal surface work functions*, J. Vac. Sci. Technol. A **33**, 060801 (2015). [DOI](https://doi.org/10.1116/1.4934685).
- [NIST Computational Chemistry Comparison and Benchmark Database](https://cccbdb.nist.gov/), SRD 101. Use the source links attached to individual molecular entries for the relevant method and value.

Deployment documentation checked against GitHub Docs on **November 28, 2026**.
