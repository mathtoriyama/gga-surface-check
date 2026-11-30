/* Arithmetic and cautious interpretation of the Gerrits W − EA descriptor.
 * No fitted probability, barrier prediction, or statistical confidence interval.
 */
(function (root, factory) {
  'use strict';
  var model = factory();
  if (typeof module === 'object' && module.exports) module.exports = model;
  if (root) root.GGAModel = model;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var DEFAULT_THRESHOLD = 7;
  var DEFAULT_BORDERLINE_WIDTH = 0;
  var DECIMAL = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

  function isBlank(value) {
    return value === null || value === undefined || (typeof value === 'string' && value.trim() === '');
  }

  function parseFinite(value) {
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    if (typeof value !== 'string' || !DECIMAL.test(value.trim())) return null;
    var parsed = Number(value.trim());
    return Number.isFinite(parsed) ? parsed : null;
  }

  function readNumber(value, label, minimum, maximum, exclusiveMinimum, errors) {
    var number = parseFinite(value);
    if (number === null) {
      errors.push(label + ' must be a finite number.');
      return null;
    }
    if ((exclusiveMinimum ? number <= minimum : number < minimum) || number > maximum) {
      errors.push(label + ' must be ' + (exclusiveMinimum ? 'greater than ' : 'at least ') + minimum +
        ' and at most ' + maximum + ' eV.');
      return null;
    }
    return number;
  }

  function readUncertainty(value, label, errors) {
    if (isBlank(value)) return null;
    return readNumber(value, label, 0, 10, false, errors);
  }

  function evaluate(input) {
    var errors = [];
    if (!input || typeof input !== 'object' || Array.isArray(input)) input = {};
    var workFunction = readNumber(input.workFunction, 'Work function', 0, 20, true, errors);
    var affinity = readNumber(input.affinity, 'Electron affinity', -20, 20, false, errors);
    var threshold = DEFAULT_THRESHOLD;
    var borderlineWidth = 0;
    var workFunctionUncertainty = null;
    var affinityUncertainty = null;
    var condition = input.surfaceCondition === undefined ? 'clean' : input.surfaceCondition;
    if (condition !== 'clean') errors.push('Only clean, bare metal surfaces are supported.');
    if (input.molecularKind === 'atom') errors.push('Only molecular affinities are supported.');
    if (input.threshold !== undefined && Number(input.threshold) !== 7) errors.push('The criterion is fixed at 7 eV.');
    if (input.borderlineWidth !== undefined && Number(input.borderlineWidth) !== 0) errors.push('Sensitivity bands are disabled.');
    if (!isBlank(input.workFunctionUncertainty) || !isBlank(input.affinityUncertainty)) errors.push('Sensitivity ranges are disabled.');
    var uncertaintyKnown = workFunctionUncertainty !== null || affinityUncertainty !== null;
    var uncertaintyComplete = workFunctionUncertainty !== null && affinityUncertainty !== null;
    var result = {
      valid: errors.length === 0,
      errors: errors,
      delta: null,
      classification: null,
      label: 'Check the inputs',
      explanation: 'Enter valid numerical inputs to calculate W − EA.',
      threshold: threshold,
      borderlineWidth: borderlineWidth,
      lower: null,
      upper: null,
      uncertaintyComplete: uncertaintyComplete,
      uncertaintyKnown: uncertaintyKnown,
      margin: null
    };
    if (!result.valid) return result;

    var delta = workFunction - affinity;
    result.delta = delta;
    result.margin = delta - threshold;
    if (uncertaintyKnown) {
      // Missing uncertainties remain missing in the flags. The arithmetic uses
      // only supplied half-widths; this is explicitly a partial sensitivity
      // interval when either input uncertainty is unknown.
      var knownHalfWidth = (workFunctionUncertainty === null ? 0 : workFunctionUncertainty) +
        (affinityUncertainty === null ? 0 : affinityUncertainty);
      result.lower = delta - knownHalfWidth;
      result.upper = delta + knownHalfWidth;
    }

    if (input.molecularKind === 'atom') {
      result.classification = 'out-of-scope';
      result.label = 'Atomic affinity: numerical comparison only';
      result.explanation = 'The numerical difference is shown, but atomic electron affinities are outside the molecule–metal dissociative-chemisorption criterion. No GGA reliability assessment is assigned.';
      return result;
    }

    if (condition !== 'clean') {
      result.classification = 'out-of-scope';
      result.label = 'Outside the clean-surface scope';
      result.explanation = 'The numerical difference is shown, but the paper’s clean-metal screening criterion does not establish an interpretation for covered, oxidized, or unknown surface conditions.';
      return result;
    }

    var bandLower = threshold - borderlineWidth;
    var bandUpper = threshold + borderlineWidth;
    var tolerance = 1e-12 * Math.max(1, Math.abs(delta), Math.abs(threshold));
    var centralInBand = delta >= bandLower - tolerance && delta <= bandUpper + tolerance;
    var rangeOverlapsBand = uncertaintyKnown && result.lower <= bandUpper + tolerance && result.upper >= bandLower - tolerance;

    if (centralInBand || rangeOverlapsBand) {
      result.classification = 'borderline';
      result.label = 'Near the screening threshold';
      result.explanation = centralInBand ?
        'The central value equals the approximate 7 eV criterion; no sensitivity band is used.' :
        'The supplied input range overlaps the selected threshold band. Treat the classification as sensitive to the input values; the band is an app setting, not a paper-derived uncertainty.';
    } else if (delta < threshold) {
      result.classification = 'concern';
      result.label = 'Caution for GGA reaction barriers';
      result.explanation = threshold === DEFAULT_THRESHOLD ?
        'The descriptor lies below the selected threshold, in the regime associated with greater difficulty obtaining accurate dissociative-chemisorption barriers using GGA exchange. This is a screening indication, not proof that a particular functional fails.' :
        'The descriptor lies below your selected threshold. This exploratory numerical classification does not establish that GGA will fail for this system.';
    } else {
      result.classification = 'favorable';
      result.label = 'More favorable screening regime';
      result.explanation = threshold === DEFAULT_THRESHOLD ?
        'The descriptor lies above the selected threshold, where the paper found GGA-exchange-based specific-reaction-parameter functionals could achieve accurate barriers for its benchmark systems. This does not certify PBE, every GGA, or an untested reaction.' :
        'The descriptor lies above your selected threshold. This exploratory numerical classification does not establish that GGA will succeed for this system.';
    }
    if (uncertaintyKnown && !uncertaintyComplete) {
      result.explanation += ' The displayed range includes only the supplied uncertainty; the other input uncertainty is unknown.';
    }
    if (threshold !== DEFAULT_THRESHOLD) {
      result.explanation += ' You changed the threshold from the paper’s approximate 7 eV value; this classification uses your exploratory setting.';
    }
    return result;
  }

  return {
    evaluate: evaluate,
    DEFAULT_THRESHOLD: DEFAULT_THRESHOLD,
    DEFAULT_BORDERLINE_WIDTH: DEFAULT_BORDERLINE_WIDTH
  };
});
