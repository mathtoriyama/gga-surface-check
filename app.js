/* GGA Surface Check: local browser UI. No network calls, analytics, or storage. */
(function () {
  'use strict';

  const $ = id => document.getElementById(id);
  const data = window.GGA_DATA;
  const model = window.GGAModel;
  if (!data || !model) {
    $('load-error').hidden = false;
    return;
  }

  const molecules = new Map(data.molecules.map(item => [item.id, item]));
  const surfaces = new Map(data.surfaces.map(item => [item.id, item]));
  const sources = new Map(data.sources.map(item => [item.id, item]));
  const state = { moleculeId: 'h2s', surfaceId: 'fe-110', comparisons: [], nextComparisonId: 1, referenceType: 'molecules', current: null };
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
  function optional(value) { return value === '' ? null : Number(value); }
  function normalize(value) { return String(value).toLowerCase().replace(/[₀₁₂₃₄₅₆₇₈₉]/g, char => '₀₁₂₃₄₅₆₇₈₉'.indexOf(char)).normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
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
    for (const item of data.molecules) fields.molecule.add(new Option(item.label, item.id));
    fields.molecule.add(new Option('Custom value…', 'custom'));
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

  function chooseMolecule(id) {
    if (id === 'custom') {
      const previous = molecules.get(state.moleculeId);
      if (previous) $('custom-molecule').value = previous.formula;
      fields.affinityUncertainty.value = '';
      $('custom-molecule-source').value = '';
    } else {
      const item = molecules.get(id);
      if (!item) return;
      fields.affinity.value = item.ea;
      fields.affinityUncertainty.value = item.uncertainty ?? '';
    }
    state.moleculeId = id;
    fields.molecule.value = id;
    $('custom-molecule-wrap').hidden = id !== 'custom';
    refreshSourceLines();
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
    const molecule = molecules.get(state.moleculeId);
    const surface = surfaces.get(state.surfaceId);
    const moleculeLine = $('molecule-source');
    const surfaceLine = $('surface-source');
    moleculeLine.replaceChildren();
    surfaceLine.replaceChildren();
    if (molecule) {
      moleculeLine.append(document.createTextNode(molecule.method + ' · '), link('View source', molecule.sourceUrl));
      moleculeLine.title = molecule.note;
    } else {
      moleculeLine.textContent = 'Custom input · method and reliability supplied by you';
      moleculeLine.removeAttribute('title');
    }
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
      surfaceCondition: fields.surfaceCondition.value
    };
  }

  function currentRecord(result) {
    const selectedMolecule = molecules.get(state.moleculeId);
    const selectedSurface = surfaces.get(state.surfaceId);
    const molecule = selectedMolecule ? { ...selectedMolecule } : {
      id: 'custom', formula: $('custom-molecule').value.trim() || 'Custom molecule',
      name: $('custom-molecule').value.trim() || 'Custom molecule', method: 'User-supplied value',
      sourceId: null, sourceUrl: $('custom-molecule-source').value.trim(), note: 'Custom numerical input; method and uncertainty have not been verified by this app.'
    };
    const surface = selectedSurface ? { ...selectedSurface } : {
      id: 'custom', label: $('custom-surface').value.trim() || 'Custom surface',
      sourceId: null, sourceUrl: $('custom-surface-source').value.trim(), note: 'Custom numerical input; method and uncertainty have not been verified by this app.'
    };
    return {
      result, molecule, surface, system: molecule.formula + ' + ' + surface.label,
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
    const errors = $('input-errors');
    errors.hidden = result.valid;
    for (const input of [fields.workFunction, fields.affinity, fields.threshold, fields.borderlineWidth, fields.workFunctionUncertainty, fields.affinityUncertainty]) {
      input.removeAttribute('aria-invalid');
    }
    for (const id of ['add-comparison', 'copy-result', 'download-result']) $(id).disabled = !result.valid;
    if (!result.valid) {
      state.current = null;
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
      $('negative-ea-note').hidden = true;
      return;
    }
    errors.replaceChildren();
    const record = currentRecord(result);
    state.current = record;
    const kind = result.classification;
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
    if (record.customCriterion && kind !== 'out-of-scope') explanation = 'This comparison uses your exploratory threshold. The paper’s empirical trend applies to approximately 7 eV; this setting has not been validated.';
    text('status-explanation', explanation);
    const distance = Math.abs(result.margin);
    text('distance-label', distance < 1e-10 ? 'At the criterion' : decimal(distance, 2) + ' eV ' + (result.margin < 0 ? 'below' : 'above'));
    text('interval-value', result.uncertaintyKnown ? signed(result.lower, 3) + ' to ' + signed(result.upper, 3) + ' eV' : 'Not quantified');
    let provenance = record.customInputs ? 'Includes custom input' : record.surface.id === 'pt-211' ? 'Includes derived W' : 'Reference values';
    if (record.customRanges) provenance += ' · edited range';
    text('provenance-label', provenance);
    text('uncertainty-note', uncertaintyNote(record));
    text('criterion-note', 'Near-criterion band: ±' + decimal(result.borderlineWidth, 2) + ' eV, chosen for this app. ' + (record.customCriterion ? 'Custom criterion; the paper’s reference is ~7 eV.' : 'Empirical screen for dissociative-chemisorption barriers.'));
    const guidance = {
      concern: 'Prioritize a benchmark for the transition state and the relevant reaction pathway. The paper connects the difficult regime with charge-transfer and delocalization errors; the descriptor alone cannot quantify an error or choose a replacement functional.',
      favorable: 'A GGA-exchange-based description may be a reasonable starting point. The paper’s successful systems often used specific-reaction-parameter functionals, so this is not a blanket endorsement of PBE or a guarantee for a new pair.',
      borderline: 'Check the electron-affinity method, surface orientation, and input uncertainties. Compare nearby values and benchmark the barrier instead of treating ~7 eV as a sharp physical boundary.',
      'out-of-scope': 'The surface condition changes the applicability of the criterion. Use a method and benchmark appropriate to the actual interface; a substituted work function alone does not establish GGA reliability.'
    }[kind];
    text('guidance-text', record.customCriterion && kind !== 'out-of-scope' ? 'You are exploring a user-chosen threshold. Reset the criterion to 7 eV to return to the paper’s reference, and keep any inference about GGA performance tied to its original scope.' : guidance);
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

  function reportText(record) {
    const r = record.result;
    return [
      'GGA Surface Check', '=================',
      'System: ' + record.system, 'Surface condition: ' + conditionLabel(record.surfaceCondition),
      '', 'Work function W: ' + decimal(record.workFunction) + ' eV',
      'Electron affinity EA: ' + decimal(record.affinity) + ' eV',
      'W - EA = ' + decimal(record.workFunction) + ' - (' + decimal(record.affinity) + ') = ' + decimal(r.delta) + ' eV',
      '', 'Assessment: ' + (record.customCriterion && r.classification !== 'out-of-scope' ? 'Exploratory ' + r.classification + ' classification' : labels[r.classification]),
      'Criterion: ' + decimal(r.threshold) + ' eV' + (record.customCriterion ? ' (CUSTOM; original paper reference is approximately 7 eV)' : ' (paper reference is approximate)'),
      'App sensitivity band: +/-' + decimal(r.borderlineWidth) + ' eV; this band is not supplied or calibrated by the paper.',
      'Work-function +/- range: ' + (record.workFunctionUncertainty === null ? 'unknown / not supplied' : decimal(record.workFunctionUncertainty) + ' eV'),
      'Electron-affinity +/- range: ' + (record.affinityUncertainty === null ? 'unknown / not supplied' : decimal(record.affinityUncertainty) + ' eV'),
      'Sensitivity interval: ' + (r.uncertaintyKnown ? decimal(r.lower) + ' to ' + decimal(r.upper) + ' eV' : 'not quantified'),
      uncertaintyNote(record),
      '', record.customCriterion ? 'This threshold is an exploratory user setting. The paper has not validated this modified criterion.' : r.explanation,
      '', 'Provenance',
      'EA method: ' + record.molecule.method,
      'EA source: ' + (record.molecule.sourceUrl || 'User input; no source supplied'),
      'EA note: ' + record.molecule.note,
      'W source: ' + (record.surface.sourceUrl || 'User input; no source supplied'),
      'W note: ' + record.surface.note,
      record.customRanges ? 'Input range(s) were edited relative to the reference dataset.' : 'Ranges match the selected reference entries where available.',
      '', 'Scope: An empirical screen for dissociative-chemisorption barriers on clean metal surfaces. A favorable value is not proof that a particular GGA is accurate. New pairs are extrapolations. This descriptor is not an adsorption energy or reaction barrier.',
      'Unknown input and model uncertainties are not bounded. Negative electron affinities require care.',
      '', 'Method: https://doi.org/10.1021/acs.jpclett.0c02452',
      'Supporting information: ' + sources.get('gerrits-2020-si').url,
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
    const identity = r => JSON.stringify([r.system, r.workFunction, r.affinity, r.workFunctionUncertainty, r.affinityUncertainty, r.result.threshold, r.result.borderlineWidth, r.surfaceCondition, r.molecule.id, r.surface.id, r.molecule.method, r.molecule.sourceUrl, r.surface.sourceUrl]);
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
      if (item.customInputs || item.surfaceCondition !== 'clean') {
        const detail = document.createElement('small'); detail.textContent = item.surfaceCondition !== 'clean' ? conditionLabel(item.surfaceCondition) : 'Custom input'; system.append(detail);
      }
      cell(row, signed(item.workFunction), 'numeric-cell'); cell(row, signed(item.affinity), 'numeric-cell');
      const delta = cell(row, signed(item.result.delta), 'numeric-cell');
      if (item.result.uncertaintyKnown) {
        const range = document.createElement('small'); range.textContent = signed(item.result.lower) + '–' + signed(item.result.upper) + (item.result.uncertaintyComplete ? ' · sensitivity' : ' · partial'); delta.append(range);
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
    const header = ['System','Molecule','Surface','Surface condition','W (eV)','EA (eV)','W - EA (eV)','Assessment','Criterion (eV)','App band half-width (eV)','Custom criterion','W range +/- (eV)','EA range +/- (eV)','Sensitivity lower (eV)','Sensitivity upper (eV)','Both input ranges supplied','Range interpretation','EA method','EA source','W source','EA note','W note','Input ranges edited','Scope','Dataset version','Created UTC'];
    const rows = state.comparisons.map(item => [
      item.system,item.molecule.formula,item.surface.label,conditionLabel(item.surfaceCondition),
      item.workFunction,item.affinity,Number(decimal(item.result.delta)),
      item.customCriterion && item.result.classification !== 'out-of-scope' ? 'Exploratory: '+item.result.classification : labels[item.result.classification],
      item.result.threshold,item.result.borderlineWidth,String(item.customCriterion),item.workFunctionUncertainty,item.affinityUncertainty,
      item.result.lower===null?null:Number(decimal(item.result.lower)),item.result.upper===null?null:Number(decimal(item.result.upper)),
      String(item.result.uncertaintyComplete),uncertaintyNote(item),item.molecule.method,item.molecule.sourceUrl||'User input; no source',item.surface.sourceUrl||'User input; no source',
      item.molecule.note,item.surface.note,String(Boolean(item.customRanges)),
      'Empirical screening for clean-metal dissociative-chemisorption barriers; no functional validation; app band is not a paper uncertainty.', data.version,item.createdAt
    ]);
    const csv = '\uFEFF' + [header,...rows].map(row => row.map(csvCell).join(',')).join('\r\n');
    download('gga-surface-comparison.csv',csv,'text/csv;charset=utf-8');
    showToast('Comparison CSV downloaded with sources and assumptions.');
  }

  function renderReferences() {
    const moleculeMode = state.referenceType === 'molecules';
    $('show-molecules').setAttribute('aria-pressed', String(moleculeMode));
    $('show-surfaces').setAttribute('aria-pressed', String(!moleculeMode));
    const query = normalize($('data-search').value);
    const rows = (moleculeMode ? data.molecules : data.surfaces).filter(item => normalize([item.label,item.name||'',item.method||''].join(' ')).includes(query));
    const head = $('reference-head'); head.replaceChildren();
    const header = document.createElement('tr');
    for (const name of moleculeMode ? ['Molecule','EA (eV)','Method','Source',''] : ['Surface','W (eV)','Reported ± (eV)','Source','']) {
      const th = document.createElement('th'); th.scope = 'col'; th.textContent = name; header.append(th);
    }
    head.append(header);
    const body = $('reference-body'); body.replaceChildren();
    text('data-description', moleculeMode ? 'Calculated molecular affinities. No numerical uncertainty is supplied for these presets; preserve the listed method.' : 'Clean surfaces only. Derry’s reported uncertainties are approximately 80% intervals. Ru(0001) and Pt(211) use the SI; their ranges are not reported.');
    for (const item of rows) {
      const row = document.createElement('tr');
      const name = cell(row, item.label); name.title = item.note;
      cell(row, signed(moleculeMode ? item.ea : item.workFunction), 'numeric-cell');
      cell(row, moleculeMode ? item.method : item.uncertainty === null ? 'Not reported' : decimal(item.uncertainty, 2));
      cell(row, link(shortSource(item),item.sourceUrl));
      const use = document.createElement('button'); use.textContent='Use'; use.type='button'; use.className='button button-light'; use.setAttribute('aria-label','Use '+item.label);
      use.addEventListener('click',()=>{ if(moleculeMode)chooseMolecule(item.id);else chooseSurface(item.id);renderResult();$('calculator').scrollIntoView({behavior:'smooth',block:'start'});(moleculeMode?fields.molecule:fields.surface).focus({preventScroll:true}); });
      cell(row,use); body.append(row);
    }
    if (!rows.length) { const row=document.createElement('tr'); const td=cell(row,'No matching reference values. Use a custom input for an unlisted species or surface.');td.colSpan=5;body.append(row); }
  }

  function renderSources() {
    const wrapper = $('sources-list');
    for (const source of data.sources) {
      const item = document.createElement('article'); item.className = 'source-item';
      item.append(link(source.label,source.url));
      const p=document.createElement('p');p.textContent=source.citation;item.append(p);wrapper.append(item);
    }
    text('dataset-count',data.molecules.length+' molecules · '+data.surfaces.length+' surfaces');
    text('data-version','Data checked '+data.verifiedOn);
  }

  populateSelectors();
  chooseMolecule('h2s'); chooseSurface('fe-110');
  renderSources(); renderReferences(); renderResult();

  $('system-form').addEventListener('submit', event => event.preventDefault());
  fields.molecule.addEventListener('change',()=>{chooseMolecule(fields.molecule.value);renderResult();});
  fields.surface.addEventListener('change',()=>{chooseSurface(fields.surface.value);renderResult();});
  fields.affinity.addEventListener('input',()=>{if(state.moleculeId!=='custom')chooseMolecule('custom');renderResult();});
  fields.workFunction.addEventListener('input',()=>{if(state.surfaceId!=='custom')chooseSurface('custom');renderResult();});
  for(const input of [fields.affinityUncertainty,fields.workFunctionUncertainty,fields.threshold,fields.borderlineWidth])input.addEventListener('input',renderResult);
  fields.surfaceCondition.addEventListener('change',renderResult);
  for(const id of ['custom-molecule','custom-surface','custom-molecule-source','custom-surface-source'])$(id).addEventListener('input',renderResult);
  for(const button of document.querySelectorAll('[data-example]'))button.addEventListener('click',()=>{
    const examples={'h2s-fe':['h2s','fe-110'],'h2-cu':['h2','cu-111'],'o2-al':['o2','al-111']};
    const pair=examples[button.dataset.example];chooseMolecule(pair[0]);chooseSurface(pair[1]);
    fields.threshold.value=7;fields.borderlineWidth.value=.25;fields.surfaceCondition.value='clean';renderResult();
    showToast('Example loaded with the paper’s ~7 eV criterion.');
  });
  $('add-comparison').addEventListener('click',addComparison);
  $('copy-result').addEventListener('click',copyResult);
  $('download-result').addEventListener('click',()=>{if(!state.current)return;download('gga-surface-result.txt',reportText(state.current),'text/plain;charset=utf-8');showToast('Result summary downloaded.');});
  $('export-csv').addEventListener('click',exportCSV);
  $('clear-comparisons').addEventListener('click',()=>{state.comparisons=[];renderComparisons();showToast('Comparison cleared.');});
  $('show-molecules').addEventListener('click',()=>{state.referenceType='molecules';renderReferences();});
  $('show-surfaces').addEventListener('click',()=>{state.referenceType='surfaces';renderReferences();});
  $('data-search').addEventListener('input',renderReferences);
  $('print-result').addEventListener('click',()=>window.print());
})();
