import {
  mapProjectFromAPI,
  mapEstimationFromAPI,
  mapSavedLeafFromAPI,
  mapSubscriptionFromAPI,
  mapCalculationResultFromAPI,
  mapFieldDefinitionFromAPI,
  mapPlanFromAPI,
  mapUsageFromAPI,
} from '../api/mappers';
import type {
  RawProject,
  RawEstimationReport,
  RawSavedLeafCalculation,
  RawSubscription,
  RawCalculationResult,
  RawFieldDefinition,
  RawPlan,
  RawUsage,
} from '../api/types';

describe('mapProjectFromAPI', () => {
  it('maps a PFE-shaped project row (pg numeric as string, snake_case) to camelCase domain model', () => {
    // Realistic shape from Postgres/Express: numeric columns come back as strings in some pg configs.
    // Envelope is already unwrapped by the API layer; mapper receives the row object.
    const raw = {
      project_id: 'proj_123',
      name: 'Villa Renovation',
      description: 'Phase 1',
      status: 'ACTIVE',
      created_at: '2026-03-10T09:00:00.000Z',
      estimation_id: 'est_456',
      total_cost: '123.5',
      leaf_count: '4',
      user_id: 'user_789',
      image_url: 'https://cdn.example.com/p.png',
      budget_category: 'MEDIUM',
    } as unknown as RawProject;

    const result = mapProjectFromAPI(raw);

    expect(result).toEqual({
      projectId: 'proj_123',
      name: 'Villa Renovation',
      description: 'Phase 1',
      status: 'active',
      createdAt: '2026-03-10T09:00:00.000Z',
      estimationId: 'est_456',
      totalCost: 123.5,
      leafCount: 4,
      userId: 'user_789',
      imageUrl: 'https://cdn.example.com/p.png',
      budgetEstimation: 123.5,
      estimationStatus: 'ACTIVE',
      estimatedBudget: 123.5,
      lastCalculationId: null,
      calculationStatus: 'PENDING',
      budgetCategory: 'MEDIUM',
    });
  });

  it('normalizes FINISHED status to completed and coerces missing numerics to 0', () => {
    const raw = {
      project_id: 'p2',
      name: 'Done Project',
      status: 'FINISHED',
      created_at: '2026-01-01T00:00:00Z',
      estimation_id: 'e2',
      // total_cost/leaf_count omitted (nullish) -> should coerce to 0
    } as unknown as RawProject;

    const result = mapProjectFromAPI(raw);

    expect(result.status).toBe('completed');
    expect(result.estimationStatus).toBe('CALCULATED');
    expect(result.calculationStatus).toBe('DONE');
    expect(result.totalCost).toBe(0);
    expect(result.leafCount).toBe(0);
    expect(result.budgetEstimation).toBe(0);
    expect(result.estimatedBudget).toBe(0);
  });
});

