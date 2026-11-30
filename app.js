/* GGA Surface Check: local browser UI. No network calls, analytics, or storage. */
(function () {
  'use strict';

  const $ = id => document.getElementById(id);
  const referenceData = window.GGA_DATA;
  const model = window.GGAModel;
  const catalogAPI = window.GGACatalog;
  if (!referenceData || !model || !catalogAPI) {
    $('load-error').hidden = false;
    return;
  }

  const snapshot = window.GGA_CCCBDB;
  const g4Snapshot = window.GGA_CCCBDB_G4;
  const catalog = catalogAPI.create(referenceData, snapshot, g4Snapshot);
  const data = { ...referenceData, molecules: catalog.species };
  $('catalog-load-error').hidden = catalog.available;
  const molecules = new Map(data.molecules.map(item => [item.id, item]));
  const surfaces = new Map(data.surfaces.map(item => [item.id, item]));
  const sources = new Map(data.sources.map(item => [item.id, item]));
  const state = { moleculeId: 'h2s', surfaceId: 'fe-110', comparisons: [], nextComparisonId: 1, referenceType: 'molecules', current: null, recordId: null, referencePage: 0, eaPolicy: 'g4' };
  const policyLabels = {g4:'NIST G4 only',paper:'Paper references + H₂S extension',explore:'Explore all methods / custom inputs'};
  const fields = {
    molecule: $('molecule-select'), surface: $('surface-select'), affinity: $('affinity'), workFunction: $('work-function'),
    affinityUncertainty: $('ea-uncertainty'), workFunctionUncertainty: $('wf-uncertainty'),
    threshold: $('threshold'), borderlineWidth: $('borderline-width'), surfaceCondition: $('surface-condition')
  };
  const colors = { concern: '#edb475', favorable: '#83dac4', borderline: '#c2b6ff', 'out-of-scope': '#c0cbd5', invalid: '#c0cbd5' };
  const labels = { concern: 'GGA concern', favorable: 'GGA favorable regime', borderline: 'Borderline / sensitive', 'out-of-scope': 'Outside criterion scope' };
  let toastTimer;

  function text(id, value) { $(id).textContent = value; }
  function decimal(value, places = 3) { return Number(value).toFixed(places).replace(/^-0(?=\.0+$)/, '0'); }
  function signed(value, places = 3) { return decimal(value, places).replace('-', '−'); }
  function sensitivityRange(lower, upper, separator = ' to ') {
    const halfWidth = (upper - lower) / 2;
    // Keep ordinary ranges concise, but resolve small experimental half-widths.
    const places = halfWidth > 0 ? Math.min(8, Math.max(3, Math.ceil(-Math.log10(halfWidth) - 1e-10))) : 3;
    const low = signed(lower, places), high = signed(upper, places);
    // At the eight-decimal display limit, retain a nonzero width explicitly.
    if (halfWidth > 0 && low === high) return signed(lower + halfWidth, 8) + ' ± ' + halfWidth.toExponential(2).replace('e-', 'e−');
    return low + separator + high;
  }
  function optional(value) { return value === '' ? null : Number(value); }
  const normalize = catalogAPI.normalize;
  function shortSource(record) { return sources.get(record.sourceId)?.label || 'User-supplied value'; }
  function conditionLabel(condition) { return { clean: 'Clean, bare metal', covered: 'Oxidized or adsorbate-covered', unknown: 'Other interface / unknown' }[condition] || condition; }

  function link(label, href) {
    const a = document.createElement('a');
    a.textContent = label;
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    return a;
  }

  function populateSelectors() {
    populateMoleculeOptions();
    for (const [id,key] of [['data-method','method'],['data-basis','basis']]) {
      const values = [...new Set(catalog.allRecords.map(item => item.record[key]).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
      for (const value of values) $(id).add(new Option(value,value));
    }
    $('data-kind').value = 'calculated';
    $('data-method').value = 'G4';
    const grouped = new Map();
    for (const item of [...data.surfaces].sort((a, b) => a.label.localeCompare(b.label))) {
      if (!grouped.has(item.element)) {
        const group = document.createElement('optgroup');
        group.label = item.element;
        grouped.set(item.element, group);
        fields.surface.append(group);
      }
      grouped.get(item.element).append(new Option(item.label, item.id));
    }
    fields.surface.add(new Option('Custom value…', 'custom'));
  }

  function activeRecord() {
    const species = molecules.get(state.moleculeId);
    return species?.records.find(record => record.id === state.recordId && catalogAPI.recordAllowed(species,record,state.eaPolicy)) || null;
  }

  function setPolicy(policy) {
    state.eaPolicy = Object.hasOwn(policyLabels,policy) ? policy : 'g4';
    $('ea-policy').value = state.eaPolicy;
    $('include-atoms').disabled = state.eaPolicy !== 'explore';
    if (state.eaPolicy !== 'explore') $('include-atoms').checked = false;
    $('ea-record-search').placeholder = state.eaPolicy === 'g4' ? 'Filter G4 records…' : 'Filter method or basis set…';
    text('ea-policy-note',{
      g4:'Exact G4 composite calculations from NIST, with unscaled ZPE. No substitute method or experimental fallback. Entries marked unavailable require another explicitly selected policy.',
      paper:'Historical Gerrits Table S2 values, including its non-G4 exceptions, plus the separate H₂S G4 extension. These values are kept apart from the current NIST G4 dataset.',
      explore:'Choose another reported method explicitly, or provide a sourced custom value. The paper’s ~7 eV trend has not been recalibrated for alternative inputs.'
    }[state.eaPolicy]);
  }

  function activeMolecule() {
    const species = molecules.get(state.moleculeId), record = activeRecord();
    if (!species || !record) return null;
    const { records, searchText, ...identity } = species;
    const { id: recordId, kind: eaKind, searchText: ignored, ...value } = record;
    return { ...identity, ...value, id: species.id, kind: species.kind, recordId, eaKind,
      method: record.displayMethod || record.method, scopeNote: recordContext(species,record) };
  }

  function extremeSource(record) { return Boolean(record && ((record.qualityFlags || []).includes('extreme-source-value') || Math.abs(record.ea) > 20)); }

  function missingG4Context(species) {
    const identity = item => item.casDigits === species.casDigits || item.id === species.id;
    if ((catalog.g4Coverage.missingG4Molecules || []).some(identity)) return 'The audited CCCBDB overview for this species has no published numeric G4 EA.';
    if ((catalog.g4Coverage.unparsedPages || []).some(identity)) return 'The G4 audit could not retrieve or parse this species’ overview; its G4 coverage is unresolved.';
    if (g4Snapshot) return 'This species belongs to the broader archive but is not in the audited calculated-EA index. The G4 snapshot has no published overview EA for it.';
    return 'This loaded snapshot supplies no verified molecular G4 EA for this species. The separate G4 coverage audit is unavailable.';
  }

  function recordContext(species,record) {
    if (!record && state.eaPolicy === 'g4') {
      if (species.records.some(catalogAPI.isG4)) return 'The listed G4 result has a source anomaly or requires an explicit record choice. Inspect its provenance; no alternative method is substituted.';
      return missingG4Context(species)+' NIST G4 mode leaves EA blank. Paper-reference mode may supply a historical value; exploration permits an explicitly selected alternative.';
    }
    if (!record && state.eaPolicy === 'paper') return 'This species has no paper-reference preset. Select NIST G4 mode or choose a sourced alternative in exploration mode.';
    if (!species.records.length) return 'CCCBDB lists this species but supplies no numerical EA in the imported tables. A sourced custom value is required.';
    if (extremeSource(record)) return 'Extreme value retained exactly as printed in CCCBDB. It is outside the calculator’s −20 to +20 eV input safeguard and is unavailable for screening; inspect the original calculation.';
    if (species.kind === 'atom') return 'Atomic affinity: a numerical W − EA comparison only. The molecule–metal dissociative-chemisorption criterion does not apply to atoms.';
    if (!record) return 'No usable automatic default is available. Choose a calculated record explicitly and inspect its method and basis set.';
    if (record.kind === 'reference') return species.id === 'h2s' ? 'Preserved H₂S extension using the paper’s G4 selection approach. This pair is an extrapolation of the screening criterion.' : 'Original screening input retained from the Gerrits supporting information, including its stated method and exceptions.';
    if (record.kind === 'experimental') return 'Experimental EA selected. The paper mainly used calculated affinities; this is an alternative input, and the ~7 eV trend has not been recalibrated for this choice.';
    if (catalogAPI.isG4(record)) {
      let note = 'CCCBDB G4 composite input, including unscaled ZPE. G4 is a composite method with a predefined protocol, not a basis set. Applying the criterion to an additional species or pair is an extrapolation.';
      if (species.id === 'ch4') note += ' Methane is a paper exception: its Table S2 value is −5.750 eV from a different calculation, whereas this NIST G4 value is −0.603 eV. Select paper-reference mode to reproduce that input.';
      return note;
    }
    return 'Alternative calculated EA selected. Method and basis set can change W − EA substantially; the paper’s ~7 eV trend has not been recalibrated for this choice.';
  }

  function populateMoleculeOptions() {
    const query = $('molecule-search').value;
    const includeAtoms = state.eaPolicy === 'explore' && $('include-atoms').checked;
    const rows = data.molecules.filter(item => (includeAtoms || item.kind !== 'atom') &&
      (state.eaPolicy !== 'paper' || item.records.some(record=>record.kind==='reference')) && catalogAPI.matches(item.searchText,query));
    fields.molecule.replaceChildren();
    const selected = molecules.get(state.moleculeId);
    if (selected && !rows.includes(selected)) {
      const group = document.createElement('optgroup'); group.label = 'Current selection';
      group.append(new Option(selected.label,selected.id)); fields.molecule.append(group);
    }
    const groups = new Map();
    for (const item of rows) {
      const title = item.kind === 'atom' ? 'Atoms · numerical comparison only' : state.eaPolicy === 'g4' ?
        (catalogAPI.defaultRecord(item,'g4') ? 'Published NIST G4 EA available' : item.records.some(catalogAPI.isG4) ? 'NIST G4 · source anomaly / inspect' : 'No published G4 EA in snapshot') :
        item.records.some(r=>r.kind==='reference') ? 'Paper presets + H₂S extension' : 'CCCBDB molecules';
      if (!groups.has(title)) {const group=document.createElement('optgroup');group.label=title;groups.set(title,group);fields.molecule.append(group);}
      groups.get(title).append(new Option(item.label + (item.cas ? ' · '+item.cas : '') + (state.eaPolicy === 'g4' && !item.records.some(catalogAPI.isG4) ? ' · G4 unavailable' : ''),item.id));
    }
    fields.molecule.add(new Option('Custom value…','custom'));
    fields.molecule.value = state.moleculeId;
    text('molecule-search-status',rows.length.toLocaleString()+' matching species');
  }

  function recordLabel(record) {
    const type = {reference:'Screening preset',experimental:'Experimental',calculated:'Calculated'}[record.kind] || record.kind;
    return (extremeSource(record) ? 'Flagged source value · ' : '') + type + ' · ' + (record.displayMethod || record.method) + ' · ' + (record.eaText ?? String(record.ea)) + ' eV';
  }

  function populateRecordOptions() {
    const species = molecules.get(state.moleculeId), select = $('ea-record-select');
    select.replaceChildren();
    if (!species) return;
    const allowed = species.records.filter(record=>catalogAPI.recordAllowed(species,record,state.eaPolicy));
    select.disabled = allowed.length === 0;
    select.add(new Option('Choose an EA record…',''));
    const match = catalogAPI.matcher($('ea-record-search').value);
    const rows = allowed.filter(record => match(record.searchText));
    const current = activeRecord();
    if (current && !rows.includes(current)) {
      const group=document.createElement('optgroup');group.label='Current selection';group.append(new Option(recordLabel(current),current.id));select.append(group);
    }
    const groups = new Map();
    for (const record of rows) {
      const title = {reference:'Preserved screening preset',experimental:'Experimental values',calculated:'Calculated values'}[record.kind] || record.kind;
      if (!groups.has(title)) {const group=document.createElement('optgroup');group.label=title;groups.set(title,group);select.append(group);}
      groups.get(title).append(new Option(recordLabel(record),record.id));
    }
    select.value = state.recordId || '';
    text('ea-selection-note',current ? rows.length.toLocaleString()+' matching records · '+allowed.length.toLocaleString()+' allowed by '+policyLabels[state.eaPolicy]+'.' : recordContext(species,null));
  }

  function chooseRecord(id) {
    const species = molecules.get(state.moleculeId);
    const record = species?.records.find(item=>item.id===id && catalogAPI.recordAllowed(species,item,state.eaPolicy));
    state.recordId = record ? record.id : null;
    fields.affinity.value = record ? record.ea : '';
    fields.affinityUncertainty.value = record ? record.uncertainty ?? '' : '';
    populateRecordOptions();
    refreshSourceLines();
  }

  function chooseMolecule(id,recordId) {
    const previous = activeMolecule();
    if (id === 'custom') {
      setPolicy('explore');
      if (previous) $('custom-molecule').value = previous.formula;
      $('custom-molecule-kind').value = molecules.get(state.moleculeId)?.kind || $('custom-molecule-kind').value || 'molecule';
      fields.affinityUncertainty.value = '';
      $('custom-molecule-source').value = '';
      state.recordId = null;
    } else if (!molecules.has(id)) return;
    state.moleculeId = id;
    if (molecules.get(id)?.kind === 'atom') $('include-atoms').checked = true;
    populateMoleculeOptions();
    $('custom-molecule-wrap').hidden = id !== 'custom';
    $('ea-record-controls').hidden = id === 'custom';
    $('ea-provenance').hidden = id === 'custom';
    $('ea-record-search').value = '';
    if (id !== 'custom') chooseRecord(recordId || catalogAPI.defaultRecord(molecules.get(id),state.eaPolicy)?.id);
    else refreshSourceLines();
    $('download-species-json').disabled = id === 'custom';
    $('download-species-csv').disabled = id === 'custom';
  }

  function chooseSurface(id) {
    if (id === 'custom') {
      const previous = surfaces.get(state.surfaceId);
      if (previous) $('custom-surface').value = previous.label;
      fields.workFunctionUncertainty.value = '';
      $('custom-surface-source').value = '';
    } else {
      const item = surfaces.get(id);
      if (!item) return;
      fields.workFunction.value = item.workFunction;
      fields.workFunctionUncertainty.value = item.uncertainty ?? '';
    }
    state.surfaceId = id;
    fields.surface.value = id;
    $('custom-surface-wrap').hidden = id !== 'custom';
    refreshSourceLines();
  }

  function refreshSourceLines() {
    const molecule = activeMolecule();
    const species = molecules.get(state.moleculeId);
    const surface = surfaces.get(state.surfaceId);
    const moleculeLine = $('molecule-source');
    const surfaceLine = $('surface-source');
    moleculeLine.replaceChildren();
    surfaceLine.replaceChildren();
    if (molecule) {
      moleculeLine.append(document.createTextNode(molecule.method + ' · '), link('View source', molecule.sourceUrl));
      moleculeLine.title = molecule.note;
    } else {
      moleculeLine.textContent = species ? 'Choose an EA record to load its value and provenance.' : 'Custom input · method and reliability supplied by you';
      moleculeLine.removeAttribute('title');
    }
    const details = $('ea-record-details'); details.replaceChildren();
    if (molecule) {
      const entries = [['Species',species.name + (species.cas ? ' · CAS '+species.cas : '')],['Value type',{reference:'Preserved screening preset',experimental:'Experimental',calculated:'Calculated'}[molecule.eaKind]],['Method / basis',molecule.method],['Method details',molecule.methodDescription],['Definition',molecule.definition],['Reported EA',(activeRecord().eaText ?? String(molecule.ea))+' eV'],['Reported ±',molecule.uncertainty === null ? 'Not reported; uncertainty unknown' : (molecule.uncertaintyText ?? String(molecule.uncertainty))+' eV'],['ZPE convention',molecule.zpe || 'See the source and record notes'],['Reference code',molecule.referenceCode || molecule.referenceId],['Reference DOI',molecule.referenceDoi],['Experimental-table EA text',molecule.tableEaText ? molecule.tableEaText+' eV' : ''],['Experimental-table uncertainty text',molecule.tableUncertaintyText ? molecule.tableUncertaintyText+' eV' : ''],['Overview uncertainty text',molecule.overviewUncertaintyText ? molecule.overviewUncertaintyText+' eV' : ''],['Reference',typeof molecule.reference === 'string' ? molecule.reference : molecule.reference ? JSON.stringify(molecule.reference) : 'See linked source'],['Source notes',molecule.note],['Screening interpretation',molecule.scopeNote]];
      const list=document.createElement('dl');
      for (const [title,value] of entries) {if(!value)continue;const dt=document.createElement('dt');dt.textContent=title;const dd=document.createElement('dd');dd.textContent=value;list.append(dt,dd);}
      if (molecule.overviewUrl) {const dt=document.createElement('dt');dt.textContent='Precision source';const dd=document.createElement('dd');dd.append(link('CCCBDB overview',molecule.overviewUrl));list.append(dt,dd);}
      details.append(list);
    } else if (species) details.textContent = recordContext(species,null);
    if (surface) {
      const kind = surface.id === 'pt-211' ? 'Empirical + LDA estimate · ' : 'Recommended clean-surface value · ';
      surfaceLine.append(document.createTextNode(kind), link('View source', surface.sourceUrl));
      surfaceLine.title = surface.note;
    } else {
      surfaceLine.textContent = 'Custom input · provide the work function for this facet';
      surfaceLine.removeAttribute('title');
    }
  }

  function readInput() {
    return {
      workFunction: fields.workFunction.value, affinity: fields.affinity.value,
      workFunctionUncertainty: fields.workFunctionUncertainty.value, affinityUncertainty: fields.affinityUncertainty.value,
      threshold: fields.threshold.value, borderlineWidth: fields.borderlineWidth.value,
      surfaceCondition: fields.surfaceCondition.value, molecularKind: state.moleculeId === 'custom' ? $('custom-molecule-kind').value : molecules.get(state.moleculeId)?.kind || 'molecule'
    };
  }

  function currentRecord(result) {
    const selectedMolecule = activeMolecule();
    const selectedSurface = surfaces.get(state.surfaceId);
    const molecule = selectedMolecule ? { ...selectedMolecule } : {
      id: 'custom', kind: $('custom-molecule-kind').value, formula: $('custom-molecule').value.trim() || 'Custom molecule',
      name: $('custom-molecule').value.trim() || 'Custom molecule', method: 'User-supplied value',
      sourceId: null, sourceUrl: $('custom-molecule-source').value.trim(), note: 'Custom numerical input; method and uncertainty have not been verified by this app.'
    };
    const surface = selectedSurface ? { ...selectedSurface } : {
      id: 'custom', label: $('custom-surface').value.trim() || 'Custom surface',
      sourceId: null, sourceUrl: $('custom-surface-source').value.trim(), note: 'Custom numerical input; method and uncertainty have not been verified by this app.'
    };
    return {
      result, molecule, surface, system: molecule.formula + ' + ' + surface.label,
      eaPolicy: state.eaPolicy,
      eaSnapshotDate: selectedMolecule ? activeRecord()?.retrievedOn || (catalogAPI.isG4(activeRecord()) && molecule.kind !== 'atom' ? catalog.g4Metadata.retrievedOn : molecule.eaKind === 'reference' ? data.verifiedOn : catalog.metadata.retrievedOn) || null : null,
      workFunction: Number(fields.workFunction.value), affinity: Number(fields.affinity.value),
      workFunctionUncertainty: optional(fields.workFunctionUncertainty.value), affinityUncertainty: optional(fields.affinityUncertainty.value),
      surfaceCondition: fields.surfaceCondition.value, createdAt: new Date().toISOString(),
      customInputs: !selectedMolecule || !selectedSurface,
      customCriterion: Math.abs(result.threshold - 7) > 1e-10,
      customRanges: (selectedSurface && optional(fields.workFunctionUncertainty.value) !== selectedSurface.uncertainty) || (selectedMolecule && optional(fields.affinityUncertainty.value) !== selectedMolecule.uncertainty)
    };
  }

  function uncertaintyNote(record) {
    const r = record.result;
    if (!r.uncertaintyKnown) return 'No input ranges supplied. The uncertainty of this estimate remains unquantified.';
    if (!r.uncertaintyComplete) {
      const known = record.workFunctionUncertainty !== null ? 'the work function' : 'the electron affinity';
      const unknown = record.workFunctionUncertainty === null ? 'work-function' : 'molecular';
      return 'Partial sensitivity only: includes ' + known + ' range; ' + unknown + ' uncertainty is unknown. Not a combined confidence interval.';
    }
    return 'Sensitivity interval from the sum of the supplied ± ranges. It is not a statistically combined confidence interval and does not bound model error.';
  }

  function renderResult() {
    const result = model.evaluate(readInput());
    if (extremeSource(activeRecord())) {result.valid=false;result.errors=['This flagged CCCBDB value is retained for traceability but is outside the calculator’s −20 to +20 eV safeguard. Inspect its source; select another record for screening.'];}
    const errors = $('input-errors');
    errors.hidden = result.valid;
    for (const input of [fields.workFunction, fields.affinity, fields.threshold, fields.borderlineWidth, fields.workFunctionUncertainty, fields.affinityUncertainty]) {
      input.removeAttribute('aria-invalid');
    }
    for (const id of ['add-comparison', 'copy-result', 'download-result']) $(id).disabled = !result.valid;
    if (!result.valid) {
      state.current = null;
      if (molecules.has(state.moleculeId) && !activeRecord()) result.errors = [recordContext(molecules.get(state.moleculeId),null)];
      const list = document.createElement('ul');
      for (const error of result.errors) { const li = document.createElement('li'); li.textContent = error; list.append(li); }
      errors.replaceChildren(list);
      for (const input of [fields.workFunction, fields.affinity, fields.threshold, fields.borderlineWidth, fields.workFunctionUncertainty, fields.affinityUncertainty]) {
        if (!input.checkValidity()) input.setAttribute('aria-invalid', 'true');
      }
      $('result-panel').dataset.status = 'invalid';
      text('descriptor-value', '—'); text('result-title', 'Check your inputs'); text('equation', 'W − Eea');
      text('status-label', 'A valid input is needed'); text('status-symbol', '!');
      text('status-explanation', 'Enter a work function and electron affinity, and check the ranges shown in the input panel.');
      text('distance-label', '—'); text('interval-value', '—'); text('provenance-label', '—');
      text('uncertainty-note', 'No assessment is available until the inputs are valid.');
      text('guidance-text', 'Enter valid inputs to evaluate the screening descriptor.');
      $('criterion-chart').replaceChildren(); $('energy-chart').replaceChildren();
      text('ea-result-note','');
      $('negative-ea-note').hidden = true;
      return;
    }
    errors.replaceChildren();
    const record = currentRecord(result);
    state.current = record;
    const kind = result.classification;
    const atomic = record.molecule.kind === 'atom';
    $('result-panel').dataset.status = kind;
    text('result-title', record.system);
    text('descriptor-value', signed(result.delta));
    text('equation', decimal(record.workFunction) + ' − (' + signed(record.affinity) + ') = ' + signed(result.delta) + ' eV');
    text('criterion-label', record.customCriterion ? 'Exploratory criterion · ' + decimal(result.threshold, 2) + ' eV' : 'Gerrits criterion · ~7 eV');
    text('status-label', record.customCriterion && kind !== 'out-of-scope' ? ({ concern: 'Below your criterion', favorable: 'Above your criterion', borderline: 'Near your criterion' })[kind] : labels[kind]);
    text('status-symbol', ({ concern: '!', favorable: '✓', borderline: '≈', 'out-of-scope': 'i' })[kind]);
    let explanation = {
      concern: 'This pair falls in the regime associated with greater difficulty for GGA reaction barriers. Benchmark the barrier before relying on a GGA result.',
      favorable: 'This pair falls in the more favorable regime for GGA-exchange-based reaction barriers. A particular functional still needs validation.',
      borderline: 'The value or its supplied range touches the near-criterion band. Small input changes could change the assessment.',
      'out-of-scope': 'The numerical difference is shown, but this surface condition is outside the clean-metal criterion. No GGA assessment is assigned.'
    }[kind];
    if (atomic) explanation = 'The numerical W − EA difference is shown. Atomic species are outside the molecule–metal dissociative-chemisorption criterion, so no GGA assessment is assigned.';
    if (record.customCriterion && kind !== 'out-of-scope') explanation = 'This comparison uses your exploratory threshold. The paper’s empirical trend applies to approximately 7 eV; this setting has not been validated.';
    text('status-explanation', explanation);
    const distance = Math.abs(result.margin);
    text('distance-label', distance < 1e-10 ? 'At the criterion' : decimal(distance, 2) + ' eV ' + (result.margin < 0 ? 'below' : 'above'));
    text('interval-value', result.uncertaintyKnown ? sensitivityRange(result.lower, result.upper) + ' eV' : 'Not quantified');
    let provenance = record.customInputs ? 'Includes custom input' : policyLabels[record.eaPolicy];
    if (record.surface.id === 'pt-211') provenance += ' · derived W';
    if (record.customRanges) provenance += ' · edited range';
    text('provenance-label', provenance);
    text('uncertainty-note', uncertaintyNote(record));
    text('ea-result-note',record.molecule.scopeNote || (atomic ? 'Atomic affinity supplied by you; numerical comparison only.' : 'Custom electron-affinity input. Its method, definition and reliability are supplied by you.'));
    text('criterion-note', 'Near-criterion band: ±' + decimal(result.borderlineWidth, 2) + ' eV, chosen for this app. ' + (record.customCriterion ? 'Custom criterion; the paper’s reference is ~7 eV.' : 'Empirical screen for dissociative-chemisorption barriers.'));
    const guidance = {
      concern: 'Prioritize a benchmark for the transition state and the relevant reaction pathway. The paper connects the difficult regime with charge-transfer and delocalization errors; the descriptor alone cannot quantify an error or choose a replacement functional.',
      favorable: 'A GGA-exchange-based description may be a reasonable starting point. The paper’s successful systems often used specific-reaction-parameter functionals, so this is not a blanket endorsement of PBE or a guarantee for a new pair.',
      borderline: 'Check the electron-affinity method, surface orientation, and input uncertainties. Compare nearby values and benchmark the barrier instead of treating ~7 eV as a sharp physical boundary.',
      'out-of-scope': 'The surface condition changes the applicability of the criterion. Use a method and benchmark appropriate to the actual interface; a substituted work function alone does not establish GGA reliability.'
    }[kind];
    text('guidance-text', record.customCriterion && kind !== 'out-of-scope' ? 'You are exploring a user-chosen threshold. Reset the criterion to 7 eV to return to the paper’s reference, and keep any inference about GGA performance tied to its original scope.' : guidance);
    if (atomic) text('guidance-text','Use atomic affinities as reference data or for a numerical energy comparison. The molecular dissociation benchmark does not establish a GGA-performance interpretation for atomic adsorption.');
    $('negative-ea-note').hidden = record.affinity >= 0;
    renderCriterion(record);
    renderEnergy(record);
  }

  const svgNS = 'http://www.w3.org/2000/svg';
  function svgNode(tag, attributes, content) {
    const el = document.createElementNS(svgNS, tag);
    for (const [name, value] of Object.entries(attributes || {})) el.setAttribute(name, value);
    if (content !== undefined) el.textContent = content;
    return el;
  }
  function svgText(svg, x, y, value, options = {}) { svg.append(svgNode('text', { x, y, 'font-size': 14, fill: '#637d91', ...options }, value)); }
  function svgLine(svg, x1, y1, x2, y2, options = {}) { svg.append(svgNode('line', { x1, y1, x2, y2, stroke: '#a7bbca', 'stroke-width': 1.5, ...options })); }
  function renderCriterion(record) {
    const svg = $('criterion-chart'); svg.replaceChildren();
    const r = record.result, t = r.threshold, band = r.borderlineWidth;
    const min = Math.min(0, Math.floor(Math.min(r.delta - .7, r.lower ?? r.delta, t - band) / 2) * 2);
    const max = Math.max(12, Math.ceil(Math.max(r.delta + .7, r.upper ?? r.delta, t + band) / 2) * 2);
    const left = 21, width = 558, y = 41;
    const x = value => left + (value - min) / (max - min) * width;
    const accent = colors[r.classification];
    const isScope = r.classification === 'out-of-scope';
    svg.setAttribute('aria-label', 'Descriptor ' + decimal(r.delta) + ' eV; selected criterion ' + decimal(t) + ' eV with an app-defined ±' + band + ' eV band.' + (isScope ? ' The clean-surface interpretation does not apply.' : ''));
    svg.append(svgNode('rect', { x: left, y, width, height: 12, rx: 6, fill: '#35495b' }));
    if (!isScope) {
      svg.append(svgNode('rect', { x: left, y, width: x(t) - left, height: 12, rx: 6, fill: '#9c734c' }));
      svg.append(svgNode('rect', { x: x(t), y, width: left + width - x(t), height: 12, rx: 6, fill: '#4c8a7c' }));
      if (band > 0) svg.append(svgNode('rect', { x: x(t - band), y: y - 4, width: x(t + band) - x(t - band), height: 20, rx: 3, fill: '#a295d4', opacity: .65 }));
    }
    if (r.uncertaintyKnown && r.upper > r.lower) {
      svgLine(svg, x(r.lower), 32, x(r.upper), 32, { stroke: accent, 'stroke-width': 3 });
      svgLine(svg, x(r.lower), 27, x(r.lower), 37, { stroke: accent });
      svgLine(svg, x(r.upper), 27, x(r.upper), 37, { stroke: accent });
    }
    svgLine(svg, x(t), 30, x(t), 65, { stroke: '#dae4ec', 'stroke-width': 1.4, 'stroke-dasharray': '3 3' });
    svgLine(svg, x(r.delta), 18, x(r.delta), 63, { stroke: accent, 'stroke-width': 2 });
    svg.append(svgNode('circle', { cx: x(r.delta), cy: 47, r: 7, fill: accent, stroke: '#172838', 'stroke-width': 2.5 }));
    svgText(svg, Math.min(555, Math.max(45, x(r.delta))), 13, decimal(r.delta), { fill: accent, 'text-anchor': 'middle', 'font-size': 14, 'font-weight': 600 });
    for (let i = 0; i <= 4; i++) {
      const value = min + (max - min) * i / 4;
      svgText(svg, x(value), 80, Number.isInteger(value) ? String(value) : decimal(value, 1), { fill: '#a8bdcd', 'text-anchor': 'middle', 'font-size': 13 });
    }
    svgText(svg, left, 102, 'Lower descriptor', { fill: '#98b0c2', 'font-size': 12 });
    svgText(svg, left + width, 102, 'Higher descriptor · eV', { fill: '#98b0c2', 'font-size': 12, 'text-anchor': 'end' });
  }

  function renderEnergy(record) {
    const svg = $('energy-chart'); svg.replaceChildren();
    const fermi = -record.workFunction, attachment = -record.affinity;
    const low = Math.min(fermi, attachment, 0), high = Math.max(fermi, attachment, 0);
    const pad = Math.max((high - low) * .22, .8);
    const bottom = low - pad, top = high + pad;
    const y = value => 31 + (top - value) / (top - bottom) * 159;
    const yf = y(fermi), ya = y(attachment), y0 = y(0), mid = (yf + ya) / 2;
    const accent = record.result.classification === 'favorable' ? '#398b76' : record.result.classification === 'borderline' ? '#8170b2' : '#ae7539';
    svg.setAttribute('aria-label', 'Vacuum reference zero; metal Fermi energy ' + decimal(fermi) + ' eV; molecular attachment reference ' + decimal(attachment) + ' eV; signed difference ' + decimal(record.result.delta) + ' eV. Schematic descriptor bookkeeping, not an orbital diagram.');
    svg.append(svgNode('rect', { x: 30, y: 24, width: 206, height: 181, fill: '#f0f5fa', rx: 9 }));
    svg.append(svgNode('rect', { x: 395, y: 24, width: 215, height: 181, fill: '#f6f3fc', rx: 9 }));
    svgLine(svg, 18, y0, 620, y0, { stroke: '#9aafbf', 'stroke-width': 1.2, 'stroke-dasharray': '5 5' });
    svgText(svg, 315, 15, 'Vacuum · 0 eV (dashed)', { 'text-anchor': 'middle', 'font-size': 12, fill: '#718697' });
    svgLine(svg, 55, yf, 210, yf, { stroke: '#397795', 'stroke-width': 3 });
    svgLine(svg, 418, ya, 586, ya, { stroke: '#8573b3', 'stroke-width': 3 });
    const fLabel = yf - 10;
    const aLabel = ya - 10;
    svgText(svg, 132, fLabel, 'Eꜰ = ' + signed(fermi) + ' eV', { fill: '#38647f', 'text-anchor': 'middle', 'font-size': 14, 'font-weight': 600 });
    svgText(svg, 502, aLabel, '−Eea = ' + signed(attachment) + ' eV', { fill: '#776499', 'text-anchor': 'middle', 'font-size': 14, 'font-weight': 600 });
    svgLine(svg, 315, yf, 315, ya, { stroke: accent, 'stroke-width': 2 });
    svgLine(svg, 308, yf, 322, yf, { stroke: accent, 'stroke-width': 2 });
    svgLine(svg, 308, ya, 322, ya, { stroke: accent, 'stroke-width': 2 });
    let labelY = mid;
    if (Math.abs(labelY - y0) < 20) labelY = labelY <= y0 ? y0 - 23 : y0 + 23;
    labelY = Math.max(47, Math.min(180, labelY));
    svg.append(svgNode('rect', { x: 260, y: labelY - 16, width: 110, height: 32, rx: 7, fill: '#fff', stroke: '#dce5ec' }));
    svgText(svg, 315, labelY + 5, signed(record.result.delta) + ' eV', { fill: accent, 'font-weight': 650, 'text-anchor': 'middle', 'font-size': 15 });
    svgText(svg, 132, 222, record.surface.label.length > 25 ? record.surface.label.slice(0, 22) + '…' : record.surface.label, { fill: '#3f657e', 'text-anchor': 'middle', 'font-size': 14 });
    svgText(svg, 502, 222, record.molecule.formula.length > 20 ? record.molecule.formula.slice(0, 17) + '…' : record.molecule.formula + ' attachment reference', { fill: '#7c699b', 'text-anchor': 'middle', 'font-size': 13 });
  }

  function showToast(message) {
    clearTimeout(toastTimer); text('toast', message); $('toast').hidden = false;
    toastTimer = setTimeout(() => { $('toast').hidden = true; }, 4500);
  }

  function snapshotCoverage() {
    const coverage=catalog.metadata.coverage||{};
    const incomplete=catalog.metadata.complete===false||coverage.overviewComplete===false||coverage.experimentalComplete===false;
    const complete=catalog.metadata.complete===true||(coverage.overviewComplete===true&&coverage.experimentalComplete===true);
    return [!catalog.available?'unavailable':incomplete?'incomplete':complete?'complete':'not established',coverage.calculatedPagesParsed,coverage.calculatedIndexSpecies,coverage.experimentalPagesParsed,coverage.experimentalInventorySpecies];
  }

  function snapshotCoverageText() {
    const [status,calc,calcTotal,exp,expTotal]=snapshotCoverage();
    return status+'; calculated pages '+(calc??'unknown')+'/'+(calcTotal??'unknown')+'; experimental pages '+(exp??'unknown')+'/'+(expTotal??'unknown')+'. Exact missing-source inventory is in the snapshot JSON/manifest.';
  }

  function g4CoverageText() {
    const c=catalog.g4Coverage;
    const complete=g4Snapshot ? catalog.g4Metadata.complete === true : catalog.metadata.coverage?.overviewComplete === true;
    const checked=Number.isFinite(c.molecularPagesParsed)&&Number.isFinite(c.indexMolecules) ? c.molecularPagesParsed+' of '+c.indexMolecules+' molecular overview pages checked; ' : '';
    return (complete?'Complete for the audited published G4 overview scope':'G4 overview coverage incomplete or not established')+'; '+checked+catalog.counts.g4Molecules+' published molecular G4 values; '+catalog.counts.usableG4Molecules+' within the calculator range. '+(Array.isArray(c.missingG4Molecules)?c.missingG4Molecules.length+' checked molecular overviews have no published G4 EA. ':'')+'This does not claim all possible affinities derivable from raw state-specific energies.';
  }

  function reportText(record) {
    const r = record.result;
    return [
      'GGA Surface Check', '=================',
      'System: ' + record.system, 'Species type: ' + (record.molecule.kind || 'molecule'), 'Surface condition: ' + conditionLabel(record.surfaceCondition),
      '', 'Work function W: ' + String(record.workFunction) + ' eV',
      'Electron affinity EA: ' + String(record.affinity) + ' eV',
      'W - EA = ' + String(record.workFunction) + ' - (' + String(record.affinity) + ') = ' + String(r.delta) + ' eV',
      '', 'Assessment: ' + (record.customCriterion && r.classification !== 'out-of-scope' ? 'Exploratory ' + r.classification + ' classification' : labels[r.classification]),
      'Criterion: ' + decimal(r.threshold) + ' eV' + (record.customCriterion ? ' (CUSTOM; original paper reference is approximately 7 eV)' : ' (paper reference is approximate)'),
      'App sensitivity band: +/-' + decimal(r.borderlineWidth) + ' eV; this band is not supplied or calibrated by the paper.',
      'Work-function +/- range: ' + (record.workFunctionUncertainty === null ? 'unknown / not supplied' : String(record.workFunctionUncertainty) + ' eV'),
      'Electron-affinity +/- range: ' + (record.affinityUncertainty === null ? 'unknown / not supplied' : String(record.affinityUncertainty) + ' eV'),
      'Sensitivity interval: ' + (r.uncertaintyKnown ? String(r.lower) + ' to ' + String(r.upper) + ' eV' : 'not quantified'),
      uncertaintyNote(record),
      '', record.customCriterion ? 'This threshold is an exploratory user setting. The paper has not validated this modified criterion.' : r.explanation,
      '', 'Provenance',
      'EA record: ' + (record.molecule.recordId || 'custom'),
      'EA selection policy: ' + policyLabels[record.eaPolicy],
      'EA snapshot date: ' + (record.eaSnapshotDate || 'not supplied'),
      'EA type: ' + (record.molecule.eaKind || 'custom'),
      'EA reported source value: ' + (record.molecule.eaText || String(record.affinity)) + ' eV',
      'Species CAS: ' + (record.molecule.cas || 'not supplied'),
      'EA method: ' + record.molecule.method,
      'EA basis: ' + (record.molecule.basis || 'See method'),
      'EA ZPE: ' + (record.molecule.zpe || 'See source'),
      'EA interpretation: ' + (record.molecule.scopeNote || 'Custom input'),
      'EA source: ' + (record.molecule.sourceUrl || 'User input; no source supplied'),
      'EA precision source: ' + (record.molecule.overviewUrl || record.molecule.sourceUrl || 'not supplied'),
      'EA reference code: ' + (record.molecule.referenceCode || record.molecule.referenceId || 'not supplied'),
      'EA reference DOI: ' + (record.molecule.referenceDoi || 'not supplied'),
      'EA note: ' + record.molecule.note,
      'W source: ' + (record.surface.sourceUrl || 'User input; no source supplied'),
      'W note: ' + record.surface.note,
      record.customRanges ? 'Input range(s) were edited relative to the reference dataset.' : 'Ranges match the selected reference entries where available.',
      '', 'Scope: An empirical screen for dissociative-chemisorption barriers on clean metal surfaces. A favorable value is not proof that a particular GGA is accurate. New pairs are extrapolations. This descriptor is not an adsorption energy or reaction barrier.',
      'Unknown input and model uncertainties are not bounded. Negative electron affinities require care.',
      '', 'Method: https://doi.org/10.1021/acs.jpclett.0c02452',
      'Supporting information: ' + sources.get('gerrits-2020-si').url,
      'CCCBDB snapshot: ' + (catalog.metadata.retrievedOn || 'unavailable'),
      'G4 overview snapshot: ' + (catalog.g4Metadata.retrievedOn || 'not supplied'),
      'G4 overview coverage: ' + g4CoverageText(),
      'CCCBDB snapshot coverage: ' + snapshotCoverageText(),
      'CCCBDB snapshot version: ' + (catalog.metadata.version || catalog.metadata.sourceRelease || catalog.metadata.release || 'See full snapshot metadata'),
      'Dataset version: ' + data.version + ' (checked ' + data.verifiedOn + ')',
      'Created: ' + record.createdAt
    ].join('\n');
  }

  function download(filename, content, type) {
    const blob = new Blob([content], { type });
    const href = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = href; a.download = filename;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  }

  async function copyResult() {
    if (!state.current) return;
    const content = reportText(state.current);
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(content);
      showToast('Result and source details copied.');
    } catch {
      $('copy-text').value = content;
      $('copy-dialog').showModal();
      $('copy-text').focus(); $('copy-text').select();
    }
  }

  function addComparison() {
    if (!state.current) return;
    if (state.comparisons.length >= 50) { showToast('Export or remove a result before adding more than 50 comparisons.'); return; }
    const record = JSON.parse(JSON.stringify(state.current));
    const identity = r => JSON.stringify([r.system, r.workFunction, r.affinity, r.workFunctionUncertainty, r.affinityUncertainty, r.result.threshold, r.result.borderlineWidth, r.surfaceCondition, r.molecule.id, r.molecule.kind, r.molecule.recordId, r.molecule.eaKind, r.surface.id, r.molecule.method, r.molecule.sourceUrl, r.surface.sourceUrl, r.eaPolicy]);
    if (state.comparisons.some(item => identity(item) === identity(record))) { showToast('This result is already in the comparison.'); return; }
    record.comparisonId = state.nextComparisonId++;
    state.comparisons.push(record); renderComparisons(); showToast('Added ' + record.system + ' to comparison.');
  }

  function cell(row, content, className) {
    const td = document.createElement('td');
    if (typeof content === 'string') td.textContent = content; else td.append(content);
    if (className) td.className = className;
    row.append(td); return td;
  }

  function renderComparisons() {
    const body = $('comparison-body'); body.replaceChildren();
    text('comparison-count', state.comparisons.length);
    const empty = state.comparisons.length === 0;
    $('comparison-empty').hidden = !empty; $('comparison-table-wrap').hidden = empty;
    $('export-csv').disabled = empty; $('clear-comparisons').disabled = empty;
    for (const item of state.comparisons) {
      const row = document.createElement('tr');
      const system = cell(row, item.system);
      if (item.customInputs || item.surfaceCondition !== 'clean' || item.molecule.kind === 'atom') {
        const detail = document.createElement('small'); detail.textContent = [item.molecule.kind === 'atom' ? 'Atomic species' : '',item.surfaceCondition !== 'clean' ? conditionLabel(item.surfaceCondition) : item.customInputs ? 'Custom input' : ''].filter(Boolean).join(' · '); system.append(detail);
      }
      const methodCell=cell(row,item.molecule.method);const methodType=document.createElement('small');methodType.textContent=policyLabels[item.eaPolicy]+' · '+(({reference:'Preserved preset',experimental:'Experimental',calculated:'Calculated'})[item.molecule.eaKind]||'Custom');methodCell.append(methodType);
      cell(row, signed(item.workFunction), 'numeric-cell'); cell(row, signed(item.affinity), 'numeric-cell');
      const delta = cell(row, signed(item.result.delta), 'numeric-cell');
      if (item.result.uncertaintyKnown) {
        const range = document.createElement('small'); range.textContent = sensitivityRange(item.result.lower, item.result.upper, '–') + (item.result.uncertaintyComplete ? ' · sensitivity' : ' · partial'); delta.append(range);
      }
      const tag = document.createElement('span'); tag.className = 'status-tag ' + item.result.classification;
      tag.textContent = item.customCriterion && item.result.classification !== 'out-of-scope' ? 'Exploratory: ' + item.result.classification : labels[item.result.classification];
      cell(row, tag);
      cell(row, decimal(item.result.threshold, 2) + ' / ±' + decimal(item.result.borderlineWidth, 2), 'numeric-cell');
      const remove = document.createElement('button'); remove.className = 'remove-button'; remove.type = 'button'; remove.textContent = '×'; remove.setAttribute('aria-label', 'Remove ' + item.system + ' from comparison');
      remove.addEventListener('click', () => { state.comparisons = state.comparisons.filter(record => record.comparisonId !== item.comparisonId); renderComparisons(); });
      cell(row, remove); body.append(row);
    }
  }

  function csvCell(value) {
    if (value === null || value === undefined) return '';
    if (typeof value === 'number') return String(value);
    let s = String(value);
    // Spreadsheet formula protection for user-entered text; numerical fields remain numbers.
    if (/^[\s]*[=+\-@]/.test(s) || /^[\t\r\n]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }

  function exportCSV() {
    if (!state.comparisons.length) return;
    const header = ['System','Molecule','Species type','Surface','Surface condition','W (eV)','EA (eV)','W - EA (eV)','Assessment','Criterion (eV)','App band half-width (eV)','Custom criterion','W range +/- (eV)','EA range +/- (eV)','Sensitivity lower (eV)','Sensitivity upper (eV)','Both input ranges supplied','Range interpretation','EA selection policy','EA snapshot date','EA record ID','EA type','CAS','EA method','EA basis','EA ZPE','EA interpretation','EA source','W source','EA note','W note','Input ranges edited','Scope','Preset dataset version','CCCBDB snapshot date','CCCBDB snapshot version','Snapshot completeness','Calculated pages checked','Calculated pages expected','Experimental pages checked','Experimental pages expected','Created UTC'];
    const rows = state.comparisons.map(item => [
      item.system,item.molecule.formula,item.molecule.kind||'molecule',item.surface.label,conditionLabel(item.surfaceCondition),
      item.workFunction,item.affinity,item.result.delta,
      item.customCriterion && item.result.classification !== 'out-of-scope' ? 'Exploratory: '+item.result.classification : labels[item.result.classification],
      item.result.threshold,item.result.borderlineWidth,String(item.customCriterion),item.workFunctionUncertainty,item.affinityUncertainty,
      item.result.lower,item.result.upper,
      String(item.result.uncertaintyComplete),uncertaintyNote(item),policyLabels[item.eaPolicy],item.eaSnapshotDate,item.molecule.recordId,item.molecule.eaKind,item.molecule.cas,item.molecule.method,item.molecule.basis,item.molecule.zpe,item.molecule.scopeNote,item.molecule.sourceUrl||'User input; no source',item.surface.sourceUrl||'User input; no source',
      item.molecule.note,item.surface.note,String(Boolean(item.customRanges)),
      'Empirical screening for clean-metal dissociative-chemisorption barriers; no functional validation; app band is not a paper uncertainty.', data.version,catalog.metadata.retrievedOn||'',catalog.metadata.version||catalog.metadata.sourceRelease||catalog.metadata.release||'',...snapshotCoverage(),item.createdAt
    ]);
    const csv = '\uFEFF' + [header,...rows].map(row => row.map(csvCell).join(',')).join('\r\n');
    download('gga-surface-comparison.csv',csv,'text/csv;charset=utf-8');
    showToast('Comparison CSV downloaded with sources and assumptions.');
  }

  const referencePageSize = 30;
  function filteredReferences() {
    const query = $('data-search').value, match = catalogAPI.matcher(query);
    if (state.referenceType === 'surfaces') return data.surfaces.filter(item=>match(normalize([item.label,item.element,item.facet,item.note].join(' '))));
    const atomic = state.referenceType === 'atoms';
    return catalog.allRecords.filter(({species,record}) => (species.kind === 'atom') === atomic &&
      (!$('data-kind').value || record.kind === $('data-kind').value) &&
      (!$('data-method').value || record.method === $('data-method').value) &&
      (!$('data-basis').value || record.basis === $('data-basis').value) &&
      match(species.searchText+' '+record.searchText));
  }

  function renderReferences() {
    const surfaceMode = state.referenceType === 'surfaces';
    for (const type of ['molecules','atoms','surfaces']) $('show-'+type).setAttribute('aria-pressed',String(state.referenceType===type));
    $('catalog-filters').hidden = surfaceMode;
    const rows=filteredReferences(),pages=Math.max(1,Math.ceil(rows.length/referencePageSize));
    state.referencePage=Math.max(0,Math.min(state.referencePage,pages-1));
    const start=state.referencePage*referencePageSize;
    text('data-result-count',rows.length.toLocaleString()+' matching '+(surfaceMode?'surfaces':'EA records')+(rows.length?' · showing '+(start+1)+'–'+Math.min(rows.length,start+referencePageSize):''));
    text('data-page',(state.referencePage+1)+' / '+pages);
    $('data-prev').disabled=state.referencePage===0;$('data-next').disabled=state.referencePage>=pages-1;
    const head=$('reference-head');head.replaceChildren();const header=document.createElement('tr');
    for (const name of surfaceMode ? ['Surface','W (eV)','Reported ± (eV)','Source',''] : ['Species / CAS','EA (eV)','Reported ± (eV)','Type / method / basis','Source','']) {const th=document.createElement('th');th.scope='col';th.textContent=name;header.append(th);}
    head.append(header);const body=$('reference-body');body.replaceChildren();
    text('data-description',surfaceMode ? 'Clean surfaces only. Derry’s reported uncertainties are approximately 80% intervals. Ru(0001) and Pt(211) use the SI; their ranges are not reported.' : state.referenceType==='atoms' ? 'Atomic affinities are retained in the all-method archive for completeness. They support numerical exploration only, with no molecular GGA assessment.' : $('data-method').value === 'G4' ? 'Published molecular G4 overview values include unscaled ZPE. The source anomaly is retained and flagged. Use G4 loads the strict method policy; each row links to its original source.' : 'Each row is a separate reported value. Methods, experiments and historical paper inputs remain distinct. Explore explicitly changes the calculator to all-method exploration; Use paper value loads the separate historical policy.');
    for (const value of rows.slice(start,start+referencePageSize)) {
      const item=surfaceMode?value:value.species,record=surfaceMode?value:value.record;
      const row=document.createElement('tr');
      const name=cell(row,item.label);name.title=record.note;
      if(!surfaceMode&&item.cas){const cas=document.createElement('small');cas.textContent='CAS '+item.cas;name.append(cas);}
      cell(row,surfaceMode?signed(item.workFunction):(record.eaText??String(record.ea)).replace('-','−'),'numeric-cell');
      cell(row,record.uncertainty===null||record.uncertainty===undefined?'Not reported':(record.uncertaintyText??String(record.uncertainty)),'numeric-cell');
      if(!surfaceMode&&extremeSource(record))row.classList.add('record-warning');
      if(!surfaceMode){const method=cell(row,record.displayMethod||record.method);const kind=document.createElement('small');kind.textContent=({reference:'Preserved screening preset',experimental:'Experimental',calculated:'Calculated'}[record.kind]||record.kind)+(extremeSource(record)?' · flagged source value':'');if(extremeSource(record))kind.className='catalog-warning';method.prepend(kind);}
      cell(row,link(shortSource(record),record.sourceUrl));
      const selectedPolicy = surfaceMode ? state.eaPolicy : record.kind === 'reference' ? 'paper' : item.kind !== 'atom' && catalogAPI.isG4(record) ? 'g4' : 'explore';
      const use=document.createElement('button');use.textContent=surfaceMode?'Use':selectedPolicy==='g4'?'Use G4':selectedPolicy==='paper'?'Use paper value':'Explore';use.type='button';use.className='button button-light';use.setAttribute('aria-label',use.textContent+' '+item.label+(surfaceMode?'':' '+recordLabel(record)));
      use.addEventListener('click',()=>{
        if(surfaceMode)chooseSurface(item.id);else{setPolicy(selectedPolicy);$('molecule-search').value='';chooseMolecule(item.id,record.id);showToast(policyLabels[selectedPolicy]+': '+item.formula+' selected.');}
        renderResult();$('calculator').scrollIntoView({behavior:'smooth',block:'start'});(surfaceMode?fields.surface:fields.molecule).focus({preventScroll:true});
      });cell(row,use);body.append(row);
    }
    if(!rows.length){const row=document.createElement('tr');const td=cell(row,'No matching records. Clear the filters or provide a sourced custom value.');td.colSpan=surfaceMode?5:6;body.append(row);}
  }

  function catalogCSV(speciesList,includeReference) {
    const header=['Species','Formula','CAS','Species type','Record ID','Value type','EA (eV)','EA text (eV)','Reported uncertainty +/- (eV)','Reported uncertainty text (eV)','Method','Method ID','Method family','Method description','Basis set','Basis ID','ZPE convention','Reference code','Reference DOI','Reference','Source URL','Overview precision URL','Experimental-table EA text (eV)','Experimental-table uncertainty text (eV)','Overview uncertainty text (eV)','CCCBDB detail path','Notes','Quality flags','Screening eligible','Snapshot date','Snapshot completeness','Calculated pages checked','Calculated pages expected','Experimental pages checked','Experimental pages expected'];
    const rows=[],coverage=snapshotCoverage();
    for(const species of speciesList)for(const record of species.records){
      if(!includeReference&&record.kind==='reference')continue;
      rows.push([species.name,species.formulaAscii||species.formula,species.cas,species.kind,record.id,record.kind,record.ea,record.eaText,record.uncertainty,record.uncertaintyText,record.method,record.methodId,record.methodFamily,record.methodDescription,record.basis,record.basisId,record.zpe,record.referenceCode||record.referenceId,record.referenceDoi,typeof record.reference==='string'?record.reference:record.reference?JSON.stringify(record.reference):'',record.sourceUrl,record.overviewUrl,record.tableEaText,record.tableUncertaintyText,record.overviewUncertaintyText,record.detailPath,record.note,(record.qualityFlags||[]).join('; '),record.screeningEligible===undefined?'':String(record.screeningEligible),catalog.metadata.retrievedOn||'',...coverage]);
    }
    return '\uFEFF'+[header,...rows].map(row=>row.map(csvCell).join(',')).join('\r\n');
  }

  function downloadCatalog(format,selected) {
    const species=molecules.get(state.moleculeId);
    if(selected&&!species)return;
    const filename=selected?'electron-affinities-'+species.casDigits:'cccbdb-electron-affinities';
    if(format==='csv')download(filename+'.csv',catalogCSV(selected?[species]:(snapshot?.species||[]),selected),'text/csv;charset=utf-8');
    else {
      let payload=snapshot;
      if(selected){payload={metadata:catalog.metadata,g4Metadata:catalog.g4Metadata,eaSelectionPolicy:state.eaPolicy,species:[{id:species.id,cas:species.cas,casDigits:species.casDigits,name:species.name,formula:species.formulaAscii||species.formula,kind:species.kind,defaultRecordId:catalogAPI.defaultRecord(species,state.eaPolicy)?.id||null,selectedRecordId:state.recordId,records:species.records.map(({searchText,displayMethod,...record})=>record)}]};}
      download(filename+'.json',JSON.stringify(payload,null,2)+'\n','application/json;charset=utf-8');
    }
    showToast((selected?'Selected species':'CCCBDB snapshot')+' downloaded with record provenance.');
  }

  function downloadG4(format) {
    if (!g4Snapshot) {showToast('Restore data/cccbdb-g4.js to download the audited G4 dataset.');return;}
    if (format === 'json') download('cccbdb-g4.json',JSON.stringify(g4Snapshot,null,2)+'\n','application/json;charset=utf-8');
    else {
      const header=['Species','Formula','CAS','EA (eV)','EA source text (eV)','Method','Method ID','Basis / protocol','Basis ID','ZPE convention','Source URL','Source date','Quality flags','Within calculator range','G4 overview completeness'];
      const rows=[];
      for (const species of g4Snapshot.species) for (const record of species.records) rows.push([
        species.name,species.formula,species.cas,record.ea,record.eaText,record.method,record.methodId,record.basis,record.basisId,record.zpe,record.sourceUrl,
        record.retrievedOn||g4Snapshot.metadata.retrievedOn||catalog.metadata.retrievedOn||'',(record.qualityFlags||[]).join('; '),String(!extremeSource(record)),String(g4Snapshot.metadata.complete)
      ]);
      download('cccbdb-g4.csv','\uFEFF'+[header,...rows].map(row=>row.map(csvCell).join(',')).join('\r\n'),'text/csv;charset=utf-8');
    }
    showToast('Molecular G4 dataset downloaded with provenance and source anomalies retained.');
  }

  function renderSources() {
    const wrapper = $('sources-list');
    for (const source of data.sources) {
      const item = document.createElement('article'); item.className = 'source-item';
      item.append(link(source.label,source.url));
      const p=document.createElement('p');p.textContent=source.citation;item.append(p);wrapper.append(item);
    }
    const c=catalog.counts;
    text('dataset-count',c.g4Molecules+' molecular G4 entries · '+c.usableG4Molecules+' within the calculator range · '+data.surfaces.length+' surfaces');
    const stats=$('catalog-stats');
    for(const [count,label] of [[c.g4Molecules,'published molecular G4 EAs'],[c.usableG4Molecules,'within the calculator range'],[c.g4Molecules-c.usableG4Molecules,'G4 entries requiring inspection'],[c.g4Atoms,'atomic G4 entries in archive']]) {const box=document.createElement('div');const strong=document.createElement('strong');strong.textContent=count.toLocaleString();const small=document.createElement('span');small.textContent=label;box.append(strong,small);stats.append(box);}
    const coverage=catalog.metadata.coverage||{};
    const partial=catalog.metadata.complete===false||coverage.overviewComplete===false||coverage.experimentalComplete===false;
    const g4Complete = g4Snapshot ? g4Snapshot.metadata.complete === true : coverage.overviewComplete === true;
    $('catalog-coverage-warning').hidden=g4Complete;
    const calculatedCoverage=Number.isFinite(coverage.calculatedPagesParsed)&&Number.isFinite(coverage.calculatedIndexSpecies) ? coverage.calculatedPagesParsed+' of '+coverage.calculatedIndexSpecies+' calculated overview pages' : 'calculated overview pages as listed in the snapshot manifest';
    const experimentalCoverage=Number.isFinite(coverage.experimentalPagesParsed)&&Number.isFinite(coverage.experimentalInventorySpecies) ? coverage.experimentalPagesParsed+' of '+coverage.experimentalInventorySpecies+' experimental species pages checked' : coverage.experimentalScope||'experimental coverage as listed in the snapshot manifest';
    text('catalog-coverage-warning','Published G4 overview coverage is incomplete or unavailable. Inspect the coverage audit; no missing value is replaced by another method.');
    text('catalog-coverage','All-method archive '+(catalog.metadata.retrievedOn||'unavailable')+' · '+calculatedCoverage+' · '+experimentalCoverage+'. '+(partial?'Experimental coverage in that archive is incomplete. ':'')+'This does not imply that published G4 overview coverage is incomplete.');
    text('g4-coverage','G4 overview snapshot '+(catalog.g4Metadata.retrievedOn||catalog.metadata.retrievedOn||'unavailable')+'. '+g4CoverageText()+' A listed value is not a validation of the calculation.');
    const limitations=$('catalog-limitations');limitations.replaceChildren();
    const sourceLimitations=g4Snapshot ? catalog.g4Metadata.limitations||[] : catalog.metadata.limitations||[];
    for(const note of sourceLimitations){const li=document.createElement('li');li.textContent=note;limitations.append(li);}
    $('catalog-scope-details').hidden=!sourceLimitations.length;
    $('download-catalog-json').disabled=!snapshot;$('download-catalog-csv').disabled=!snapshot;
    $('download-g4-json').disabled=!g4Snapshot;$('download-g4-csv').disabled=!g4Snapshot;
    text('data-version','G4 '+(catalog.g4Metadata.retrievedOn||catalog.metadata.retrievedOn||'unavailable')+' · presets '+data.verifiedOn);
  }

  setPolicy('g4');
  populateSelectors();
  chooseMolecule('h2s'); chooseSurface('fe-110');
  renderSources(); renderReferences(); renderResult();

  $('system-form').addEventListener('submit', event => event.preventDefault());
  $('ea-policy').addEventListener('change',()=>{
    setPolicy($('ea-policy').value);
    let selected=molecules.get(state.moleculeId);
    if (!selected || (selected.kind==='atom' && state.eaPolicy!=='explore') || (state.eaPolicy==='paper' && !selected.records.some(record=>record.kind==='reference'))) selected=molecules.get('h2s');
    $('molecule-search').value='';chooseMolecule(selected.id);renderResult();
  });
  fields.molecule.addEventListener('change',()=>{chooseMolecule(fields.molecule.value);renderResult();});
  $('molecule-search').addEventListener('input',populateMoleculeOptions);
  $('include-atoms').addEventListener('change',populateMoleculeOptions);
  $('ea-record-search').addEventListener('input',populateRecordOptions);
  $('ea-record-select').addEventListener('change',()=>{chooseRecord($('ea-record-select').value);renderResult();});
  fields.surface.addEventListener('change',()=>{chooseSurface(fields.surface.value);renderResult();});
  fields.affinity.addEventListener('input',()=>{if(state.moleculeId!=='custom')chooseMolecule('custom');renderResult();});
  fields.workFunction.addEventListener('input',()=>{if(state.surfaceId!=='custom')chooseSurface('custom');renderResult();});
  for(const input of [fields.affinityUncertainty,fields.workFunctionUncertainty,fields.threshold,fields.borderlineWidth])input.addEventListener('input',renderResult);
  fields.surfaceCondition.addEventListener('change',renderResult);
  $('custom-molecule-kind').addEventListener('change',renderResult);
  for(const id of ['custom-molecule','custom-surface','custom-molecule-source','custom-surface-source'])$(id).addEventListener('input',renderResult);
  for(const button of document.querySelectorAll('[data-example]'))button.addEventListener('click',()=>{
    const examples={'h2s-fe':['h2s','fe-110'],'h2-cu':['h2','cu-111'],'o2-al':['o2','al-111']};
    const pair=examples[button.dataset.example];setPolicy('g4');$('molecule-search').value='';chooseMolecule(pair[0]);chooseSurface(pair[1]);
    fields.threshold.value=7;fields.borderlineWidth.value=.25;fields.surfaceCondition.value='clean';renderResult();
    showToast('Example loaded with NIST G4 and the paper’s ~7 eV criterion.');
  });
  $('add-comparison').addEventListener('click',addComparison);
  $('copy-result').addEventListener('click',copyResult);
  $('download-result').addEventListener('click',()=>{if(!state.current)return;download('gga-surface-result.txt',reportText(state.current),'text/plain;charset=utf-8');showToast('Result summary downloaded.');});
  $('export-csv').addEventListener('click',exportCSV);
  $('clear-comparisons').addEventListener('click',()=>{state.comparisons=[];renderComparisons();showToast('Comparison cleared.');});
  for(const type of ['molecules','atoms','surfaces'])$('show-'+type).addEventListener('click',()=>{state.referenceType=type;state.referencePage=0;renderReferences();});
  for(const id of ['data-search','data-kind','data-method','data-basis'])$(id).addEventListener(id==='data-search'?'input':'change',()=>{state.referencePage=0;renderReferences();});
  $('reset-data-filters').addEventListener('click',()=>{for(const id of ['data-search','data-basis'])$(id).value='';$('data-kind').value='calculated';$('data-method').value='G4';state.referencePage=0;renderReferences();});
  $('data-prev').addEventListener('click',()=>{state.referencePage--;renderReferences();});
  $('data-next').addEventListener('click',()=>{state.referencePage++;renderReferences();});
  for(const format of ['json','csv']){
    $('download-g4-'+format).addEventListener('click',()=>downloadG4(format));
    $('download-catalog-'+format).addEventListener('click',()=>downloadCatalog(format,false));
    $('download-species-'+format).addEventListener('click',()=>downloadCatalog(format,true));
  }
  $('print-result').addEventListener('click',()=>window.print());
})();
