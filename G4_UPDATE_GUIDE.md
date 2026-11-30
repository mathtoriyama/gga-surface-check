# GGA Surface Check: molecular G4 update

Prepared 2026-11-29 for <https://mathtoriyama.github.io/gga-surface-check/>.

Base repository: `mathtoriyama/gga-surface-check`, commit `c48c2c74285ffd951339c244de9afd7e593931ee`.

## What this update delivers

The calculator now defaults to **NIST G4 only**, with no automatic experimental or other-method fallback. The delivered source snapshot is populated and works immediately on GitHub Pages or by opening `index.html` locally. Running Python or contacting NIST is unnecessary for deployment.

| Checked scope | Result |
| --- | ---: |
| Species in the calculated-EA index | 192 |
| Molecular overview pages checked | 162 / 162 |
| Atomic entries excluded from the molecular import | 30 |
| Published molecular G4 values | 137 |
| Within the calculator's numerical bounds | 136 |
| Source anomaly retained but excluded from screening | 1: SO₃ |
| Checked molecular overviews without a published G4 value | 25 |
| Negative molecular G4 values retained | 17, including the SO₃ anomaly |

The underlying source pages were collected **2026-11-28**. Rebuilding them on 2026-11-29 does not change that date. Independent checking confirmed that the current source index contained the same 192 ordered formula/name pairs. All 137 output values were checked against the archived HTML, their exact method identifiers, and the prior all-method snapshot.

The precise completeness claim is: **all published numeric molecular G4 affinities in the audited CCCBDB calculated-EA index and default overview tables**. This is not a claim that every possible EA can be inferred from every raw G4 calculation in the database.

## Scientific decisions

### G4 is a composite method

G4 is a composite model chemistry, not an independently selectable basis set. Its CCCBDB identity is **method 74, predefined-basis ID 0**. The importer requires the exact method name, family, and identifiers. G4MP2, G3, ordinary DFT, and experiments do not satisfy this contract.

The imported numbers retain the calculated-EA overview's stated **unscaled-ZPE convention**. Do not multiply the whole EA by a frequency scale factor, add another ZPE, or replace the number with a scaled detail-page value. This follows the tabulation that reproduces the paper's H₂/O₂/NH₃ entries; it does not remove any correction intrinsic to the G4 procedure. The SI does not independently prescribe a new ZPE scaling recipe.

### Three explicit input policies

| Policy | Purpose and behavior |
| --- | --- |
| **NIST G4 only** | Default. Exact molecular G4 values. No substitute when a published G4 value is absent. |
| **Paper references + H₂S extension** | Reproduces the seven Table S2 inputs, including the paper's deliberate non-G4 exceptions, plus the original site's separately labeled H₂S extension. |
| **Explore all methods / custom inputs** | Preserves the existing broad catalogue for deliberate alternatives, experiments, atom-only arithmetic, and sourced manual inputs. |

The current NIST methane G4 EA is **−0.603 eV**. The paper instead used **−5.75 eV** from its literature-based CCSD(T) construction. Calling both values “G4” would be incorrect and can change the screening result dramatically. H₂O and HCl likewise use non-G4 exceptions in the paper. N₂'s **−1.982 eV** is preserved as a historical SI G4 value; the current audited overview has no published G4 row.

### What a missing value means

The import distinguishes a successfully checked overview with no numeric G4 cell from a failed retrieval. All 25 checked absences are listed in `data/cccbdb-g4-audit.json` and the JSON dataset. Neither condition is replaced with zero or an experimental number.

Some missing-overview molecules have raw G4 neutral/anion calculation records. Those flags alone do not establish a valid EA: the total energies, charge states, electronic states, conformers, and ZPE definitions must be verified. No additional raw-energy-derived value could be verified for this release. The app therefore makes the tabulated coverage boundary explicit rather than fabricating a more comprehensive numerical table.

The molecule picker also retains seven experimental-only molecular species from the prior archive. It distinguishes these species outside the audited calculated-EA index from the 25 checked overview absences. The 169 available molecular identities in that broader picker are not 169 G4 affinities.

### Source anomaly and physical interpretation

NIST's SO₃ overview prints **−188469.105 eV** for G4. The update preserves this source number and flags it. It does not use it for screening or silently replace it with the experimental value. The existing ±20 eV input bound is a software guard, not an accuracy guarantee for all other values.

The descriptor remains

`Delta = work_function_eV - electron_affinity_eV`.

The approximate **7 eV** rule concerns the prospects for chemically accurate **molecule–metal dissociative-chemisorption barriers with GGA-exchange-based functionals**, often with specific-reaction-parameter tuning. It does not certify PBE, predict a barrier, diagnose multireference character, or validate arbitrary adsorption energies. New molecule/surface combinations remain extrapolations. The app's ±0.25 eV near-threshold band is an interface sensitivity setting, not a published confidence interval.

## Package layout

The download archive contains:

| Path | What to use it for |
| --- | --- |
| `G4_UPDATE_GUIDE.md` | These instructions |
| `update/` | Only the changed and new repository files, with paths preserved |
| `full-site/` | The complete updated website, ready to open or host |
| `gga-g4-update.patch` | Reviewable text patch against the stated base commit |
| `SHA256SUMS.txt` | SHA256 checksums for the packaged files |

