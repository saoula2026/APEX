import assert from 'node:assert';
import { describe, it } from 'node:test';

import { CalculationEngine, EngineError } from '../engine/engine.js';

// ─── Fake repository (no DB) ──────────────────────────────────────────────────

function defaultFormulas() {
  return {
    f_area: {
      formula_id: 'f_area',
      name: 'Area',
      name_en: 'Area',
      name_ar: 'Area',
      expression: 'L * W',
      formula_type: 'NON_MATERIAL',
      output_unit_id: 'unit_m2',
      version: 1,
    },
    f_tile: {
      formula_id: 'f_tile',
      name: 'Tile qty',
      name_en: 'Tile qty',
      name_ar: 'Tile qty',
      expression: 'area * 1',
      formula_type: 'MATERIAL',
      output_unit_id: 'unit_m2',
      version: 1,
    },
    f_svc: {
      formula_id: 'f_svc',
      name: 'Install qty',
      name_en: 'Install qty',
      name_ar: 'Install qty',
      expression: 'area * 0.5',
      formula_type: 'SERVICE',
      output_unit_id: 'unit_m2',
      version: 1,
    },
  };
}

function defaultFields() {
  return [
    { field_id: 'fld_L', variable_name: 'L', field_type_name: 'number' },
    { field_id: 'fld_W', variable_name: 'W', field_type_name: 'number' },
  ];
}

function defaultMaterials() {
  return [
    {
      material_id: 'mat',
      material_name: 'Tile',
      material_name_en: 'Tile',
      material_name_ar: 'Tile',
      material_type: 'PRIMARY',
      unit_id: 'unit_m2',
      formula_id: 'f_tile',
      min_price_usd: 4,
      unit_price_usd: 5,
      max_price_usd: 6,
      default_waste_factor: 0.1,
    },
  ];
}

function defaultServices() {
  return [
    {
      service_id: 'svc',
      service_name: 'Tile installation',
      service_name_en: 'Tile installation',
      service_name_ar: 'Tile installation',
      unit_id: 'unit_m2',
      formula_id: 'f_svc',
      equipment_cost: 1000,
      manpower_cost: 500,
      install_labor_price: 250,
    },
  ];
}

function makeEngine(opts = {}) {
  const formulas = { ...defaultFormulas(), ...(opts.formulas || {}) };
  const fields = opts.fields ?? defaultFields();
  const materials = opts.materials ?? defaultMaterials();
  const services = opts.services ?? defaultServices();
  const rate = 'rate' in opts ? opts.rate : 100;
  const factor = 'factor' in opts ? opts.factor : 2;

  const repo = {
    async getLatestExchangeRate() { return rate; },
    async getMarketFactor() { return factor; },
    async getFormula(id) {
      const f = formulas[id];
      if (!f) throw new Error(`Formula not found: ${id}`);
      return f;
    },
    async getFormulaOutputs() { return opts.outputs ?? []; },
    async getFieldDefinitions() { return fields; },
    async getCoefficients() { return opts.coefficients ?? []; },
    async getMaterialsForCategory() { return materials; },
    async getServicesForCategory() { return services; },
    async getUnit() { return { symbol: 'm2' }; },
  };

  return new CalculationEngine(repo);
}

function makeInput(overrides = {}) {
  return {
    category_id: 'cat_leaf',
    selected_formula_id: 'f_area',
    selected_config_id: null,
    budget_type: 'MEDIUM',
    field_values: { fld_L: 4, fld_W: 5 },
    ...overrides,
  };
}

// ─── (a) Golden hand calculation (regression guard) ──────────────────────────

describe('engine input safety - golden hand calculation', () => {
  it('MEDIUM: area 20, waste 0.1 -> 22 * 5 * 100 * 2 = 22000; service 10*1750=17500; total 39500', async () => {
    const result = await makeEngine().calculate(makeInput());

    assert.strictEqual(result.intermediate_results.length, 1);
    assert.strictEqual(result.intermediate_results[0].value, 20);

    assert.strictEqual(result.material_lines.length, 1);
    const mat = result.material_lines[0];
    assert.strictEqual(mat.quantity, 20);
    assert.strictEqual(mat.quantity_with_waste, 22);
    assert.strictEqual(mat.sub_total, 22000);

    assert.strictEqual(result.service_lines.length, 1);
    const svc = result.service_lines[0];
    assert.strictEqual(svc.quantity, 10);
    assert.strictEqual(svc.unit_price, 1750);
    assert.strictEqual(svc.sub_total, 17500);

    assert.strictEqual(result.subtotal_primary, 22000);
    assert.strictEqual(result.subtotal_services, 17500);
    assert.strictEqual(result.total_cost, 39500);
  });

  it('LOW budget uses min_price_usd: material sub_total 17600', async () => {
    const result = await makeEngine().calculate(makeInput({ budget_type: 'LOW' }));
    assert.strictEqual(result.material_lines[0].sub_total, 17600);
    assert.strictEqual(result.total_cost, 17600 + 17500);
  });

  it('HIGH budget uses max_price_usd: material sub_total 26400', async () => {
    const result = await makeEngine().calculate(makeInput({ budget_type: 'HIGH' }));
    assert.strictEqual(result.material_lines[0].sub_total, 26400);
    assert.strictEqual(result.total_cost, 26400 + 17500);
  });

  it('accepts variable_name keys (web may send field_id or variable_name)', async () => {
    const result = await makeEngine().calculate(
      makeInput({ field_values: { L: 4, W: 5 } }),
    );
    assert.strictEqual(result.material_lines[0].sub_total, 22000);
    assert.strictEqual(result.total_cost, 39500);
  });
});

// ─── (b) Unknown field_values keys are ignored ───────────────────────────────

