# Data provenance and scientific model

This project implements the numerical screening descriptor **Δ = W − EA**, with all values in **electronvolts (eV)**. It does not run electronic-structure calculations, retrieve live database records, estimate reaction barriers, or predict a probability that a functional will succeed. The preset dataset is a curated snapshot, version **1.0.0**, checked **2026-11-28**.

## Scientific basis

[Gerrits et al., J. Phys. Chem. Lett. 11, 10552–10560 (2020)](https://doi.org/10.1021/acs.jpclett.0c02452), particularly Figure 1 and the discussion around it, associates a difference of about 7 eV with the ability to obtain accurate barriers for dissociative chemisorption using GGA-exchange-based specific-reaction-parameter functionals. This is a screening relationship derived from the systems studied, not a universal theorem, a validation of ordinary PBE for every system above 7 eV, or a direct measure of a barrier height. The app extends this descriptor to additional molecule–surface combinations without claiming that those combinations have been experimentally benchmarked.

The input-selection procedure follows **Section S1.5, pages S7–S8**, of the [supporting information, available from a coauthor’s site](https://www.stefanvuckovic.com/fileadmin/user_upload/jz0c02452_si_001.pdf). That section uses recommended experimental clean-metal work functions and predominantly NIST composite-theory molecular affinities. It explicitly permits a mixed empirical/computational descriptor rather than requiring all inputs to come from one DFT functional. The original molecular and surface tables are on pages S26 and S25, respectively.

The [2022 correction](https://doi.org/10.1021/acs.jpclett.2c03223) clarifies energy-convergence requirements and the quality of nonself-consistent calculations for O₂ + Al(111). It does not replace the W/EA tables or revise the approximate 7 eV screening relationship. The app does not implement the corrected nonself-consistent energy calculations.

## Molecular presets

Seven values below are transcribed exactly from the supplied original SI Table S2. H₂S is an extension using the same NIST G4 source-selection approach. The source table gives no numerical uncertainty for any of these molecular affinities; therefore every molecular `uncertainty` is **null**, not zero.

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

Any `surfaceCondition` other than the exact string `clean` produces **out-of-scope**. Arithmetic is still displayed, but the clean-metal criterion is not applied to a covered, oxidized, or unspecified surface. A correct experimental work function for a modified surface alone does not validate applying this particular benchmark criterion to it.

## Optional ± ranges

An entered ± value is treated as a symmetric input half-width for a **conservative sensitivity calculation**. With both half-widths supplied,

`lower = (W − uW) − (EA + uEA)`

`upper = (W + uW) − (EA − uEA)`

Equivalently the range is `delta ± (uW + uEA)`. The model does not combine values in quadrature or assume independent normal errors. This range is not a statistical confidence interval, even if one input originated as a source confidence interval.

If only one half-width is supplied, the result is explicitly **partial**: it shows sensitivity to that input only. The other contribution is unknown, not physically zero. With neither supplied, `lower` and `upper` are null; an apparently exact zero-width interval is not fabricated. An explicitly entered zero is retained as a user-supplied range.

For H₂S/Fe(110), the Fe uncertainty alone produces **6.192–6.272 eV**. This omits the unknown molecular-affinity uncertainty and should never be described as the total uncertainty on Δ.

## Machine-readable contract

`data.js` exports the same object as browser `window.GGA_DATA` and CommonJS `module.exports`. Top-level fields are `version`, `verifiedOn`, `sources`, `molecules`, and `surfaces`.

- Sources: `id`, `label`, `citation`, `url`.
- Molecules: `id`, `label`, `formula`, `name`, `ea`, `uncertainty`, `method`, `sourceId`, `sourceUrl`, `note`.
- Surfaces: `id`, `label`, `element`, `facet`, `workFunction`, `uncertainty`, `sourceId`, `sourceUrl`, `note`.

`model.js` exports `GGAModel.evaluate(input)` in browsers and CommonJS. Required fields are `workFunction` and `affinity`; optional fields are `workFunctionUncertainty`, `affinityUncertainty`, `threshold`, `borderlineWidth`, and `surfaceCondition`.

All numerical inputs must be finite numbers or valid decimal/scientific-notation strings. Blank required values, booleans, objects, arrays, infinities, and NaN are invalid. Bounds are `0 < W ≤ 20`, `−20 ≤ EA ≤ 20`, and `0 ≤ optional half-width ≤ 10`, all in eV. These bounds are interface safeguards, not claims about the physical scope of the paper. Blank, null, or omitted uncertainty fields mean unknown.

The result contains `valid`, an `errors` array, `delta`, `classification`, `label`, `explanation`, `threshold`, `borderlineWidth`, `lower`, `upper`, `uncertaintyComplete`, `uncertaintyKnown`, and `margin`. `margin` is `delta − threshold`. `uncertaintyKnown` is true when at least one valid half-width is supplied; `uncertaintyComplete` is true when both are supplied. A valid calculation does not imply the scientific model has been validated for the selected pair. On invalid input, numerical result fields and classification are null.

## Maintenance and validation

Adding a preset requires a precise species or clean-surface identity, signed energy, method/source, units, and an honest uncertainty field. Preserve reconstructions, source rounding, and distinctions among experiment, composite calculations, and special constructions. Check new molecular values against the same definition before using them in a cross-system comparison; do not silently substitute a LUMO or atom affinity. Update `version` and `verifiedOn` after an actual data review.

Run `node --test tests/model.test.cjs` from the project root. Tests cover signed subtraction, benchmark examples, threshold boundaries, input validation, missing versus explicit-zero uncertainty, interval overlap, partial ranges, surface scope, preset identities, exceptional molecular methods, and browser/CommonJS loading. These tests verify the implementation and recorded data consistency; they do not constitute physical validation of new molecule–metal reactions.
