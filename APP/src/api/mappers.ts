/**
 * Apex — API Response Mappers
 *
 * This is the SINGLE normalization layer between backend responses and frontend domain models.
 * All snake_case → camelCase conversions happen HERE and NOWHERE ELSE.
 *
 * Architecture: Backend → API Layer → Mappers → Hooks → UI
 *
 * Rules:
 *  1. Every backend response MUST pass through a mapper before reaching hooks/UI
 *  2. Mappers MUST return clean domain types (camelCase, normalized enums)
 *  3. UI MUST NEVER import Raw* types — only clean domain types
 */

import type {
  RawProject,
  RawCategory,
  RawUser,
  RawEstimationReport,
  RawSavedLeafCalculation,
  RawMaterialLine,
  RawServiceLine,
  RawSkippedMaterial,
  RawSkippedService,
  RawIntermediateResult,
  RawCalculationResult,
  RawLeafDetail,
  RawFormula,
  RawFieldDefinition,
  RawMaterialConfig,
  RawSubscription,
  RawUsage,
  RawUsageItem,
  RawPlan,
  RawPlanType,
  // Clean domain types
  Project,
  Category,
  User,
  EstimationReport,
  SavedLeafCalculation,
  MaterialLine,
  ServiceLine,
  SkippedMaterial,
  SkippedService,
  IntermediateResult,
  CalculationResult,
  LeafDetail,
  Formula,
  FieldDefinition,
  MaterialConfig,
  Subscription,
  Usage,
  Plan,
  PlanFeature,
  PlanType,
} from './types';

// ─── Project Mappers ──────────────────────────────────────────────────────────

/**
 * Normalizes a raw project response into a clean domain model.
 * - image_url → imageUrl
 * - created_at → createdAt
 * - project_id → projectId
 * - estimation_id → estimationId
 * - total_cost → totalCost
 * - leaf_count → leafCount
 * - user_id → userId
 * - status: ACTIVE/ARCHIVED/FINISHED/COMPLETED → 'active' | 'completed'
 */
export function mapProjectFromAPI(raw: RawProject): Project {
  const s = (raw?.status || '').toUpperCase();
  let normalizedStatus: Project['status'] = 'active';
  if (s === 'ARCHIVED' || s === 'FINISHED' || s === 'COMPLETED') {
    normalizedStatus = 'completed';
  }

  return {
    projectId: raw?.project_id || '',
    name: raw?.name || 'Untitled Project',
    description: raw?.description ?? null,
    status: normalizedStatus,
    createdAt: raw?.created_at || new Date().toISOString(),
    estimationId: raw?.estimation_id || '',
    // Force Number() coercion: postgres drivers can return numerics as strings in some configs
    totalCost: Number(raw?.total_cost ?? 0),
    leafCount: Number(raw?.leaf_count ?? 0),
    userId: raw?.user_id,
    imageUrl: raw?.imageUrl || raw?.image_url || raw?.image || raw?.imagePath || null,
    budgetEstimation: Number(raw?.total_cost ?? 0),
    estimationStatus: normalizedStatus === 'completed' ? 'CALCULATED' : 'ACTIVE',
    estimatedBudget: Number(raw?.total_cost ?? 0),
    lastCalculationId: raw?.last_calculation_id || null,
    calculationStatus: normalizedStatus === 'completed' ? 'DONE' : 'PENDING',
    budgetCategory: raw?.budget_category ?? null,
  };
}

export function mapProjectsFromAPI(raw: RawProject[]): Project[] {
  return Array.isArray(raw) ? raw.map(mapProjectFromAPI) : [];
}

// ─── Category Mappers ─────────────────────────────────────────────────────────

/**
 * Normalizes a raw category response.
 * - category_id → categoryId
 * - parent_id → parentId
 * - category_level → categoryLevel
 * - name_en → nameEn
 * - name_ar → nameAr
 * - sort_order → sortOrder
 */
