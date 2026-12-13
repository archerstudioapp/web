(function () {
  'use strict';

  const scriptUrl = document.currentScript && document.currentScript.src;
  if (!scriptUrl) throw new Error('Pricing configuration script URL is unavailable.');

  const pricingUrl = new URL('../pricing.json', scriptUrl);
  window.ARCHER_PRICING_READY = fetch(pricingUrl, { cache: 'no-store' })
    .then((response) => {
      if (!response.ok) throw new Error(`Could not load pricing.json (${response.status}).`);
      return response.json();
    })
    .then((source) => {
      const basePricePHP = Number(source.basePricePHP);
      const divisor = Number(source.extraPrintPriceDivisor);
      const defaultPrintCopies = Number(source.defaultPrintCopies);
      const default4rPrintCopies = source.default4rPrintCopies == null
        ? 1
        : Number(source.default4rPrintCopies);
      const maxExtraPrints = Number(source.maxExtraPrints);
      // Full 4R sessions. Falls back to PHP 95 exactly like the queue-pos function does.
      const rawBase4rPricePHP = Number(source.base4rPricePHP);
      const base4rPricePHP = Number.isFinite(rawBase4rPricePHP) && rawBase4rPricePHP > 0
        ? rawBase4rPricePHP
        : 95;

      if (!Number.isFinite(basePricePHP) || basePricePHP <= 0
        || !Number.isFinite(divisor) || divisor <= 0
        || !Number.isInteger(defaultPrintCopies) || defaultPrintCopies < 1
        || !Number.isInteger(default4rPrintCopies) || default4rPrintCopies < 1
        || default4rPrintCopies > 10
        || !Number.isInteger(maxExtraPrints) || maxExtraPrints < 0 || maxExtraPrints > 10
        || source.currency !== 'PHP'
        || source.extraPrintRounding !== 'nearest-whole-peso') {
        throw new Error('pricing.json contains invalid POS pricing settings.');
      }

      const basePriceCents = Math.round(basePricePHP * 100);
      const extraPrintUnitPHP = Math.round(basePricePHP / divisor);
      const extraPrintUnitCents = extraPrintUnitPHP * 100;
      if (!Number.isSafeInteger(basePriceCents) || basePriceCents <= 0
        || Math.abs(basePriceCents / 100 - basePricePHP) > 0.000001
        || !Number.isSafeInteger(extraPrintUnitCents) || extraPrintUnitCents <= 0
        || basePriceCents + maxExtraPrints * extraPrintUnitCents > 2147483647) {
        throw new Error('pricing.json amounts exceed the supported POS range.');
      }
      const base4rPriceCents = Math.round(base4rPricePHP * 100);
      // Same rounding as the queue-pos function: 95 / 2 becomes 48.
      const extraPrint4rUnitPHP = Math.round(base4rPricePHP / divisor);
      const extraPrint4rUnitCents = extraPrint4rUnitPHP * 100;
      if (!Number.isSafeInteger(base4rPriceCents) || base4rPriceCents <= 0
        || Math.abs(base4rPriceCents / 100 - base4rPricePHP) > 0.000001
        || !Number.isSafeInteger(extraPrint4rUnitCents) || extraPrint4rUnitCents <= 0
        || base4rPriceCents + maxExtraPrints * extraPrint4rUnitCents > 2147483647) {
        throw new Error('pricing.json contains an invalid 4R price.');
      }
      const pricing = Object.freeze({
        ...source,
        basePriceCents,
        extraPrintUnitPHP,
        extraPrintUnitCents,
        base4rPricePHP,
        base4rPriceCents,
        extraPrint4rUnitPHP,
        extraPrint4rUnitCents,
        // Price of one session for a frame format ('4r' costs more than strips).
        forFormat: (format) => format === '4r'
          ? { baseCents: base4rPriceCents, extraUnitCents: extraPrint4rUnitCents }
          : { baseCents: basePriceCents, extraUnitCents: extraPrintUnitCents }
      });
      window.ARCHER_PRICING = pricing;
      document.querySelectorAll('[data-pricing="base"]').forEach((element) => {
        element.textContent = `${source.currency} ${basePricePHP.toFixed(2)}`;
      });
      document.querySelectorAll('[data-pricing="base-4r"]').forEach((element) => {
        element.textContent = `${source.currency} ${base4rPricePHP.toFixed(2)}`;
      });
      document.querySelectorAll('[data-pricing="extra-unit-4r"]').forEach((element) => {
        element.textContent = `${source.currency} ${extraPrint4rUnitPHP.toFixed(2)}`;
      });
      document.querySelectorAll('[data-pricing="extra-unit"]').forEach((element) => {
        element.textContent = `${source.currency} ${extraPrintUnitPHP.toFixed(2)}`;
      });
      document.querySelectorAll('[data-pricing="default-copies"]').forEach((element) => {
        element.textContent = String(defaultPrintCopies);
      });
      document.querySelectorAll('[data-pricing="default-4r-copies"]').forEach((element) => {
        element.textContent = String(default4rPrintCopies);
      });
      document.querySelectorAll('[data-pricing-max="extraPrints"]').forEach((element) => {
        element.max = String(maxExtraPrints);
      });
      return pricing;
    });
})();