The website files themselves contain no backend, API credentials, node dependency installation, NIST requests during page use, or hosting-service dependency.

## Recommended installation: existing repository on Windows

### 1. Download and extract the package

Use **Extract All** in File Explorer. Keep `update` and `full-site` separate. Do not upload the ZIP itself as your website and do not put an extra enclosing folder above `index.html` in the repository.

### 2. Get the existing repository and create a branch

For a new local checkout, run in PowerShell:

```powershell
git clone https://github.com/mathtoriyama/gga-surface-check.git
cd gga-surface-check
git switch -c g4-affinity-update
```

If you already have a checkout, enter that directory, check `git status`, preserve any uncommitted work, and update from the remote before creating the branch. Do not overwrite unrelated local modifications.

### 3. Copy the update files

In File Explorer, open the extracted **`update`** folder. Copy its contents into the local repository folder. Accept replacement for the files in this update and preserve the directory structure. The repository's top level should still contain `index.html`, `app.js`, `catalog.js`, and `styles.css` directly.

The new G4 dataset must be under `data/`; the new importer must be under `scripts/`. The old `data/cccbdb-ea.part-*.js` archive files remain in place. The updated HTML loads the new `data/cccbdb-g4.js` after those archive scripts and before `catalog.js`/`app.js`.

Alternatively, apply the supplied patch instead of copying. Replace the path below with its actual extracted location:

```powershell
git apply --check "C:\path\to\gga-g4-update.patch"
git apply "C:\path\to\gga-g4-update.patch"
```

Use either copying or patch application, not both. A failed `--check` means the local source has diverged from the stated base; inspect the differences rather than forcing the patch.

### 4. Open and verify locally

Double-click the repository's **`index.html`**. No local web server is required.

Check these cases before publishing:

| Interaction | Expected result |
| --- | --- |
| Default H₂S / Fe(110), G4 policy | EA **−1.162 eV**, descriptor **6.232 eV** |
| H₂ / Cu(111), G4 policy | EA **−3.155 eV**, descriptor **8.055 eV** |
| O₂ / Al(111), G4 policy | EA **+0.463 eV**, descriptor **3.857 eV** |
| CH₄ / Fe(110), G4 policy | EA **−0.603 eV**, descriptor **5.673 eV** |
| CH₄ / Fe(110), paper policy | EA **−5.75 eV**, descriptor **10.820 eV** |
| N₂, G4 policy | No published G4 overview value; EA stays blank |
| N₂, paper policy | Historical SI EA **−1.982 eV** |
| SO₃, G4 policy | Source anomaly shown; no valid screening result |
| G4 catalogue | **137** values, **136** within calculator bounds |

Download the **G4 JSON** or **G4 CSV** from the catalogue if you want the molecular table separately. Add a comparison and confirm that its input policy and selected method remain attached to that row.

### 5. Run the developer checks, if Python and Node are installed

These checks are optional for basic deployment; the package has already been tested. Python **3.10 or newer** is required for the import tools. Use a currently supported Node.js version for its built-in test runner.

```powershell
python -m pip install -r scripts/requirements.txt
python -m unittest discover -s tests -p "test_*.py"
node --test tests/catalog.test.cjs tests/model.test.cjs tests/snapshot.test.cjs
git diff --check
```

The G4 tests are offline. They check exact method identity, G4MP2 exclusion, signs and zero handling, source metadata, anomalous values, cache hashes and dates, and the guarantee that an incomplete import does not replace the working dataset. If the raw cache has not been restored, the optional full-source comparison is skipped; restore it using the commands below to run that check too.

### 6. Commit and push the branch

```powershell
git diff --stat
git add README.md DATA.md G4_UPDATE_GUIDE.md app.js catalog.js index.html styles.css
git add data/cccbdb-g4.js data/cccbdb-g4.json data/cccbdb-g4.csv data/cccbdb-g4-audit.json
git add scripts/import_cccbdb_g4.py tests/test_cccbdb_g4.py tests/catalog.test.cjs tests/snapshot.test.cjs
git commit -m "Use audited molecular G4 affinities by default"
git push -u origin g4-affinity-update
```

Open a pull request from `g4-affinity-update` into `main`, review the changes, and merge when ready. If you normally publish directly from `main`, you can use your existing workflow instead; the separate branch makes this specific update easy to review and undo.

### 7. Confirm GitHub Pages publication

In the repository, open **Settings → Pages** and confirm the existing Pages source. For a branch-based deployment, keep **main / (root)**. If your repository already uses a GitHub Actions Pages workflow, keep that working deployment mechanism and commit the same static files to its source branch.

After the Pages deployment succeeds, open <https://mathtoriyama.github.io/gga-surface-check/> and hard-refresh with **Ctrl+F5**. Repeat the default H₂S result and the G4 count check. The public page will not change merely because you downloaded this package; it changes after you commit the update to the branch your Pages deployment uses.