export function mapCategoryFromAPI(raw: RawCategory): Category {
  return {
    categoryId: raw.category_id,
    parentId: raw.parent_id,
    categoryLevel: raw.category_level,
    nameEn: raw.name_en,
    nameAr: raw.name_ar,
    icon: raw.icon,
    // Force Number() coercion: postgres drivers can return numerics as strings
    sortOrder: Number(raw.sort_order ?? 0),
  };
}

export function mapCategoriesFromAPI(raw: RawCategory[]): Category[] {
  return Array.isArray(raw) ? raw.map(mapCategoryFromAPI) : [];
}

// ─── User Mapper ──────────────────────────────────────────────────────────────

/**
 * Normalizes a raw user response.
 * - avatar_url → avatarUrl
 */
export function mapUserFromAPI(raw: RawUser): User {
  if (!raw) {
    return { id: '', name: 'Unknown', email: '', role: 'CLIENT' };
  }
  return {
    id: raw.id || '',
    name: raw.name || 'Unknown',
    email: raw.email || '',
    role: raw.role || 'CLIENT',
    avatarUrl: raw.avatar_url,
    language: raw.language,
    status: raw.status,
    createdAt: raw.created_at,
  };
}

// ─── Material Line Mapper ─────────────────────────────────────────────────────

export function mapMaterialLineFromAPI(raw: RawMaterialLine): MaterialLine {
  return {
    materialId: raw?.material_id || '',
    materialName: raw?.material_name || 'Unknown Material',
    materialNameEn: raw?.material_name_en,
    materialNameAr: raw?.material_name_ar,
    materialType: raw?.material_type || 'PRIMARY',
    // Force Number() coercion: postgres drivers can return numerics as strings
    quantity: Number(raw?.quantity ?? 0),
    appliedWaste: Number(raw?.applied_waste ?? 0),
    quantityWithWaste: Number(raw?.quantity_with_waste ?? 0),
    unitPriceSnapshot: Number(raw?.unit_price_snapshot ?? 0),
    wasteFactorSnapshot: Number(raw?.waste_factor_snapshot ?? 0),
    subTotal: Number(raw?.sub_total ?? 0),
    unitSymbol: raw?.unit_symbol,
  };
}

// ─── Service Line Mapper ──────────────────────────────────────────────────────

export function mapServiceLineFromAPI(raw: RawServiceLine): ServiceLine {
  return {
    serviceId: raw?.service_id || '',
    serviceName: raw?.service_name || raw?.service_name_en || 'Unknown Service',
    serviceNameEn: raw?.service_name_en || raw?.service_name || '',
    serviceNameAr: raw?.service_name_ar || '',
    quantity: Number(raw?.quantity ?? 0),
    unitSymbol: raw?.unit_symbol || '',
    unitPrice: Number(raw?.unit_price ?? raw?.unit_price_snapshot ?? 0),
    unitPriceSnapshot: Number(raw?.unit_price_snapshot ?? raw?.unit_price ?? 0),
    equipmentCost: Number(raw?.equipment_cost ?? 0),
    manpowerCost: Number(raw?.manpower_cost ?? 0),
    installLaborPrice: Number(raw?.install_labor_price ?? 0),
    subTotal: Number(raw?.sub_total ?? 0),
  };
}

export function mapSkippedMaterialFromAPI(raw: RawSkippedMaterial): SkippedMaterial {
  return {
    materialId: raw?.material_id || '',
    materialName: raw?.material_name || 'Unknown Material',
    materialNameEn: raw?.material_name_en || raw?.material_name || '',
    materialNameAr: raw?.material_name_ar || '',
    reason: raw?.reason || '',
  };
}

export function mapSkippedServiceFromAPI(raw: RawSkippedService): SkippedService {
  return {
    serviceId: raw?.service_id || '',
    serviceName: raw?.service_name || 'Unknown Service',
    reason: raw?.reason || '',
  };
}

// ─── Intermediate Result Mapper ───────────────────────────────────────────────