describe('mapSavedLeafFromAPI', () => {
  it('maps a saved leaf with material_lines/service_lines and pg numeric strings', () => {
    const raw: RawSavedLeafCalculation = {
      project_details_id: 'pd_1',
      category_id: 'cat_floor',
      category_name_en: 'Flooring',
      category_name_ar: 'أرضيات',
      selected_formula_id: 'f_1',
      formula_name_en: 'Tile Area',
      formula_name_ar: 'مساحة البلاط',
      selected_config_id: 'cfg_1',
      config_name: 'Standard',
      formula_version_snapshot: 2 as unknown as number,
      field_values: { length: 10, width: 5 },
      results: { area: 50, cout_total: 999 },
      created_at: '2026-03-11T12:00:00Z',
      leaf_total: '250.75' as unknown as number,
      material_lines: [
        {
          detail_id: 'dmat_1',
          project_details_id: 'pd_1',
          material_id: 'mat_1',
          material_name: 'Ceramic Tile',
          material_name_en: 'Ceramic Tile',
          material_name_ar: 'بلاط',
          material_type: 'PRIMARY',
          quantity: '50' as unknown as number,
          applied_waste: '0.1' as unknown as number,
          quantity_with_waste: '55' as unknown as number,
          unit_price_snapshot: '4.5' as unknown as number,
          waste_factor_snapshot: '0.1' as unknown as number,
          sub_total: '247.5' as unknown as number,
          unit_symbol: 'm2',
        },
      ],
      service_lines: [
        {
          detail_id: 'dsvc_1',
          project_details_id: 'pd_1',
          service_id: 'svc_1',
          service_name: 'Installation',
          service_name_en: 'Installation',
          service_name_ar: 'تركيب',
          quantity: '50' as unknown as number,
          unit_symbol: 'm2',
          unit_price: '3' as unknown as number,
          unit_price_snapshot: '3' as unknown as number,
          equipment_cost: '10' as unknown as number,
          manpower_cost: '140' as unknown as number,
          install_labor_price: '2.8' as unknown as number,
          sub_total: '150' as unknown as number,
        },
      ],
    };

    const result = mapSavedLeafFromAPI(raw);

    expect(result.projectDetailsId).toBe('pd_1');
    expect(result.categoryId).toBe('cat_floor');
    expect(result.categoryName).toBe('Flooring'); // prefers name_en
    expect(result.selectedFormulaId).toBe('f_1');
    expect(result.formulaName).toBe('Tile Area');
    expect(result.selectedConfigId).toBe('cfg_1');
    expect(result.configName).toBe('Standard');
    expect(result.formulaVersionSnapshot).toBe(2);
    expect(result.fieldValues).toEqual({ length: 10, width: 5 });
    expect(result.results).toEqual({ area: 50, cout_total: 999 });
    expect(result.createdAt).toBe('2026-03-11T12:00:00Z');
    expect(result.leafTotal).toBe(250.75);

    expect(result.materialLines).toHaveLength(1);
    expect(result.materialLines[0]).toEqual({
      materialId: 'mat_1',
      materialName: 'Ceramic Tile',
      materialNameEn: 'Ceramic Tile',
      materialNameAr: 'بلاط',
      materialType: 'PRIMARY',
      quantity: 50,
      appliedWaste: 0.1,
      quantityWithWaste: 55,
      unitPriceSnapshot: 4.5,
      wasteFactorSnapshot: 0.1,
      subTotal: 247.5,
      unitSymbol: 'm2',
    });

    expect(result.serviceLines).toHaveLength(1);
    const serviceLine = result.serviceLines![0];
    expect(serviceLine).toEqual({
      serviceId: 'svc_1',
      serviceName: 'Installation',
      serviceNameEn: 'Installation',
      serviceNameAr: 'تركيب',
      quantity: 50,
      unitSymbol: 'm2',
      unitPrice: 3,
      unitPriceSnapshot: 3,
      equipmentCost: 10,
      manpowerCost: 140,
      installLaborPrice: 2.8,
      subTotal: 150,
    });
  });

  it('uses the server leaf_total even when results contain cout_total (no client fallback)', () => {
    const raw = {
      project_details_id: 'pd_2',
      category_id: 'cat_2',
      category_name_en: 'Paint',
      selected_formula_id: 'f_2',
      formula_name_en: 'Paint Cost',
      formula_version_snapshot: 1,
      field_values: { area: 20 },
      results: { cout_total: 99.9 },
      created_at: '2026-03-11T12:00:00Z',
      leaf_total: '12.5',
      material_lines: [],
      service_lines: [],
    } as unknown as RawSavedLeafCalculation;

    const result = mapSavedLeafFromAPI(raw);
    // Server leaf_total is authoritative — cout_total in results must NOT override it.
    expect(result.leafTotal).toBe(12.5);

    const zeroRaw = { ...raw, leaf_total: 0 } as unknown as RawSavedLeafCalculation;
    expect(mapSavedLeafFromAPI(zeroRaw).leafTotal).toBe(0);
  });
});

