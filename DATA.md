# Data provenance and scientific model

This project implements the numerical screening descriptor **Δ = W − EA**, with all values in **electronvolts (eV)**. It does not run electronic-structure calculations, retrieve live database records, estimate reaction barriers, or predict a probability that a functional will succeed. The original screening presets remain versioned in `data.js`. The expanded CCCBDB source snapshot has separate metadata, a retrieval date, and a source-coverage audit under `data/`. Scientific source values, historical screening defaults, and user-selected alternatives remain distinguishable.

## Scientific basis

[Gerrits et al., J. Phys. Chem. Lett. 11, 10552–10560 (2020)](https://doi.org/10.1021/acs.jpclett.0c02452), particularly Figure 1 and the discussion around it, associates a difference of about 7 eV with the ability to obtain accurate barriers for dissociative chemisorption using GGA-exchange-based specific-reaction-parameter functionals. This is a screening relationship derived from the systems studied, not a universal theorem, a validation of ordinary PBE for every system above 7 eV, or a direct measure of a barrier height. The app extends this descriptor to additional molecule–surface combinations without claiming that those combinations have been experimentally benchmarked.

The input-selection procedure follows **Section S1.5, pages S7–S8**, of the [supporting information, available from a coauthor’s site](https://www.stefanvuckovic.com/fileadmin/user_upload/jz0c02452_si_001.pdf). That section uses recommended experimental clean-metal work functions and predominantly NIST composite-theory molecular affinities. It explicitly permits a mixed empirical/computational descriptor rather than requiring all inputs to come from one DFT functional. The original molecular and surface tables are on pages S26 and S25, respectively.

The [2022 correction](https://doi.org/10.1021/acs.jpclett.2c03223) clarifies energy-convergence requirements and the quality of nonself-consistent calculations for O₂ + Al(111). It does not replace the W/EA tables or revise the approximate 7 eV screening relationship. The app does not implement the corrected nonself-consistent energy calculations.

## Preserved molecular screening presets

Seven values below are transcribed exactly from the supplied original SI Table S2. H₂S is an extension using the same NIST G4 source-selection approach. The source table gives no numerical uncertainty for any of these molecular affinities; therefore every historical preset's `uncertainty` is **null**, not zero. This does not apply to imported experimental records that report a numerical uncertainty.

| Molecule | EA (eV) | Method or construction | Data provenance |
|---|---:|---|---|
| CH₄ | −5.75 | CCSD(T)/aug-cc-pVQZ, neutral versus metastable anionic exciplex | SI Table S2 and Section S1.5; [Ramírez-Solís et al. (2020)](https://doi.org/10.1103/PhysRevLett.124.056001) |
| H₂ | −3.155 | G4 composite theory | SI Table S2; [NIST entry](https://cccbdb.nist.gov/elecaff2x.asp?casno=1333740) |
| O₂ | +0.463 | G4 composite theory | SI Table S2; [NIST entry](https://cccbdb.nist.gov/elecaff2x.asp?casno=7782447) |
| HCl | −0.514 | B97D3/aug-cc-pVTZ | SI Table S2, an explicit exception to G4 |
| N₂ | −1.982 | G4, as reported in the original SI | SI Table S2; preserved as a historical source value |
| NH₃ | −0.897 | G4 composite theory | SI Table S2; [NIST entry](https://cccbdb.nist.gov/elecaff2x.asp?casno=7664417) |
| H₂O | −0.181 | CCSD(T)/daug-cc-pVTZ | SI Table S2, an explicit exception to G4 |
| H₂S | −1.162 | G4 composite theory | [NIST entry](https://cccbdb.nist.gov/elecaff2x.asp?casno=7783064); added using the SI procedure |

The retrieved NIST overview entries for H₂, O₂, NH₃, and H₂S explicitly include **unscaled vibrational zero-point energy**. The first three reproduce the original SI values. The current [N₂ overview](https://cccbdb.nist.gov/elecaff2x.asp?casno=7727379) did not display a G4 row when checked, so its preset links directly to the SI and does not claim a new live-database confirmation.

G4 is a composite computational method with predefined component calculations, not simply the name of one basis set. The app preserves the exceptions used by the paper rather than relabeling all affinities as G4. The molecular input means the paper-compatible gas-phase affinity, not an atomic sulfur affinity, the affinity of HS, an adsorbed-fragment energy, a dissociative attachment threshold, or a Kohn–Sham LUMO energy.

[NIST’s calculated-affinity guidance](https://cccbdb.nist.gov/elecaff1x.asp) cautions that unbound-anion results can depend strongly on basis set. Negative EA means the modeled anion is above the neutral-plus-free-electron reference. It is retained with its negative sign. These presets should not be described as exact measured affinities; a more rigorous treatment of resonances may be needed for quantitative research. The app does not automatically treat these numbers as vertical attachment energies.

## Authoritative molecular G4 dataset

`data/cccbdb-g4.json` and its equivalent classic browser script `data/cccbdb-g4.js` contain the published molecular G4 EAs selected for the default calculator. `data/cccbdb-g4.csv` is a direct, readable table; `data/cccbdb-g4-audit.json` records coverage, source-page hashes, original collection dates, and hashes of all three data formats.

The exact selection contract is `kind == calculated`, `method == G4`, `methodFamily == composite`, `methodId == 74`, and `basisId == 0`. G4 is a composite model chemistry with its own protocol; `0` means the basis is predefined by that method, not that G4 is a basis-set name. See [Curtiss, Redfern, and Raghavachari, Gaussian-4 theory (2007)](https://doi.org/10.1063/1.2436888).

The source-collection date is **2026-11-28**. Every one of **162 molecular overview pages** in the **192-species calculated-EA index** was parsed, producing **137 published G4 rows** and **25 checked absences**; 30 atomic index entries are excluded. **136 molecular rows** are within the calculator's numerical bounds. All 137 printed values, including 17 negative values, are retained exactly. SO₃'s **−188469.105 eV** is the one G4 source anomaly outside those bounds; it is retained, flagged, and blocked from screening, without substituting its experimental EA.

`complete: true` applies only to **published numeric molecular G4 entries in the audited index and default overviews**. It does not apply to all raw G4 energy pairs, optional session settings, every excited state, every conformer, or the separate experimental database. `coverage.missingG4Molecules` distinguishes successfully checked overview absences from retrieval failures. The importer has no partial-publication option: any unparsed molecular page prevents replacement of the working dataset.

The printed overview states that its molecular EAs include unscaled ZPE. The SI's H₂/O₂/NH₃ values agree with that display. We copy the table convention without applying any additional scaling; this does not mean removing a correction intrinsic to the G4 protocol. The SI itself does not independently prescribe a new ZPE recipe, and the imported values are not relabeled as vertical attachment energies.

### Raw calculations beyond the published EA tables

An absent overview value is **not evidence that G4 calculations do not exist**. For example, [N₂⁻'s calculation inventory](https://cccbdb.nist.gov/onecalc2x.asp?c1fromdone=7727379&q1fromdone=-1) lists G4 even though the [N₂ EA overview](https://cccbdb.nist.gov/elecaff2x.asp?casno=7727379) does not list a G4 affinity. The G4 completed-calculation inventory also contains multiple electronic-state/conformer entries. A calculation's presence cannot identify a correct energy pair or its energy/ZPE convention.

No extra affinity has been synthesized from those inventory flags. Deriving a new record would require verified neutral and anion total energies, charges, states, conformers, units, geometry conventions, and ZPE treatment, followed by reproduction of known table benchmarks. A reported G4 energy at 0 K may already include ZPE, so adding another ZPE can double count it. Such a derived value would need a separately labeled provenance tier. N₂'s −1.982 eV remains available as a historical SI value in paper-reference mode.

## Preserved all-method CCCBDB source snapshot and coverage

The generated JSON snapshot, available through the site's **CCCBDB snapshot JSON** download or the [verified file package](data/cccbdb-package.json), and equivalent [browser loader](data/cccbdb-ea.js) with ordered data parts are imported from the NIST Computational Chemistry Comparison and Benchmark Database, **SRD 101, Release 22 (May 2022)**. The actual retrieval date is recorded as `metadata.retrievedOn`; the release date and the retrieval date have different meanings. Source attribution and the [manifest](data/cccbdb-manifest.json) accompany the records.

### Included 2026-11-28 snapshot

| Audit or content | Count |
| --- | ---: |
| Calculated overview pages parsed / indexed | **192 / 192** |
| Calculated EA records | **44,171** |
| Calculated method IDs | **47** |
| Explicit basis-set IDs, excluding predefined-method ID 0 | **33** |
| Experimental reference records, including overview references | **129** |
| Total EA records | **44,300** |
| Distinct species | **203** |
| Molecules / atoms | **169 / 34** |
| Molecular records: calculated / experimental | **36,100 / 103**, total **36,203** |
| Atomic records: calculated / experimental | **8,071 / 26**, total **8,097** |
| Species with experimental data only | **11** |
| Experimental pages parsed / neutral inventory | **214 / 1,583** |
| Parsed experimental pages with EA / without EA | **74 / 140** |
| Experimental pages not yet checked | **1,369** |
| Extreme calculated source values retained and flagged | **95** |

The calculated overview audit is complete under the source's default method settings. The experimental audit stopped when NIST returned HTTP 429; the importer stopped new requests and retained successful pages. Thus the current snapshot explicitly has `metadata.complete: false`, `coverage.overviewComplete: true`, and `coverage.experimentalComplete: false`. The 129 experimental reference records include values visible on calculated overview pages whose full experimental pages have not all been audited. They are not 129 independently retrieved experimental-page measurements. These 44,300 imported records exclude the eight preserved historical presets.

The 11 experimental-only species are DO, CaH, Sc, Cr, CrH, AsH, Sn, Sb, H₂CN, HCF, and CH₂F. Their source identity and references remain separate from calculated entries. These additions demonstrate why calculated-index completeness alone is insufficient for experimental coverage.

### What the calculated import enumerates

The entry point is the official [calculated electron-affinity index](https://cccbdb.nist.gov/elecaff1x.asp). The importer preserves each listed species' CAS identity, formula, and name, then parses the numerical cells on its `elecaff2x.asp?casno=...` overview under the source's default method settings. It includes predefined-method, standard-basis, and effective-core-potential tables. Each displayed method/basis cell is one record; restricted/open-shell variants remain distinct when NIST gives them different method identifiers. The optional single-point-ion setting and other session-option variants were not audited, so the snapshot makes no completeness claim for those variants.

Coverage is defined against that explicit index. A complete calculated overview audit requires every indexed page to be parsed and every nonblank numeric cell to be accounted for. `metadata.coverage.overviewComplete` concerns this audit only. It does not certify that every molecular property, state, detail-page variant, or possible electron-affinity experiment in CCCBDB has been collected.

A value is never synthesized for an empty table cell. The source can contain blank links as well as blank cells; those are recorded as missing or skipped, never converted into `0`. Zero-valued numerical entries remain valid source data.

### Experimental coverage is a separate audit

Experimental references may appear above calculated tables. Additional species can have experimental data without a calculated affinity table. The importer preserves retrieved experimental records and separately records progress through its experimental-species inventory. Its inventory comes from the official [species group selector](https://cccbdb.nist.gov/getgroupx.asp), using the neutral-only `ion=noion` option, then checks each neutral species' `exp2x.asp?casno=...` page for an EA and verifies the source heading against its identity. This inventory includes atoms and neutral species without calculated affinities. Inspect the source URLs and experimental coverage fields in the manifest to see exactly which inventory and pages were checked. A successfully parsed page without an EA is recorded separately from a missing page.

Use `metadata.complete` and `coverage.experimentalComplete`, `experimentalInventorySpecies`, `experimentalPagesParsed`, `experimentalPagesWithEA`, `experimentalPagesWithoutEA`, and `missingExperimentalSpecies`. The calculated audit has parallel parsed/index counts and a `missingCalculatedSpecies` list. Human-readable `experimentalScope` may additionally describe a snapshot revision. A successful calculated overview import is **not evidence of a complete experimental scan**. A snapshot produced while source pages are inaccessible must retain its incomplete status and identify its missing coverage. The website renders these status flags visibly; it does not infer an absent affinity from a molecule's formula.

The manifest is authoritative for the current counts. It records the included species and records, separate `calculatedSpeciesAudit` and `experimentalSpeciesAudit` entries (including pages with no EA), cached response hashes, and dataset hash. Do not copy a preliminary record count into a scientific claim without checking the final manifest.

### Which energies are represented

| Record type | Meaning and treatment |
| --- | --- |
| Preserved screening reference | Exact historical input from `data.js`; the original paper's method exceptions remain intact |
| Calculated molecular overview | Signed gas-phase EA as printed in the CCCBDB overview, using its unscaled vibrational ZPE convention |
| Experimental reference | Reported experimental EA and its uncertainty, if supplied, with the source's notes and citation when available |
| Atomic affinity | Source EA retained for completeness and numerical comparison; the molecular dissociation criterion does not apply |
| Extreme calculated source value | Original numerical value retained and flagged; it is not clamped, silently removed, or used as a screening default |

The overview molecular energies are not automatically vertical attachment energies. A change of geometry convention, electronic state, spin treatment, resonance treatment, or ZPE correction can change the quantity being compared. Calculated detail pages can also show scaled-ZPE variants. **The overview snapshot does not claim to import every scaled-ZPE variant.** Those detail pages are linked through the source overview and can depend on CCCBDB's session state. The imported `detailPath` is preserved for traceability; an overview `sourceUrl` is the reliable starting point for a visitor.

CCCBDB experimental entries should retain their reported definition. The app does not silently relabel every experimental value as vertical or adiabatic, and does not convert a dissociative attachment energy, ionization energy, LUMO energy, or fragment affinity into a molecular EA.

### Defaults and record selection

`catalog.js` merges original presets with imported species using **CAS identity**. Matching chemical formulas alone do not merge isomers. The historical IDs (`h2s`, `h2`, `o2`, `n2`, `nh3`, `h2o`, `hcl`, and `ch4`) remain stable. Their preserved records have IDs beginning `reference-` and coexist with current imported values, even if the numbers happen to match.

The default **NIST G4 only** policy accepts only exact current molecular G4 records. It chooses one unambiguous, non-extreme value within the numerical bounds. If a published G4 record is absent, ambiguous, or flagged, the input remains blank; there is no experimental, historical, G4MP2, or other-method fallback. A flagged source value remains inspectable, but values outside the bounds cannot yield a screening result.

**Paper references + H₂S extension** explicitly selects the preserved historical presets, including the paper's non-G4 CH₄/H₂O/HCl exceptions and N₂'s historical SI G4 value. **Explore all methods / custom inputs** enables deliberate alternative selections, including experiments and atoms. It still does not select an arbitrary non-G4 calculation automatically. Editing an EA switches to exploration/custom provenance and clears inherited source/range attribution.

No policy averages methods. Selecting an alternative method, basis set, or experimental value produces a corresponding interpretation note and policy label in the result and its exports. The approximate 7 eV trend has not been recalibrated for these substitutions.

New species and molecule–surface pairs are extrapolations even when the default is G4. A G4 label is a method choice, not a physical validity certificate for a particular anion.

### Precision, uncertainties, and source outliers

The numerical `ea` field drives subtraction. `eaText` preserves the source's printed precision, including trailing decimal places. The record details and catalogue display that original value; the large result display is rounded to three decimal places for readability. Rounding the display does not change the arithmetic or the numerical value in catalogue/CSV exports. Where supplied, `uncertaintyText` preserves the printed uncertainty independently of its numerical value. Comparison CSV and text exports retain the model's numerical descriptor and interval endpoints without rounding them to the three-decimal display precision, so a narrow experimental interval does not export as zero width.

When the experimental table and overview have one unambiguous rounding-compatible EA display, the importer can combine the bibliography with the more precise overview value. It keeps `tableEaText`, `tableUncertaintyText`, `overviewUrl`, and `overviewUncertaintyText` so that both displays remain auditable. A table uncertainty printed as `0.000` is flagged as rounded and treated as unknown unless a usable precise source is available. Incompatible source uncertainties remain unknown and flagged rather than silently selecting a confidence interval.

Calculated uncertainties are left `null` when NIST supplies none. Experimental ± values are retained without silently assuming they are standard deviations or share a confidence level with Derry's work-function intervals. The sensitivity arithmetic continues to distinguish a missing range from an explicitly reported zero.

Some CCCBDB source rows contain extraordinary calculated values. The importer marks a source magnitude above **20 eV** with `qualityFlags: ["extreme-source-value"]` and retains its exact sign and source text. Such records remain searchable and downloadable. They cannot be an automatic default and do not produce a calculator assessment outside the app's −20 to +20 eV bound. They should be inspected at the source; no corrected value has been fabricated.

`screeningEligible: false` can also mean that a record belongs to an **atom**. That is a scope distinction: an ordinary atomic affinity can still be selected for a numerical W − EA result. The UI tests the extreme-value flag/magnitude separately from atomic scope. A record inside ±20 eV is not thereby proven physically reliable.

## Metal surface presets

The dataset contains **45 unambiguously identified rows** from Table I of [Derry, Kern and Worth, J. Vac. Sci. Technol. A 33, 060801 (2015)](https://doi.org/10.1116/1.4934685), plus Ru(0001) and Pt(211) from the Gerrits SI, for **47 surface presets**. The numerical Derry rows are in `data.js`. The original article was checked through a [full-text reproduction](https://www.scribd.com/document/800898855/Recommended-values-of-clean-metal-surface-work-functions); dataset links cite its original DOI.

These are clean single-crystal work functions; crystal face and explicitly listed reconstructions are part of each record’s identity. Derry’s uncertainty estimates are approximately **80% intervals**, not standard deviations. Its starred estimates use the aggregate error distribution for sparse measurements; this distinction is preserved in each applicable record’s note. The app does not assign a confidence level to a combined Δ range.

The two Ru facet labels in the retrieved Derry text were ambiguous and are omitted. **Ru(0001) = 5.4 eV** is taken from the unambiguous SI Table S1, with uncertainty left unknown. **Pt(211) = 5.64 eV** is also from Table S1; the SI constructs it using a Pt(111) reference and a calculated LDA facet difference. It is marked as an empirical-plus-theoretical estimate with unknown uncertainty, rather than a separate Derry measurement.

## Arithmetic and interpretation

The model uses `delta = workFunction - affinity`. Thus H₂S/Fe(110) gives **5.07 − (−1.162) = 6.232 eV**. Changing the sign of a negative affinity would answer a different question.

The default threshold is `7`. The default **borderline half-width of 0.25 eV is a design choice in this app** for exploring sensitivity. It is not reported by Gerrits as an error bar, fitted transition width, or uncertainty of the criterion. Users can vary the threshold from 1 to 15 eV and the half-width from 0 to 2 eV; modified thresholds are exploratory settings, not additional findings of the paper.

For clean surfaces the classification is:

1. **Borderline** if the central difference lies within the inclusive interval `[threshold − width, threshold + width]`, or a known input sensitivity range touches or overlaps that interval.
2. **Concern** if the difference lies below the interval without an overlapping known range.
3. **Favorable** if the difference lies above the interval without an overlapping known range.

At exactly the threshold, even a zero-width band remains borderline. Comparisons include a tiny relative numerical tolerance to prevent floating-point roundoff from switching an endpoint classification.

Any `surfaceCondition` other than the exact string `clean`, or `molecularKind: "atom"`, produces **out-of-scope**. Arithmetic is still displayed, but the clean-metal criterion is not applied to a covered, oxidized, or unspecified surface. A correct experimental work function for a modified surface alone does not validate applying this particular benchmark criterion to it. For atoms, the numerical subtraction and supplied uncertainty range are retained but no molecular GGA-performance inference is assigned. Custom inputs explicitly identify whether the species is a molecule or atom.

## Optional ± ranges

An entered ± value is treated as a symmetric input half-width for a **conservative sensitivity calculation**. With both half-widths supplied,

`lower = (W − uW) − (EA + uEA)`

`upper = (W + uW) − (EA − uEA)`

Equivalently the range is `delta ± (uW + uEA)`. The model does not combine values in quadrature or assume independent normal errors. This range is not a statistical confidence interval, even if one input originated as a source confidence interval.

If only one half-width is supplied, the result is explicitly **partial**: it shows sensitivity to that input only. The other contribution is unknown, not physically zero. With neither supplied, `lower` and `upper` are null; an apparently exact zero-width interval is not fabricated. An explicitly entered zero is retained as a user-supplied range.

For H₂S/Fe(110), the Fe uncertainty alone produces **6.192–6.272 eV**. This omits the unknown molecular-affinity uncertainty and should never be described as the total uncertainty on Δ.

## Machine-readable contracts

### Historical reference object

`data.js` exports the same object as browser `window.GGA_DATA` and CommonJS `module.exports`. Top-level fields are `version`, `verifiedOn`, `sources`, `molecules`, and `surfaces`.

- Sources: `id`, `label`, `citation`, `url`.
- Historical molecules: `id`, `label`, `formula`, `name`, `ea`, `uncertainty`, `method`, `sourceId`, `sourceUrl`, `note`.
- Surfaces: `id`, `label`, `element`, `facet`, `workFunction`, `uncertainty`, `sourceId`, `sourceUrl`, `note`.

### CCCBDB snapshot

The restored `data/cccbdb-ea.json` contains `{ metadata, species }`. The versioned `data/cccbdb-ea.json.gz.*.part` files preserve this full JSON using deterministic gzip. In the browser, ordered `data/cccbdb-ea.part-*.js` scripts supply string-interned JSON segments; `data/cccbdb-ea.js` synchronously joins, parses, and expands them as `window.GGA_CCCBDB`. CommonJS `require('./data/cccbdb-ea.js')` loads the same parts and exports the identical object. Consumers receive the full record schema. Classic scripts work with `file://`, requiring no runtime HTTP `fetch`, `eval`, asynchronous decompression, build tool, third-party CDN, or server. Keep all parts and the loader from the same import. The importer updates the marked script block in `index.html` and emits the same ordered tags in `data/cccbdb-scripts.html`.

| Object | Principal fields |
| --- | --- |
| Metadata | `schemaVersion`, `dataset`, `sourceRelease`, `retrievedOn`, `units`, `signConvention`, `sourceUrls`, `counts`, `coverage`, `complete`, `limitations` |
| Species | `id`, `cas`, `casDigits`, `formula`, `name`, `kind` (`molecule` or `atom`), `sourceUrl` where available, `records` |
| Every EA record | `id`, `kind` (`calculated` or `experimental`), signed `ea`, `eaText`, `uncertainty`, `method`, `methodFamily`, `basis`, `sourceUrl`, `zpe`, `definition`, `note` |
| Calculated provenance | `methodId`, `basisId`, `detailPath`, optional `methodDescription`, `qualityFlags`, `screeningEligible` |
| Experimental provenance | `uncertaintyText`, `referenceCode`, `referenceDoi`, `reference`; merged-display audit fields `tableEaText`, `tableUncertaintyText`, `overviewUrl`, `overviewUncertaintyText` when present |

Record IDs are unique **within a species**. Use species ID/CAS plus record ID as a globally meaningful key. Predefined composite methods are identified as such; their basis field must not be interpreted as an ordinary single-basis calculation. Unknown uncertainty is JSON `null`. Source strings and references are rendered as text, not executable HTML.

The audit manifest mirrors metadata and adds source/audit information and the hash of the full JSON dataset. The separate [package manifest](data/cccbdb-package.json) lists ordered browser and binary parts, byte lengths, SHA256 hashes, transport encodings, and reconstructed-file hashes. It does not hash itself, avoiding circular dependencies. Browser part files are at most 400,000 bytes and binary parts at most 300,000 bytes. The restored full JSON and ZIP are local conveniences ignored by Git; all their content remains versioned in the parts.

Raw HTML is not loaded by the application. The versioned `data/cccbdb-source-cache.zip.*.part` files reconstruct a ZIP preserving the **408** successful public source pages supporting this snapshot—192 calculated pages, 214 experimental pages, and two inventories—plus `source-manifest.json`. It contains no credentials or session files. The restore helper verifies every part and complete reconstructed file; the importer checks each archived page against the SHA256 stored in the audit manifest. Missing-cache errors record stable filenames rather than machine-specific paths, allowing the included partial snapshot to be regenerated identically in another directory.

### Runtime merged catalogue

`catalog.js` exports `GGACatalog.create(reference, snapshot, g4Snapshot)`, returning `species`, flattened `{species, record}` pairs in `allRecords`, archive `metadata`, `g4Metadata`, `g4Coverage`, `counts`, and an `available` flag. It does not modify the input objects. Imported species are merged with historical presets by CAS, retaining distinct records and stable historical IDs. When supplied, the G4 snapshot replaces the archive's molecular G4 records, so an older value cannot reappear after a refresh has removed it. Non-G4 and atomic archive records remain separate.

Each runtime species has a strict-G4 `defaultRecordId` or `null`. `defaultRecord(species, policy)` applies the currently selected policy. Records gain a readable `displayMethod` and normalized search text. Search accepts Unicode or ASCII subscripts, species names, and hyphenated or digit-only CAS numbers. `isG4`, `recordAllowed`, `defaultRecord`, `methodLabel`, `normalize`, `matches`, and `matcher` are exported for consistent behavior and tests.

The browser renders 30 catalogue rows at a time. Filters do not change data or collapse method variants. Selecting a catalogue row loads its exact record; manually changing an energy creates a custom input and clears inherited source/range attribution. Editing an atomic value retains the atomic scope unless the user explicitly changes the custom species type.

### Model input and output

`model.js` exports `GGAModel.evaluate(input)` in browsers and CommonJS. Required fields are `workFunction` and `affinity`; optional fields are `workFunctionUncertainty`, `affinityUncertainty`, `threshold`, `borderlineWidth`, `surfaceCondition`, and `molecularKind`. An omitted molecular kind preserves the original molecular behavior; `atom` suppresses the molecular screening interpretation.

All numerical inputs must be finite numbers or valid decimal/scientific-notation strings. Blank required values, booleans, objects, arrays, infinities, and NaN are invalid. Bounds are `0 < W ≤ 20`, `−20 ≤ EA ≤ 20`, and `0 ≤ optional half-width ≤ 10`, all in eV. These are interface safeguards, not physical validation. The source catalogue can contain values outside the model's input bounds; their presence does not change the bounds. Blank, null, or omitted uncertainty fields mean unknown.

The result contains `valid`, an `errors` array, `delta`, `classification`, `label`, `explanation`, `threshold`, `borderlineWidth`, `lower`, `upper`, `uncertaintyComplete`, `uncertaintyKnown`, and `margin`. `margin` is `delta − threshold`. `uncertaintyKnown` is true when at least one valid half-width is supplied; `uncertaintyComplete` is true when both are supplied. A valid arithmetic result does not imply physical validation for the selected pair. On invalid numerical input, result values and classification are null.

### Exports

Full-catalogue JSON is the imported snapshot, with its metadata and completeness flags. Full-catalogue CSV uses the raw imported species/records, preserving their source names and formulas. Selected-species exports additionally include a historical reference record when present; JSON states the current selection and default IDs. Numerical columns are numeric, source-precision columns are textual, and potentially executable spreadsheet text is escaped.

Catalogue and comparison CSV/text exports carry snapshot completeness and calculated/experimental checked-versus-expected counts; the JSON/manifest retain the exact missing-page inventory. Comparison CSV and text summaries use the **selected record**, including EA type, record ID, CAS, method/basis, ZPE, source link, source notes, unknown-versus-known uncertainty, interpretation, and snapshot date/version. They do not silently revert to a species default after another record has been selected. Pinned comparisons are local to the current browser tab and do not alter the dataset.

## Maintenance and validation

The dedicated **`scripts/import_cccbdb_g4.py`** imports only the molecular G4 overview scope. It reuses the established parser in `scripts/import_cccbdb.py`, checks exact method/family/ID/basis, source identity, eV units, unscaled-ZPE declaration, source hashes and dates, and every molecular inventory page. A visible G4 number whose method link cannot be parsed causes a failure rather than a false missing-data claim. Blank cells remain missing; zero is a valid numeric value. HTTP 401/403/429 stops immediately. All pages must pass before any published G4 output is replaced. See [G4_UPDATE_GUIDE.md](G4_UPDATE_GUIDE.md) for the short reproducible workflow.

The source importer is `scripts/import_cccbdb.py`; its dependencies are recorded in `scripts/requirements.txt` (`requests` and `lxml`). Run `python scripts/import_cccbdb.py --help` for the exact options in the checked-out revision. [README.md](README.md) provides installation, cached/offline rebuild, and deployment commands.

The importer checks source identity, eV units, table structure, parseable numerical cells, and duplicate method/basis keys. Successful page parsing is audited against the number of numeric source links. A missing page, unexpected markup, or access-control response must not become an empty successful table. Both source audits are run by default. The normal import fails if required data are missing. An explicitly requested `--offline --allow-partial` run can instead publish the available cached data with `metadata.complete: false`, incomplete audit flags, and exact missing-page lists; `--allow-partial` is rejected for a live network import. The coverage flags must reflect source retrieval and parsing, including the separate experimental audit.

Use cached pages to resume or reproduce work. Keep request rates conservative and stop when NIST reports an access block or temporary ban. The importer uses a global request gap and stops the run on HTTP 429, preserving the cache. A blocked source is a missing-data condition, not a reason to infer numbers, bypass access restrictions, or claim that a partial inventory is complete. Publish all browser parts, compressed JSON parts, source ZIP parts, manifests, and the index script block from the same generation.

From a fresh repository checkout, reproduce the included snapshot without network access:

```sh
python -m pip install -r scripts/requirements.txt
python scripts/restore_cccbdb_files.py
python -m zipfile -e data/cccbdb-source-cache.zip .cache/cccbdb
python scripts/import_cccbdb.py --cache .cache/cccbdb --output data --offline --allow-partial --date 2026-11-28
```

Dependency installation may require network access; restoration, extraction, and the offline importer command do not. The restore helper itself needs only Python's standard library, verifies all input parts before replacing either full file, and accepts `--output` to restore to another directory. Extract the archive only into a fresh cache, or skip extraction when retaining newer cached responses. After NIST permits access, resume the remaining experimental checks using the same path:

```sh
python scripts/import_cccbdb.py --cache .cache/cccbdb --workers 1 --request-interval 10
```

The resume command does not set `--refresh`, so it reuses completed source pages. A complete successful audit is required before the normal importer writes a complete snapshot. If the source stops access again, the existing published data remain intact and the new successful responses remain cached. The exact missing-species list and each checked no-EA result remain auditable.

Changes to historical presets require a precise molecular or clean-surface identity, signed energy, actual method/source, units, and an honest uncertainty field. Preserve surface reconstructions, source precision, experiment/calculation distinctions, and the paper's exceptional constructions. Update the reference version/date only after a corresponding review.

Run the JavaScript tests from the repository root:

```sh
node --test tests/*.test.cjs
```

Run Python importer tests where included:

```sh
python -m unittest discover -s tests -p 'test_*.py'
```

Checks cover signed subtraction, historical examples, threshold and input boundaries, missing versus zero uncertainty, partial sensitivity, clean-surface and atomic scope, CAS/isomer identity, stable defaults, explicit method requirements, extreme-G4 fallback, source precision, snapshot integrity, and browser/CommonJS loading. They validate the implementation and recorded source consistency, not the accuracy of every source calculation or the applicability of the empirical criterion to additional reactions.