export function mapIntermediateResultFromAPI(raw: RawIntermediateResult): IntermediateResult {
  // outputKey is the DB-safe identifier, outputLabel is just a display string
  // NEVER use outputLabel as a map key — only outputKey
  const outputKey = (raw?.output_key || 'unknown').trim().toLowerCase().replace(/\s+/g, '_');
  
  // outputLabel is display-only — prefer the engine's en label, fallback to readable outputKey
  const outputLabel: string =
    (typeof raw?.output_label_en === 'string' && raw.output_label_en.trim() !== '')
      ? raw.output_label_en
      : outputKey.replace(/_/g, ' ');

  return {
    formulaId: raw?.formula_id || '',
    formulaVersion: Number(raw?.formula_version ?? 0),
    outputKey,
    outputLabel,
    // Force Number() coercion: engine can return numeric as string in edge cases
    value: Number(raw?.value ?? 0),
    unitSymbol: raw?.unit_symbol || '',
  };
}

// ─── Calculation Result Mapper ────────────────────────────────────────────────

export function mapCalculationResultFromAPI(raw: RawCalculationResult): CalculationResult {
  // Defensively map intermediate results — never crash on malformed data
  let intermediateResults: IntermediateResult[] = [];
  try {
    intermediateResults = (raw?.intermediate_results || [])
      .filter((r) => r != null)
      .map(mapIntermediateResultFromAPI);
  } catch (e) {
    console.warn('[Mapper] Failed to map intermediate_results:', e);
  }

  // The engine never sends a `results` record — derive it client-side from
  // intermediate_results for the save payload. CRITICAL: ALWAYS use outputKey
  // as the map key — NEVER outputLabel (which is display-only).
  const results = intermediateResults.reduce((acc, r) => {
    const safeKey = (r.outputKey || 'unknown').trim().toLowerCase().replace(/\s+/g, '_');
    if (safeKey) acc[safeKey] = r.value;
    return acc;
  }, {} as Record<string, number>);

  let materialLines: MaterialLine[] = [];
  try {
    materialLines = (raw?.material_lines || [])
      .filter((ml) => ml != null)
      .map(mapMaterialLineFromAPI);
  } catch (e) {
    console.warn('[Mapper] Failed to map material_lines:', e);
  }

  let serviceLines: ServiceLine[] = [];
  try {
    serviceLines = (raw?.service_lines || [])
      .filter((sl) => sl != null)
      .map(mapServiceLineFromAPI);
  } catch (e) {
    console.warn('[Mapper] Failed to map service_lines:', e);
  }

  let skippedMaterials: SkippedMaterial[] = [];
  try {
    skippedMaterials = (raw?.skipped_materials || [])
      .filter((m) => m != null)
      .map(mapSkippedMaterialFromAPI);
  } catch (e) {
    console.warn('[Mapper] Failed to map skipped_materials:', e);
  }

  let skippedServices: SkippedService[] = [];
  try {
    skippedServices = (raw?.skipped_services || [])
      .filter((s) => s != null)
      .map(mapSkippedServiceFromAPI);
  } catch (e) {
    console.warn('[Mapper] Failed to map skipped_services:', e);
  }

  return {
    results,
    intermediateResults,
    materialLines,
    serviceLines,
    skippedMaterials,
    skippedServices,
    budgetType: raw?.budget_type,
    // Force Number() coercion: postgres drivers can return numerics as strings in some configs
    subtotalPrimary: Number(raw?.subtotal_primary ?? 0),
    subtotalAccessory: Number(raw?.subtotal_accessory ?? 0),
    subtotalServices: Number(raw?.subtotal_services ?? 0),
    totalCost: Number(raw?.total_cost ?? 0),
  };
}

// ─── Saved Leaf Calculation Mapper ────────────────────────────────────────────