## Browser-only GitHub installation

If you do not use Git locally:

1. Open the existing repository on GitHub and create a branch named `g4-affinity-update` from `main`.
2. Choose **Add file → Upload files** and upload the contents of `update/`, preserving subdirectories. If the browser will not preserve folder structure, upload the root files at the root, the four G4 files inside `data`, the importer inside `scripts`, and the test files inside `tests`.
3. Commit to the update branch, open a pull request, and review/merge it.
4. Confirm the existing Pages deployment and hard-refresh the public URL.

Use `full-site/` only when you want a complete standalone copy or a fresh local preview. For the existing repository, `update/` avoids replacing unrelated files.

## Reproduce the data without contacting NIST

The existing repository already contains the successful raw source pages in verified archive parts. From the updated repository root:

```powershell
python -m pip install -r scripts/requirements.txt
python scripts/restore_cccbdb_files.py
python -m zipfile -e data/cccbdb-source-cache.zip .cache/cccbdb
python scripts/import_cccbdb_g4.py --offline
```

Extract the source archive into a fresh cache only. Do not overwrite a cache containing newer downloads. The offline importer checks all 162 molecular pages, verifies source hashes, preserves their original collection date, and regenerates:

```text
data/cccbdb-g4.js
data/cccbdb-g4.json
data/cccbdb-g4.csv
data/cccbdb-g4-audit.json
```

`scripts/import_cccbdb.py` remains a dependency because it contains the shared, tested HTML table parser. Keep both Python scripts together. There is no need to finish the old experimental database sweep to reproduce or refresh the G4 data.

## Refresh from NIST in the future

```powershell
python scripts/import_cccbdb_g4.py --refresh --request-interval 3
```

The importer requests the index and every molecular overview sequentially. Allow several minutes for a full refresh. A source error, missing page, changed method/link metadata, or HTTP 401/403/429 stops the run. The four published G4 files remain unchanged if the source-validation stage does not finish.

Successful pages remain cached. Once the source permits access, resume using:

```powershell
python scripts/import_cccbdb_g4.py --request-interval 3
```

Resuming reuses cached pages and requests missing ones. That can produce a mixed collection-date range; the metadata and each record preserve those dates. For an entirely fresh run, use `--refresh`. Do not change clients or routes to evade a source denial. If you need an offline rebuild, the bundled source snapshot remains available.

Inspect the new audit counts and anomalies, repeat the tests, and commit all four generated G4 files together. A successful import updates the G4 dataset, not `data.js`'s historical paper values and not the separate all-method archive. The browser uses the refreshed G4 snapshot as authoritative for current molecular G4 selections.

## Files changed by this release

| File | Change |
| --- | --- |
| `scripts/import_cccbdb_g4.py` | New strict, reproducible G4 importer with source integrity and completeness checks |
| `data/cccbdb-g4.{js,json,csv}` | New populated molecular G4 snapshot |
| `data/cccbdb-g4-audit.json` | New coverage, missing-data, anomaly, date, and checksum audit |
| `catalog.js` | Exact G4 policy, explicit paper/explore policies, authoritative G4 merge by CAS |
| `app.js` | Policy controls, coverage labels, method-aware selection, downloads and report provenance |
| `index.html`, `styles.css` | New policy and download controls, source explanations, data script loading |
| `tests/catalog.test.cjs`, `tests/snapshot.test.cjs`, `tests/test_cccbdb_g4.py` | Policy, data packaging, parser and integrity regression checks |
| `README.md`, `DATA.md`, `G4_UPDATE_GUIDE.md` | Updated scientific and deployment documentation |

## Sources

- Gerrits et al., *J. Phys. Chem. Lett.* **11**, 10552–10560 (2020), DOI: <https://doi.org/10.1021/acs.jpclett.0c02452>. Supplied SI §S1.5, pp. S7–S8; Tables S1–S2, pp. S25–S26. Public SI: <https://www.stefanvuckovic.com/fileadmin/user_upload/jz0c02452_si_001.pdf>.
- Curtiss, Redfern and Raghavachari, *Gaussian-4 theory*, *J. Chem. Phys.* **126**, 084108 (2007), DOI: <https://doi.org/10.1063/1.2436888>.
- NIST CCCBDB calculated-EA index: <https://cccbdb.nist.gov/elecaff1x.asp>.
- H₂S G4 value and overview convention: <https://cccbdb.nist.gov/elecaff2x.asp?casno=7783064>.
- Methane G4 overview: <https://cccbdb.nist.gov/elecaff2x.asp?casno=74828>.
- SO₃ source anomaly: <https://cccbdb.nist.gov/elecaff2x.asp?casno=7446119>.
- N₂ overview and underlying calculation inventory: <https://cccbdb.nist.gov/elecaff2x.asp?casno=7727379> and <https://cccbdb.nist.gov/onecalc2x.asp?c1fromdone=7727379&q1fromdone=-1>.
- Derry, Kern and Worth, recommended clean-metal work functions, *J. Vac. Sci. Technol. A* **33**, 060801 (2015), DOI: <https://doi.org/10.1116/1.4934685>.