describe('engine input safety - unknown field_values keys', () => {
  it('unknown key does not change results when formula only uses declared vars', async () => {
    const engine = makeEngine();
    const baseline = await engine.calculate(makeInput());
    const withEvil = await engine.calculate(
      makeInput({ field_values: { fld_L: 4, fld_W: 5, evil_var: 999 } }),
    );

    assert.strictEqual(withEvil.total_cost, baseline.total_cost);
    assert.strictEqual(
      withEvil.material_lines[0].sub_total,
      baseline.material_lines[0].sub_total,
    );
  });

  it('formula referencing an undeclared key throws Unknown variable (key not injected)', async () => {
    const engine = makeEngine({
      formulas: {
        f_area: {
          ...defaultFormulas().f_area,
          expression: 'L * W + evil_var',
        },
      },
    });

    await assert.rejects(
      () => engine.calculate(
        makeInput({ field_values: { fld_L: 4, fld_W: 5, evil_var: 999 } }),
      ),
      (err) => {
        assert.ok(err instanceof EngineError, `expected EngineError, got ${err?.name}: ${err?.message}`);
        assert.match(err.message, /Unknown variable/);
        return true;
      },
    );
  });
});

// ─── (c) SELECT coercion rejects empty/non-numeric values ─────────────────────

describe('engine input safety - SELECT field coercion', () => {
  const selectFields = [
    ...defaultFields(),
    { field_id: 'fld_kind', variable_name: 'kind', field_type_name: 'select' },
  ];

  for (const bad of ['', '   ', null, true, false, {}, []]) {
    it(`SELECT value ${JSON.stringify(bad)} throws EngineError`, async () => {
      const engine = makeEngine({ fields: selectFields });
      await assert.rejects(
        () => engine.calculate(
          makeInput({
            field_values: { fld_L: 4, fld_W: 5, fld_kind: bad },
          }),
        ),
        (err) => {
          assert.ok(err instanceof EngineError, `expected EngineError, got ${err?.name}: ${err?.message}`);
          return true;
        },
      );
    });
  }

  it('SELECT accepts a non-empty numeric string', async () => {
    const engine = makeEngine({ fields: selectFields });
    const result = await engine.calculate(
      makeInput({ field_values: { fld_L: 4, fld_W: 5, fld_kind: '2' } }),
    );
    assert.strictEqual(result.material_lines.length, 1);
  });
});

// ─── (d) Invalid selected budget price -> skipped material ────────────────────

describe('engine input safety - material pricing validation', () => {
  it('LOW material with min_price_usd=0 is skipped with a reason, not priced at 0', async () => {
    const materials = [
      { ...defaultMaterials()[0], min_price_usd: 0 },
    ];
    const engine = makeEngine({ materials });

    const result = await engine.calculate(makeInput({ budget_type: 'LOW' }));

    assert.strictEqual(result.material_lines.length, 0);
    assert.strictEqual(result.skipped_materials.length, 1);
    const skipped = result.skipped_materials[0];
    assert.strictEqual(skipped.material_id, 'mat');
    assert.match(skipped.reason, /price/i);
    assert.strictEqual(result.subtotal_primary, 0);
  });

  it('material with null/undefined/NaN selected price is skipped', async () => {
    for (const badPrice of [null, undefined, NaN, -1, 0]) {
      // MEDIUM uses unit_price_usd; null/undefined and <=0 are invalid.
      const materials = [
        { ...defaultMaterials()[0], unit_price_usd: badPrice },
      ];
      const engine = makeEngine({ materials });
      const result = await engine.calculate(makeInput({ budget_type: 'MEDIUM' }));

      assert.strictEqual(
        result.material_lines.length,
        0,
        `expected material skipped for unit_price_usd=${String(badPrice)}`,
      );
      assert.strictEqual(result.skipped_materials.length, 1);
      assert.match(result.skipped_materials[0].reason, /price/i);
    }
  });
});

// ─── (e) Invalid waste factor -> skipped material ────────────────────────────

describe('engine input safety - material waste validation', () => {
  for (const badWaste of [null, undefined, NaN, -0.1]) {
    it(`waste factor ${String(badWaste)} skips the material with a reason`, async () => {
      const materials = [
        { ...defaultMaterials()[0], default_waste_factor: badWaste },
      ];
      const engine = makeEngine({ materials });

      const result = await engine.calculate(makeInput());

      assert.strictEqual(
        result.material_lines.length,
        0,
        `expected material skipped for waste_factor=${String(badWaste)}`,
      );
      assert.strictEqual(result.skipped_materials.length, 1);
      const skipped = result.skipped_materials[0];
      assert.strictEqual(skipped.material_id, 'mat');
      assert.match(skipped.reason, /waste/i);
    });
  }
});

// ─── (f) Exchange rate / market factor validation ─────────────────────────────

describe('engine input safety - rate and market factor validation', () => {
  for (const badRate of [0, -1, NaN, undefined]) {
    it(`latest rate ${String(badRate)} throws EngineError`, async () => {
      const engine = makeEngine({ rate: badRate });
      await assert.rejects(
        () => engine.calculate(makeInput()),
        (err) => {
          assert.ok(err instanceof EngineError, `expected EngineError, got ${err?.name}: ${err?.message}`);
          return true;
        },
      );
    });
  }

  for (const badFactor of [0, -1, NaN, undefined]) {
    it(`market factor ${String(badFactor)} throws EngineError`, async () => {
      const engine = makeEngine({ factor: badFactor });
      await assert.rejects(
        () => engine.calculate(makeInput()),
        (err) => {
          assert.ok(err instanceof EngineError, `expected EngineError, got ${err?.name}: ${err?.message}`);
          return true;
        },
      );
    });
  }
});