export function mapSavedLeafFromAPI(raw: RawSavedLeafCalculation): SavedLeafCalculation {
  let materialLines: MaterialLine[] = [];
  try {
    materialLines = (raw?.material_lines || [])
      .filter((ml) => ml != null)
      .map(mapMaterialLineFromAPI);
  } catch (e) {
    console.warn('[Mapper] Failed to map saved leaf material_lines:', e);
  }

  let serviceLines: ServiceLine[] = [];
  try {
    serviceLines = (raw?.service_lines || [])
      .filter((sl) => sl != null)
      .map(mapServiceLineFromAPI);
  } catch (e) {
    console.warn('[Mapper] Failed to map saved leaf service_lines:', e);
  }

  // Server leaf_total is authoritative (sum of material + service sub_totals).
  // Totals come only from the backend — never fall back to results JSONB keys.
  const leafTotal = Number(raw?.leaf_total ?? 0);

  return {
    projectDetailsId: raw?.project_details_id || '',
    categoryId: raw?.category_id || '',
    categoryName: raw?.category_name_en || raw?.category_name_ar || 'Unknown',
    selectedFormulaId: raw?.selected_formula_id || '',
    formulaName: raw?.formula_name_en || raw?.formula_name_ar || 'Unknown Formula',
    selectedConfigId: raw?.selected_config_id ?? null,
    configName: raw?.config_name ?? null,
    // Force Number() coercion: postgres drivers can return numerics as strings in some configs
    formulaVersionSnapshot: Number(raw?.formula_version_snapshot ?? 0),
    fieldValues: raw?.field_values || {},
    results: raw?.results || {},
    createdAt: raw?.created_at || new Date().toISOString(),
    leafTotal,
    materialLines,
    serviceLines,
  };
}

// ─── Estimation Report Mapper ─────────────────────────────────────────────────

export function mapEstimationFromAPI(raw: RawEstimationReport): EstimationReport {
  let leafCalculations: SavedLeafCalculation[] = [];
  try {
    leafCalculations = (raw?.leaf_calculations || [])
      .filter((lc) => lc != null)
      .map(mapSavedLeafFromAPI);
  } catch (e) {
    console.warn('[Mapper] Failed to map leaf_calculations:', e);
  }

  return {
    estimationId: raw?.estimation_id || '',
    projectId: raw?.project_id || '',
    budgetType: raw?.budget_type || 'MEDIUM',
    // Force Number() coercion for all monetary/count fields:
    // postgres drivers can return numeric types as strings in some configurations.
    totalBudget: Number(raw?.total_budget ?? 0),
    totalCost: Number(raw?.total_cost ?? 0),
    leafCount: Number(raw?.leaf_count ?? 0),
    createdAt: raw?.created_at || new Date().toISOString(),
    leafCalculations,
  };
}

// ─── Formula & Leaf Detail Mappers ────────────────────────────────────────────

export function mapFieldDefinitionFromAPI(raw: RawFieldDefinition): FieldDefinition {
  return {
    fieldId: raw.field_id,
    label: raw.label,
    labelAr: raw.label_ar,
    required: raw.required,
    // Force Number() coercion: postgres drivers can return numerics as strings
    defaultValue: Number(raw.default_value ?? 0),
    sortOrder: Number(raw.sort_order ?? 0),
    unitSymbol: raw.unit_symbol,
    isComputed: raw.is_computed,
    variableName: raw.variable_name || '',
    fieldTypeName: raw.field_type_name || '',
  };
}

export function mapFormulaFromAPI(raw: RawFormula): Formula {
  return {
    formulaId: raw.formula_id,
    nameEn: raw.name_en,
    nameAr: raw.name_ar,
    expression: raw.expression,
    version: raw.version,
    outputUnitSymbol: raw.output_unit_symbol,
    fields: (raw.fields || []).map(mapFieldDefinitionFromAPI),
  };
}

export function mapMaterialConfigFromAPI(raw: RawMaterialConfig): MaterialConfig {
  return {
    configId: raw.config_id,
    name: raw.name,
    description: raw.description,
  };
}

export function mapLeafDetailFromAPI(raw: RawLeafDetail): LeafDetail {
  return {
    ...mapCategoryFromAPI(raw),
    formulas: (raw.formulas || []).map(mapFormulaFromAPI),
    configs: (raw.configs || []).map(mapMaterialConfigFromAPI),
  };
}