describe('mapEstimationFromAPI', () => {
  it('maps an estimation report with nested leaf_calculations (PFE-shaped, numeric strings)', () => {
    const raw: RawEstimationReport = {
      estimation_id: 'est_1',
      project_id: 'proj_123',
      budget_type: 'MEDIUM',
      total_budget: '5000' as unknown as number,
      total_cost: '1234.56' as unknown as number,
      leaf_count: '2' as unknown as number,
      created_at: '2026-03-12T08:00:00Z',
      leaf_calculations: [
        {
          project_details_id: 'pd_1',
          category_id: 'cat_floor',
          category_name_en: 'Flooring',
          selected_formula_id: 'f_1',
          formula_name_en: 'Tile Area',
          selected_config_id: null,
          config_name: null,
          formula_version_snapshot: '1' as unknown as number,
          field_values: { length: 10 },
          results: { total: 100 },
          created_at: '2026-03-12T08:00:00Z',
          leaf_total: '100' as unknown as number,
          material_lines: [
            {
              material_id: 'm1',
              material_name: 'Tile',
              material_type: 'PRIMARY',
              quantity: '10' as unknown as number,
              applied_waste: '0' as unknown as number,
              quantity_with_waste: '10' as unknown as number,
              unit_price_snapshot: '10' as unknown as number,
              waste_factor_snapshot: '0' as unknown as number,
              sub_total: '100' as unknown as number,
            },
          ],
          service_lines: [],
        },
      ],
    };

    const result = mapEstimationFromAPI(raw);

    expect(result.estimationId).toBe('est_1');
    expect(result.projectId).toBe('proj_123');
    expect(result.budgetType).toBe('MEDIUM');
    expect(result.totalBudget).toBe(5000);
    expect(result.totalCost).toBe(1234.56);
    expect(result.leafCount).toBe(2);
    expect(result.createdAt).toBe('2026-03-12T08:00:00Z');
    expect(result.leafCalculations).toHaveLength(1);

    const leaf = result.leafCalculations[0];
    expect(leaf.projectDetailsId).toBe('pd_1');
    expect(leaf.categoryName).toBe('Flooring');
    expect(leaf.formulaName).toBe('Tile Area');
    expect(leaf.formulaVersionSnapshot).toBe(1);
    expect(leaf.leafTotal).toBe(100);
    expect(leaf.materialLines[0].quantity).toBe(10);
    expect(leaf.materialLines[0].subTotal).toBe(100);
  });

  it('defaults missing numeric fields to 0 and handles empty leaf_calculations', () => {
    const raw = {
      estimation_id: 'est_2',
      project_id: 'proj_2',
      budget_type: 'LOW',
      created_at: '2026-03-12T08:00:00Z',
      leaf_calculations: null,
    } as unknown as RawEstimationReport;

    const result = mapEstimationFromAPI(raw);
    expect(result.totalBudget).toBe(0);
    expect(result.totalCost).toBe(0);
    expect(result.leafCount).toBe(0);
    expect(result.leafCalculations).toEqual([]);
  });
});

describe('mapSubscriptionFromAPI', () => {
  it('maps server envelope-unwrapped subscription shape (nested plan/period, features_snapshot)', () => {
    // Realistic server shape after envelope unwrap (see mappers/types comments)
    const raw = {
      subscription_id: 'sub_abc',
      status: 'ACTIVE',
      plan: { name: 'Pro', price: 29, duration: 30 },
      period: { start: '2026-03-01T00:00:00Z', end: '2026-03-31T00:00:00Z' },
      features_snapshot: { projects_limit: 10, ai: true },
      billingCycle: 'monthly',
    } as unknown as RawSubscription;

    const result = mapSubscriptionFromAPI(raw);

    expect(result).toEqual({
      planName: 'Pro',
      // Server /me plan object has no type field — unknown stays null (clean type allows it).
      planType: null,
      subscriptionStatus: 'ACTIVE',
      startDate: '2026-03-01T00:00:00Z',
      endDate: '2026-03-31T00:00:00Z',
      planId: 'sub_abc',
      isActive: true,
      features: { projects_limit: 10, ai: true },
    });
  });

  it('defaults missing plan/period fields and coerces inactive status', () => {
    const raw = {
      status: 'INACTIVE',
      features_snapshot: {},
    } as unknown as RawSubscription;

    const result = mapSubscriptionFromAPI(raw);

    expect(result.planName).toBe('Free Plan');
    expect(result.planType).toBeNull();
    expect(result.subscriptionStatus).toBe('INACTIVE');
    expect(result.planId).toBeNull();
    expect(result.isActive).toBe(false);
    expect(typeof result.startDate).toBe('string');
    expect(typeof result.endDate).toBe('string');
  });

  it('returns safe default for null/undefined input', () => {
    const result = mapSubscriptionFromAPI(null as unknown as RawSubscription);
    expect(result.planName).toBe('Free Plan');
    expect(result.planType).toBeNull();
    expect(result.subscriptionStatus).toBe('INACTIVE');
    expect(result.isActive).toBe(false);
    expect(result.planId).toBeNull();
    expect(result.features).toEqual({});
    // start/end default to "now" ISO strings - just assert they are strings
    expect(typeof result.startDate).toBe('string');
    expect(typeof result.endDate).toBe('string');
  });
});

