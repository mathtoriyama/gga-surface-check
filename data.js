/* Curated reference data. All energies and uncertainties are in eV.
 * Provenance and limitations are documented in DATA.md.
 * This is a local, versioned snapshot, not a live materials database.
 */
(function (root, factory) {
  'use strict';
  var data = factory();
  if (typeof module === 'object' && module.exports) module.exports = data;
  if (root) root.GGA_DATA = data;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var paperUrl = 'https://doi.org/10.1021/acs.jpclett.0c02452';
  var siUrl = 'https://www.stefanvuckovic.com/fileadmin/user_upload/jz0c02452_si_001.pdf';
  var derryUrl = 'https://doi.org/10.1116/1.4934685';
  var nistUrl = 'https://cccbdb.nist.gov/';
  var methaneUrl = 'https://doi.org/10.1103/PhysRevLett.124.056001';

  var sources = [
    {
      id: 'gerrits-2020',
      label: 'Gerrits et al. (2020)',
      citation: 'N. Gerrits et al., Density Functional Theory for Molecule–Metal Surface Reactions: When Does the Generalized Gradient Approximation Get It Right, and What to Do If It Does Not, J. Phys. Chem. Lett. 11, 10552–10560 (2020). DOI: 10.1021/acs.jpclett.0c02452.',
      url: paperUrl
    },
    {
      id: 'gerrits-2020-si',
      label: 'Gerrits supporting information',
      citation: 'Supporting Information to Gerrits et al. (2020), Section S1.5 (S7–S8), Tables S1 (S25) and S2 (S26).',
      url: siUrl
    },
    {
      id: 'derry-2015',
      label: 'Derry et al. (2015), Table I',
      citation: 'G. N. Derry, M. E. Kern and E. H. Worth, Recommended values of clean metal surface work functions, J. Vac. Sci. Technol. A 33, 060801 (2015), Table I. DOI: 10.1116/1.4934685.',
      url: derryUrl
    },
    {
      id: 'nist-cccbdb',
      label: 'NIST CCCBDB, SRD 101',
      citation: 'NIST Computational Chemistry Comparison and Benchmark Database, Standard Reference Database 101, calculated electron affinities; G4 entries include unscaled vibrational zero-point energy.',
      url: nistUrl
    },
    {
      id: 'ramirez-solis-2020',
      label: 'Ramírez-Solís et al. (2020)',
      citation: 'A. Ramírez-Solís, J. Vigué, G. Hinojosa and H. Saint-Martin, Solving the CH4− Riddle: The Fundamental Role of Spin to Explain Metastable Anionic Methane, Phys. Rev. Lett. 124, 056001 (2020). DOI: 10.1103/PhysRevLett.124.056001.',
      url: methaneUrl
    },
    {
      id: 'gerrits-2022-correction',
      label: 'Gerrits correction (2022)',
      citation: 'N. Gerrits et al., Correction to the 2020 molecule–metal surface reaction paper, J. Phys. Chem. Lett. 13, 10575–10576 (2022). DOI: 10.1021/acs.jpclett.2c03223. The correction concerns nonself-consistent energy convergence; it does not revise the descriptor or input tables.',
      url: 'https://doi.org/10.1021/acs.jpclett.2c03223'
    }
  ];

  var molecules = [
    {
      id: 'h2s', label: 'H₂S · Hydrogen sulfide', formula: 'H₂S', name: 'Hydrogen sulfide',
      ea: -1.162, uncertainty: null, method: 'G4 composite theory; unscaled ZPE included',
      sourceId: 'nist-cccbdb', sourceUrl: 'https://cccbdb.nist.gov/elecaff2x.asp?casno=7783064',
      note: 'Extension using the NIST G4 selection method in SI Section S1.5; H₂S is not an original Table S2 entry. This is a calculated negative electron affinity, not an experimental measurement. Its uncertainty is unquantified.'
    },
    {
      id: 'h2', label: 'H₂ · Hydrogen', formula: 'H₂', name: 'Hydrogen',
      ea: -3.155, uncertainty: null, method: 'G4 composite theory; unscaled ZPE included',
      sourceId: 'gerrits-2020-si', sourceUrl: 'https://cccbdb.nist.gov/elecaff2x.asp?casno=1333740',
      note: 'Exact SI Table S2 value. The NIST G4 overview reproduces it. Negative electron affinities require particular care because the anion is not bound relative to the neutral plus a free electron.'
    },
    {
      id: 'o2', label: 'O₂ · Oxygen', formula: 'O₂', name: 'Oxygen',
      ea: 0.463, uncertainty: null, method: 'G4 composite theory; unscaled ZPE included',
      sourceId: 'gerrits-2020-si', sourceUrl: 'https://cccbdb.nist.gov/elecaff2x.asp?casno=7782447',
      note: 'Exact SI Table S2 value. This is the paper’s calculated G4 value, not an experimental electron affinity.'
    },
    {
      id: 'n2', label: 'N₂ · Nitrogen', formula: 'N₂', name: 'Nitrogen',
      ea: -1.982, uncertainty: null, method: 'G4 composite theory, as reported in SI Table S2',
      sourceId: 'gerrits-2020-si', sourceUrl: siUrl,
      note: 'Exact original SI Table S2 value, retained as a historical snapshot. The current NIST overview does not display a G4 row for N₂, so the source is the supplied SI. No numerical uncertainty is supplied.'
    },
    {
      id: 'nh3', label: 'NH₃ · Ammonia', formula: 'NH₃', name: 'Ammonia',
      ea: -0.897, uncertainty: null, method: 'G4 composite theory; unscaled ZPE included',
      sourceId: 'gerrits-2020-si', sourceUrl: 'https://cccbdb.nist.gov/elecaff2x.asp?casno=7664417',
      note: 'Exact SI Table S2 value. The NIST G4 overview reproduces it. The molecular calculation uncertainty is unquantified.'
    },
    {
      id: 'h2o', label: 'H₂O · Water', formula: 'H₂O', name: 'Water',
      ea: -0.181, uncertainty: null, method: 'CCSD(T)/daug-cc-pVTZ',
      sourceId: 'gerrits-2020-si', sourceUrl: siUrl,
      note: 'Exact SI Table S2 value and one of the paper’s explicit exceptions to G4. Do not relabel this as a G4 result.'
    },
    {
      id: 'hcl', label: 'HCl · Hydrogen chloride', formula: 'HCl', name: 'Hydrogen chloride',
      ea: -0.514, uncertainty: null, method: 'B97D3/aug-cc-pVTZ',
      sourceId: 'gerrits-2020-si', sourceUrl: siUrl,
      note: 'Exact SI Table S2 value and one of the paper’s explicit exceptions to G4. Do not relabel this as a G4 result.'
    },
    {
      id: 'ch4', label: 'CH₄ · Methane', formula: 'CH₄', name: 'Methane',
      ea: -5.75, uncertainty: null, method: 'CCSD(T)/aug-cc-pVQZ; metastable anion energy difference',
      sourceId: 'gerrits-2020-si', sourceUrl: methaneUrl,
      note: 'Exact SI Table S2 value, derived in Section S1.5 from the neutral and metastable anionic exciplex energies reported by Ramírez-Solís et al. (2020). This is the paper’s special methane construction, not a generic G4 affinity.'
    }
  ];

  // [element, facet, work function, stated uncertainty, reconstruction, starred]
  // The two Ru rows of Derry Table I are omitted because the available text
  // rendition does not preserve their Miller indices reliably.
  var derryRows = [
    ['Ag', '100', 4.36, 0.05], ['Ag', '111', 4.53, 0.07], ['Ag', '110', 4.10, 0.15],
    ['Al', '100', 4.31, 0.18, null, true], ['Al', '111', 4.32, 0.06], ['Al', '110', 4.23, 0.13],
    ['Au', '100', 5.22, 0.31, null, true], ['Au', '111', 5.33, 0.06], ['Au', '110', 5.16, 0.22, null, true],
    ['Cu', '100', 4.73, 0.10], ['Cu', '111', 4.90, 0.02], ['Cu', '110', 4.56, 0.10],
    ['Fe', '100', 4.60, 0.33], ['Fe', '111', 4.81, 0.29, null, true], ['Fe', '110', 5.07, 0.04],
    ['Ir', '100', 5.97, 0.23, '1x1'], ['Ir', '100', 5.95, 0.25, '5x1', true],
    ['Ir', '111', 5.78, 0.04], ['Ir', '110', 5.42, 0.32, null, true],
    ['Mo', '100', 4.46, 0.11], ['Mo', '111', 4.37, 0.24], ['Mo', '110', 4.92, 0.05],
    ['Nb', '100', 4.08, 0.17, null, true], ['Nb', '111', 4.37, 0.19, null, true], ['Nb', '110', 4.63, 0.17],
    ['Ni', '100', 5.17, 0.11], ['Ni', '111', 5.24, 0.07], ['Ni', '110', 4.72, 0.13],
    ['Pd', '100', 5.48, 0.23, null, true], ['Pd', '111', 5.67, 0.12], ['Pd', '110', 5.07, 0.20],
    ['Pt', '100', 5.75, 0.13, '1x1'], ['Pt', '100', 5.67, 0.14, '5x1'],
    ['Pt', '111', 5.91, 0.08], ['Pt', '110', 5.53, 0.13],
    ['Rh', '100', 5.30, 0.15], ['Rh', '111', 5.46, 0.09], ['Rh', '110', 4.86, 0.21, null, true],
    ['Ta', '100', 4.10, 0.25, null, true], ['Ta', '111', 3.50, 0.21, null, true], ['Ta', '110', 4.74, 0.09],
    ['W', '100', 4.70, 0.06], ['W', '111', 4.44, 0.03], ['W', '110', 5.44, 0.14], ['W', '211', 4.84, 0.07]
  ];

  var surfaces = derryRows.map(function (row) {
    var reconstruction = row[4];
    var suffix = reconstruction ? ' [' + reconstruction.replace('x', '×') + ']' : '';
    return {
      id: row[0].toLowerCase() + '-' + row[1] + (reconstruction ? '-' + reconstruction : ''),
      label: row[0] + '(' + row[1] + ')' + suffix,
      element: row[0],
      facet: '(' + row[1] + ')' + suffix,
      workFunction: row[2],
      uncertainty: row[3],
      sourceId: 'derry-2015',
      sourceUrl: derryUrl,
      note: 'Recommended clean single-crystal surface value from Derry Table I. The source uncertainty is an approximately 80% interval, not a standard deviation.' +
        (row[5] ? ' The source marks this uncertainty with an asterisk: it is estimated from the aggregate error distribution because only one or two measurements were available.' : '') +
        (reconstruction ? ' Surface reconstruction ' + reconstruction.replace('x', '×') + ' is part of this preset’s identity.' : '')
    };
  });

  surfaces.push({
    id: 'ru-0001', label: 'Ru(0001)', element: 'Ru', facet: '(0001)',
    workFunction: 5.4, uncertainty: null,
    sourceId: 'gerrits-2020-si', sourceUrl: siUrl,
    note: 'Exact SI Table S1 value. The SI supplies no uncertainty. This preset uses the unambiguous Ru(0001) facet printed in the SI; no uncertainty has been inferred from an ambiguously rendered Derry facet label.'
  });
  surfaces.push({
    id: 'pt-211', label: 'Pt(211)', element: 'Pt', facet: '(211)',
    workFunction: 5.64, uncertainty: null,
    sourceId: 'gerrits-2020-si', sourceUrl: siUrl,
    note: 'Exact SI Table S1 value: the Pt(111) reference plus the calculated LDA Pt(211)–Pt(111) difference from SI reference 78. This is an empirical-plus-theoretical estimate, not an independently recommended Derry Table I measurement. The SI supplies no uncertainty.'
  });

  return {
    version: '1.0.0',
    verifiedOn: '2026-11-28',
    sources: sources,
    molecules: molecules,
    surfaces: surfaces
  };
});