// ─── Subscription & Usage Mappers ─────────────────────────────────────────────

export function mapSubscriptionFromAPI(raw: RawSubscription | null | undefined): Subscription {
  if (!raw) {
    return {
      planName: 'Free Plan',
      planType: null,
      subscriptionStatus: 'INACTIVE',
      startDate: new Date().toISOString(),
      endDate: new Date().toISOString(),
      planId: null,
      isActive: false,
      features: {},
    };
  }

  // Server shape after envelope unwrap:
  // { subscription_id, status, features_snapshot, plan: { name, price, duration },
  //   billingCycle, period: { start, end } }
  const status = raw.status || 'INACTIVE';
  const isActive = status.toUpperCase() === 'ACTIVE';

  return {
    planName: raw.plan?.name || 'Free Plan',
    // The /me plan object carries no type — unknown stays null (screens hide it when null).
    planType: null,
    subscriptionStatus: status,
    startDate: raw.period?.start || new Date().toISOString(),
    endDate: raw.period?.end || new Date().toISOString(),
    // Server sends subscription_id at top level; no plan id is available here.
    planId: raw.subscription_id || null,
    isActive,
    features: raw.features_snapshot || {},
  };
}

export function mapUsageFromAPI(raw: RawUsage | null | undefined): Usage {
  if (!raw) {
    return {
      projectsLimit: { used: 0, limit: 0 },
      aiUsageLimit: { used: 0, limit: 0 },
      leafCalculationsLimit: { used: 0, limit: 0 },
    };
  }

  const mapUsageItem = (item: RawUsageItem | undefined): { used: number; limit: number } => {
    if (!item) return { used: 0, limit: 0 };
    return {
      used: Number(item.used ?? 0) || 0,
      // Unlimited is encoded as -1 in the clean model (see SubscriptionContext gates);
      // a null limit on a limited plan stays 0 ("unresolved — allow by default").
      limit: item.unlimited ? -1 : Number(item.limit ?? 0) || 0,
    };
  };

  return {
    projectsLimit: mapUsageItem(raw.usage?.projects),
    aiUsageLimit: mapUsageItem(raw.usage?.ai),
    leafCalculationsLimit: mapUsageItem(raw.usage?.estimations),
  };
}

// ─── Plan Mappers ─────────────────────────────────────────────────────────────

export function mapPlanFromAPI(raw: RawPlan): Plan {
  // Plans list items carry features as a { key: value } object.
  const features: PlanFeature[] = raw?.features
    ? Object.entries(raw.features).map(([key, value]) => ({
        featureKey: key,
        featureValue: value,
      }))
    : [];

  return {
    planId: raw?.id || '',
    nameEn: raw?.name_en || '',
    nameAr: raw?.name_ar,
    descriptionEn: deriveDescriptionFromFeatures(features),
    descriptionAr: undefined,
    // Force Number() coercion: postgres drivers can return numerics as strings
    price: Number(raw?.price ?? 0),
    duration: Number(raw?.duration ?? 0),
    planTypeId: raw?.plan_type_id,
    planTypeName: raw?.plan_type_name,
    features,
  };
}

function deriveDescriptionFromFeatures(features: PlanFeature[]): string | undefined {
  if (!features?.length) return undefined;
  const projectsFeature = features.find(f => f.featureKey === 'projects_limit');
  if (projectsFeature) {
    const v = projectsFeature.featureValue;
    return v === -1 || v === 'unlimited' ? 'Unlimited projects' : `Up to ${v} projects`;
  }
  return undefined;
}

export function mapPlansFromAPI(raw: RawPlan[]): Plan[] {
  return Array.isArray(raw) ? raw.map(mapPlanFromAPI) : [];
}

export function mapPlanTypeFromAPI(raw: RawPlanType): PlanType {
  return {
    planTypeId: raw.plan_type_id,
    nameEn: raw.name_en,
    nameAr: raw.name_ar,
  };
}