describe('mapCalculationResultFromAPI', () => {
  it('maps the engine result: skipped lines, subtotals, budget_type, typed service lines; results derived from output_key', () => {
    const raw: RawCalculationResult = {
      category_id: 'cat_floor',
      selected_formula_id: 'f_1',
      selected_config_id: 'cfg_1',
      formula_version_snapshot: 3,
      budget_type: 'HIGH',
      intermediate_results: [
        {
          formula_id: 'f_1',
          formula_version: 3,
          output_key: 'total_area',
          namespaced_key: 'flooring.total_area',
          output_label_en: 'Total Area',
          output_label_ar: 'المساحة الإجمالية',
          value: '50' as unknown as number,
          unit_symbol: 'm2',
        },
        {
          formula_id: 'f_1',
          formula_version: 3,
          output_key: 'tile_count',
          namespaced_key: 'flooring.tile_count',
          output_label_en: 'Tile Count',
          output_label_ar: 'عدد البلاط',
          value: 100,
          unit_symbol: 'pcs',
        },
      ],
      material_lines: [
        {
          material_id: 'mat_1',
          material_name: 'Ceramic Tile',
          material_name_en: 'Ceramic Tile',
          material_name_ar: 'بلاط',
          material_type: 'PRIMARY',
          quantity: '50' as unknown as number,
          unit_symbol: 'm2',
          unit_price_usd: '4.5' as unknown as number,
          unit_price_snapshot: '4.5' as unknown as number,
          budget_type_applied: 'HIGH',
          waste_factor: '0.1' as unknown as number,
          waste_factor_snapshot: '0.1' as unknown as number,
          applied_waste: '0.1' as unknown as number,
          quantity_with_waste: '55' as unknown as number,
          sub_total: '247.5' as unknown as number,
        },
      ],
      skipped_materials: [
        {
          material_id: 'mat_2',
          material_name: 'Grout',
          material_name_en: 'Grout',
          material_name_ar: 'غراء',
          reason: 'NO_PRICE_FOR_BUDGET',
        },
      ],
      subtotal_primary: '247.5' as unknown as number,
      subtotal_accessory: 0,
      service_lines: [
        {
          service_id: 'svc_1',
          service_name: 'Installation',
          service_name_en: 'Installation',
          service_name_ar: 'تركيب',
          quantity: '50' as unknown as number,
          unit_symbol: 'm2',
          unit_price: '3' as unknown as number,
          unit_price_snapshot: '3' as unknown as number,
          equipment_cost: '10' as unknown as number,
          manpower_cost: '140' as unknown as number,
          install_labor_price: '2.8' as unknown as number,
          sub_total: '150' as unknown as number,
        },
      ],
      skipped_services: [
        { service_id: 'svc_2', service_name: 'Polishing', reason: 'NOT_CONFIGURED' },
      ],
      subtotal_services: '150' as unknown as number,
      total_cost: '397.5' as unknown as number,
      computed_at: '2026-03-12T09:00:00Z',
    };

    const result = mapCalculationResultFromAPI(raw);

    // Engine never sends a `results` record — mapper derives it from intermediate_results/output_key.
    expect(result.results).toEqual({ total_area: 50, tile_count: 100 });
    expect(result.budgetType).toBe('HIGH');
    expect(result.subtotalPrimary).toBe(247.5);
    expect(result.subtotalAccessory).toBe(0);
    expect(result.subtotalServices).toBe(150);
    expect(result.totalCost).toBe(397.5);
    expect(result.skippedMaterials).toEqual([
      { materialId: 'mat_2', materialName: 'Grout', materialNameEn: 'Grout', materialNameAr: 'غراء', reason: 'NO_PRICE_FOR_BUDGET' },
    ]);
    expect(result.skippedServices).toEqual([
      { serviceId: 'svc_2', serviceName: 'Polishing', reason: 'NOT_CONFIGURED' },
    ]);
    expect(result.materialLines).toHaveLength(1);
    expect(result.materialLines[0]).toMatchObject({ materialId: 'mat_1', quantity: 50, subTotal: 247.5 });
    expect(result.serviceLines).toEqual([
      {
        serviceId: 'svc_1',
        serviceName: 'Installation',
        serviceNameEn: 'Installation',
        serviceNameAr: 'تركيب',
        quantity: 50,
        unitSymbol: 'm2',
        unitPrice: 3,
        unitPriceSnapshot: 3,
        equipmentCost: 10,
        manpowerCost: 140,
        installLaborPrice: 2.8,
        subTotal: 150,
      },
    ]);
    expect(result.intermediateResults[0]).toMatchObject({ outputKey: 'total_area', outputLabel: 'Total Area', value: 50 });
  });
});

describe('mapFieldDefinitionFromAPI', () => {
  it('maps variable_name/field_type_name from leaf detail fields', () => {
    const raw: RawFieldDefinition = {
      field_id: 'field_1',
      label: 'Length',
      label_ar: 'الطول',
      required: true,
      default_value: 0,
      sort_order: 1,
      unit_symbol: 'm',
      is_computed: false,
      variable_name: 'length',
      field_type_id: 'ft_number',
      field_type_name: 'number',
    };

    const result = mapFieldDefinitionFromAPI(raw);
    expect(result.variableName).toBe('length');
    expect(result.fieldTypeName).toBe('number');
  });
});

describe('mapPlanFromAPI', () => {
  it('maps a plans-list item (id + features object) to PlanFeature[]', () => {
    const raw: RawPlan = {
      id: 'plan_1',
      name_en: 'Pro',
      name_ar: 'احترافي',
      price: '29' as unknown as number,
      duration: 30,
      plan_type_id: 'pt_1',
      plan_type_name: 'PROFESSIONAL',
      features: { projects_limit: 10, ai_usage_limit: 'unlimited' },
    };

    const result = mapPlanFromAPI(raw);
    expect(result.planId).toBe('plan_1');
    expect(result.nameEn).toBe('Pro');
    expect(result.price).toBe(29);
    expect(result.planTypeName).toBe('PROFESSIONAL');
    expect(result.features).toEqual([
      { featureKey: 'projects_limit', featureValue: 10 },
      { featureKey: 'ai_usage_limit', featureValue: 'unlimited' },
    ]);
    expect(result.descriptionEn).toBe('Up to 10 projects');
  });
});

describe('mapUsageFromAPI', () => {
  it('maps the /me/usage shape (unlimited -> -1)', () => {
    const raw: RawUsage = {
      subscription_id: 'sub_abc',
      plan_ends_at: '2026-03-31T00:00:00Z',
      usage: {
        projects: { used: 2, limit: 10, unlimited: false, percentage: 20 },
        ai: { used: 0, limit: null, unlimited: true, percentage: null },
        estimations: { used: 5, limit: 50, unlimited: false, percentage: 10 },
      },
    };

    const result = mapUsageFromAPI(raw);
    expect(result.projectsLimit).toEqual({ used: 2, limit: 10 });
    expect(result.aiUsageLimit).toEqual({ used: 0, limit: -1 });
    expect(result.leafCalculationsLimit).toEqual({ used: 5, limit: 50 });
  });
});
